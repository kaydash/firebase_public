// English wordlist (SCOWL size 50, see /wordlist-LICENSE.txt), loaded once at startup as a static asset.
import { normalizeWord } from './confusables';

let words: Set<string> | null = null;
let loading: Promise<number> | null = null;

export function loadWordlist(): Promise<number> {
  if (!loading) {
    loading = fetch('/wordlist.txt')
      .then((r) => {
        if (!r.ok) throw new Error(`wordlist HTTP ${r.status}`);
        return r.text();
      })
      .then((t) => {
        words = new Set(t.split('\n').filter(Boolean));
        return words.size;
      })
      .catch((e) => {
        console.warn('[RealWord] wordlist failed to load; only confusables will be flagged.', e);
        words = new Set();
        return 0;
      });
  }
  return loading;
}

export function wordlistReady(): boolean {
  return words !== null && words.size > 0;
}

/** True when the word (or a simple inflection of a listed word) is in the wordlist. */
export function isKnownWord(raw: string): boolean {
  if (!words || words.size === 0) return true; // unknown state: never flag
  const w = normalizeWord(raw);
  if (words.has(w)) return true;
  if (w.endsWith("'s") && words.has(w.slice(0, -2))) return true;
  if (w.endsWith("s'") && words.has(w.slice(0, -1))) return true;
  return false;
}
