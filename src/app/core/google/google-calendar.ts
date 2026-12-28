import { addDays, formatTime, monthGrid, pad, parseIso, toIsoDate } from '../domain/dates';
import { TONES, Tone } from '../domain/model';

/* ----------------------------------------------------------------------------
 * Google Calendar and Google Tasks, turned into simple day items.
 * Pure functions only, so they can be tested without a browser or Google.
 * ------------------------------------------------------------------------- */

/** Read-only access. The planner never changes anything in Google. */
export const GOOGLE_SCOPES = {
  calendar: 'https://www.googleapis.com/auth/calendar.readonly',
  tasks: 'https://www.googleapis.com/auth/tasks.readonly',
} as const;

export const CLIENT_ID_PATTERN = /^[\w-]+\.apps\.googleusercontent\.com$/;

/** One Google event or task, in local days. `end` is the last day it is on (inclusive). */
export interface GoogleItem {
  id: string;
  kind: 'event' | 'task';
  /** The calendar ID, or the task list ID. */
  sourceId: string;
  title: string;
  start: string;
  end: string;
  /** Local start and end time as HH:mm. Empty for all-day events and tasks. */
  time: string;
  endTime: string;
  allDay: boolean;
  done: boolean;
  link: string;
  location: string;
}

/** A Google item ready to draw: its colour and where it came from. */
export interface ShownGoogleItem extends GoogleItem {
  tone: Tone;
  source: string;
}

export interface GoogleCalendarRow {
  id: string;
  name: string;
  primary: boolean;
  tone: Tone;
  on: boolean;
}

/** One signed-in Google account, with its own calendars, tasks and sign-in. */
export interface GoogleAccount {
  id: string;
  /** The account email, read from its main calendar. Empty until the first sign-in. */
  email: string;
  calendars: GoogleCalendarRow[];
  tasks: boolean;
  taskTone: Tone;
  /** True once you connected, so the app knows to ask you to sign in again later. */
  wanted: boolean;
}

/** The client ID is also saved to your planner account on the server. Accounts stay in this browser. */
export interface GoogleSettings {
  clientId: string;
  accounts: GoogleAccount[];
}

export const DEFAULT_GOOGLE: GoogleSettings = { clientId: '', accounts: [] };
export const MAX_GOOGLE_ACCOUNTS = 10;

/* Shapes of the Google API answers. Only the fields the planner reads. */
export interface RawEventTime { date?: string; dateTime?: string; }
export interface RawEvent { id?: string; status?: string; summary?: string; htmlLink?: string; location?: string; start?: RawEventTime; end?: RawEventTime; }
export interface RawTask { id?: string; title?: string; status?: string; due?: string; webViewLink?: string; deleted?: boolean; }
export interface RawCalendar { id?: string; summary?: string; summaryOverride?: string; primary?: boolean; selected?: boolean; }
export interface RawTaskList { id?: string; title?: string; }

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const titleOf = (text: string | undefined) => text?.trim() || '(No title)';

/** A Google Calendar event as a day item. Cancelled or broken events give null. */
export function eventItem(raw: RawEvent, calendarId: string): GoogleItem | null {
  if (!raw.id || raw.status === 'cancelled') return null;
  const base = { id: `${calendarId}:${raw.id}`, kind: 'event' as const, sourceId: calendarId, title: titleOf(raw.summary), done: false, link: raw.htmlLink ?? '', location: raw.location?.trim() ?? '' };
  const startDay = raw.start?.date;
  if (startDay && ISO_DAY.test(startDay)) {
    // All-day events: Google's end date is the day after the last day.
    const endExclusive = raw.end?.date && ISO_DAY.test(raw.end.date) ? raw.end.date : addDays(startDay, 1);
    const end = endExclusive > startDay ? addDays(endExclusive, -1) : startDay;
    return { ...base, start: startDay, end, time: '', endTime: '', allDay: true };
  }
  if (raw.start?.dateTime) {
    const start = new Date(raw.start.dateTime);
    if (Number.isNaN(start.getTime())) return null;
    const parsedEnd = raw.end?.dateTime ? new Date(raw.end.dateTime) : start;
    const end = Number.isNaN(parsedEnd.getTime()) || parsedEnd < start ? start : parsedEnd;
    const startIso = toIsoDate(start);
    let endIso = toIsoDate(end);
    // An event that ends at midnight does not take up the next day.
    if (end > start && localTime(end) === '00:00') endIso = addDays(endIso, -1);
    return { ...base, start: startIso, end: endIso < startIso ? startIso : endIso, time: localTime(start), endTime: localTime(end), allDay: false };
  }
  return null;
}

/** A Google task with a due date as a day item. Google keeps only the date of a task, never its time. */
export function taskItem(raw: RawTask, listId: string): GoogleItem | null {
  if (!raw.id || !raw.due || raw.deleted) return null;
  const day = raw.due.slice(0, 10);
  if (!ISO_DAY.test(day)) return null;
  return {
    id: `${listId}:${raw.id}`, kind: 'task', sourceId: listId, title: titleOf(raw.title), start: day, end: day,
    time: '', endTime: '', allDay: true, done: raw.status === 'completed', link: raw.webViewLink ?? '', location: '',
  };
}

