import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import './App.css';
import { appCheckProviderLabel, appConfig, loadRemoteConfig, type AppConfig } from './firebase';
import { nanoAvailability, type NanoAvailability } from './ai/nanoStatus';
import { checkUnit, DeviceCheckError, deviceModelForDownload } from './ai/checker';
import { prefilter, type Candidate, type VerifiedError } from './lib/check';
import { splitSentences, matchCase, wordCount } from './lib/text';
import { loadWordlist } from './lib/wordlist';
import { confusableInfo, CONFUSABLE_COUNT } from './lib/confusables';
import { TokenBucket } from './lib/rate';
import type { CheckEvent } from './lib/counterfactual';
import * as store from './lib/store';
import { Editor, type Mark } from './components/Editor';
import { RouteBadge, type BadgeRoute } from './components/Badge';
import { CoachPanel, PackPanel, QuotaPanel, LogPanel } from './components/Panels';
import { DEMO_CHUNKS, DEMO_DICTIONARY, DEMO_DRAFT, DEMO_SUBJECT, DEMO_TO, PACK_SENTENCE, demoPairs, isDemo } from './demo';
import { runAutoplay, type AutoplayApi } from './autoplay';

export type ResultStatus = 'queued' | 'pending' | 'done' | 'skipped' | 'error' | 'needs-consent' | 'device-failed';

export interface SentenceResult {
  status: ResultStatus;
  candidates: Candidate[];
  errors: VerifiedError[];
  dismissed: number[];
  route?: 'on_device' | 'in_cloud' | 'code';
  ms?: number;
  reason?: string;
  promptText?: string;
  rejected?: number;
  at: number;
  unitSize?: number;
}

export interface LogEntry {
  id: number;
  at: number;
  sentences: string[];
  route: 'on_device' | 'in_cloud' | 'code' | 'error';
  ms?: number;
  reason: string;
  candidates: number;
  found: number;
  rejected: number;
  promptText?: string;
}

export type Tab = 'coach' | 'pack' | 'quota' | 'log';

const DEVICE_TIMEOUT_MS = 8000;
const FIRST_DEVICE_TIMEOUT_MS = 30000; // the first on-device call also loads the model

function initialText(): string {
  return isDemo ? DEMO_DRAFT : '';
}

if (isDemo) {
  // Seed Maya's history once per load so the demo is repeatable.
  store.setPairs(demoPairs());
  store.setDictionary(DEMO_DICTIONARY);
  store.setPack(null);
  store.setPackOn(false);
}

