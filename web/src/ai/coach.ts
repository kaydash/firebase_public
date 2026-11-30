// Pattern Coach (weekly review): cloud-only analysis of accepted word pairs. Never receives sentences.
import { getGenerativeModel, InferenceMode, Schema, type GenerativeModel } from 'firebase/ai';
import { ai, appConfig } from '../firebase';
import type { WordPair } from '../lib/store';

export const COACH_INSTRUCTIONS = `You are a kind writing coach for an adult with dyslexia.
You get only word pairs the writer accepted as corrections (what they typed -> what they meant) and how often.
Find their personal error patterns (sound-based spellings like -shun for -tion, real-word swaps like form/from).
Write for the writer: plain words, short sentences, encouraging, no jargon.
Also write packRules: short rules a spelling checker can apply to this writer, each with one example in brackets, like "Writes -shun for -tion (stashun -> station)".
Make the rules general enough to catch new words with the same pattern.`;

export interface CoachPayload {
  task: 'weekly_review';
  pairs: { wrong: string; right: string; count: number }[];
}

export interface CoachResult {
  summary: string;
  patterns: { name: string; explanation: string; examples: string[] }[];
  packRules: string[];
}

export function buildPayload(pairs: WordPair[]): CoachPayload {
  return {
    task: 'weekly_review',
    pairs: [...pairs]
      .sort((a, b) => b.count - a.count)
      .slice(0, 60)
      .map((p) => ({ wrong: p.wrong, right: p.right, count: p.count })),
  };
}

export interface LeakVerdict {
  ok: boolean;
  offending: string[];
}

/** Blocks the request if any user-derived string in the payload has three or more words. */
export function leakGuard(payload: unknown): LeakVerdict {
  const offending: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      if (v.trim().split(/\s+/).filter(Boolean).length >= 3) offending.push(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(payload);
  return { ok: offending.length === 0, offending };
}

const COACH_SCHEMA = Schema.object({
  properties: {
    summary: Schema.string(),
    patterns: Schema.array({
      items: Schema.object({
        properties: {
          name: Schema.string(),
          explanation: Schema.string(),
          examples: Schema.array({ items: Schema.string() }),
        },
      }),
    }),
    packRules: Schema.array({ items: Schema.string() }),
  },
});

let cached: { key: string; model: GenerativeModel } | null = null;

function coachModel(): GenerativeModel {
  const key = appConfig().cloudModel;
  if (cached?.key === key) return cached.model;
  const model = getGenerativeModel(
    ai,
    {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: key,
        systemInstruction: COACH_INSTRUCTIONS,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: COACH_SCHEMA,
          temperature: 0.2,
          maxOutputTokens: 1200,
        },
      },
    },
    { timeout: 30_000 },
  );
  cached = { key, model };
  return model;
}

export function approxTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

/** Trims pack rules to the token budget (Remote Config `pack_max_tokens`). */
export function fitPack(rules: string[], maxTokens: number): { rules: string[]; tokens: number } {
  const out: string[] = [];
  let tokens = 0;
  for (const r of rules) {
    const clean = r.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const t = approxTokens(clean) + 2;
    if (tokens + t > maxTokens) break;
    out.push(clean);
    tokens += t;
  }
  return { rules: out, tokens };
}

export async function runCoach(payload: CoachPayload): Promise<{ result: CoachResult; ms: number }> {
  const verdict = leakGuard(payload);
  if (!verdict.ok) throw new Error('Leak guard blocked the request');
  const t0 = performance.now();
  const r = await coachModel().generateContent(JSON.stringify(payload));
  const ms = Math.round(performance.now() - t0);
  const result = JSON.parse(r.response.text()) as CoachResult;
  result.patterns ??= [];
  result.packRules ??= [];
  return { result, ms };
}
