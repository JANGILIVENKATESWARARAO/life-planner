import { addDays, monthKey, startOfWeek } from './dates';
import { formatAmount } from './fields';
import { Collection, Field, PlannerData, PlannerRecord, firstField, titleField } from './model';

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

const INCOME = /income|earn|salary|revenue/i;
const DONE = /done|complete|finish|paid|achiev/i;

/** Money lists that are spending: Expenses first, never Income. */
export function spendingLists(data: PlannerData): Collection[] {
  const money = data.collections.filter((c) => c.fields.some((f) => f.type === 'money') && !INCOME.test(`${c.id} ${c.name}`));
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
