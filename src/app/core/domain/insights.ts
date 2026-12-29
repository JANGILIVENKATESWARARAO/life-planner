import { addDays, monthKey, startOfWeek } from './dates';
import { dailyLog, moodIcon } from './check-in';
import { ChartData } from './chart-engine';
import { formatAmount } from './fields';
import { Collection, Field, PlannerData, PlannerRecord, firstField, titleField } from './model';
import { SLEEP_DEFAULTS, SLEEP_ID, clockText, nightMinute, sleepDuration, sleepEntry, timeMinutes } from './sleep';

/**
 * Plain facts for the Insights page, worked out from your lists. No AI and no guessing:
 * every number here can be checked by opening the list it came from.
 */
export type InsightPeriod = 'day' | 'week' | 'month';
export const INSIGHT_PERIODS: readonly { value: InsightPeriod; label: string }[] = [
  { value: 'day', label: 'Today' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'This month' },
];

export interface InsightItem {
  recordId: string;
  collectionId: string;
  title: string;
  /** Date shown next to the title, like "3 days late" or "Fri 26 Dec". */
  when: string;
  /** Money text (hidden on screen until the page eye is clicked), or '' for none. */
  amount: string;
}

export interface Insights {
  topExpenses: InsightItem[];
  spent: { now: string; before: string; change: number | null; hasData: boolean };
  overdue: InsightItem[];
  dueToday: InsightItem[];
  upcoming: InsightItem[];
  billsDue: InsightItem[];
  diaryStreak: number;
  wroteToday: boolean;
}

/** Charts for the Insights page. Each one is empty (no series values) when there is nothing to draw. */
/** Sleep facts for the last 14 wake-up dates, from the Fitness sleep log. */
export interface SleepInsights {
  /** False when there is no sleep log to read. */
  hasList: boolean;
  /** Page with the sleep card, to log a night. */
  pageId: string;
  bedtime: string;
  wakeTime: string;
  logged: number;
  average: string;
  /** Change in average sleep against the 14 days before, in minutes. */
  change: number | null;
  averageBedtime: string;
  averageWake: string;
  lateSleeps: number;
  lateWakes: number;
  shortNights: number;
  onTarget: number;
  hours: ChartData;
  /** Energy and mood on the day after rested nights (7h+) and short nights, over 30 days. Null until both kinds exist. */
  compare: { rested: NightGroup; short: NightGroup } | null;
}

export interface NightGroup {
  nights: number;
  /** Average energy from the daily log, 1 decimal, or null when none was set. */
  energy: number | null;
  /** Share of days with a Good or Great mood, as a whole percent, or null when no mood was set. */
  goodMood: number | null;
}

export interface InsightCharts {
  byCategory: ChartData;
  dailySpend: ChartData;
  tasksWeek: ChartData;
  energy: ChartData;
  moods: { date: string; label: string; mood: string; icon: string }[];
  sleep: SleepInsights;
}

const INCOME = /income|earn|salary|revenue/i;
/** Money you keep, not money you spend. */
const SAVINGS = /saving|invest|deposit|portfolio|net ?worth/i;
const DONE = /done|complete|finish|paid|achiev/i;

/** Money lists that are spending: Expenses first, never Income. */
export function spendingLists(data: PlannerData): Collection[] {
  const money = data.collections.filter((c) => c.fields.some((f) => f.type === 'money') && !INCOME.test(`${c.id} ${c.name}`) && !SAVINGS.test(`${c.id} ${c.name}`));
  // Bills are covered on their own card; plain expense lists come first.
  return money.filter((c) => !hasDone(c));
}

function hasDone(c: Collection): boolean {
  return c.fields.some((f) => f.type === 'checkbox');
}
function doneField(c: Collection): Field | undefined {
  const checks = c.fields.filter((f) => f.type === 'checkbox');
  return checks.find((f) => DONE.test(`${f.id} ${f.name}`)) ?? checks[0];
}
const dateOf = (r: PlannerRecord, f: Field | undefined) => (f ? String(r.values[f.id] ?? '') : '');
const nameOf = (r: PlannerRecord, c: Collection) => {
  const title = titleField(c) ?? firstField(c, 'text') ?? firstField(c, 'select');
  return (title ? String(r.values[title.id] ?? '').trim() : '') || '(no name)';
};

