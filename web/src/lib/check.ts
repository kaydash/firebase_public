// Code stages around the model: pre-filter (where to look) and verification (what to trust).
import { confusableInfo, isConfusable, meaningOf, normalizeWord } from './confusables';
import { tokenize } from './text';
import { isKnownWord } from './wordlist';

export type CandidateKind = 'confusable' | 'unknown';

export interface Candidate {
  id: number;
  text: string;
  kind: CandidateKind;
  sentence: number; // index of the sentence inside the unit
  start: number; // offset inside that sentence
  end: number;
}

export interface VerifiedError {
  candidateId: number;
  sentence: number;
  start: number;
  end: number;
  wrong: string;
  suggestion: string;
  why: string;
}

export interface Rejected {
  reason: string;
  raw: unknown;
}

/** Marks words that need a judgment: confusable real words and words outside the wordlist. */
export function prefilter(sentences: string[], dictionary: Set<string>): Candidate[] {
  const out: Candidate[] = [];
  let id = 1;
  sentences.forEach((s, si) => {
    for (const t of tokenize(s)) {
      const lower = normalizeWord(t.text);
      if (dictionary.has(lower)) continue;
      if (isConfusable(lower)) {
        out.push({ id: id++, text: t.text, kind: 'confusable', sentence: si, start: t.start, end: t.end });
        continue;
      }
      if (t.text.length < 3) continue;
      if (t.text.length > 1 && t.text === t.text.toUpperCase()) continue; // acronyms like NHS
      if (!isKnownWord(lower)) {
        out.push({ id: id++, text: t.text, kind: 'unknown', sentence: si, start: t.start, end: t.end });
      }
    }
  });
  return out;
}

/** The text the model sees: candidates wrapped as [id:word]. */
export function markText(sentences: string[], cands: Candidate[]): string {
  return sentences
    .map((s, si) => {
      const mine = cands.filter((c) => c.sentence === si).sort((a, b) => b.start - a.start);
      let out = s;
      for (const c of mine) out = out.slice(0, c.start) + `[${c.id}:${c.text}]` + out.slice(c.end);
      return out;
    })
    .join(' ');
}

function extractJson(text: string): unknown {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('model output is not JSON');
  }
}

function shortWhy(why: string, suggestion: string): string {
  // Curated meanings are checked by people; prefer them over generated text for confusable words.
  const curated = meaningOf(suggestion);
  if (curated) return `${suggestion} = ${curated}`;
  const clean = why.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
  const words = clean.split(' ').filter(Boolean);
  if (words.length >= 1 && words.length <= 6) return clean;
  return words.slice(0, 6).join(' ');
}

const DETERMINERS = new Set(['the', 'a', 'an', 'this', 'that', 'my', 'your', 'his', 'her', 'our', 'their', 'its']);

/**
 * Doubled words ("the form form the ward"): when the model flags the copy that follows a determiner,
 * that copy is the noun reading and is right, so the flag moves to the adjacent copy.
 */
function preferDuplicate(cand: Candidate, cands: Candidate[], sentences: string[]): Candidate {
  const s = sentences[cand.sentence];
  if (!s) return cand;
  const next = cands.find(
    (c) =>
      c.sentence === cand.sentence &&
      c.start > cand.end &&
      !s.slice(cand.end, c.start).trim() &&
      normalizeWord(c.text) === normalizeWord(cand.text),
  );
  if (!next) return cand;
  const prevWord = s.slice(0, cand.start).trim().split(/\s+/).pop()?.toLowerCase() ?? '';
  return DETERMINERS.has(prevWord) ? next : cand;
}

/**
 * Keeps a model error only when: the id points at a candidate, `wrong` is exactly that word,
 * and `suggestion` is a single real word (wordlist or confusable list) different from `wrong`.
 */
export function verify(
  modelText: string,
  cands: Candidate[],
  sentences: string[] = [],
): { errors: VerifiedError[]; rejected: Rejected[] } {
  const errors: VerifiedError[] = [];
  const rejected: Rejected[] = [];
  let parsed: unknown;
  try {
    parsed = extractJson(modelText);
  } catch (e) {
    return { errors, rejected: [{ reason: (e as Error).message, raw: modelText }] };
  }
  const list = (parsed as { errors?: unknown })?.errors;
  if (!Array.isArray(list)) return { errors, rejected: [{ reason: 'no errors array', raw: parsed }] };
  const used = new Set<number>();
  for (const item of list) {
    const e = item as { id?: unknown; wrong?: unknown; suggestion?: unknown; why?: unknown };
    const wrong = String(e.wrong ?? '').trim();
    const suggestion = String(e.suggestion ?? '').trim();
    let cand = cands.find((c) => c.id === Number(e.id));
    if (!cand || normalizeWord(cand.text) !== normalizeWord(wrong)) {
      // Fall back to matching by the word itself (first unused occurrence).
      cand = cands.find((c) => !used.has(c.id) && normalizeWord(c.text) === normalizeWord(wrong));
    }
    if (!cand) {
      rejected.push({ reason: 'wrong is not a marked word in the text', raw: item });
      continue;
    }
    cand = preferDuplicate(cand, cands, sentences);
    if (used.has(cand.id)) {
      rejected.push({ reason: 'duplicate', raw: item });
      continue;
    }
    if (!/^[A-Za-z]+(?:['’][A-Za-z]+)?$/.test(suggestion)) {
      rejected.push({ reason: 'suggestion is not one word', raw: item });
      continue;
    }
    const sLower = normalizeWord(suggestion);
    if (sLower === normalizeWord(cand.text)) {
      rejected.push({ reason: 'suggestion equals wrong', raw: item });
      continue;
    }
    if (!isKnownWord(sLower) && !isConfusable(sLower)) {
      rejected.push({ reason: 'suggestion not in wordlist', raw: item });
      continue;
    }
    if (cand.kind === 'confusable') {
      const info = confusableInfo(cand.text);
      // A confusable may only be swapped for a listed partner, unless the model fixes a typo.
      if (info && !info.alternatives.includes(sLower) && !isKnownWord(sLower)) {
        rejected.push({ reason: 'suggestion not a known partner', raw: item });
        continue;
      }
    }
    used.add(cand.id);
    errors.push({
      candidateId: cand.id,
      sentence: cand.sentence,
      start: cand.start,
      end: cand.end,
      wrong: cand.text,
      suggestion: sLower,
      why: shortWhy(String(e.why ?? ''), sLower),
    });
  }
  return { errors, rejected };
}
