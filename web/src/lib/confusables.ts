// Real-word confusables: words that a spellchecker accepts but are often the wrong word.
// Each group lists words that are commonly swapped, with a plain meaning of six words or fewer.

export const CONFUSABLE_GROUPS: Record<string, string>[] = [
  { form: 'a paper you fill in', from: 'where it comes from' },
  { quite: 'fairly, or very', quiet: 'no noise' },
  { no: 'not yes', know: 'have it in your head' },
  { their: 'belongs to them', there: 'that place', "they're": 'they are' },
  { by: 'next to, or done by', buy: 'pay for something', bye: 'goodbye' },
  { weather: 'rain, sun, wind', whether: 'if' },
  { you: 'the person you talk to', your: 'belongs to you', "you're": 'you are' },
  { of: 'part of, or about', off: 'not on' },
  { then: 'after that', than: 'used to compare' },
  { loose: 'not tight', lose: 'cannot find, or not win' },
  { accept: 'agree to, or take', except: 'not including' },
  { affect: 'to change something', effect: 'the result' },
  { its: 'belongs to it', "it's": 'it is' },
  { to: 'towards', too: 'also, or very', two: 'the number 2' },
  { were: 'past of are', where: 'which place', "we're": 'we are' },
  { hear: 'listen with ears', here: 'this place' },
  { write: 'put words on paper', right: 'correct, or not left' },
  { new: 'not old', knew: 'past of know' },
  { now: 'at this moment', know: 'have it in your head' },
  { ate: 'past of eat', eight: 'the number 8' },
  { week: 'seven days', weak: 'not strong' },
  { meet: 'see someone', meat: 'food from animals' },
  { sent: 'past of send', cent: 'one hundredth', scent: 'a smell' },
  { site: 'a place', sight: 'what you see', cite: 'quote a source' },
  { brake: 'stops a car', break: 'smash, or a rest' },
  { peace: 'no fighting', piece: 'a part of' },
  { passed: 'went past, or did pass', past: 'time before now' },
  { advice: 'a suggestion (noun)', advise: 'to suggest (verb)' },
  { principal: 'main, or head teacher', principle: 'a rule or belief' },
  { stationary: 'not moving', stationery: 'pens and paper' },
  { complement: 'goes well with', compliment: 'say something nice' },
  { dairy: 'milk food', diary: 'a daily record' },
  { desert: 'dry sandy land', dessert: 'sweet food after dinner' },
  { whole: 'all of it', hole: 'a gap' },
  { which: 'what one', witch: 'casts spells' },
  { wait: 'stay until', weight: 'how heavy' },
  { allowed: 'permitted', aloud: 'out loud' },
  { board: 'a flat piece, or committee', bored: 'not interested' },
  { threw: 'past of throw', through: 'in one side, out' },
  { "who's": 'who is', whose: 'belongs to who' },
  { lead: 'to guide, or a metal', led: 'past of lead' },
  { later: 'after some time', latter: 'the second one' },
  { thorough: 'careful and complete', through: 'in one side, out', though: 'but, however' },
  { personal: 'private, your own', personnel: 'staff' },
  { role: 'a job or part', roll: 'turn over, or bread' },
  { patience: 'calm waiting', patients: 'people in care' },
  { mourning: 'sad after a death', morning: 'early in the day' },
  { our: 'belongs to us', are: 'form of be', hour: '60 minutes' },
  { one: 'the number 1', won: 'past of win' },
  { wear: 'put on clothes', where: 'which place' },
  { bear: 'carry, or an animal', bare: 'uncovered' },
  { fair: 'just, or pale', fare: 'price of a ticket' },
  { male: 'a man', mail: 'letters or email' },
  { plain: 'simple', plane: 'an aircraft' },
  { steal: 'take without asking', steel: 'a strong metal' },
  { tail: 'end of an animal', tale: 'a story' },
  { waste: 'throw away', waist: 'middle of the body' },
  { want: 'wish for', "won't": 'will not' },
  { were: 'past of are', wear: 'put on clothes' },
  { chose: 'past of choose', choose: 'pick one' },
  { dose: 'amount of medicine', does: 'form of do' },
  { shift: 'a work period', sift: 'sort through' },
  { cancel: 'stop a plan', council: 'local government' },
];

export interface ConfusableInfo {
  meaning: string;
  alternatives: string[];
}

const INDEX = new Map<string, ConfusableInfo>();
for (const group of CONFUSABLE_GROUPS) {
  const words = Object.keys(group);
  for (const w of words) {
    const prev = INDEX.get(w);
    const alts = words.filter((x) => x !== w);
    if (prev) {
      for (const a of alts) if (!prev.alternatives.includes(a)) prev.alternatives.push(a);
    } else {
      INDEX.set(w, { meaning: group[w], alternatives: alts });
    }
  }
}

export function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/’/g, "'");
}

export function isConfusable(w: string): boolean {
  return INDEX.has(normalizeWord(w));
}

export function confusableInfo(w: string): ConfusableInfo | undefined {
  return INDEX.get(normalizeWord(w));
}

export function meaningOf(w: string): string | undefined {
  return INDEX.get(normalizeWord(w))?.meaning;
}

export const CONFUSABLE_COUNT = INDEX.size;
