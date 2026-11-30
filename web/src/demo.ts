// ?demo=1 seed: Maya, a care coordinator with dyslexia, writing a weekend handover email to her manager.
import type { CheckEvent } from './lib/counterfactual';
import type { WordPair } from './lib/store';

export const isDemo = new URLSearchParams(location.search).get('demo') === '1';

export const DEMO_TO = 'Jo Bennett (Ward Manager)';
export const DEMO_SUBJECT = 'Weekend handover - Ward 4';

/** Accepted pairs from Maya's earlier weeks. Word pairs only, never sentences. */
export function demoPairs(): WordPair[] {
  const now = Date.now();
  const day = 86_400_000;
  const p = (wrong: string, right: string, count: number, daysAgo: number): WordPair => ({
    wrong,
    right,
    count,
    lastAt: now - daysAgo * day,
  });
  return [
    p('form', 'from', 4, 1),
    p('medicashun', 'medication', 3, 2),
    p('informashun', 'information', 2, 3),
    p('quite', 'quiet', 2, 2),
    p('rotashun', 'rotation', 1, 5),
    p('there', 'their', 2, 4),
    p('wensday', 'wednesday', 1, 6),
    p('of', 'off', 1, 3),
    p('then', 'than', 1, 6),
    p('aproved', 'approved', 1, 2),
  ];
}

export const DEMO_DICTIONARY = ['maya', 'jo', 'bennett', 'patel', 'priya'];

/** Maya's draft. The autoplay types it chunk by chunk; ?demo=1 starts with it filled in. */
export const DEMO_CHUNKS = [
  'Hi Jo,\n\n',
  'I will send the form form the ward when it is quite. ',
  'The full handover is below. ',
  'The new stashun rota starts on Munday.',
  '\n\nMr Patel needs his medicashun at ate, not nine. ',
  'Please let me know if their is anything else.',
  '\n\nThanks,\nMaya',
];

export const DEMO_DRAFT = DEMO_CHUNKS.join('');

/** The sentence used for the personal pack on/off comparison. */
export const PACK_SENTENCE = 'The new stashun rota starts on Munday.';

/**
 * A simulated 10-minute writing session at a measured typing pace (one check moment every 2-4.5 s).
 * Shown only when the user turns it on, and always labelled as simulated.
 */
export function simulatedSession(start: number): CheckEvent[] {
  const out: CheckEvent[] = [];
  let t = start;
  let seed = 7;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  while (t < start + 10 * 60_000) {
    const r = rand();
    out.push({ at: t, route: r < 0.58 ? 'code' : 'on_device', seeded: true });
    t += 2000 + Math.round(rand() * 2500);
  }
  return out;
}