/** First day of the period that contains today. */
export function periodStart(period: InsightPeriod, today: string): string {
  if (period === 'day') return today;
  if (period === 'week') return startOfWeek(today);
  return `${monthKey(today)}-01`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
function lateText(date: string, today: string): string {
  const days = daysBetween(date, today);
  return days === 1 ? '1 day late' : `${days} days late`;
}

export function buildInsights(data: PlannerData, today: string, period: InsightPeriod, currency: string): Insights {
  const records = (c: Collection) => data.records.filter((r) => r.collectionId === c.id);
  const money = (value: unknown) => formatAmount(Number(value) || 0, 'money', currency, '');

  // Top 3 expenses in the chosen period, from every spending list.
  const from = periodStart(period, today);
  const spending = spendingLists(data);
  const expenseRows = spending.flatMap((c) => {
    const date = firstField(c, 'date');
    const amount = firstField(c, 'money')!;
    return records(c).filter((r) => {
      const d = dateOf(r, date);
      return d >= from && d <= today;
    }).map((r) => ({ c, r, value: Number(r.values[amount.id]) || 0, date: dateOf(r, date) }));
  });
  const topExpenses = expenseRows.filter((e) => e.value > 0).sort((a, b) => b.value - a.value).slice(0, 3)
    .map(({ c, r, value, date }) => ({ recordId: r.id, collectionId: c.id, title: nameOf(r, c), when: shortDate(date), amount: money(value) }));

  // This month so far against the same days of last month.
  const monthStart = `${monthKey(today)}-01`;
  const lastMonthStart = (() => {
    const d = new Date(`${monthStart}T00:00:00`);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  })();
  const sameDayLastMonth = `${lastMonthStart.slice(0, 8)}${today.slice(8, 10)}`;
  let now = 0; let before = 0; let rows = 0;
  for (const c of spending) {
    const date = firstField(c, 'date');
    const amount = firstField(c, 'money')!;
    for (const r of records(c)) {
      const d = dateOf(r, date);
      const v = Number(r.values[amount.id]) || 0;
      if (d >= monthStart && d <= today) { now += v; rows++; }
      else if (d >= lastMonthStart && d <= sameDayLastMonth) before += v;
    }
  }
  const spent = { now: money(now), before: money(before), change: before > 0 ? Math.round(((now - before) / before) * 100) : null, hasData: rows > 0 || before > 0 };

  // Overdue and due today: anything with a date and a done box that is not done (bills go to their own card).
  const overdue: (InsightItem & { date: string })[] = [];
  const dueToday: InsightItem[] = [];
  const billsDue: (InsightItem & { date: string })[] = [];
  const upcoming: (InsightItem & { date: string })[] = [];
  const weekAhead = addDays(today, 7);
  for (const c of data.collections) {
    const date = firstField(c, 'date');
    if (!date || c.fields.some((f) => f.type === 'richtext')) continue;
    const done = doneField(c);
    const amountField = firstField(c, 'money');
    for (const r of records(c)) {
      const d = dateOf(r, date);
      if (!d) continue;
      const item = { recordId: r.id, collectionId: c.id, title: nameOf(r, c), amount: amountField ? money(r.values[amountField.id]) : '' };
      if (done) {
        if (r.values[done.id]) continue;
        if (amountField && !INCOME.test(`${c.id} ${c.name}`)) {
          if (d <= weekAhead) billsDue.push({ ...item, date: d, when: d < today ? lateText(d, today) : d === today ? 'Due today' : shortDate(d) });
          continue;
        }
        if (d < today) overdue.push({ ...item, date: d, when: lateText(d, today) });
        else if (d === today) dueToday.push({ ...item, when: 'Today' });
      } else if (!amountField && titleField(c) && d > today && d <= weekAhead) {
        upcoming.push({ ...item, date: d, when: shortDate(d) });
      }
    }
  }
  const byDate = <T extends { date: string }>(list: T[]) => list.sort((a, b) => a.date.localeCompare(b.date)).map(({ date: _date, ...rest }) => rest);

  // Diary: days in a row with an entry, counting back from today (or yesterday if today is still empty).
  const diary = data.collections.find((c) => c.id === 'c-diary') ?? data.collections.find((c) => c.fields.some((f) => f.type === 'richtext') && firstField(c, 'date'));
  let diaryStreak = 0; let wroteToday = false;
  if (diary) {
    const date = firstField(diary, 'date');
    const days = new Set(records(diary).map((r) => dateOf(r, date)).filter(Boolean));
    wroteToday = days.has(today);
    let day = wroteToday ? today : addDays(today, -1);
    while (days.has(day)) { diaryStreak++; day = addDays(day, -1); }
  }

  return {
    topExpenses, spent,
    overdue: byDate(overdue).slice(0, 6),
    dueToday: dueToday.slice(0, 6),
    upcoming: byDate(upcoming).slice(0, 6),
    billsDue: byDate(billsDue).slice(0, 6),
    diaryStreak, wroteToday,
  };
}

function chart(keys: string[], labels: string[], series: { key: string; label: string; values: number[] }[]): ChartData {
  const totals = keys.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const max = Math.max(0, ...series.flatMap((s) => s.values), ...totals);
  return { keys, labels, series, totals, grandTotal: totals.reduce((a, b) => a + b, 0), max };
}
function dayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
function weekdayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { weekday: 'short' });
}
/** True when a chart has at least one value above zero. */
export function hasChartData(data: ChartData): boolean {
  return data.series.some((s) => s.values.some((v) => v > 0));
}