export default function App() {
  const [config, setConfig] = useState<AppConfig>(appConfig());
  const [text, setText] = useState(initialText);
  const textRef = useRef(text);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const results = useRef(new Map<string, SentenceResult>());
  const [nano, setNano] = useState<NanoAvailability | 'checking'>('checking');
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [consent, setConsent] = useState(false);
  const consentRef = useRef(false);
  const [pairs, setPairs] = useState(store.getPairs);
  const [dictionary, setDictionary] = useState(store.getDictionary);
  const dictRef = useRef(dictionary);
  const [pack, setPackState] = useState(store.getPack);
  const [packOn, setPackOnState] = useState(store.getPackOn);
  const packRef = useRef<string[] | null>(packOn && pack ? pack.rules : null);
  const [events, setEvents] = useState<CheckEvent[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [sentToCloud, setSentToCloud] = useState(0);
  const [gateWait, setGateWait] = useState(0);
  const [retryWait, setRetryWait] = useState(0);
  const [active, setActive] = useState<{ sentKey: string; candidateId: number } | null>(null);
  const [tab, setTab] = useState<Tab>('coach');
  const [showNative, setShowNative] = useState(true);
  const [a11y, setA11yState] = useState(store.getA11y);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const [autoplaying, setAutoplaying] = useState(false);
  const [wordsLoaded, setWordsLoaded] = useState(0);
  const [to, setTo] = useState(isDemo ? DEMO_TO : '');
  const [subject, setSubject] = useState(isDemo ? DEMO_SUBJECT : '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nativeRef = useRef<HTMLTextAreaElement>(null);
  const bucket = useRef(new TokenBucket(appConfig().fallbackRpm));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const debounce = useRef<number | undefined>(undefined);
  const logId = useRef(0);
  const deviceWarm = useRef(false);
  const nanoUsable = nano === 'available';
  const nanoUsableRef = useRef(false);
  nanoUsableRef.current = nanoUsable;

  // ---------- startup ----------
  useEffect(() => {
    loadRemoteConfig().then((c) => {
      setConfig(c);
      bucket.current.setRpm(c.fallbackRpm);
    });
    loadWordlist().then((n) => {
      setWordsLoaded(n);
    });
    nanoAvailability(isDemo ? 3000 : 8000).then((a) => setNano(a));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.large = String(a11y.largeText);
    document.documentElement.dataset.reading = String(a11y.readingFont);
    document.documentElement.dataset.contrast = String(a11y.highContrast);
    store.setA11y(a11y);
  }, [a11y]);

  // ---------- check pipeline ----------
  const cloudGate = useCallback(async () => {
    for (;;) {
      const w = bucket.current.waitMs();
      if (w === 0 && bucket.current.take()) {
        setGateWait(0);
        return;
      }
      setGateWait(w);
      await new Promise((r) => setTimeout(r, Math.min(Math.max(w, 100), 500)));
    }
  }, []);

  const addLog = useCallback((entry: Omit<LogEntry, 'id'>) => {
    setLog((l) => [{ ...entry, id: ++logId.current }, ...l].slice(0, 80));
  }, []);

  const processUnit = useCallback(
    async (sentences: string[], cands: Candidate[], triggeredAt: number, forceCloud = false) => {
      for (const s of sentences) {
        const r = results.current.get(s);
        if (r) r.status = 'pending';
      }
      bump();
      try {
        const out = await checkUnit(sentences, cands, {
          nanoUsable: forceCloud ? false : nanoUsableRef.current,
          allowCloud: forceCloud || consentRef.current,
          packRules: packRef.current,
          deviceTimeoutMs: deviceWarm.current ? DEVICE_TIMEOUT_MS : FIRST_DEVICE_TIMEOUT_MS,
          cloudGate,
          onRetryWait: (ms) => setRetryWait(ms),
        });
        if (out.route === 'on_device') deviceWarm.current = true;
        if (out.route === 'in_cloud' && nanoUsableRef.current && out.reason.startsWith('SDK')) bucket.current.take();
        sentences.forEach((s, i) => {
          const prev = results.current.get(s);
          results.current.set(s, {
            status: 'done',
            candidates: cands.filter((c) => c.sentence === i),
            errors: out.errors.filter((e) => e.sentence === i),
            dismissed: prev?.dismissed ?? [],
            route: out.route,
            ms: out.ms,
            reason: out.reason,
            promptText: out.promptText,
            rejected: out.rejected.length,
            at: Date.now(),
            unitSize: sentences.length,
          });
        });
        setEvents((ev) => [...ev, ...sentences.map(() => ({ at: triggeredAt, route: out.route }))]);
        if (out.route === 'in_cloud') setSentToCloud((n) => n + sentences.length);
        addLog({
          at: Date.now(),
          sentences,
          route: out.route,
          ms: out.ms,
          reason: out.reason,
          candidates: cands.length,
          found: out.errors.length,
          rejected: out.rejected.length,
          promptText: out.promptText,
        });
        if (out.rejected.length) console.info('[RealWord] verification rejected', out.rejected);
        if (out.confirmRejected.length) console.info('[RealWord] on-device confirm dropped', out.confirmRejected);
      } catch (e) {
        const msg = String((e as Error)?.message ?? e).slice(0, 140);
        const deviceFailed = e instanceof DeviceCheckError;
        console.warn(deviceFailed ? '[RealWord] on-device check failed' : '[RealWord] check failed', msg);
        sentences.forEach((s, i) => {
          results.current.set(s, {
            status: deviceFailed ? 'device-failed' : 'error',
            candidates: cands.filter((c) => c.sentence === i),
            errors: [],
            dismissed: [],
            reason: msg,
            at: Date.now(),
          });
        });
        addLog({
          at: Date.now(),
          sentences,
          route: 'error',
          reason: deviceFailed ? `Couldn't check on device (${msg}); nothing sent` : msg,
          candidates: cands.length,
          found: 0,
          rejected: 0,
        });
      } finally {
        setGateWait(0);
        bump();
      }
    },
    [addLog, cloudGate],
  );

  const enqueue = useCallback(
    (sentences: string[], cands: Candidate[], forceCloud = false) => {
      const at = Date.now();
      queue.current = queue.current.then(() => processUnit(sentences, cands, at, forceCloud)).catch(() => undefined);
    },
    [processUnit],
  );

  const runChecks = useCallback(() => {
    const sents = splitSentences(textRef.current);
    const dict = new Set(dictRef.current);
    const map = results.current;
    const cloudBatch = new Map<number, string[]>();
    let changed = false;
    for (const s of sents) {
      const existing = map.get(s.text);
      if (existing && existing.status !== 'needs-consent') continue;
      if (wordCount(s.text) < 2 && !s.complete) continue;
      const cands = prefilter([s.text], dict);
      if (cands.length === 0) {
        if (!existing) {
          map.set(s.text, { status: 'skipped', candidates: [], errors: [], dismissed: [], route: 'code', at: Date.now() });
          setEvents((ev) => [...ev, { at: Date.now(), route: 'code' }]);
          addLog({
            at: Date.now(),
            sentences: [s.text],
            route: 'code',
            reason: 'no doubtful words: no AI call',
            candidates: 0,
            found: 0,
            rejected: 0,
          });
          changed = true;
        }
        continue;
      }
      if (nanoUsableRef.current) {
        map.set(s.text, { status: 'queued', candidates: cands, errors: [], dismissed: [], at: Date.now() });
        enqueue([s.text], cands);
        changed = true;
      } else if (consentRef.current) {
        map.set(s.text, { status: 'queued', candidates: cands, errors: [], dismissed: [], at: Date.now() });
        const list = cloudBatch.get(s.paragraph) ?? [];
        list.push(s.text);
        cloudBatch.set(s.paragraph, list);
        changed = true;
      } else if (!existing) {
        map.set(s.text, { status: 'needs-consent', candidates: cands, errors: [], dismissed: [], at: Date.now() });
        changed = true;
      }
    }
    // No on-device AI: one cloud request per paragraph, only for its unchecked sentences.
    for (const list of cloudBatch.values()) enqueue(list, prefilter(list, dict));
    if (changed) bump();
  }, [addLog, enqueue]);

  const runChecksRef = useRef(runChecks);
  runChecksRef.current = runChecks;

  // Re-run when the engine state changes (Nano detected, consent given, wordlist loaded).
  useEffect(() => {
    if (nano === 'checking' || !wordsLoaded) return;
    for (const [k, r] of results.current) if (r.status === 'needs-consent') results.current.delete(k);
    runChecksRef.current();
  }, [nano, consent, wordsLoaded]);

  const handleText = useCallback((next: string, typed: string) => {
    textRef.current = next;
    setText(next);
    window.clearTimeout(debounce.current);
    const endOfSentence = /[.!?\n]/.test(typed) || /[.!?\n]\s*$/.test(next);
    debounce.current = window.setTimeout(() => runChecksRef.current(), endOfSentence ? 120 : 600);
  }, []);

  // ---------- marks ----------
  const sentences = useMemo(() => splitSentences(text), [text]);
  const marks: Mark[] = [];
  const issues: { mid: string; sentKey: string; err: VerifiedError; result: SentenceResult }[] = [];
  for (const s of sentences) {
    const r = results.current.get(s.text);
    if (!r) continue;
    if (r.status === 'done') {
      for (const e of r.errors) {
        if (r.dismissed.includes(e.candidateId)) continue;
        const mid = `m${s.start}-${e.candidateId}`;
        marks.push({ mid, start: s.start + e.start, end: s.start + e.end, kind: 'error', sentKey: s.text, err: e });
        issues.push({ mid, sentKey: s.text, err: e, result: r });
      }
    } else if (r.status === 'pending' || r.status === 'queued') {
      // Pre-filter candidates are not shown: only a soft shimmer on the sentence being checked.
      marks.push({ mid: `k${s.start}`, start: s.start, end: s.end, kind: 'checking', sentKey: s.text });
    }
  }
  const pendingSince = sentences.reduce<number | null>((acc, s) => {
    const r = results.current.get(s.text);
    if (r && (r.status === 'pending' || r.status === 'queued')) return acc === null ? r.at : Math.min(acc, r.at);
    return acc;
  }, null);
  const failed = sentences.filter((s) => results.current.get(s.text)?.status === 'device-failed').map((s) => s.text);
  const pendingCount = sentences.filter((s) => {
    const st = results.current.get(s.text)?.status;
    return st === 'pending' || st === 'queued';
  }).length;
  const activeIssue = active ? issues.find((i) => i.sentKey === active.sentKey && i.err.candidateId === active.candidateId) : undefined;

  const onCaret = (pos: number) => {
    const hit = marks.find((m) => m.kind === 'error' && pos >= m.start && pos <= m.end);
    setActive(hit && hit.err ? { sentKey: hit.sentKey, candidateId: hit.err.candidateId } : null);
  };

  const [, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (pendingSince === null) return;
    const t = window.setInterval(tick, 500);
    return () => window.clearInterval(t);
  }, [pendingSince]);
  const pendingMs = pendingSince === null ? 0 : Date.now() - pendingSince;

  // ---------- actions ----------
  const speak = (err: VerifiedError) => {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(`${err.suggestion}. ${err.why.replace('=', 'means')}.`);
    u.rate = 0.85;
    u.lang = 'en-GB';
    speechSynthesis.speak(u);
  };

  const accept = (sentKey: string, err: VerifiedError) => {
    const doc = textRef.current;
    const s = splitSentences(doc).find((x) => x.text === sentKey);
    if (!s) return;
    const abs = s.start + err.start;
    if (doc.slice(abs, abs + err.wrong.length) !== err.wrong) return;
    const replacement = matchCase(err.wrong, err.suggestion);
    const next = doc.slice(0, abs) + replacement + doc.slice(abs + err.wrong.length);
    const delta = replacement.length - err.wrong.length;
    const old = results.current.get(sentKey);
    const newKey = sentKey.slice(0, err.start) + replacement + sentKey.slice(err.end);
    if (old) {
      const shift = <T extends { start: number; end: number }>(x: T): T =>
        x.start > err.start ? { ...x, start: x.start + delta, end: x.end + delta } : x;
      results.current.set(newKey, {
        ...old,
        errors: old.errors.filter((e) => e.candidateId !== err.candidateId).map(shift),
        candidates: old.candidates.filter((c) => c.id !== err.candidateId).map(shift),
      });
    }
    setPairs(store.recordPair(err.wrong, err.suggestion));
    setActive(null);
    textRef.current = next;
    setText(next);
  };

  const ignore = (sentKey: string, err: VerifiedError) => {
    const r = results.current.get(sentKey);
    if (r) r.dismissed = [...r.dismissed, err.candidateId];
    const cand = r?.candidates.find((c) => c.id === err.candidateId);
    if (cand?.kind === 'unknown') {
      const d = store.addToDictionary(err.wrong);
      dictRef.current = d;
      setDictionary(d);
    }
    setActive(null);
    bump();
  };

  const giveConsent = () => {
    consentRef.current = true;
    setConsent(true);
  };

  /** One-click cloud check for a sentence the device could not check (counts in the cloud counter). */
  const checkInCloud = (sentKey: string) => {
    const cands = prefilter([sentKey], new Set(dictRef.current));
    results.current.set(sentKey, { status: 'queued', candidates: cands, errors: [], dismissed: [], at: Date.now() });
    bump();
    enqueue([sentKey], cands, true);
  };

  const enableDevice = async () => {
    setDownloadPct(0);
    try {
      await deviceModelForDownload(packRef.current).initializeDeviceModel((p) => setDownloadPct(Math.round(p * 100)));
      const a = await nanoAvailability(8000);
      setNano(a);
    } catch (e) {
      console.warn('[RealWord] on-device download failed', e);
      setNano(await nanoAvailability(8000)); // keep the real state so the button can be retried
    } finally {
      setDownloadPct(null);
    }
  };

  const setPackOn = (on: boolean) => {
    setPackOnState(on);
    store.setPackOn(on);
    packRef.current = on && pack ? pack.rules : null;
  };

  const savePack = (rules: string[], tokens: number) => {
    const p = { rules, approxTokens: tokens, createdAt: Date.now() };
    store.setPack(p);
    setPackState(p);
    if (packOn) packRef.current = rules;
  };

  const recheckAll = () => {
    results.current.clear();
    setActive(null);
    bump();
    runChecksRef.current();
  };

  const retryErrors = () => {
    for (const [k, r] of results.current) if (r.status === 'error') results.current.delete(k);
    runChecksRef.current();
  };

  const resetDemo = () => {
    store.resetAll();
    location.reload();
  };

  // Chrome only paints its spellcheck underlines after the field has had focus once.
  const nudgeNative = useCallback(() => {
    const el = nativeRef.current;
    if (!el) return;
    const prev = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
    window.setTimeout(() => {
      if (prev && prev !== document.body) prev.focus({ preventScroll: true });
      else el.blur();
    }, 60);
  }, []);

  useEffect(() => {
    if (isDemo) window.setTimeout(nudgeNative, 800);
  }, [nudgeNative]);

  // ---------- autoplay ----------
  const api = useRef<AutoplayApi | null>(null);
  api.current = {
    setCaption,
    setTab,
    setShowNative,
    nudgeNative,
    focusEnd: () => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    },
    clearText: () => {
      results.current.clear();
      setLog([]);
      setEvents([]);
      setActive(null);
      textRef.current = '';
      setText('');
    },
    typeChar: (ch: string) => handleText(textRef.current + ch, ch),
    needsConsent: () => !nanoUsableRef.current && !consentRef.current,
    engineReady: () => nano !== 'checking',
    warmUp: async () => {
      // One off-screen on-device check with the same options, so the first visible check is not the first call.
      if (!nanoUsableRef.current) return;
      const w = ['Please send the notes to the office.'];
      try {
        const out = await checkUnit(w, prefilter(w, new Set(dictRef.current)), {
          nanoUsable: true,
          allowCloud: false,
          packRules: packRef.current,
          deviceTimeoutMs: FIRST_DEVICE_TIMEOUT_MS,
          cloudGate,
        });
        if (out.route === 'on_device') deviceWarm.current = true;
      } catch (e) {
        console.warn('[RealWord] warm-up failed', String((e as Error)?.message ?? e));
      }
    },
    giveConsent,
    resultFor: (sentence: string) => results.current.get(sentence),
    issues: () => issues.map((i) => ({ sentKey: i.sentKey, err: i.err })),
    openIssue: (sentKey, candidateId) => setActive({ sentKey, candidateId }),
    speak,
    accept,
    chunks: DEMO_CHUNKS,
    packSentence: PACK_SENTENCE,
  };

  const startAutoplay = async () => {
    if (autoplaying || !api.current) return;
    setAutoplaying(true);
    try {
      await runAutoplay(() => api.current!);
    } finally {
      setAutoplaying(false);
      setCaption(null);
    }
  };

  // Expose read-only stats for automated smoke checks.
  (window as unknown as { __realword: unknown }).__realword = {
    nano,
    consent,
    sentToCloud,
    events: events.length,
    results: [...results.current.entries()].map(([k, r]) => ({ sentence: k, status: r.status, route: r.route, ms: r.ms, errors: r.errors })),
    log,
    config,
    wordsLoaded,
  };

  const recent = log.slice(0, 4);
  const engineLabel =
    nano === 'checking'
      ? 'Looking for on-device AI...'
      : nanoUsable
        ? 'Gemini Nano on this device'
        : consent
          ? `Cloud: ${config.cloudModel}, ${config.fallbackRpm} checks/min`
          : 'On-device AI not found';

  const card = activeIssue ? (
    <SuggestionCard
      sentKey={activeIssue.sentKey}
      err={activeIssue.err}
      result={activeIssue.result}
      onSpeak={() => speak(activeIssue.err)}
      onAccept={() => accept(activeIssue.sentKey, activeIssue.err)}
      onIgnore={() => ignore(activeIssue.sentKey, activeIssue.err)}
      onClose={() => setActive(null)}
    />
  ) : null;

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            R<span className="logo-w">w</span>
          </span>
          <div>
            <h1>
              Real<span className="squig">Word</span>
            </h1>
            <p className="tagline">Spellcheck sees real words. RealWord sees the word you meant.</p>
          </div>
        </div>
        <div className="top-right">
          <div className={`privacy ${sentToCloud === 0 ? 'zero' : 'some'}`} title="Counts every sentence that has left this device in a model request.">
            <span className="privacy-num">{sentToCloud}</span>
            <span>Sentences sent to cloud</span>
          </div>
          <button className="btn ghost" onClick={() => setA11yOpen((o) => !o)} aria-expanded={a11yOpen}>
            <span aria-hidden="true">Aa</span> Reading options
          </button>
          {isDemo ? (
            <button className="btn primary" onClick={startAutoplay} disabled={autoplaying}>
              {autoplaying ? 'Playing...' : 'Autoplay demo'}
            </button>
          ) : (
            <a className="btn primary" href="?demo=1">
              Try Maya's demo
            </a>
          )}
        </div>
        {a11yOpen ? (
          <div className="a11y-pop" role="dialog" aria-label="Reading options">
            <Toggle label="Larger text" checked={a11y.largeText} onChange={(v) => setA11yState({ ...a11y, largeText: v })} />
            <Toggle
              label="Reading-friendly font (Lexend, wider spacing)"
              checked={a11y.readingFont}
              onChange={(v) => setA11yState({ ...a11y, readingFont: v })}
            />
            <Toggle label="High contrast" checked={a11y.highContrast} onChange={(v) => setA11yState({ ...a11y, highContrast: v })} />
          </div>
        ) : null}
      </header>

      <section className="how" aria-label="How RealWord works">
        <div className="how-step">
          <b>1</b>
          {nanoUsable || nano === 'checking' ? (
            <span>
              Write. Each sentence is checked when you pause, <em className="t-device">on your device</em>.
            </span>
          ) : (
            <span>
              Write. Each sentence is checked when you pause, <em className="t-cloud">in the cloud with your OK</em> (no on-device AI
              here).
            </span>
          )}
        </div>
        <div className="how-step">
          <b>2</b>
          <span>Tap an underlined word to hear it, see why, and fix it.</span>
        </div>
        <div className="how-step">
          <b>3</b>
          <span>
            Weekly review learns your patterns in the <em className="t-cloud">cloud</em> from word pairs only.
          </span>
        </div>
      </section>

      {nano === 'checking' ? (
        <div className="banner checking" role="status" aria-label="On-device AI status">
          <div>
            <strong>
              <span className="spinner" aria-hidden="true" /> Checking for on-device AI...
            </strong>
            <div className="banner-sub">RealWord looks for Gemini Nano in this Chrome before anything is checked.</div>
          </div>
        </div>
      ) : nanoUsable ? (
        <div className="banner device" role="region" aria-label="On-device AI status">
          <div>
            <strong>On-device AI is ready: Gemini Nano in this Chrome.</strong> Sentences are checked here and stay on this device.
            <div className="banner-sub">
              {consent
                ? 'You allowed the cloud as a fallback if an on-device check fails.'
                : 'If an on-device check fails, nothing is sent: you choose whether to check that sentence in the cloud.'}
            </div>
          </div>
        </div>
      ) : null}

      {!nanoUsable && nano !== 'checking' && !consent ? (
        <div className="banner" role="region" aria-label="On-device AI status">
          <div>
            <strong>On-device AI isn't available in this browser.</strong> Checks will use Gemini in the cloud, one paragraph at a time.
            <div className="banner-sub">
              Nothing is sent until you agree. Words that need no AI are still checked here, in code.
            </div>
          </div>
          <div className="banner-actions">
            {(nano === 'downloadable' || nano === 'downloading') && (
              <button className="btn" onClick={enableDevice} disabled={downloadPct !== null}>
                {downloadPct !== null ? `Downloading ${downloadPct}%` : 'Enable on-device AI (one-time download)'}
              </button>
            )}
            <button className="btn primary" onClick={giveConsent}>
              Agree: check paragraphs in the cloud
            </button>
          </div>
        </div>
      ) : null}

      <main className="main">
        <section className="writing">
          <div className="engine-row">
            <span className={`engine ${nanoUsable ? 'device' : consent ? 'cloud' : 'none'}`}>
              <span className="badge-dot" aria-hidden="true" />
              {engineLabel}
            </span>
            {pendingCount > 0 && gateWait === 0 && retryWait === 0 ? (
              <span className="wait checking-label" role="status">
                <span className="spinner" aria-hidden="true" />
                Checking {pendingCount} sentence{pendingCount > 1 ? 's' : ''}
                {pendingMs > 3000 ? ` - ${nanoUsable ? 'on-device' : 'the cloud'} is slow right now (${Math.round(pendingMs / 1000)} s)` : '...'}
              </span>
            ) : null}
            {gateWait > 0 ? <span className="wait">Rate limit: next cloud check in {Math.ceil(gateWait / 1000)} s</span> : null}
            {retryWait > 0 ? <span className="wait warn">Cloud busy (429). Retrying in {Math.ceil(retryWait / 1000)} s</span> : null}
            <label className="switch-inline">
              <input type="checkbox" checked={showNative} onChange={(e) => setShowNative(e.target.checked)} />
              Compare with ordinary spellcheck
            </label>
          </div>

          <div className={`compare ${showNative ? 'two' : 'one'}`}>
            {showNative ? (
              <div className="sheet native">
                <div className="sheet-head">
                  <span className="sheet-title">Ordinary spellcheck</span>
                  <span className="sheet-note">Chrome's built-in checker, spellcheck=true</span>
                </div>
                <textarea
                  ref={nativeRef}
                  className="native-input"
                  spellCheck
                  value={text}
                  aria-label="Ordinary spellcheck comparison"
                  onChange={(e) => handleText(e.target.value, (e.nativeEvent as InputEvent).data ?? '')}
                />
              </div>
            ) : null}
            <div className="sheet rw">
              <div className="sheet-head">
                <span className="sheet-title">
                  Real<span className="squig">Word</span>
                </span>
                <span className="sheet-note">
                  {issues.length
                    ? `${issues.length} word${issues.length > 1 ? 's' : ''} to look at`
                    : [...results.current.values()].some((r) => r.status === 'needs-consent')
                      ? 'Waiting for your OK to check'
                      : 'Nothing to fix yet'}
                </span>
              </div>
              <div className="email-head">
                <label>
                  <span>To</span>
                  <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Recipient" />
                </label>
                <label>
                  <span>Subject</span>
                  <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
                </label>
              </div>
              <Editor
                text={text}
                marks={marks}
                activeMid={activeIssue?.mid ?? null}
                placeholder="Start your email here. Try: I will send the form form the ward when it is quite."
                onText={handleText}
                onCaret={onCaret}
                textareaRef={textareaRef}
                card={card}
              />
              {failed.length ? (
                <div className="failed" role="status">
                  {failed.map((f) => (
                    <div className="failed-row" key={f}>
                      <span>
                        <b>Couldn't check on device:</b> "{f.length > 60 ? `${f.slice(0, 60)}...` : f}" Nothing was sent.
                      </span>
                      <button className="btn small" onClick={() => checkInCloud(f)}>
                        Check in cloud
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              {issues.length ? (
                <div className="issues" aria-label="Words to look at">
                  {issues.map((i) => (
                    <button
                      key={i.mid}
                      className={`issue ${activeIssue?.mid === i.mid ? 'on' : ''}`}
                      onClick={() => setActive({ sentKey: i.sentKey, candidateId: i.err.candidateId })}
                    >
                      <s>{i.err.wrong}</s>
                      <span aria-hidden="true">{'>'}</span>
                      <b>{matchCase(i.err.wrong, i.err.suggestion)}</b>
                      {i.result.route ? <RouteBadge route={i.result.route} ms={i.result.ms} /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="recent">
            <div className="recent-head">
              <h2>Recent checks</h2>
              <span className="muted">
                Code pre-filter ({CONFUSABLE_COUNT} confusable words, {wordsLoaded ? `${Math.round(wordsLoaded / 1000)}k-word list` : 'wordlist loading'}),
                then a model judges only marked words, then code verifies the answer.
              </span>
            </div>
            {recent.length === 0 ? <p className="muted">Checks appear here as you write.</p> : null}
            <ul>
              {recent.map((l) => (
                <li key={l.id}>
                  <RouteBadge route={l.route as BadgeRoute} ms={l.ms} title={l.reason} />
                  <span className="recent-text">{l.sentences.join(' ')}</span>
                  <span className="recent-meta">
                    {l.route === 'code' ? 'no AI needed' : `${l.found} found${l.rejected ? `, ${l.rejected} rejected by code` : ''} - ${l.reason}`}
                  </span>
                </li>
              ))}
            </ul>
            {log.some((l) => l.route === 'error') ? (
              <button className="btn small" onClick={retryErrors}>
                Retry failed checks
              </button>
            ) : null}
          </div>
        </section>

        <aside className="side">
          <nav className="tabs" role="tablist">
            {(
              [
                ['coach', 'Weekly review'],
                ['pack', 'Personal pack'],
                ['quota', 'Cloud-only?'],
                ['log', 'Log'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="tab-body">
            {tab === 'coach' ? (
              <CoachPanel
                pairs={pairs}
                config={config}
                cloudGate={cloudGate}
                onSavePack={savePack}
                pack={pack}
                packOn={packOn}
                setPackOn={setPackOn}
              />
            ) : null}
            {tab === 'pack' ? (
              <PackPanel
                pack={pack}
                packOn={packOn}
                setPackOn={setPackOn}
                nanoUsable={nanoUsable}
                consent={consent}
                cloudGate={cloudGate}
                dictionary={dictionary}
                defaultSentence={PACK_SENTENCE}
                onCloudSentences={(n) => setSentToCloud((x) => x + n)}
                onRecheck={recheckAll}
                deviceTimeoutMs={() => (deviceWarm.current ? DEVICE_TIMEOUT_MS : FIRST_DEVICE_TIMEOUT_MS)}
                goCoach={() => setTab('coach')}
              />
            ) : null}
            {tab === 'quota' ? <QuotaPanel events={events} /> : null}
            {tab === 'log' ? <LogPanel log={log} /> : null}
          </div>
        </aside>
      </main>

      <footer className="foot">
        <span>
          Hybrid inference with Firebase AI Logic. App Check: {appCheckProviderLabel}. Remote Config: {config.source}. Cloud model: {config.cloudModel}.
        </span>
        <span>
          Your accepted word pairs ({pairs.length}) stay in this browser. Sentences are never stored.{' '}
          <button className="linkish" onClick={resetDemo}>
            Clear my data
          </button>
        </span>
      </footer>

      {caption ? (
        <div className="caption" role="status" aria-live="polite">
          {caption}
        </div>
      ) : null}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

function SuggestionCard({
  err,
  result,
  onSpeak,
  onAccept,
  onIgnore,
  onClose,
}: {
  sentKey: string;
  err: VerifiedError;
  result: SentenceResult;
  onSpeak: () => void;
  onAccept: () => void;
  onIgnore: () => void;
  onClose: () => void;
}) {
  const info = confusableInfo(err.wrong);
  const sugg = matchCase(err.wrong, err.suggestion);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="scard" role="dialog" aria-label={`Suggestion for ${err.wrong}`}>
      <div className="scard-top">
        <span className="scard-wrong">{err.wrong}</span>
        <span className="scard-arrow" aria-hidden="true">
          to
        </span>
        <span className="scard-right">{sugg}</span>
        <button className="icon" onClick={onSpeak} aria-label={`Read ${sugg} aloud`} title="Read aloud">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
            <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <p className="scard-why">{err.why}</p>
      {info ? (
        <p className="scard-meaning">
          <b>{err.wrong.toLowerCase()}</b> = {info.meaning}
        </p>
      ) : null}
      <div className="scard-actions">
        <button className="btn primary" onClick={onAccept}>
          Accept
        </button>
        <button className="btn" onClick={onIgnore}>
          Ignore
        </button>
        {result.route ? <RouteBadge route={result.route} ms={result.ms} title={result.reason} /> : null}
      </div>
    </div>
  );
}
