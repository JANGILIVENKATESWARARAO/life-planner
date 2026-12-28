import { ChartData } from './chart-engine';
import { addDays } from './dates';
import { Collection, PlannerData, PlannerRecord } from './model';

/* ----------------------------------------------------------------------------
 * Productivity: focus timer techniques, saved focus sessions and Kaizen
 * (one small improvement a day). Pure TypeScript, so it is easy to test.
 * ------------------------------------------------------------------------- */

export const FOCUS_LIST = 'c-focus';
export const KAIZEN_LIST = 'c-kaizen';

export type TechniqueId = 'pomodoro' | 'desktime' | 'deep' | 'kaizen' | 'custom';
export type FocusPhase = 'focus' | 'break' | 'long';

export interface Technique {
  id: TechniqueId;
  label: string;
  focus: number;
  short: number;
  long: number;
  /** A long break after this many focus rounds. 0 means never. */
  longEvery: number;
  description: string;
}

export const TECHNIQUES: readonly Technique[] = [
  { id: 'pomodoro', label: 'Pomodoro', focus: 25, short: 5, long: 15, longEvery: 4, description: '25 minutes of focus, then a 5 minute break. After 4 rounds, take a 15 minute break.' },
  { id: 'desktime', label: '52 / 17', focus: 52, short: 17, long: 17, longEvery: 0, description: '52 minutes of focus, then a 17 minute break away from the screen.' },
  { id: 'deep', label: 'Deep work', focus: 90, short: 20, long: 20, longEvery: 0, description: 'One 90 minute block for hard work, then a 20 minute rest.' },
  { id: 'kaizen', label: 'Kaizen', focus: 10, short: 5, long: 5, longEvery: 0, description: 'Start small. Each finished session makes the next one 1 minute longer, up to 50 minutes.' },
  { id: 'custom', label: 'Custom', focus: 30, short: 5, long: 5, longEvery: 0, description: 'Pick your own focus and break length.' },
];

export const KAIZEN_START = 10;
export const KAIZEN_MAX = 50;

export function technique(id: string): Technique {
  return TECHNIQUES.find((t) => t.id === id) ?? TECHNIQUES[0];
}

export const FOCUS_RESULTS = ['Completed', 'Stopped early'] as const;
export const KAIZEN_STATUS = ['Planned', 'Done'] as const;
export const KAIZEN_AREAS = ['Work', 'Health', 'Learning', 'Home', 'Mind', 'Money'] as const;

/** Questions that help you find one small thing to improve. One is shown each day. */
export const KAIZEN_PROMPTS = [
  'What slowed you down yesterday?',
  'What could take 2 minutes less today?',
  'Which habit could be 1% better?',
  'What can you remove, not add?',
  'What small step moves a goal forward?',
  'What would make tomorrow easier?',
  'Where did you waste time this week?',
];

export function kaizenPrompt(today: string): string {
  const day = Math.floor(Date.parse(`${today}T00:00:00Z`) / 86_400_000);
  return KAIZEN_PROMPTS[((day % KAIZEN_PROMPTS.length) + KAIZEN_PROMPTS.length) % KAIZEN_PROMPTS.length];
}

const recordsOf = (data: PlannerData, id: string) => data.records.filter((r) => r.collectionId === id);
const text = (r: PlannerRecord, key: string) => String(r.values[key] ?? '').trim();
const num = (r: PlannerRecord, key: string) => Number(r.values[key]) || 0;

/** Finished Kaizen sessions so far, used to make the next session one minute longer. */
export function kaizenFocusMinutes(data: PlannerData | null): number {
  const done = data ? recordsOf(data, FOCUS_LIST).filter((r) => text(r, 'technique') === 'Kaizen' && text(r, 'result') === 'Completed').length : 0;
  return Math.min(KAIZEN_MAX, KAIZEN_START + done);
}

/** Minutes for one phase of a technique. */
export function phaseMinutes(id: TechniqueId, phase: FocusPhase, custom: { focus: number; rest: number }, kaizenMinutes: number): number {
  const t = technique(id);
  if (id === 'custom') return phase === 'focus' ? custom.focus : custom.rest;
  if (phase === 'focus') return id === 'kaizen' ? kaizenMinutes : t.focus;
  return phase === 'long' ? t.long : t.short;
}

