// Scripted demo: types Maya's email like a person and walks through every feature with captions,
// so one screen recording shows the whole flow in about two and a half minutes.
import type { SentenceResult, Tab } from './App';
import type { VerifiedError } from './lib/check';

export interface AutoplayApi {
  setCaption: (c: string | null) => void;
  setTab: (t: Tab) => void;
  setShowNative: (v: boolean) => void;
  nudgeNative: () => void;
  focusEnd: () => void;
  clearText: () => void;
  typeChar: (ch: string) => void;
  needsConsent: () => boolean;
  engineReady: () => boolean;
  warmUp: () => Promise<void>;
  giveConsent: () => void;
  resultFor: (sentence: string) => SentenceResult | undefined;
  issues: () => { sentKey: string; err: VerifiedError }[];
  openIssue: (sentKey: string, candidateId: number) => void;
  speak: (err: VerifiedError) => void;
  accept: (sentKey: string, err: VerifiedError) => void;
  chunks: string[];
  packSentence: string;
}

// Pace multiplier so the whole tour lasts about two and a half minutes on a typical connection.
const PACE = 1.7;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms * PACE));

function click(selector: string, text?: string): boolean {
  const els = [...document.querySelectorAll<HTMLElement>(selector)];
  const el = text ? els.find((e) => e.textContent?.includes(text)) : els[0];
  if (!el) return false;
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  el.classList.add('pulse');
  setTimeout(() => el.classList.remove('pulse'), 900);
  el.click();
  return true;
}

async function until(pred: () => boolean, timeoutMs: number): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (pred()) return true;
    await wait(200);
  }
  return false;
}

const settled = (r: SentenceResult | undefined) => !!r && (r.status === 'done' || r.status === 'skipped' || r.status === 'error');

export async function runAutoplay(get: () => AutoplayApi): Promise<void> {
  const a = () => get();
  const t0 = performance.now();
  // Step marks for re-timing narration against a screen recording.
  const step = (name: string) => console.info(`[autoplay] step=${name} t=${Math.round(performance.now() - t0)}`);
  const say = async (c: string, ms: number) => {
    a().setCaption(c);
    await wait(ms);
  };
  const type = async (s: string) => {
    a().focusEnd();
    for (const ch of s) {
      a().typeChar(ch);
      await wait(ch === ' ' ? 70 : ch === '\n' ? 160 : 38 + Math.random() * 34);
    }
    a().nudgeNative();
  };
  const sentencesOf = (chunk: string) =>
    chunk
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  const waitChecked = async (chunk: string) => {
    for (const s of sentencesOf(chunk)) await until(() => settled(a().resultFor(s)), 30_000);
  };
  const acceptWord = async (word: string, caption?: string) => {
    const hit = a()
      .issues()
      .find((i) => i.err.wrong.toLowerCase() === word);
    if (!hit) return false;
    a().openIssue(hit.sentKey, hit.err.candidateId);
    if (caption) a().setCaption(caption);
    await wait(1600);
    a().speak(hit.err);
    await wait(2800);
    const again = a()
      .issues()
      .find((i) => i.err.wrong.toLowerCase() === word);
    if (again) a().accept(again.sentKey, again.err);
    await wait(900);
    return true;
  };

  const [greet, sForm, sPlain, s3, p2a, p2b, sign] = a().chunks;

  a().setTab('coach');
  a().setShowNative(true);
  a().clearText();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  await until(() => a().engineReady(), 10_000);
  const noDevice = a().needsConsent();
  step('intro');
  a().setCaption(
    noDevice
      ? 'Maya has dyslexia. Left: ordinary spellcheck. Right: RealWord. (No on-device AI here, so she allowed cloud checks.)'
      : 'Maya has dyslexia. Left: ordinary spellcheck. Right: RealWord, running Gemini Nano on her laptop.',
  );
  if (noDevice) click('.banner .btn.primary');
  await Promise.all([wait(900), a().warmUp()]);

  step('type_form_quite');
  await type(greet + sForm);
  a().setCaption('Every word here is a real word, so ordinary spellcheck shows nothing.');
  step('wait_form_quite_result');
  await waitChecked(sForm);
  step('form_quite_flagged');
  await say('RealWord catches the second "form" and "quite" a moment after she pauses.', 4200);

  step('card_quite');
  await acceptWord('quite', 'Tap the word: one suggestion, a six-word reason, and read-aloud.');
  step('card_form');
  await acceptWord('form', 'Accept saves the word pair on this device. Never the sentence.');

  step('type_plain_sentence');
  await type(sPlain);
  await waitChecked(sPlain);
  await say('No doubtful words in this sentence, so no model is asked at all.', 2800);

  step('type_phonetic');
  a().setCaption('Phonetic spellings next.');
  await type(s3);
  await waitChecked(s3);
  step('phonetic_flagged');
  await say('Phonetic spellings: the model only judges words the code marked as doubtful.', 3600);

  step('type_paragraph2');
  await type(p2a + p2b + sign);
  await waitChecked(p2a + p2b);
  step('badges');
  await say('Badges show where each check ran, on-device or cloud, and how long it took.', 3600);

  step('weekly_review_payload');
  a().setTab('coach');
  await wait(400);
  document.querySelector('.side')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  await say('Weekly review. The cloud sees accepted word pairs only. This is the exact request.', 4600);
  step('leak_guard_test');
  click('.panel .btn', 'Test the leak guard');
  await say('If part of a sentence slips into the request, the leak guard blocks it before sending.', 4200);
  click('.panel .btn', 'Remove the test leak');
  await wait(700);
  step('weekly_review_run');
  click('.panel .btn.primary', 'Run weekly review');
  a().setCaption('Gemini in the cloud finds her patterns and writes a personal pack.');
  await until(() => !!document.querySelector('.coach-result'), 40_000);
  await wait(4200);

  step('pack_tab');
  a().setTab('pack');
  await wait(500);
  await say('The pack goes into the on-device session as its system prompt.', 2800);
  const packToggle = [...document.querySelectorAll<HTMLInputElement>('.panel input[type=checkbox]')][0];
  if (packToggle && !packToggle.checked) packToggle.click();
  await wait(600);
  step('pack_compare');
  click('.panel .btn.primary', 'Compare');
  a().setCaption('Same sentence, pack off and pack on, side by side.');
  await until(() => document.querySelectorAll('.vcol .badge:not(.badge-pending)').length >= 2, 45_000);
  await wait(4500);

  step('quota_tab');
  a().setTab('quota');
  await wait(500);
  await say('Simulation: cloud-only, every pause is a request. Here is this session against a cap of 15 per minute.', 3800);
  const sim = document.querySelector<HTMLInputElement>('.panel .switch-inline input');
  step('quota_simulated');
  if (sim && !sim.checked) sim.click();
  await say('Over a simulated 10-minute session, a cloud-only checker would be rejected (429) within a minute.', 5200);

  step('outro');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  await say('RealWord: sentences checked on your device, patterns learned in the cloud from word pairs only.', 5000);
  step('end');
}
