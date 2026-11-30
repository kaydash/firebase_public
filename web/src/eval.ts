// Eval page: runs the fixed battery through the production pipeline
// (code pre-filter -> model judgment via checkUnit -> code verification) per configuration.
import { appCheckProviderLabel, appConfig, loadRemoteConfig } from './firebase';
import { nanoAvailability, type NanoAvailability } from './ai/nanoStatus';
import { checkUnit, DeviceCheckError, systemPrompt } from './ai/checker';
import { prefilter } from './lib/check';
import { normalizeWord } from './lib/confusables';
import { TokenBucket } from './lib/rate';
import { tokenize } from './lib/text';
import { isKnownWord, loadWordlist } from './lib/wordlist';
import { BATTERY, BATTERY_VERSION, DEMO_PACK_RULES, EVAL_DICTIONARY, type SeededItem } from './evalBattery';

type ConfigId = 'spellcheck_proxy' | 'device_no_pack' | 'device_with_pack' | 'cloud';

interface Flag {
  wrong: string;
  suggestion: string | null;
  why?: string;
}

interface ItemResult {
  id: string;
  kind: SeededItem['kind'];
  route: 'on_device' | 'in_cloud' | 'code' | 'error' | 'device_timeout' | 'device_failed';
  ms: number | null;
  candidates: string[];
  flags: Flag[];
  detected: boolean | null; // seeded word flagged (error items only)
  correctFix: boolean | null; // flagged with the intended word
  falsePositives: number; // flags on anything other than the seeded word
  rejectedByCode: number;
  rejectedByConfirm: number; // on-device sound-alike flags dropped by the on-device A/B confirmation
  droppedByConfirm?: string[]; // "wrong -> suggestion: reason"
  reason?: string;
}

interface ConfigReport {
  config: ConfigId;
  label: string;
  status: 'done' | 'skipped' | 'running' | 'failed';
  skipReason?: string;
  summary?: {
    errorItems: number;
    detected: number;
    detectedRealWord: number;
    detectedPhonetic: number;
    correctFix: number;
    recall: number;
    correctFixRate: number;
    cleanItems: number;
    cleanSentencesWithFalsePositive: number;
    falsePositivesOnClean: number;
    extraFlagsOnErrorItems: number;
    modelCalls: number;
    medianLatencyMs: number | null;
    routes: Record<string, number>;
    rejectedByCode: number;
    rejectedByConfirm: number;
    http429Retries?: number;
    onDeviceMedianLatencyMs?: number | null;
    deviceTimeouts?: number;
    deviceFailures?: number;
    inCloudCount?: number;
    deviceOnlyAssertion?: 'pass: in_cloud = 0' | 'FAIL: some checks ran in the cloud';
  };
  items: ItemResult[];
}

const LABELS: Record<ConfigId, string> = {
  spellcheck_proxy: '(a) Ordinary spellcheck proxy: non-words only (wordlist)',
  device_no_pack: '(b) RealWord on-device, no pack',
  device_with_pack: '(c) RealWord on-device, fixed demo pack',
  cloud: '(d) RealWord cloud (ONLY_IN_CLOUD)',
};

const reports = new Map<ConfigId, ConfigReport>();
let nano: NanoAvailability | 'checking' = 'checking';
const bucket = new TokenBucket(12);
const dict = new Set(EVAL_DICTIONARY);
const http429 = new Map<ConfigId, number>();

const $ = (id: string) => document.getElementById(id)!;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

function score(item: SeededItem, flags: Flag[]): Pick<ItemResult, 'detected' | 'correctFix' | 'falsePositives'> {
  if (item.kind === 'clean') return { detected: null, correctFix: null, falsePositives: flags.length };
  const w = normalizeWord(item.wrong!);
  const hit = flags.find((f) => normalizeWord(f.wrong) === w);
  return {
    detected: !!hit,
    correctFix: hit ? hit.suggestion !== null && normalizeWord(hit.suggestion) === normalizeWord(item.right!) : false,
    falsePositives: flags.filter((f) => normalizeWord(f.wrong) !== w).length,
  };
}

