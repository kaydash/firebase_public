// Sentence check: Gemini Nano on-device (PREFER_ON_DEVICE + responseConstraint) with a cloud path
// (ONLY_IN_CLOUD + responseSchema) when Nano is missing, slow, or fails.
import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  Schema,
  type GenerativeModel,
  type LanguageModelMessage,
} from 'firebase/ai';
import { ai, appConfig } from '../firebase';
import { confusableInfo } from '../lib/confusables';
import { markText, verify, type Candidate, type Rejected, type VerifiedError } from '../lib/check';
import { is429, withTimeout } from '../lib/rate';
import { matchCase } from '../lib/text';

export type Route = 'on_device' | 'in_cloud';

export interface CheckOutcome {
  errors: VerifiedError[];
  rejected: Rejected[]; // dropped by code verification
  /** On-device flags on sound-alike words dropped by the on-device A/B confirmation. */
  confirmRejected: Rejected[];
  rejectedByConfirm: number;
  route: Route;
  ms: number; // includes the confirmation calls
  reason: string; // why this route was used
  promptText: string; // exactly what the model received as the user turn
}

const BASE_SYSTEM = `You are RealWord, a careful spelling checker for adults with dyslexia who write work email.
You receive text where some words are marked like [7:word]. Judge ONLY the marked words.
A marked word is an error when the writer clearly meant a different real English word:
a sound-alike (there/their, weather/whether, no/know) or a phonetic spelling (nollij -> knowledge, enuff -> enough).
Judge every mark at its own position. When a word is marked twice in a row, usually only one of them is wrong:
in "a letter [1:form] [2:form] the bank" only 2 is wrong (from).
When a marked word lists options, it is either right as written or the suggestion is one of those options.
Names, places and words that are already right are not errors. When unsure, it is not an error.
For each error return: id (the number in the mark), wrong (the marked word exactly), suggestion (one correctly spelled word), why (six plain words or fewer, like "quiet = no noise").
Return {"errors": []} when nothing is wrong.`;

export function systemPrompt(packRules: string[] | null): string {
  if (!packRules?.length) return BASE_SYSTEM;
  return `${BASE_SYSTEM}

This writer's personal patterns, learned from corrections they accepted:
${packRules.map((r) => `- ${r}`).join('\n')}
Use these patterns to recognise their misspellings.`;
}

// Plain JSON Schema for Chrome's Prompt API (no OpenAPI-only keys such as `nullable`).
const DEVICE_SCHEMA = {
  type: 'object',
  properties: {
    errors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          wrong: { type: 'string' },
          suggestion: { type: 'string' },
          why: { type: 'string' },
        },
        required: ['id', 'wrong', 'suggestion', 'why'],
      },
    },
  },
  required: ['errors'],
};

const CLOUD_SCHEMA = Schema.object({
  properties: {
    errors: Schema.array({
      items: Schema.object({
        properties: {
          id: Schema.integer(),
          wrong: Schema.string(),
          suggestion: Schema.string(),
          why: Schema.string(),
        },
      }),
    }),
  },
});

const cache = new Map<string, GenerativeModel>();

function model(kind: 'hybrid' | 'device' | 'cloud', packRules: string[] | null): GenerativeModel {
  const sys = systemPrompt(packRules);
  const cloudModel = appConfig().cloudModel;
  const key = `${kind}|${cloudModel}|${sys}`;
  let m = cache.get(key);
  if (m) return m;
  const initialPrompts: LanguageModelMessage[] = [{ role: 'system', content: [{ type: 'text', value: sys }] }];
  m = getGenerativeModel(
    ai,
    {
      mode:
        kind === 'hybrid'
          ? InferenceMode.PREFER_ON_DEVICE
          : kind === 'device'
            ? InferenceMode.ONLY_ON_DEVICE
            : InferenceMode.ONLY_IN_CLOUD,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
          initialPrompts,
        },
        promptOptions: { responseConstraint: DEVICE_SCHEMA },
      },
      inCloudParams: {
        model: cloudModel,
        systemInstruction: sys,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: CLOUD_SCHEMA,
          temperature: 0,
          maxOutputTokens: 512,
        },
      },
    },
    { timeout: 20_000 },
  );
  cache.set(key, m);
  return m;
}

// Second on-device step for sound-alike flags: a forced choice between two full sentences.
const CONFIRM_SYSTEM = `You help an adult with dyslexia check work email.
You see two versions of one sentence. They differ in one word only.
Pick the version the writer meant: the one that is correct English and makes sense.
Answer A or B.`;

const CONFIRM_SCHEMA = {
  type: 'object',
  properties: { answer: { type: 'string', enum: ['A', 'B'] } },
  required: ['answer'],
};

/** ONLY_ON_DEVICE even when the check ran in hybrid mode: this step never sends the sentence to the cloud. */
function confirmModel(): GenerativeModel {
  const key = 'confirm|device';
  let m = cache.get(key);
  if (m) return m;
  m = getGenerativeModel(
    ai,
    {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
          initialPrompts: [{ role: 'system', content: [{ type: 'text', value: CONFIRM_SYSTEM }] }],
        },
        promptOptions: { responseConstraint: CONFIRM_SCHEMA },
      },
    },
    { timeout: 20_000 },
  );
  cache.set(key, m);
  return m;
}