const NEW_TONES: Tone[] = ['blue', 'teal', 'amber', 'rose', 'sage', 'sand', 'plum'];

/** Your Google calendars, keeping the colour and on/off you already chose. New calendars start the way they are in Google. */
export function calendarRows(raw: RawCalendar[], previous: GoogleCalendarRow[]): GoogleCalendarRow[] {
  const known = new Map(previous.map((c) => [c.id, c]));
  const rows = raw.filter((c): c is RawCalendar & { id: string } => Boolean(c.id)).map((c, i): GoogleCalendarRow => {
    const before = known.get(c.id);
    return {
      id: c.id, name: (c.summaryOverride || c.summary || c.id).trim(), primary: Boolean(c.primary),
      tone: before?.tone ?? NEW_TONES[i % NEW_TONES.length], on: before?.on ?? Boolean(c.primary || c.selected),
    };
  });
  return rows.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
}

/** The six weeks a month view shows, as Google wants them. */
export function monthWindow(month: string): { from: string; to: string; timeMin: string; timeMax: string; dueMin: string; dueMax: string } {
  const grid = monthGrid(month);
  const from = grid[0];
  const to = grid[grid.length - 1];
  const after = addDays(to, 1);
  return {
    from, to,
    timeMin: parseIso(from).toISOString(),
    timeMax: parseIso(after).toISOString(),
    // Task due dates are stored as midnight UTC of the day.
    dueMin: `${from}T00:00:00.000Z`,
    dueMax: `${after}T00:00:00.000Z`,
  };
}

/** Puts each item on every day it covers, between from and to. All-day items first, then by time. */
export function itemsByDay<T extends GoogleItem>(items: readonly T[], from: string, to: string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    let day = item.start < from ? from : item.start;
    const last = item.end > to ? to : item.end;
    for (let guard = 0; day <= last && guard < 62; guard++, day = addDays(day, 1)) {
      const list = map.get(day) ?? [];
      list.push(item);
      map.set(day, list);
    }
  }
  map.forEach((list) => list.sort(compareItems));
  return map;
}

export function compareItems(a: GoogleItem, b: GoogleItem): number {
  return Number(b.allDay) - Number(a.allDay) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title);
}

/** "All day", "Due", "09:00 – 10:30", or "From 21:00" when it runs into the next day. */
export function timeLabel(item: GoogleItem, day: string): string {
  if (item.kind === 'task') return 'Due';
  if (item.allDay) return 'All day';
  if (item.start !== day) return item.end === day && item.endTime !== '00:00' ? `Until ${formatTime(item.endTime)}` : 'All day';
  if (item.end !== day) return `From ${formatTime(item.time)}`;
  return item.endTime && item.endTime !== item.time ? `${formatTime(item.time)} – ${formatTime(item.endTime)}` : formatTime(item.time);
}

const ACCOUNT_ID = /^[\w-]{1,64}$/;

/** Saved settings from an older version or a bad value fall back to safe defaults. The old single account becomes the first account. */
export function cleanSettings(value: unknown): GoogleSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<GoogleSettings> & { calendars?: unknown; tasks?: unknown; taskTone?: unknown; wanted?: unknown };
  const clientId = typeof v.clientId === 'string' ? v.clientId.trim() : '';
  if (Array.isArray(v.accounts)) {
    const seen = new Set<string>();
    const accounts = v.accounts.map(cleanAccount).filter((a): a is GoogleAccount => {
      if (!a || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
    return { clientId, accounts: accounts.slice(0, MAX_GOOGLE_ACCOUNTS) };
  }
  // Older versions kept one account at the top level.
  const legacy = cleanAccount({ id: 'g-1', email: '', calendars: v.calendars, tasks: v.tasks, taskTone: v.taskTone, wanted: v.wanted });
  const keep = legacy && (legacy.wanted || legacy.calendars.length > 0);
  return { clientId, accounts: keep ? [{ ...legacy, email: legacy.calendars.find((c) => c.primary)?.id ?? '' }] : [] };
}

function cleanAccount(value: unknown): GoogleAccount | null {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof GoogleAccount, unknown>>;
  const id = typeof v.id === 'string' && ACCOUNT_ID.test(v.id) ? v.id : '';
  if (!id) return null;
  const tone = (t: unknown, fallback: Tone): Tone => (TONES as readonly string[]).includes(String(t)) ? (t as Tone) : fallback;
  const rows = Array.isArray(v.calendars) ? (v.calendars as Partial<GoogleCalendarRow>[]) : [];
  return {
    id,
    email: typeof v.email === 'string' ? v.email.trim().slice(0, 254) : '',
    calendars: rows.filter((c) => c && typeof c.id === 'string')
      .map((c) => ({ id: c.id as string, name: String(c.name ?? c.id), primary: Boolean(c.primary), tone: tone(c.tone, 'blue'), on: Boolean(c.on) })),
    tasks: v.tasks !== false,
    taskTone: tone(v.taskTone, 'plum'),
    wanted: Boolean(v.wanted),
  };
}