/**
 * Spending by category in the chosen period, spending per day for the last 14 days,
 * to-dos done and still open for the last 7 days, and energy from the daily log for 14 days.
 */
export function buildInsightCharts(data: PlannerData, today: string, period: InsightPeriod): InsightCharts {
  const records = (c: Collection) => data.records.filter((r) => r.collectionId === c.id);
  const spending = spendingLists(data);
  const from = periodStart(period, today);

  // Spending by category (largest first, top 6, the rest in "Other").
  const byCat = new Map<string, number>();
  for (const c of spending) {
    const date = firstField(c, 'date');
    const amount = firstField(c, 'money')!;
    const category = c.fields.find((f) => f.type === 'select' && /categ|type|kind/i.test(`${f.id} ${f.name}`)) ?? firstField(c, 'select');
    for (const r of records(c)) {
      const d = dateOf(r, date);
      const v = Number(r.values[amount.id]) || 0;
      if (!d || d < from || d > today || v <= 0) continue;
      const name = (category ? String(r.values[category.id] ?? '').trim() : '') || c.name;
      byCat.set(name, (byCat.get(name) ?? 0) + v);
    }
  }
  const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6).reduce((sum, [, v]) => sum + v, 0);
  if (rest > 0) top.push(['Other', rest]);
  const byCategory = chart(top.map(([k]) => k), top.map(([k]) => k), [{ key: 'spent', label: 'Spent', values: top.map(([, v]) => Math.round(v)) }]);

  // Spending per day, last 14 days.
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const perDay = new Map(days14.map((d) => [d, 0]));
  for (const c of spending) {
    const date = firstField(c, 'date');
    const amount = firstField(c, 'money')!;
    for (const r of records(c)) {
      const d = dateOf(r, date);
      if (perDay.has(d)) perDay.set(d, perDay.get(d)! + (Number(r.values[amount.id]) || 0));
    }
  }
  const dailySpend = chart(days14, days14.map(dayLabel), [{ key: 'spent', label: 'Spent', values: days14.map((d) => Math.round(perDay.get(d) ?? 0)) }]);

  // To-dos: done and still open per day, last 7 days.
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const done7 = days7.map(() => 0);
  const open7 = days7.map(() => 0);
  for (const c of data.collections) {
    const date = firstField(c, 'date');
    const check = doneField(c);
    if (!date || !check || !titleField(c) || firstField(c, 'money') || c.fields.some((f) => f.type === 'richtext')) continue;
    for (const r of records(c)) {
      const i = days7.indexOf(dateOf(r, date));
      if (i < 0) continue;
      if (r.values[check.id]) done7[i]++;
      else open7[i]++;
    }
  }
  const tasksWeek = chart(days7, days7.map(weekdayLabel), [
    { key: 'done', label: 'Done', values: done7 },
    { key: 'open', label: 'Still open', values: open7 },
  ]);

  // Read the same daily log that Today writes to.
  const log = dailyLog(data.collections);
  const moodField = log?.fields.find((f) => f.type === 'select' && /mood|feel/i.test(`${f.id} ${f.name}`));
  const moodByDay = new Map<string, string>();
  const energyField = log?.fields.find((f) => (f.type === 'rating' || f.type === 'number') && /energy/i.test(`${f.id} ${f.name}`));
  const energyByDay = new Map<string, number>();
  if (log) {
    const date = firstField(log, 'date');
    for (const r of records(log)) {
      const d = dateOf(r, date);
      if (d < days14[0] || d > today) continue;
      const mood = moodField ? String(r.values[moodField.id] ?? '').trim() : '';
      if (mood) moodByDay.set(d, mood);
      const v = energyField ? Number(r.values[energyField.id]) || 0 : 0;
      if (v > 0) energyByDay.set(d, v);
    }
  }
  const moods = days14.map((date) => {
    const mood = moodByDay.get(date) ?? '';
    return { date, label: dayLabel(date), mood, icon: mood ? moodIcon(mood) : '' };
  });
  const energy = chart(days14, days14.map(dayLabel), [{ key: 'energy', label: 'Energy', values: days14.map((d) => energyByDay.get(d) ?? 0) }]);

  return { byCategory, dailySpend, tasksWeek, energy, moods, sleep: sleepInsights(data, today, days14) };
}