function parseAnswer(text: string): 'A' | 'B' | null {
  let answer: unknown;
  try {
    answer = (JSON.parse(text.trim()) as { answer?: unknown })?.answer;
  } catch {
    return null;
  }
  return answer === 'A' || answer === 'B' ? answer : null;
}

async function askConfirm(a: string, b: string, wa: string, wb: string, timeoutMs: number): Promise<'A' | 'B' | null> {
  const prompt = `Which sentence did the writer mean?
A: "${a}"
B: "${b}"
The only difference: "${wa}" in A, "${wb}" in B.
Answer A or B.`;
  const controller = new AbortController();
  const r = await withTimeout(
    confirmModel().generateContent(prompt, { signal: controller.signal }),
    timeoutMs,
    () => controller.abort(),
  );
  return parseAnswer(r.response.text());
}

/**
 * Keeps an on-device flag on a confusable word only when the on-device model picks the corrected
 * sentence twice, with the order swapped. Any failure, timeout or unclear answer drops the flag.
 * Calls run one after another (concurrent Chrome sessions crashed the on-device model).
 */
async function confirmOnDevice(
  sentences: string[],
  cands: Candidate[],
  errors: VerifiedError[],
  timeoutMs: number,
): Promise<{ errors: VerifiedError[]; dropped: Rejected[]; asked: number }> {
  const kept: VerifiedError[] = [];
  const dropped: Rejected[] = [];
  let asked = 0;
  // After a timeout the aborted prompt may still run in Chrome, so no further device calls in this unit.
  let stop: string | null = null;
  for (const e of errors) {
    if (cands.find((c) => c.id === e.candidateId)?.kind !== 'confusable') {
      kept.push(e);
      continue;
    }
    if (stop) {
      dropped.push({ reason: `device confirm skipped: ${stop}`, raw: e });
      continue;
    }
    asked++;
    const s = sentences[e.sentence] ?? '';
    const fixed = matchCase(e.wrong, e.suggestion);
    const corrected = s.slice(0, e.start) + fixed + s.slice(e.end);
    try {
      const first = await askConfirm(s, corrected, e.wrong, fixed, timeoutMs); // corrected is B
      if (first !== 'B') {
        dropped.push({ reason: first === 'A' ? 'device confirm: kept original' : 'device confirm: no clear answer', raw: { ...e, answers: [first] } });
        continue;
      }
      const second = await askConfirm(corrected, s, fixed, e.wrong, timeoutMs); // corrected is A
      if (second !== 'A') {
        dropped.push({ reason: second === 'B' ? 'device confirm: kept original' : 'device confirm: no clear answer', raw: { ...e, answers: [first, second] } });
        continue;
      }
      kept.push(e);
    } catch (err) {
      const timedOut = (err as DOMException)?.name === 'TimeoutError';
      stop = timedOut ? 'an earlier confirm timed out' : 'an earlier confirm failed';
      dropped.push({
        reason: timedOut
          ? `device confirm took over ${Math.round(timeoutMs / 1000)} s`
          : `device confirm failed: ${String((err as Error)?.message ?? err).slice(0, 60)}`,
        raw: e,
      });
    }
  }
  return { errors: kept, dropped, asked };
}

/** Model used for the on-device download button (same create options as the checks). */
export function deviceModelForDownload(packRules: string[] | null): GenerativeModel {
  return model('hybrid', packRules);
}

export function buildPrompt(sentences: string[], cands: Candidate[]): string {
  const lines = cands.map((c) => {
    const s = sentences[c.sentence];
    const before = s.slice(0, c.start).trim().split(/\s+/).slice(-2).join(' ');
    const after = s.slice(c.end).trim().split(/\s+/).slice(0, 2).join(' ');
    const partners = c.kind === 'confusable' ? confusableInfo(c.text)?.alternatives ?? [] : [];
    const choice = partners.length ? ` (keep it, or one of: ${partners.join(', ')})` : '';
    return `${c.id} = "${c.text}" in "...${before} ${c.text} ${after}..."${choice}`;
  });
  return `Text: ${markText(sentences, cands)}\nMarked words:\n${lines.join('\n')}`;
}

export interface CheckOptions {
  nanoUsable: boolean;
  packRules: string[] | null;
  deviceTimeoutMs: number;
  /** Resolves when a cloud call may be made (client-side rate limit). */
  cloudGate: () => Promise<void>;
  /** Called while waiting after a 429, with the remaining ms. */
  onRetryWait?: (ms: number) => void;
  /**
   * May a sentence go to the cloud? False until the user agrees. With Nano and no consent,
   * checks use ONLY_ON_DEVICE and a failure throws DeviceCheckError instead of falling back.
   */
  allowCloud: boolean;
}

