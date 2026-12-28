import { Collection } from './model';

export const DAILY_MOODS = ['Hard', 'Low', 'Okay', 'Good', 'Great'] as const;

/** The daily log: a list with a date and a mood or energy field. The starter one is "Daily log". */
export function dailyLog(collections: readonly Collection[]): Collection | undefined {
  const usable = (c: Collection) => c.fields.some((f) => f.type === 'date')
    && c.fields.some((f) => /mood|energy/i.test(`${f.id} ${f.name}`) && (f.type === 'select' || f.type === 'rating' || f.type === 'number'))
    && !c.fields.some((f) => f.type === 'richtext');
  return collections.find((c) => c.id === 'c-daily' && usable(c)) ?? collections.find(usable);
}

/** A face for each mood word, from happiest to hardest. */
export function moodIcon(mood: string): string {
  if (/great|amazing|excellent|awesome|joy/i.test(mood)) return 'mood-great';
  if (/good|happy|nice/i.test(mood)) return 'mood-good';
  if (/ok|fine|meh|neutral|calm/i.test(mood)) return 'mood-okay';
  if (/hard|awful|angry|terrible|stress/i.test(mood)) return 'mood-hard';
  if (/low|sad|bad|tired|down/i.test(mood)) return 'mood-low';
  return 'mood-good';
}
