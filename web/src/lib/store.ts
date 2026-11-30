// Local, on-device storage. Stores accepted word pairs, the personal dictionary, the personal pack
// and display preferences. Sentences are never stored.

export interface WordPair {
  wrong: string;
  right: string;
  count: number;
  lastAt: number;
}

export interface PersonalPack {
  rules: string[];
  createdAt: number;
  approxTokens: number;
}

export interface A11yPrefs {
  largeText: boolean;
  readingFont: boolean;
  highContrast: boolean;
}

// ?demo=1 keeps Maya's seeded data apart from the visitor's own data.
const NS = new URLSearchParams(location.search).get('demo') === '1' ? 'realword.demo' : 'realword';

const K = {
  pairs: `${NS}.pairs.v1`,
  dict: `${NS}.dictionary.v1`,
  pack: `${NS}.pack.v1`,
  packOn: `${NS}.packOn.v1`,
  a11y: 'realword.a11y.v1',
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}

export function getPairs(): WordPair[] {
  return read<WordPair[]>(K.pairs, []);
}

export function setPairs(pairs: WordPair[]): void {
  write(K.pairs, pairs);
}

/** Records one accepted correction. Only the two single words are kept. */
export function recordPair(wrong: string, right: string): WordPair[] {
  const w = wrong.toLowerCase();
  const r = right.toLowerCase();
  const pairs = getPairs();
  const hit = pairs.find((p) => p.wrong === w && p.right === r);
  if (hit) {
    hit.count++;
    hit.lastAt = Date.now();
  } else {
    pairs.push({ wrong: w, right: r, count: 1, lastAt: Date.now() });
  }
  setPairs(pairs);
  return pairs;
}

export function getDictionary(): string[] {
  return read<string[]>(K.dict, []);
}

export function addToDictionary(word: string): string[] {
  const d = getDictionary();
  const w = word.toLowerCase();
  if (!d.includes(w)) d.push(w);
  write(K.dict, d);
  return d;
}

export function setDictionary(words: string[]): void {
  write(K.dict, words.map((w) => w.toLowerCase()));
}

export function getPack(): PersonalPack | null {
  return read<PersonalPack | null>(K.pack, null);
}

export function setPack(pack: PersonalPack | null): void {
  if (pack) write(K.pack, pack);
  else localStorage.removeItem(K.pack);
}

export function getPackOn(): boolean {
  return read<boolean>(K.packOn, false);
}

export function setPackOn(on: boolean): void {
  write(K.packOn, on);
}

export function getA11y(): A11yPrefs {
  return read<A11yPrefs>(K.a11y, { largeText: false, readingFont: false, highContrast: false });
}

export function setA11y(p: A11yPrefs): void {
  write(K.a11y, p);
}

export function resetAll(): void {
  for (const key of Object.values(K)) localStorage.removeItem(key);
}