/** How the day went after rested and short nights, from the same Daily log that Today writes. */
function sleepVsDay(data: PlannerData, entries: { date: string; minutes: number | null }[], today: string): SleepInsights['compare'] {
  const log = dailyLog(data.collections);
  if (!log) return null;
  const date = firstField(log, 'date');
  const mood = log.fields.find((f) => f.type === 'select' && /mood|feel/i.test(`${f.id} ${f.name}`));
  const energy = log.fields.find((f) => (f.type === 'rating' || f.type === 'number') && /energy/i.test(`${f.id} ${f.name}`));
  const days = new Map<string, PlannerRecord>();
  for (const r of data.records) if (r.collectionId === log.id) days.set(dateOf(r, date), r);
  const from = addDays(today, -29);
  const group = (rested: boolean): NightGroup => {
    const nights = entries.filter((e) => e.minutes !== null && e.date >= from && e.date <= today && (e.minutes >= SHORT_NIGHT) === rested);
    const logged = nights.map((e) => days.get(e.date)).filter((r): r is PlannerRecord => Boolean(r));
    const energies = energy ? logged.map((r) => Number(r.values[energy.id]) || 0).filter((v) => v > 0) : [];
    const moods = mood ? logged.map((r) => String(r.values[mood.id] ?? '').trim()).filter(Boolean) : [];
    return {
      nights: nights.length,
      energy: energies.length ? Math.round((energies.reduce((a, b) => a + b, 0) / energies.length) * 10) / 10 : null,
      goodMood: moods.length ? Math.round((moods.filter((m) => ['mood-good', 'mood-great'].includes(moodIcon(m))).length / moods.length) * 100) : null,
    };
  };
  const rested = group(true);
  const short = group(false);
  const known = (g: NightGroup) => g.energy !== null || g.goodMood !== null;
  return known(rested) && known(short) ? { rested, short } : null;
}

/** Nights shorter than this count as short. */
const SHORT_NIGHT = 7 * 60;

function sleepInsights(data: PlannerData, today: string, days: string[]): SleepInsights {
  const list = data.collections.find((c) => c.id === SLEEP_ID);
  const card = data.blocks.find((b) => b.type === 'sleep' && (!list || b.collectionId === list.id));
  const target = (key: 'bedtime' | 'wakeTime') => {
    const value = card?.settings[key];
    return timeMinutes(value) === null ? SLEEP_DEFAULTS[key] : String(value);
  };
  const bedtime = target('bedtime');
  const wakeTime = target('wakeTime');
  const all = list ? data.records.filter((r) => r.collectionId === list.id).map((r) => sleepEntry(r, timeMinutes(bedtime)!, timeMinutes(wakeTime)!)) : [];
  // One entry per wake-up date; a later edit of the same day wins.
  const byDay = new Map(all.filter((e) => e.date >= days[0] && e.date <= today).map((e) => [e.date, e]));
  const recent = [...byDay.values()];
  const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
  const durations = recent.flatMap((e) => (e.minutes === null ? [] : [e.minutes]));
  const average = mean(durations);
  const earlier = all.filter((e) => e.date >= addDays(days[0], -14) && e.date < days[0]).flatMap((e) => (e.minutes === null ? [] : [e.minutes]));
  const before = mean(earlier);
  const bed = mean(recent.flatMap((e) => (e.sleep ? [nightMinute(timeMinutes(e.sleep)!)] : [])));
  const wake = mean(recent.flatMap((e) => (e.wake ? [timeMinutes(e.wake)!] : [])));
  return {
    hasList: Boolean(list),
    pageId: card?.pageId ?? 'p-fitness',
    bedtime,
    wakeTime,
    logged: recent.length,
    average: average === null ? 'Not logged' : sleepDuration(Math.round(average)),
    change: average === null || before === null ? null : Math.round(average - before),
    averageBedtime: bed === null ? '—' : clockText(bed - 12 * 60),
    averageWake: wake === null ? '—' : clockText(wake),
    lateSleeps: recent.filter((e) => e.lateSleep).length,
    lateWakes: recent.filter((e) => e.lateWake).length,
    shortNights: durations.filter((m) => m < SHORT_NIGHT).length,
    onTarget: recent.filter((e) => e.sleep && e.wake && !e.lateSleep && !e.lateWake).length,
    compare: sleepVsDay(data, all, today),
    hours: chart(days, days.map(dayLabel), [{ key: 'hours', label: 'Hours slept', values: days.map((d) => {
      const minutes = byDay.get(d)?.minutes;
      return minutes ? Math.round((minutes / 60) * 10) / 10 : 0;
    }) }]),
  };
}