function summarize(items: ItemResult[]): ConfigReport['summary'] {
  const err = items.filter((i) => i.kind !== 'clean');
  const clean = items.filter((i) => i.kind === 'clean');
  const routes: Record<string, number> = {};
  for (const i of items) routes[i.route] = (routes[i.route] ?? 0) + 1;
  const lat = items.filter((i) => i.route === 'on_device' || i.route === 'in_cloud').map((i) => i.ms!);
  const detected = err.filter((i) => i.detected).length;
  const correct = err.filter((i) => i.correctFix).length;
  return {
    errorItems: err.length,
    detected,
    detectedRealWord: err.filter((i) => i.kind === 'real-word' && i.detected).length,
    detectedPhonetic: err.filter((i) => i.kind === 'phonetic' && i.detected).length,
    correctFix: correct,
    recall: +(detected / err.length).toFixed(3),
    correctFixRate: +(correct / err.length).toFixed(3),
    cleanItems: clean.length,
    cleanSentencesWithFalsePositive: clean.filter((i) => i.falsePositives > 0).length,
    falsePositivesOnClean: clean.reduce((n, i) => n + i.falsePositives, 0),
    extraFlagsOnErrorItems: err.reduce((n, i) => n + i.falsePositives, 0),
    modelCalls: lat.length,
    medianLatencyMs: median(lat),
    routes,
    rejectedByCode: items.reduce((n, i) => n + i.rejectedByCode, 0),
    rejectedByConfirm: items.reduce((n, i) => n + i.rejectedByConfirm, 0),
  };
}

function runSpellcheckProxy(): ConfigReport {
  const items: ItemResult[] = BATTERY.map((item) => {
    const flags: Flag[] = tokenize(item.sentence)
      .filter((t) => !dict.has(normalizeWord(t.text)) && !(t.text.length > 1 && t.text === t.text.toUpperCase()))
      .filter((t) => !isKnownWord(t.text))
      .map((t) => ({ wrong: t.text, suggestion: null }));
    const sc = score(item, flags);
    return { id: item.id, kind: item.kind, route: 'code', ms: 0, candidates: [], flags, rejectedByCode: 0, rejectedByConfirm: 0, ...sc };
  });
  return { config: 'spellcheck_proxy', label: LABELS.spellcheck_proxy, status: 'done', items, summary: summarize(items) };
}

async function cloudGate(): Promise<void> {
  for (;;) {
    if (bucket.take()) return;
    setProgress(`Rate limit (12/min): waiting ${Math.ceil(bucket.waitMs() / 1000)} s`);
    await new Promise((r) => setTimeout(r, Math.max(250, Math.min(bucket.waitMs(), 1000))));
  }
}

async function runModelConfig(config: ConfigId): Promise<ConfigReport> {
  const device = config === 'device_no_pack' || config === 'device_with_pack';
  const report: ConfigReport = { config, label: LABELS[config], status: 'running', items: [] };
  if (device && nano !== 'available') {
    return {
      ...report,
      status: 'skipped',
      skipReason: `Gemini Nano not available in this browser (LanguageModel availability: ${nano}).`,
    };
  }
  reports.set(config, report);
  const packRules = config === 'device_with_pack' ? DEMO_PACK_RULES : null;
  let warm = false;
  for (const [n, item] of BATTERY.entries()) {
    setProgress(`${LABELS[config]}: ${n + 1}/${BATTERY.length} (${item.id})`);
    const cands = prefilter([item.sentence], dict);
    let res: ItemResult;
    if (!cands.length) {
      res = {
        id: item.id,
        kind: item.kind,
        route: 'code',
        ms: null,
        candidates: [],
        flags: [],
        rejectedByCode: 0,
        rejectedByConfirm: 0,
        ...score(item, []),
      };
    } else {
      try {
        const out = await checkUnit([item.sentence], cands, {
          nanoUsable: device,
          packRules,
          deviceTimeoutMs: warm ? 8000 : 30000,
          cloudGate,
          // Device configurations use ONLY_ON_DEVICE: no cloud fallback, a timeout counts as a miss.
          allowCloud: !device,
          // Called with 0 once at the end of each 429 back-off wait.
          onRetryWait: (ms) => {
            if (ms === 0) http429.set(config, (http429.get(config) ?? 0) + 1);
            else setProgress(`${LABELS[config]}: HTTP 429, retrying in ${Math.ceil(ms / 1000)} s`);
          },
        });
        if (out.route === 'on_device') warm = true;
        const flags = out.errors.map((e) => ({ wrong: e.wrong, suggestion: e.suggestion, why: e.why }));
        res = {
          id: item.id,
          kind: item.kind,
          route: out.route,
          ms: out.ms,
          candidates: cands.map((c) => c.text),
          flags,
          rejectedByCode: out.rejected.length,
          rejectedByConfirm: out.rejectedByConfirm,
          droppedByConfirm: out.confirmRejected.map((r) => {
            const e = r.raw as { wrong?: string; suggestion?: string };
            return `${e.wrong} -> ${e.suggestion}: ${r.reason}`;
          }),
          reason: out.reason,
          ...score(item, flags),
        };
      } catch (e) {
        const dev = e instanceof DeviceCheckError;
        res = {
          id: item.id,
          kind: item.kind,
          route: dev ? (e.timedOut ? 'device_timeout' : 'device_failed') : 'error',
          ms: null,
          candidates: cands.map((c) => c.text),
          flags: [],
          rejectedByCode: 0,
          rejectedByConfirm: 0,
          reason: String((e as Error).message ?? e).slice(0, 200),
          ...score(item, []),
        };
      }
    }
    report.items.push(res);
    render();
  }
  report.status = report.items.some((i) => i.route === 'error') ? 'failed' : 'done';
  // Timeouts and on-device failures are misses, not run failures.
  const base = summarize(report.items)!;
  report.summary = { ...base, http429Retries: http429.get(config) ?? 0 };
  if (device) {
    const inCloud = report.items.filter((i) => i.route === 'in_cloud').length;
    report.summary = {
      ...report.summary,
      onDeviceMedianLatencyMs: median(report.items.filter((i) => i.route === 'on_device').map((i) => i.ms!)),
      deviceTimeouts: report.items.filter((i) => i.route === 'device_timeout').length,
      deviceFailures: report.items.filter((i) => i.route === 'device_failed').length,
      inCloudCount: inCloud,
      deviceOnlyAssertion: inCloud === 0 ? 'pass: in_cloud = 0' : 'FAIL: some checks ran in the cloud',
    };
  }
  return report;
}

