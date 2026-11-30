// Text segmentation with absolute offsets: paragraphs -> sentences -> word tokens.

export interface Token {
  text: string;
  start: number; // offset inside the owning string
  end: number;
}

export interface Sentence {
  text: string; // trimmed sentence text (the cache key)
  start: number; // absolute offset in the document
  end: number;
  paragraph: number;
  complete: boolean; // ends with . ! ? or is followed by a newline
}

const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

export function tokenize(s: string): Token[] {
  const out: Token[] = [];
  for (const m of s.matchAll(WORD_RE)) {
    out.push({ text: m[0], start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/** Splits a document into sentences. Lines are paragraphs; sentences end at . ! ? */
export function splitSentences(doc: string): Sentence[] {
  const out: Sentence[] = [];
  let paragraph = 0;
  let lineStart = 0;
  const lines = doc.split('\n');
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const hasNewlineAfter = li < lines.length - 1;
    if (line.trim()) {
      const re = /[^.!?]+(?:[.!?]+["')\]]*|$)/g;
      for (const m of line.matchAll(re)) {
        const raw = m[0];
        if (!raw.trim()) continue;
        const lead = raw.length - raw.trimStart().length;
        const text = raw.trim();
        const start = lineStart + (m.index ?? 0) + lead;
        const terminated = /[.!?]["')\]]*$/.test(text);
        const lastInLine = (m.index ?? 0) + raw.length >= line.trimEnd().length;
        out.push({
          text,
          start,
          end: start + text.length,
          paragraph,
          complete: terminated || (lastInLine && hasNewlineAfter),
        });
      }
      paragraph++;
    }
    lineStart += line.length + 1;
  }
  return out;
}

export function matchCase(source: string, target: string): string {
  if (source.length > 1 && source === source.toUpperCase()) return target.toUpperCase();
  if (source[0] && source[0] === source[0].toUpperCase()) return target[0].toUpperCase() + target.slice(1);
  return target;
}