/** Days in a row with at least one match, counting back from today (or yesterday, if today has none yet). */
function streak(days: Set<string>, today: string): number {
  let day = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(day)) { count++; day = addDays(day, -1); }
  return count;
}

function shortDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { weekday: 'short' });
}

export interface FocusStats {
  todayMinutes: number;
  todaySessions: number;
  stoppedToday: number;
  weekMinutes: number;
  previousWeekMinutes: number;
  activeDays: number;
  bestDay: { label: string; minutes: number } | null;
  streak: number;
  /** Average focus rating (1 to 5) over the last 7 days, 0 when nothing was rated. */
  averageRating: number;
  week: ChartData;
}

/** Focus minutes for today and the last 7 days. Only finished or stopped sessions are counted. */
export function buildFocusStats(data: PlannerData, today: string): FocusStats {
  const sessions = recordsOf(data, FOCUS_LIST);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const perDay = new Map(days.map((d) => [d, 0]));
  const focusDays = new Set<string>();
  const previousStart = addDays(today, -13);
  const previousEnd = addDays(today, -7);
  let previousWeekMinutes = 0;
  let todayMinutes = 0; let todaySessions = 0; let stoppedToday = 0; let rated = 0; let ratingSum = 0;
  for (const r of sessions) {
    const date = text(r, 'date');
    const minutes = num(r, 'minutes');
    if (!date || minutes <= 0) continue;
    const completed = text(r, 'result') !== 'Stopped early';
    if (completed) focusDays.add(date);
    if (perDay.has(date)) {
      perDay.set(date, perDay.get(date)! + minutes);
      const rating = num(r, 'rating');
      if (rating > 0) { rated++; ratingSum += rating; }
    } else if (date >= previousStart && date <= previousEnd) {
      previousWeekMinutes += minutes;
    }
    if (date === today) {
      todayMinutes += minutes;
      if (completed) todaySessions++;
      else stoppedToday++;
    }
  }
  const values = days.map((d) => perDay.get(d) ?? 0);
  const weekMinutes = values.reduce((a, b) => a + b, 0);
  const bestMinutes = Math.max(0, ...values);
  const bestIndex = values.lastIndexOf(bestMinutes);
  return {
    todayMinutes, todaySessions, stoppedToday, weekMinutes, previousWeekMinutes,
    activeDays: values.filter((minutes) => minutes > 0).length,
    bestDay: bestMinutes > 0 ? { label: shortDay(days[bestIndex]), minutes: bestMinutes } : null,
    streak: streak(focusDays, today),
    averageRating: rated ? Math.round((ratingSum / rated) * 10) / 10 : 0,
    week: { keys: days, labels: days.map(shortDay), series: [{ key: 'minutes', label: 'Focus minutes', values }], totals: values, grandTotal: weekMinutes, max: Math.max(0, ...values) },
  };
}

export interface KaizenDay { date: string; label: string; done: boolean; }
export interface KaizenSummary {
  today: PlannerRecord[];
  streak: number;
  last7: KaizenDay[];
  /** Days this year with at least one finished improvement. */
  betterDays: number;
  /** 1% better on each of those days, compounded: 1.01 ^ betterDays. */
  compound: number;
}

export function buildKaizen(data: PlannerData, today: string): KaizenSummary {
  const items = recordsOf(data, KAIZEN_LIST);
  const doneDays = new Set(items.filter((r) => text(r, 'status') === 'Done').map((r) => text(r, 'date')).filter(Boolean));
  const year = today.slice(0, 4);
  const betterDays = [...doneDays].filter((d) => d.startsWith(year) && d <= today).length;
  return {
    today: items.filter((r) => text(r, 'date') === today).sort((a, b) => a.created.localeCompare(b.created)),
    streak: streak(doneDays, today),
    last7: Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((date) => ({ date, label: shortDay(date), done: doneDays.has(date) })),
    betterDays,
    compound: Math.round(1.01 ** betterDays * 100) / 100,
  };
}

/** Lists the Productivity page needs, by id. Undefined when a list was deleted. */
export function productivityLists(collections: readonly Collection[]): { focus?: Collection; kaizen?: Collection } {
  return { focus: collections.find((c) => c.id === FOCUS_LIST), kaizen: collections.find((c) => c.id === KAIZEN_LIST) };
}