function setProgress(t: string) {
  $('progress').textContent = t;
}

function pct(x: number) {
  return `${Math.round(x * 100)}%`;
}

function buildJson() {
  return {
    battery: BATTERY_VERSION,
    generatedAt: new Date().toISOString(),
    page: location.href,
    userAgent: navigator.userAgent,
    nanoAvailability: nano,
    cloudModel: appConfig().cloudModel,
    remoteConfigSource: appConfig().source,
    appCheck: appCheckProviderLabel,
    method: {
      pipeline: 'prefilter (confusables + SCOWL-50 wordlist) -> checkUnit (production prompt, responseConstraint/responseSchema) -> verify()',
      unit: 'one sentence per request for every model configuration',
      personalDictionary: EVAL_DICTIONARY,
      demoPackRules: DEMO_PACK_RULES,
      notes: [
        'detected = the seeded word was flagged; correctFix = flagged and the suggestion is the intended word',
        'falsePositivesOnClean = flags on the 10 clean sentences; extraFlagsOnErrorItems = flags on other words in error sentences',
        'spellcheck_proxy flags every word outside the wordlist; it has no suggestions, so correctFix is always false',
        'sentences with no pre-filter candidates make no model call (route "code")',
        'P02 (medicashun) also appears as an example in the demo pack',
        'device configurations use InferenceMode.ONLY_ON_DEVICE with no cloud fallback; a timeout (30 s until the first device answer, 8 s after) or failure counts as a miss; deviceOnlyAssertion checks in_cloud = 0',
        'on-device results only: each flag on a sound-alike (confusable) word is re-asked on device (ONLY_ON_DEVICE) as a forced choice between the original and corrected sentence, twice with the order swapped; the flag stays only when both answers pick the corrected sentence, and any failure, timeout or unclear answer drops it; rejectedByConfirm counts these drops and ms includes the confirmation calls; cloud results and non-word flags skip this step',
        'latency is per successful model attempt; waits for the client rate limit (12/min) and HTTP 429 back-off are excluded and counted in http429Retries',
      ],
    },
    battery_items: BATTERY,
    results: (['spellcheck_proxy', 'device_no_pack', 'device_with_pack', 'cloud'] as ConfigId[])
      .map((c) => reports.get(c))
      .filter(Boolean),
  };
}

