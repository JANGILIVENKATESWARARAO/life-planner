import { addDays, toIsoDate } from './dates';
import { CellValue, PlannerRecord } from './model';

export const SLEEP_ID = 'c-sleep';
export const SLEEP_DEFAULTS = { bedtime: '23:00', wakeTime: '07:30' };
const DAY = 24 * 60;

export function timeMinutes(value: CellValue | undefined): number | null {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

// Order bedtimes from noon through the following morning, so 00:30 is after 23:00.
export const nightMinute = (time: number): number => (time + DAY / 2) % DAY;

/** "23:40" from minutes after midnight. */
export function clockText(minutes: number): string {
  const m = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function sleepEntry(record: PlannerRecord, bedtime: number, wakeTime: number) {
  const { date, sleep, wake } = record.values;
  const start = timeMinutes(sleep);
  const end = timeMinutes(wake);
  return {
    id: record.id,
    date: String(date || ''),
    sleep: start === null ? '' : String(sleep),
    wake: end === null ? '' : String(wake),
    minutes: start === null || end === null || start === end ? null : (end - start + DAY) % DAY,
    lateSleep: start !== null && nightMinute(start) > nightMinute(bedtime),
    lateWake: end !== null && end > wakeTime,
  };
}

export function sleepWeek(entries: readonly ReturnType<typeof sleepEntry>[], today: string) {
  const first = addDays(today, -6);
  const recent = entries.filter((entry) => entry.date >= first && entry.date <= today);
  const durations = recent.flatMap((entry) => entry.minutes === null ? [] : [entry.minutes]);
  return {
    average: durations.length ? Math.round(durations.reduce((sum, minutes) => sum + minutes, 0) / durations.length) : null,
    nights: durations.length,
    lateSleeps: recent.filter((entry) => entry.lateSleep).length,
    lateWakes: recent.filter((entry) => entry.lateWake).length,
  };
}

/**
 * Which wake-up date a time belongs to. Going to bed in the evening counts for
 * tomorrow's wake-up; after midnight (before noon) it counts for today.
 */
export function wakeDateFor(kind: 'sleep' | 'wake', now: Date): string {
  const today = toIsoDate(now);
  return kind === 'sleep' && now.getHours() >= 12 ? addDays(today, 1) : today;
}

export function sleepDuration(minutes: number | null): string {
  if (minutes === null) return 'Not logged';
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