/** An on-device check failed or timed out and the user has not allowed the cloud. */
export class DeviceCheckError extends Error {
  readonly timedOut: boolean;
  constructor(message: string, timedOut: boolean) {
    super(message);
    this.name = 'DeviceCheckError';
    this.timedOut = timedOut;
  }
}

async function cloudCall(prompt: string, opts: CheckOptions): Promise<{ text: string; ms: number }> {
  const delays = [15_000, 30_000, 60_000];
  for (let attempt = 0; ; attempt++) {
    await opts.cloudGate();
    const t0 = performance.now();
    try {
      const r = await model('cloud', opts.packRules).generateContent(prompt);
      return { text: r.response.text(), ms: Math.round(performance.now() - t0) };
    } catch (e) {
      if (!is429(e) || attempt >= delays.length) throw e;
      const wait = delays[attempt];
      const until = Date.now() + wait;
      while (Date.now() < until) {
        opts.onRetryWait?.(until - Date.now());
        await new Promise((r) => setTimeout(r, 250));
      }
      opts.onRetryWait?.(0);
    }
  }
}

// Chrome ran concurrent on-device sessions slowly (timeouts) or crashed. All checks that may use the
// device run one at a time; each timeout starts only when that check gets its turn.
let deviceChain: Promise<unknown> = Promise.resolve();
function deviceExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = deviceChain.then(fn, fn);
  deviceChain = run.catch(() => undefined);
  return run;
}

export function checkUnit(sentences: string[], cands: Candidate[], opts: CheckOptions): Promise<CheckOutcome> {
  if (!opts.nanoUsable) return checkUnitNow(sentences, cands, opts);
  return deviceExclusive(async () => {
    try {
      return await checkUnitNow(sentences, cands, opts);
    } catch (e) {
      // A fresh Chrome session sometimes fails once (seen on the first check after load). Retry once.
      if (!(e instanceof DeviceCheckError) || e.timedOut) throw e;
      console.warn('[RealWord] on-device check failed, retrying once:', e.message);
      return checkUnitNow(sentences, cands, opts);
    }
  });
}

async function checkUnitNow(sentences: string[], cands: Candidate[], opts: CheckOptions): Promise<CheckOutcome> {
  const promptText = buildPrompt(sentences, cands);

  if (opts.nanoUsable) {
    const controller = new AbortController();
    const t0 = performance.now();
    const kind = opts.allowCloud ? 'hybrid' : 'device';
    try {
      const r = await withTimeout(
        model(kind, opts.packRules).generateContent(promptText, { signal: controller.signal }),
        opts.deviceTimeoutMs,
        () => controller.abort(),
      );
      const route: Route = r.response.inferenceSource === InferenceSource.ON_DEVICE ? 'on_device' : 'in_cloud';
      const v = verify(r.response.text(), cands, sentences);
      if (route === 'in_cloud') {
        return {
          ...v,
          confirmRejected: [],
          rejectedByConfirm: 0,
          route,
          ms: Math.round(performance.now() - t0),
          reason: 'SDK chose cloud (model not ready, cloud allowed)',
          promptText,
        };
      }
      // On-device sound-alike flags get a second on-device opinion; cloud results skip this step.
      const c = await confirmOnDevice(sentences, cands, v.errors, opts.deviceTimeoutMs);
      const confirmNote = c.asked
        ? `, ${c.asked} sound-alike flag${c.asked === 1 ? '' : 's'} double-checked on device${c.dropped.length ? ` (${c.dropped.length} dropped)` : ''}`
        : c.dropped.length
          ? `, ${c.dropped.length} sound-alike flag${c.dropped.length === 1 ? '' : 's'} dropped`
          : '';
      return {
        errors: c.errors,
        rejected: v.rejected,
        confirmRejected: c.dropped,
        rejectedByConfirm: c.dropped.length,
        route,
        ms: Math.round(performance.now() - t0),
        reason: `Gemini Nano in Chrome${confirmNote}`,
        promptText,
      };
    } catch (e) {
      const timedOut = (e as DOMException)?.name === 'TimeoutError';
      const reason = timedOut
        ? `on-device took over ${Math.round(opts.deviceTimeoutMs / 1000)} s`
        : `on-device failed: ${String((e as Error)?.message ?? e).slice(0, 60)}`;
      if (!opts.allowCloud) throw new DeviceCheckError(reason, timedOut);
      const c = await cloudCall(promptText, opts);
      return {
        ...verify(c.text, cands, sentences),
        confirmRejected: [],
        rejectedByConfirm: 0,
        route: 'in_cloud',
        ms: c.ms,
        reason: `${reason}, cloud allowed`,
        promptText,
      };
    }
  }

  if (!opts.allowCloud) throw new DeviceCheckError('no on-device AI and no consent for the cloud', false);
  const c = await cloudCall(promptText, opts);
  return {
    ...verify(c.text, cands, sentences),
    confirmRejected: [],
    rejectedByConfirm: 0,
    route: 'in_cloud',
    ms: c.ms,
    reason: 'no on-device AI: paragraph sent with consent',
    promptText,
  };
}