function render() {
  const rows = (['spellcheck_proxy', 'device_no_pack', 'device_with_pack', 'cloud'] as ConfigId[]).map((c) => {
    const r = reports.get(c);
    if (!r) return `<tr><td>${LABELS[c]}</td><td colspan="7" class="muted">not run</td></tr>`;
    if (r.status === 'skipped') return `<tr><td>${r.label}</td><td colspan="7" class="muted">skipped: ${r.skipReason}</td></tr>`;
    const s = r.summary ?? summarize(r.items)!;
    const done = r.status === 'running' ? ` <span class="muted">(running ${r.items.length}/${BATTERY.length})</span>` : '';
    return `<tr><td>${r.label}${done}</td>
      <td><b>${s!.detected}/${s!.errorItems}</b> (${pct(s!.recall)})<br><span class="muted">real-word ${s!.detectedRealWord}/12, phonetic ${s!.detectedPhonetic}/8</span></td>
      <td>${s!.correctFix}/${s!.errorItems} (${pct(s!.correctFixRate)})</td>
      <td>${s!.cleanSentencesWithFalsePositive}/${s!.cleanItems} sentences<br><span class="muted">${s!.falsePositivesOnClean} flags</span></td>
      <td>${s!.extraFlagsOnErrorItems}</td>
      <td>${s!.medianLatencyMs === null ? '-' : `${s!.medianLatencyMs} ms`}<br><span class="muted">${s!.modelCalls} model calls${
        s!.deviceOnlyAssertion
          ? `<br>on-device median ${s!.onDeviceMedianLatencyMs ?? '-'} ms<br>timeouts ${s!.deviceTimeouts}, failures ${s!.deviceFailures}<br>${s!.deviceOnlyAssertion}`
          : ''
      }</span></td>
      <td>${Object.entries(s!.routes).map(([k, v]) => `${k}: ${v}`).join('<br>')}</td>
      <td>${s!.rejectedByCode}<br><span class="muted">device confirm ${s!.rejectedByConfirm ?? 0}</span></td></tr>`;
  });
  $('summary').innerHTML = rows.join('');

  const detail: string[] = [];
  for (const r of reports.values()) {
    if (!r.items.length) continue;
    detail.push(`<h3>${r.label}</h3><table class="detail"><tr><th>id</th><th>sentence</th><th>seeded</th><th>flags</th><th>route</th><th>ms</th></tr>`);
    for (const i of r.items) {
      const item = BATTERY.find((b) => b.id === i.id)!;
      const ok = item.kind === 'clean' ? (i.falsePositives ? 'bad' : 'good') : i.correctFix ? 'good' : i.detected ? 'mid' : 'bad';
      detail.push(`<tr class="${ok}"><td>${i.id}</td><td>${item.sentence}</td><td>${item.wrong ? `${item.wrong} -> ${item.right}` : 'clean'}</td>
        <td>${i.flags.map((f) => `${f.wrong}${f.suggestion ? ` -> ${f.suggestion}` : ''}`).join(', ') || '-'}</td><td>${i.route}</td><td>${i.ms ?? '-'}</td></tr>`);
    }
    detail.push('</table>');
  }
  $('detail').innerHTML = detail.join('');
  ($('json') as HTMLTextAreaElement).value = JSON.stringify(buildJson(), null, 1);
}

async function run(configs: ConfigId[]) {
  for (const b of document.querySelectorAll('button.run')) (b as HTMLButtonElement).disabled = true;
  try {
    for (const c of configs) {
      if (c === 'spellcheck_proxy') reports.set(c, runSpellcheckProxy());
      else reports.set(c, await runModelConfig(c));
      render();
    }
    setProgress('Done.');
  } finally {
    for (const b of document.querySelectorAll('button.run')) (b as HTMLButtonElement).disabled = false;
    (window as unknown as { __evalDone: boolean }).__evalDone = true;
  }
}

async function main() {
  setProgress('Loading wordlist, Remote Config and on-device status...');
  await Promise.all([loadWordlist(), loadRemoteConfig()]);
  bucket.setRpm(appConfig().fallbackRpm);
  nano = await nanoAvailability(8000);
  $('env').textContent = `Gemini Nano: ${nano}. Cloud model: ${appConfig().cloudModel} (Remote Config: ${appConfig().source}). App Check: ${appCheckProviderLabel}. Battery: ${BATTERY_VERSION}.`;
  setProgress('Ready.');
  render();
  // On-device configurations skip themselves with a reason when Nano is absent.
  $('run-all').addEventListener('click', () => run(['spellcheck_proxy', 'device_no_pack', 'device_with_pack', 'cloud']));
  $('run-a').addEventListener('click', () => run(['spellcheck_proxy']));
  $('run-bc').addEventListener('click', () => run(['device_no_pack', 'device_with_pack']));
  $('run-d').addEventListener('click', () => run(['cloud']));
  $('run-ad').addEventListener('click', () => run(['spellcheck_proxy', 'cloud']));
  $('copy').addEventListener('click', async () => {
    const t = ($('json') as HTMLTextAreaElement).value;
    await navigator.clipboard.writeText(t).catch(() => ($('json') as HTMLTextAreaElement).select());
    $('copy').textContent = 'Copied';
  });
  $('prompt').textContent = systemPrompt(DEMO_PACK_RULES);
  (window as unknown as { __evalJson: () => unknown }).__evalJson = buildJson;
}

main();
