// Probe page (/probe.html): checks Gemini Nano on this Chrome, starts the model download,
// and measures on-device quality and latency on a fixed real-word error battery.
import { getGenerativeModel, InferenceMode, InferenceSource, type Schema } from 'firebase/ai';
import { ai } from './firebase';
import { nanoAvailability, downloadNano } from './ai/nanoStatus';

const $ = (id: string) => document.getElementById(id)!;
const log = (s: string) => { $('log').textContent += s + '\n'; };

const CASES: { text: string; wrong: string; right: string }[] = [
  { text: 'I will send the form to you tomorrow morning, form the office.', wrong: 'form', right: 'from' },
  { text: 'Please let me no if the meeting time works for you.', wrong: 'no', right: 'know' },
  { text: 'The report is quite late because the data was not their yet.', wrong: 'their', right: 'there' },
  { text: 'We need to by more paper for the printer this week.', wrong: 'by', right: 'buy' },
  { text: 'I am not sure weather the client approved the budget.', wrong: 'weather', right: 'whether' },
  { text: 'Thank you for you help with the handover notes.', wrong: 'you', right: 'your' },
  { text: 'The train stashun is closed for repairs on Monday.', wrong: 'stashun', right: 'station' },
  { text: 'I will definatly finish the summary before lunch.', wrong: 'definatly', right: 'definitely' },
  { text: 'Can you check the reciet from the hotel booking?', wrong: 'reciet', right: 'receipt' },
  { text: 'The new prosess saves us about two hours a day.', wrong: 'prosess', right: 'process' },
];

const SYSTEM =
  'You find spelling mistakes in one English sentence written by an adult with dyslexia. ' +
  'Include real-word errors: a correctly spelled word that is the wrong word in context (form/from, no/know, their/there). ' +
  'Return only words that appear exactly in the sentence. If there is no mistake, return an empty list.';

const responseSchema = {
  type: 'object',
  properties: {
    errors: {
      type: 'array',
      items: {
        type: 'object',
        properties: { wrong: { type: 'string' }, suggestion: { type: 'string' } },
        required: ['wrong', 'suggestion'],
      },
    },
  },
  required: ['errors'],
};

function model(mode: InferenceMode) {
  return getGenerativeModel(ai, {
    mode,
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        initialPrompts: [{ role: 'system', content: [{ type: 'text', value: SYSTEM }] }],
      },
      promptOptions: { responseConstraint: responseSchema },
    },
    inCloudParams: {
      model: 'gemini-3.5-flash-lite',
      systemInstruction: SYSTEM,
      generationConfig: { responseMimeType: 'application/json', responseSchema: responseSchema as unknown as Schema },
    },
  });
}

let busy = false;
const runButtons = () => ['download', 'runDevice', 'runCloud'].map((id) => $(id) as HTMLButtonElement);

async function runBattery(mode: InferenceMode) {
  if (busy) return;
  busy = true;
  runButtons().forEach((b) => { b.disabled = true; });
  try { await runBatteryInner(mode); } finally {
    busy = false;
    runButtons().forEach((b) => { b.disabled = false; });
  }
}

async function runBatteryInner(mode: InferenceMode) {
  const m = model(mode);
  let correct = 0;
  const lat: number[] = [];
  const rows: unknown[] = [];
  for (const c of CASES) {
    const t0 = performance.now();
    try {
      const r = await m.generateContent(`Sentence: "${c.text}"`);
      const ms = Math.round(performance.now() - t0);
      lat.push(ms);
      const raw = r.response.text();
      let errs: { wrong: string; suggestion: string }[] = [];
      try { errs = JSON.parse(raw).errors ?? []; } catch { /* keep empty */ }
      const hit = errs.some((e) => e.wrong.toLowerCase() === c.wrong && e.suggestion.toLowerCase() === c.right);
      if (hit) correct++;
      const src = r.response.inferenceSource === InferenceSource.ON_DEVICE ? 'on_device' : 'in_cloud';
      rows.push({ wrong: c.wrong, hit, ms, src, got: errs });
      log(`${hit ? 'OK  ' : 'MISS'} ${c.wrong}->${c.right}  ${ms}ms  [${src}]  got=${JSON.stringify(errs)}`);
    } catch (e) {
      rows.push({ wrong: c.wrong, error: String(e).slice(0, 200) });
      log(`ERR  ${c.wrong}: ${String(e).slice(0, 200)}`);
    }
  }
  lat.sort((a, b) => a - b);
  const median = lat.length ? lat[Math.floor(lat.length / 2)] : -1;
  const summary = { mode, correct, total: CASES.length, medianMs: median, ua: navigator.userAgent };
  log('SUMMARY ' + JSON.stringify(summary));
  ($('result') as HTMLTextAreaElement).value = JSON.stringify({ summary, rows });
}

async function refresh() {
  $('status').textContent = 'Checking...';
  $('status').textContent = await nanoAvailability(10000);
}

$('check').addEventListener('click', refresh);
$('download').addEventListener('click', async () => {
  log('Starting Gemini Nano download (keep this tab open)...');
  try {
    await downloadNano((f) => { $('progress').textContent = `${Math.round(f * 100)}%`; });
    log('Download finished.');
  } catch (e) { log('Download error: ' + e); }
  refresh();
});
$('runDevice').addEventListener('click', () => runBattery(InferenceMode.ONLY_ON_DEVICE));
$('runCloud').addEventListener('click', () => runBattery(InferenceMode.ONLY_IN_CLOUD));
refresh();
