import { useMemo, useState } from 'react';
import type { AppConfig } from '../firebase';
import { buildPayload, COACH_INSTRUCTIONS, fitPack, leakGuard, runCoach, type CoachPayload, type CoachResult } from '../ai/coach';
import { checkUnit, systemPrompt, type CheckOutcome } from '../ai/checker';
import { prefilter } from '../lib/check';
import { fmtDuration, simulate, type CheckEvent } from '../lib/counterfactual';
import { matchCase } from '../lib/text';
import type { PersonalPack, WordPair } from '../lib/store';
import { RouteBadge, type BadgeRoute } from './Badge';
import { isDemo, simulatedSession } from '../demo';
import type { LogEntry } from '../App';

// ---------------- Weekly review (Pattern Coach) ----------------

export function CoachPanel({
  pairs,
  config,
  cloudGate,
  onSavePack,
  pack,
  packOn,
  setPackOn,
}: {
  pairs: WordPair[];
  config: AppConfig;
  cloudGate: () => Promise<void>;
  onSavePack: (rules: string[], tokens: number) => void;
  pack: PersonalPack | null;
  packOn: boolean;
  setPackOn: (on: boolean) => void;
}) {
  const [leakTest, setLeakTest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CoachResult | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showInstr, setShowInstr] = useState(false);

  const payload: CoachPayload = useMemo(() => {
    const p = buildPayload(pairs);
    if (leakTest) {
      // Simulates a bug that lets a piece of a sentence into the request.
      p.pairs = [{ wrong: 'send the form form the ward', right: 'from', count: 1 }, ...p.pairs];
    }
    return p;
  }, [pairs, leakTest]);
  const verdict = leakGuard(payload);

  const run = async () => {
    setError(null);
    if (!verdict.ok) {
      setError('Blocked by the leak guard. Nothing was sent.');
      return;
    }
    setBusy(true);
    try {
      await cloudGate();
      const out = await runCoach(payload);
      setResult(out.result);
      setMs(out.ms);
      const fitted = fitPack(out.result.packRules, config.packMaxTokens);
      onSavePack(fitted.rules, fitted.tokens);
    } catch (e) {
      setError(String((e as Error).message ?? e).slice(0, 200));
    } finally {
      setBusy(false);
    }
  };

  if (!config.coachEnabled) {
    return (
      <div className="panel">
        <h2>Weekly review</h2>
        <p className="muted">Weekly review is switched off by Remote Config (coach_enabled = false).</p>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Weekly review</h2>
        <RouteBadge route="in_cloud" title="Pattern Coach runs with InferenceMode.ONLY_IN_CLOUD" />
      </div>
      <p className="lede">
        Gemini in the cloud looks at the corrections you accepted and finds your patterns. It gets word pairs only.
      </p>

      <h3>Your accepted word pairs ({pairs.length})</h3>
      {pairs.length === 0 ? (
        <p className="muted">Accept a suggestion and its word pair appears here. Pairs stay in this browser.</p>
      ) : (
        <div className="pairs">
          {[...pairs]
            .sort((a, b) => b.count - a.count)
            .map((p) => (
              <span className="pair" key={`${p.wrong}>${p.right}`}>
                <s>{p.wrong}</s> {p.right}
                {p.count > 1 ? <i>x{p.count}</i> : null}
              </span>
            ))}
        </div>
      )}

      <div className="sees">
        <div className="sees-head">
          <h3>What the cloud sees</h3>
          <span className="muted small">exact request body</span>
        </div>
        <pre className={verdict.ok ? '' : 'blocked'}>{JSON.stringify(payload, null, 1)}</pre>
        <button className="linkish small" onClick={() => setShowInstr((s) => !s)}>
          {showInstr ? 'Hide' : 'Show'} the fixed instructions (the same for every user)
        </button>
        {showInstr ? <pre className="instr">{COACH_INSTRUCTIONS}</pre> : null}
      </div>

      <div className={`guard ${verdict.ok ? 'pass' : 'block'}`} role="status">
        {verdict.ok ? (
          <>
            <b>Leak guard: passed.</b> No text of three or more words. Sentences in this request: 0.
          </>
        ) : (
          <>
            <b>Leak guard: blocked.</b> This looks like part of a sentence: "{verdict.offending[0]}". The request will not be sent.
          </>
        )}
      </div>

      <div className="row">
        <button className="btn primary" onClick={run} disabled={busy || pairs.length === 0}>
          {busy ? 'Reviewing...' : 'Run weekly review'}
        </button>
        <button className={`btn ${leakTest ? 'on' : ''}`} onClick={() => setLeakTest((v) => !v)}>
          {leakTest ? 'Remove the test leak' : 'Test the leak guard'}
        </button>
      </div>
      {error ? <p className="err">{error}</p> : null}

      {result ? (
        <div className="coach-result">
          <div className="panel-head">
            <h3>Your patterns</h3>
            {ms !== null ? <RouteBadge route="in_cloud" ms={ms} /> : null}
          </div>
          <p className="summary">{result.summary}</p>
          {result.patterns.map((p, i) => (
            <div className="pattern" key={i}>
              <b>{p.name}</b>
              <p>{p.explanation}</p>
              {p.examples?.length ? <p className="muted small">{p.examples.join(', ')}</p> : null}
            </div>
          ))}
        </div>
      ) : null}

      {pack ? (
        <div className="pack-box">
          <div className="panel-head">
            <h3>Personal pack</h3>
            <span className="muted small">
              about {pack.approxTokens} / {config.packMaxTokens} tokens
            </span>
          </div>
          <ul className="rules">
            {pack.rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          <label className="switch-inline">
            <input type="checkbox" checked={packOn} onChange={(e) => setPackOn(e.target.checked)} />
            Use my pack in on-device checks
          </label>
        </div>
      ) : null}
    </div>
  );
}

// ---------------- Personal pack on/off ----------------

export function PackPanel({
  pack,
  packOn,
  setPackOn,
  nanoUsable,
  consent,
  cloudGate,
  dictionary,
  defaultSentence,
  onCloudSentences,
  onRecheck,
  goCoach,
  deviceTimeoutMs,
}: {
  pack: PersonalPack | null;
  packOn: boolean;
  setPackOn: (on: boolean) => void;
  nanoUsable: boolean;
  consent: boolean;
  cloudGate: () => Promise<void>;
  dictionary: string[];
  defaultSentence: string;
  onCloudSentences: (n: number) => void;
  onRecheck: () => void;
  goCoach: () => void;
  deviceTimeoutMs: () => number;
}) {
  const [sentence, setSentence] = useState(defaultSentence);
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState<CheckOutcome | null>(null);
  const [on, setOn] = useState<CheckOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const canRun = nanoUsable || consent;

  const compare = async () => {
    if (!pack) return;
    setBusy(true);
    setError(null);
    setOff(null);
    setOn(null);
    try {
      const cands = prefilter([sentence], new Set(dictionary));
      if (!cands.length) {
        setError('No doubtful words in this sentence, so no model is asked. Try a sentence with a misspelling.');
        return;
      }
      const opts = { nanoUsable, allowCloud: consent, deviceTimeoutMs: deviceTimeoutMs(), cloudGate };
      const a = await checkUnit([sentence], cands, { ...opts, packRules: null });
      setOff(a);
      const b = await checkUnit([sentence], cands, { ...opts, packRules: pack.rules });
      setOn(b);
      onCloudSentences((a.route === 'in_cloud' ? 1 : 0) + (b.route === 'in_cloud' ? 1 : 0));
    } catch (e) {
      setError(String((e as Error).message ?? e).slice(0, 200));
    } finally {
      setBusy(false);
    }
  };

  if (!pack) {
    return (
      <div className="panel">
        <h2>Personal pack</h2>
        <p className="lede">Your pack is a short list of your own spelling patterns. It is made by the weekly review.</p>
        <button className="btn primary" onClick={goCoach}>
          Go to weekly review
        </button>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>Personal pack</h2>
        <RouteBadge
          route={nanoUsable ? 'on_device' : 'in_cloud'}
          title={
            nanoUsable
              ? 'Injected into onDeviceParams.createOptions.initialPrompts'
              : 'No on-device AI here: the pack is used in the cloud system instruction'
          }
        />
      </div>
      <p className="lede">
        The pack goes into the on-device session as its system prompt (<code>initialPrompts</code>). It never leaves this browser
        unless a check falls back to the cloud.
      </p>
      <ul className="rules">
        {pack.rules.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      <div className="row">
        <label className="switch-inline">
          <input type="checkbox" checked={packOn} onChange={(e) => setPackOn(e.target.checked)} />
          Use my pack in checks
        </label>
        <button className="btn small" onClick={onRecheck}>
          Re-check my email
        </button>
      </div>

      <h3>Compare: pack off / pack on</h3>
      <input className="field" value={sentence} onChange={(e) => setSentence(e.target.value)} aria-label="Sentence to compare" />
      <div className="row">
        <button className="btn primary" onClick={compare} disabled={busy || !canRun}>
          {busy ? 'Checking...' : 'Compare'}
        </button>
        {!canRun ? <span className="muted small">Needs on-device AI or your cloud consent.</span> : null}
      </div>
      {!nanoUsable ? <p className="muted small">Cloud already catches these; the pack matters on-device.</p> : null}
      {error ? <p className="err">{error}</p> : null}
      <div className="versus">
        <CompareColumn title="Pack off" outcome={off} sentence={sentence} busy={busy && !off} />
        <CompareColumn title="Pack on" outcome={on} sentence={sentence} busy={busy && !!off && !on} />
      </div>
      <button className="linkish small" onClick={() => setShowPrompt((s) => !s)}>
        {showPrompt ? 'Hide' : 'Show'} the system prompt with the pack
      </button>
      {showPrompt ? <pre className="instr">{systemPrompt(pack.rules)}</pre> : null}
    </div>
  );
}

function CompareColumn({ title, outcome, sentence, busy }: { title: string; outcome: CheckOutcome | null; sentence: string; busy: boolean }) {
  return (
    <div className="vcol">
      <div className="vcol-head">
        <b>{title}</b>
        {outcome ? <RouteBadge route={outcome.route} ms={outcome.ms} title={outcome.reason} /> : busy ? <RouteBadge route="pending" /> : null}
      </div>
      {outcome ? (
        outcome.errors.length ? (
          <ul>
            {outcome.errors.map((e) => (
              <li key={e.candidateId}>
                <s>{e.wrong}</s> <b>{matchCase(e.wrong, e.suggestion)}</b>
                <span className="muted small"> {e.why}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Found nothing.</p>
        )
      ) : (
        <p className="muted small">{busy ? 'Checking...' : sentence ? 'Not run yet.' : ''}</p>
      )}
    </div>
  );
}

// ---------------- Counterfactual quota ----------------

export function QuotaPanel({ events }: { events: CheckEvent[] }) {
  const [withSim, setWithSim] = useState(false);
  const all = useMemo(() => {
    if (!withSim) return events;
    const start = (events[0]?.at ?? Date.now()) - 10 * 60_000;
    return [...simulatedSession(start), ...events];
  }, [events, withSim]);
  const r = simulate(all, 15);
  const live = simulate(events, 15);

  // Per-minute bars.
  const bars = useMemo(() => {
    if (!all.length) return [] as number[];
    const t0 = Math.min(...all.map((e) => e.at));
    const t1 = Math.max(...all.map((e) => e.at));
    const n = Math.max(1, Math.ceil((t1 - t0 + 1) / 60_000));
    const b = new Array(n).fill(0);
    for (const e of all) b[Math.floor((e.at - t0) / 60_000)]++;
    return b as number[];
  }, [all]);
  const maxBar = Math.max(16, ...bars);

  return (
    <div className="panel">
      <div className="panel-head">
        <h2>What if every check went to the cloud?</h2>
      </div>
      <p className="lede">
        A cloud-only checker sends a request every time you pause. This simulation replays your session against a cap of 15
        requests per minute (a simulation parameter, not a published quota).
      </p>
      <h3>This session in RealWord</h3>
      <div className="stats">
        <Stat n={live.total} label="check moments" />
        <Stat n={live.actualOnDevice} label="ran on-device" tone="device" />
        <Stat n={live.actualCode} label="needed no AI" tone="code" />
        <Stat n={live.actualCloud} label="went to cloud" tone="cloud" />
      </div>
      <h3>The same moments, cloud-only{withSim ? ' (with the simulated session)' : ''}</h3>
      <div className="cf">
        <div className="cf-row">
          <span>Simulated cloud-only: first rejection (429)</span>
          <b>{r.first429AtMs === null ? 'not yet' : `after ${fmtDuration(r.first429AtMs)}`}</b>
        </div>
        <div className="cf-row">
          <span>Requests rejected (no retry)</span>
          <b>{r.throttled}</b>
        </div>
        <div className="cf-row">
          <span>Still queued at the end (with retry)</span>
          <b>{r.backlogAtEnd}</b>
        </div>
        <div className="cf-row">
          <span>Busiest minute</span>
          <b>{r.maxPerMinute} requests</b>
        </div>
      </div>
      {bars.length ? (
        <svg className="bars" viewBox={`0 0 ${bars.length * 14 + 30} 92`} role="img" aria-label="Check moments per minute against the 15 per minute limit">
          {bars.map((v, i) => {
            const h = (v / maxBar) * 70;
            return <rect key={i} x={i * 14 + 2} y={80 - h} width={10} height={h} rx={2} className={v > 15 ? 'over' : ''} />;
          })}
          <line x1={0} x2={bars.length * 14 + 4} y1={80 - (15 / maxBar) * 70} y2={80 - (15 / maxBar) * 70} className="limit" />
          <text x={bars.length * 14 + 6} y={84 - (15 / maxBar) * 70} className="limit-label">
            15/min
          </text>
        </svg>
      ) : (
        <p className="muted">Start writing to fill this in.</p>
      )}
      <p className="muted small">
        {r.total} check moments over {fmtDuration(r.spanMs)}. Bars: requests per minute; red bars go over the limit.
      </p>
      {isDemo ? (
        <label className="switch-inline">
          <input type="checkbox" checked={withSim} onChange={(e) => setWithSim(e.target.checked)} />
          Add a simulated 10-minute session before this one (demo data, one check every 2-4.5 s)
        </label>
      ) : null}
    </div>
  );
}

function Stat({ n, label, tone }: { n: number; label: string; tone?: string }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <b>{n}</b>
      <span>{label}</span>
    </div>
  );
}

// ---------------- Log ----------------

export function LogPanel({ log }: { log: LogEntry[] }) {
  return (
    <div className="panel">
      <h2>Check log</h2>
      <p className="lede">Every check in this session: where it ran, how long it took, and what the model received.</p>
      {log.length === 0 ? <p className="muted">No checks yet.</p> : null}
      <ul className="log">
        {log.map((l) => (
          <li key={l.id}>
            <div className="log-head">
              <RouteBadge route={l.route as BadgeRoute} ms={l.ms} />
              <span className="muted small">{new Date(l.at).toLocaleTimeString()}</span>
            </div>
            <div className="small">{l.reason}</div>
            <div className="small">
              {l.candidates} marked, {l.found} confirmed{l.rejected ? `, ${l.rejected} rejected by code` : ''}
            </div>
            {l.promptText ? <pre className="instr">{l.promptText}</pre> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
