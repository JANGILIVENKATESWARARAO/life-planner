import { pad, toIsoDate } from './dates';
import { Collection, Field, PlannerData, PlannerRecord } from './model';

/** The Reminders list. One row per reminder; "For" links it to the item it is about. */
export const REMINDERS_ID = 'c-reminders';
export const SNOOZE_CHOICES = [5, 10, 15, 30, 60] as const;
/** A reminder without a time rings at 9 in the morning. */
const DEFAULT_TIME = '09:00';

const field = (id: string, name: string, type: Field['type']): Field => ({ id, name, type, options: [] });

export function remindersCollection(order = 0): Collection {
  return {
    id: REMINDERS_ID, name: 'Reminders', icon: 'bell', tone: 'rose', quickWords: ['reminder', 'alarm'], order,
    fields: [field('title', 'Reminder', 'text'), field('date', 'Date', 'date'), field('time', 'Time', 'time'), field('target', 'For', 'text'), field('done', 'Done', 'checkbox')],
  };
}

/** Older planners get the Reminders list once. Nothing else changes. */
export function ensureReminders(data: PlannerData): PlannerData {
  if (data.collections.some((c) => c.id === REMINDERS_ID)) return data;
  const order = Math.max(-1, ...data.collections.map((c) => c.order)) + 1;
  return { ...data, collections: [...data.collections, remindersCollection(order)] };
}

/** "c-tasks/r-123": which item a reminder is for. */
export const targetKey = (collectionId: string, recordId: string): string => `${collectionId}/${recordId}`;
export function parseTarget(value: unknown): { collectionId: string; recordId: string } | null {
  const match = /^([\w-]+)\/([\w-]+)$/.exec(String(value ?? ''));
  return match ? { collectionId: match[1], recordId: match[2] } : null;
}

/** When a reminder rings, in local time. Null when it has no valid date. */
export function reminderAt(record: PlannerRecord): Date | null {
  const date = String(record.values['date'] ?? '');
  const time = String(record.values['time'] ?? '') || DEFAULT_TIME;
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d{1,2}:\d\d$/.test(time)) return null;
  const [h, m] = time.split(':').map(Number);
  const [y, mo, d] = date.split('-').map(Number);
  const at = new Date(y, mo - 1, d, h, m, 0, 0);
  return Number.isNaN(at.getTime()) ? null : at;
}

export const isPending = (record: PlannerRecord): boolean => record.collectionId === REMINDERS_ID && !record.values['done'];

/** Reminders that should ring now: not done, and their time has come. Oldest first. */
export function dueReminders(records: readonly PlannerRecord[], now: Date): PlannerRecord[] {
  return records
    .filter((r) => isPending(r))
    .map((r) => ({ r, at: reminderAt(r) }))
    .filter((x): x is { r: PlannerRecord; at: Date } => !!x.at && x.at.getTime() <= now.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((x) => x.r);
}

/** Pending reminders from now on, soonest first. */
export function upcomingReminders(records: readonly PlannerRecord[], now: Date): PlannerRecord[] {
  return records
    .filter((r) => isPending(r))
    .map((r) => ({ r, at: reminderAt(r) }))
    .filter((x): x is { r: PlannerRecord; at: Date } => !!x.at && x.at.getTime() > now.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .map((x) => x.r);
}

/** The date and time a snoozed reminder moves to. */
export function snoozeTo(now: Date, minutes: number): { date: string; time: string } {
  const at = new Date(now.getTime() + Math.round(minutes) * 60_000);
  return { date: toIsoDate(at), time: `${pad(at.getHours())}:${pad(at.getMinutes())}` };
}

/** Minutes typed by hand: whole minutes from 1 to 7 days. */
export function validSnoozeMinutes(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 7 * 24 * 60 ? n : null;
}

/** A sensible first time for a new reminder: the item's own date and time, or one hour from now. */
export function suggestedTime(now: Date, date = '', time = ''): { date: string; time: string } {
  const validDate = /^\d{4}-\d\d-\d\d$/.test(date) ? date : '';
  const validTime = /^\d{1,2}:\d\d$/.test(time) ? time : '';
  if (validDate && validTime) return { date: validDate, time: validTime };
  const next = new Date(now.getTime() + 60 * 60_000);
  next.setMinutes(next.getMinutes() < 30 ? 30 : 60, 0, 0);
  return { date: validDate || toIsoDate(next), time: validTime || `${pad(next.getHours())}:${pad(next.getMinutes())}` };
}
