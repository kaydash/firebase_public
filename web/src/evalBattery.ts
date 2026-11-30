// Fixed evaluation battery: 20 sentences with one seeded error each, 10 clean controls.
// Context: Maya, a care coordinator with dyslexia, writing work email.

export interface SeededItem {
  id: string;
  kind: 'real-word' | 'phonetic' | 'clean';
  sentence: string;
  wrong?: string; // seeded error as written
  right?: string; // intended word
}

export const BATTERY_VERSION = 'realword-eval-v1-2026-11-30';

export const BATTERY: SeededItem[] = [
  // Real-word confusions (12): every word is in the dictionary.
  { id: 'R01', kind: 'real-word', sentence: 'Please fill in the from before the meeting.', wrong: 'from', right: 'form' },
  { id: 'R02', kind: 'real-word', sentence: 'The ward was very quite last night.', wrong: 'quite', right: 'quiet' },
  { id: 'R03', kind: 'real-word', sentence: "I don't no if the pharmacy has called back.", wrong: 'no', right: 'know' },
  { id: 'R04', kind: 'real-word', sentence: 'The family left there coats in the office.', wrong: 'there', right: 'their' },
  { id: 'R05', kind: 'real-word', sentence: 'We need the forms buy the end of the week.', wrong: 'buy', right: 'by' },
  { id: 'R06', kind: 'real-word', sentence: 'Can you check weather the doctor has signed it?', wrong: 'weather', right: 'whether' },
  { id: 'R07', kind: 'real-word', sentence: 'Please turn of the heater in room six.', wrong: 'of', right: 'off' },
  { id: 'R08', kind: 'real-word', sentence: 'The new rota is better then the old one.', wrong: 'then', right: 'than' },
  { id: 'R09', kind: 'real-word', sentence: 'Mrs Ahmed is worried she will loose her room.', wrong: 'loose', right: 'lose' },
  { id: 'R10', kind: 'real-word', sentence: 'The change will effect the night shift.', wrong: 'effect', right: 'affect' },
  { id: 'R11', kind: 'real-word', sentence: 'Its important that we call the family today.', wrong: 'Its', right: "it's" },
  { id: 'R12', kind: 'real-word', sentence: 'I will right the incident report tonight.', wrong: 'right', right: 'write' },
  // Phonetic misspellings (8): not in the dictionary.
  { id: 'P01', kind: 'phonetic', sentence: 'The new stashun rota starts on Monday.', wrong: 'stashun', right: 'station' },
  { id: 'P02', kind: 'phonetic', sentence: 'Mr Patel needs his medicashun at eight.', wrong: 'medicashun', right: 'medication' },
  { id: 'P03', kind: 'phonetic', sentence: 'We had a meeting about the new polisy.', wrong: 'polisy', right: 'policy' },
  { id: 'P04', kind: 'phonetic', sentence: 'Please send the discharge informashun to the GP.', wrong: 'informashun', right: 'information' },
  { id: 'P05', kind: 'phonetic', sentence: 'The famly asked about visiting hours.', wrong: 'famly', right: 'family' },
  { id: 'P06', kind: 'phonetic', sentence: 'She has an apointment with the dentist on Friday.', wrong: 'apointment', right: 'appointment' },
  { id: 'P07', kind: 'phonetic', sentence: 'I will be in the offis until five.', wrong: 'offis', right: 'office' },
  { id: 'P08', kind: 'phonetic', sentence: 'We need more staf on the weekend shift.', wrong: 'staf', right: 'staff' },
  // Clean controls (10): no errors.
  { id: 'C01', kind: 'clean', sentence: 'Hi Jo, here is the handover for the weekend.' },
  { id: 'C02', kind: 'clean', sentence: 'The ward was calm and quiet overnight.' },
  { id: 'C03', kind: 'clean', sentence: 'Please let me know if you need anything else.' },
  { id: 'C04', kind: 'clean', sentence: 'Mr Patel had his medication at eight this morning.' },
  { id: 'C05', kind: 'clean', sentence: 'The family will visit on Saturday afternoon.' },
  { id: 'C06', kind: 'clean', sentence: 'I have sent the form to the pharmacy.' },
  { id: 'C07', kind: 'clean', sentence: 'Their daughter called to ask about the discharge plan.' },
  { id: 'C08', kind: 'clean', sentence: 'There is a staff meeting at two on Monday.' },
  { id: 'C09', kind: 'clean', sentence: 'We were short of staff on the night shift.' },
  { id: 'C10', kind: 'clean', sentence: 'Thanks for covering my shift last week.' },
];

/** Names in the battery, treated as the writer's personal dictionary (as in the app's demo). */
export const EVAL_DICTIONARY = ['maya', 'jo', 'patel', 'ahmed'];

/** Fixed personal pack for configuration (c), in the shape Pattern Coach produces. */
export const DEMO_PACK_RULES = [
  'Writes -shun for -tion endings (medicashun -> medication)',
  'Swaps form and from (form -> from)',
  'Mixes up quite and quiet (quite -> quiet)',
  'Confuses there and their (there -> their)',
  'Drops silent or doubled letters (wensday -> wednesday, aproved -> approved)',
  'Spells words the way they sound (nolij -> knowledge)',
];
