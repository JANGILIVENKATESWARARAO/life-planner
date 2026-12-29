import { ChartData } from './chart-engine';
import { addDays, addMonths, daysInMonth, monthKey, pad, parseIso, toIsoDate } from './dates';
import { CellValue, Collection, Field, FieldType, PlannerData, PlannerRecord, createId, titleField } from './model';

/* ----------------------------------------------------------------------------
 * Savings: what you have put away so far, like bank balances, FDs, RDs,
 * stocks and SIPs. Each row is one account or investment with its current
 * value, so the total is always the sum of every row (no date range).
 * ------------------------------------------------------------------------- */

export const SAVINGS_ID = 'c-savings';
/** One row per month: the savings total on the last change that month. */
export const SAVINGS_HISTORY_ID = 'c-savings-history';

export const SAVINGS_TYPES = ['Bank account', 'FD', 'RD', 'Stocks', 'SIP / Mutual fund', 'PPF', 'EPF', 'NPS', 'Gold', 'Other'] as const;

/** Days ahead that count as "maturing soon". */
export const MATURING_DAYS = 90;

const field = (id: string, name: string, type: FieldType, options: string[] = []): Field => ({ id, name, type, options });

export const INSTALLMENT_DAYS = 90;

export const SAVINGS_INSTALLMENT_FIELDS: readonly Field[] = [
  field('installmentAmount', 'Monthly installment', 'money'),
  field('installmentDay', 'Installment day (1 to 31)', 'number'),
  field('installmentStart', 'Installments start (optional)', 'date'),
  field('installmentEnd', 'Installments end (or use maturity)', 'date'),
];

/** Add the fields once to older starter savings lists without changing any values. */
export function ensureSavingsInstallmentFields(data: PlannerData): PlannerData {
  const list = data.collections.find((c) => c.id === SAVINGS_ID);
  if (!list) return data;
  const missing = SAVINGS_INSTALLMENT_FIELDS.filter((f) => !list.fields.some((existing) => existing.id === f.id));
  if (!missing.length) return data;
  return { ...data, collections: data.collections.map((c) => c === list ? { ...c, fields: [...c.fields, ...missing] } : c) };
}

export function savingsCollection(): Collection {
  return {
    id: SAVINGS_ID, name: 'Savings', icon: 'coins', tone: 'blue', quickWords: ['savings', 'saved', 'invested', 'deposit'], order: 0,
    fields: [
      field('title', 'Name', 'text'),
      field('type', 'Type', 'select', [...SAVINGS_TYPES]),
      field('place', 'Bank / platform', 'text'),
      field('amount', 'Current value', 'money'),
      field('invested', 'Invested', 'money'),
      field('date', 'Updated', 'date'),
      field('maturity', 'Matures on', 'date'),
      ...SAVINGS_INSTALLMENT_FIELDS,
      field('note', 'Note', 'text'),
    ],
  };
}

export function savingsHistoryCollection(): Collection {
  return {
    id: SAVINGS_HISTORY_ID, name: 'Savings history', icon: 'chart', tone: 'blue', quickWords: [], order: 0,
    fields: [field('date', 'Month', 'date'), field('total', 'Total saved', 'money'), field('invested', 'Invested', 'money')],
  };
}

/**
 * Keeps this month's row in Savings history equal to the current savings total.
 * Runs in the same step as the change, so Undo removes both together.
 * Returns the same object when nothing needs to change.
 */
export function withSavingsSnapshot(data: PlannerData, today: string): PlannerData {
  const history = data.collections.find((c) => c.id === SAVINGS_HISTORY_ID);
  if (!history || !data.collections.some((c) => c.id === SAVINGS_ID)) return data;
  let total = 0;
  let invested = 0;
  let rows = 0;
  for (const r of data.records) {
    if (r.collectionId !== SAVINGS_ID) continue;
    rows++;
    total += num(r.values['amount']);
    invested += Math.max(0, num(r.values['invested']));
  }
  const month = `${monthKey(today)}-01`;
  const existing = data.records.find((r) => r.collectionId === SAVINGS_HISTORY_ID && r.values['date'] === month);
  if (!existing && !rows) return data;
  if (existing && num(existing.values['total']) === total && num(existing.values['invested']) === invested) return data;
  const values = { date: month, total, invested };
  if (existing) return { ...data, records: data.records.map((r) => (r === existing ? { ...r, values: { ...r.values, ...values } } : r)) };
  const record: PlannerRecord = { id: createId('r'), collectionId: SAVINGS_HISTORY_ID, created: `${today}T00:00:00`, values };
  return { ...data, records: [...data.records, record] };
}

export interface SavingsTrend {
  /** Months that have a saved total, oldest first, at most the last 12. */
  chart: ChartData;
  points: number;
  /** This month's total against the latest earlier month, or null. */
  change: number | null;
  /** Short name of that earlier month, like "Nov". */
  since: string;
}

export function savingsTrend(history: readonly PlannerRecord[], today: string): SavingsTrend {
  const now = monthKey(today);
  const first = addMonths(now, -11);
  const byMonth = new Map<string, number>();
  for (const r of history) {
    const date = text(r.values['date']);
    if (!/^\d{4}-\d{2}/.test(date)) continue;
    byMonth.set(monthKey(date), num(r.values['total']));
  }
  const months = [...byMonth.keys()].filter((m) => m >= first && m <= now).sort();
  const label = (m: string) => parseIso(`${m}-01`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  const values = months.map((m) => byMonth.get(m)!);
  const earlier = [...byMonth.keys()].filter((m) => m < now).sort().at(-1);
  const max = Math.max(0, ...values);
  return {
    chart: { keys: months, labels: months.map(label), series: [{ key: 'total', label: 'Total saved', values }], totals: values, grandTotal: values.reduce((a, b) => a + b, 0), max },
    points: months.length,
    change: byMonth.has(now) && earlier ? byMonth.get(now)! - byMonth.get(earlier)! : null,
    since: earlier ? parseIso(`${earlier}-01`).toLocaleDateString('en-GB', { month: 'short' }) : '',
  };
}

export interface SavingsFields {
  value?: Field;
  invested?: Field;
  type?: Field;
  place?: Field;
  maturity?: Field;
  updated?: Field;
}

export interface SavingsGroup {
  key: string;
  label: string;
  amount: number;
  /** 0 to 1, for bar widths. */
  fraction: number;
  /** Whole percent, for reading. */
  share: number;
  count: number;
  /** Stable colour slot: the choice order for types, the list order otherwise. */
  colour: number;
  /** The rows in this group, biggest first. */
  items: SavingsItem[];
  /** The next level of a breakdown: banks within a type, or types within a bank. */
  parts?: SavingsGroup[];
}

export interface SavingsItem {
  id: string;
  title: string;
  type: string;
  place: string;
  amount: number;
  /** "Matures on" date, or empty. */
  maturity: string;
}

export interface MaturingItem extends SavingsItem {
  date: string;
  days: number;
}

export interface UpcomingInstallment {
  recordId: string;
  title: string;
  place: string;
  date: string;
  amount: number;
}

export interface SavingsSummary {
  total: number;
  count: number;
  /** Sum of "Invested" for rows that have it. */
  invested: number;
  /** Current value minus invested, for rows that have an invested amount. */
  gain: number;
  /** Gain as a whole percent of invested, or null when nothing is invested. */
  gainPercent: number | null;
  byType: SavingsGroup[];
  byPlace: SavingsGroup[];
  items: SavingsItem[];
  maturing: MaturingItem[];
  installments: UpcomingInstallment[];
  /** Latest "Updated" date, or empty. */
  updated: string;
}

const num = (value: CellValue | undefined) => Number(value) || 0;
const text = (value: CellValue | undefined) => String(value ?? '').trim();

export function daysUntil(date: string, today: string): number {
  return Math.round((parseIso(date).getTime() - parseIso(today).getTime()) / 86_400_000);
}

const biggestFirst = (a: SavingsItem, b: SavingsItem) => b.amount - a.amount || a.title.localeCompare(b.title);

function groups(list: readonly SavingsItem[], keyOf: (item: SavingsItem) => string, empty: string, order: readonly string[]): SavingsGroup[] {
  const map = new Map<string, SavingsGroup>();
  for (const item of list) {
    const raw = keyOf(item);
    const key = raw.toLowerCase() || '\u0000';
    const group = map.get(key) ?? { key, label: raw || empty, amount: 0, fraction: 0, share: 0, count: 0, colour: 0, items: [] };
    group.amount += item.amount;
    group.count += 1;
    group.items.push(item);
    map.set(key, group);
  }
  const positive = [...map.values()].reduce((sum, g) => sum + Math.max(0, g.amount), 0);
  const sorted = [...map.values()].sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  const known = order.map((o) => o.toLowerCase());
  return sorted.map((g, i) => {
    const at = known.indexOf(g.key);
    const fraction = positive ? Math.max(0, g.amount) / positive : 0;
    const items = [...g.items].sort(biggestFirst);
    return { ...g, items, fraction, share: Math.round(fraction * 100), colour: at >= 0 ? at : known.length + i };
  });
}

const validDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && toIsoDate(parseIso(iso)) === iso;

/** Monthly payments within the preview window, without creating or changing savings records. */
function upcomingInstallments(record: PlannerRecord, item: SavingsItem, today: string): UpcomingInstallment[] {
  const amount = num(record.values['installmentAmount']);
  const day = num(record.values['installmentDay']);
  const start = text(record.values['installmentStart']);
  const end = text(record.values['installmentEnd']);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(day) || day < 1 || day > 31) return [];
  if ((start && !validDate(start)) || (end && !validDate(end))) return [];
  const stopDates = [end, item.maturity].filter(validDate).sort();
  if (!stopDates.length) return [];
  const from = start > today ? start : today;
  const horizon = addDays(today, INSTALLMENT_DAYS);
  const through = stopDates[0] < horizon ? stopDates[0] : horizon;
  if (from > through) return [];
  const slots: UpcomingInstallment[] = [];
  for (let month = monthKey(from); month <= monthKey(through); month = addMonths(month, 1)) {
    const date = `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
    if (date >= from && date <= through) slots.push({ recordId: item.id, title: item.title, place: item.place, date, amount });
  }
  return slots;
}

/** Everything the Savings card shows, from the rows of one list. */
export function summarizeSavings(records: readonly PlannerRecord[], collection: Collection | undefined, fields: SavingsFields, today: string): SavingsSummary {
  const name = titleField(collection);
  const items: SavingsItem[] = [];
  const maturing: MaturingItem[] = [];
  const installments: UpcomingInstallment[] = [];
  let invested = 0;
  let gain = 0;
  let updated = '';
  const hasInstallments = collection?.id === SAVINGS_ID;
  for (const r of records) {
    const item: SavingsItem = {
      id: r.id,
      title: (name ? text(r.values[name.id]) : '') || 'Untitled',
      type: fields.type ? text(r.values[fields.type.id]) : '',
      place: fields.place ? text(r.values[fields.place.id]) : '',
      amount: fields.value ? num(r.values[fields.value.id]) : 0,
      maturity: '',
    };
    items.push(item);
    const put = fields.invested ? num(r.values[fields.invested.id]) : 0;
    if (put > 0) { invested += put; gain += item.amount - put; }
    const on = fields.updated ? text(r.values[fields.updated.id]) : '';
    if (on > updated) updated = on;
    const due = fields.maturity ? text(r.values[fields.maturity.id]) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      item.maturity = due;
      const days = daysUntil(due, today);
      if (days >= 0 && days <= MATURING_DAYS) maturing.push({ ...item, date: due, days });
    }
    if (hasInstallments) installments.push(...upcomingInstallments(r, item, today));
  }
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  const typeOrder = fields.type?.options ?? [];
  const byPlace = groups(items, (i) => i.place, 'Not set', []).map((bank) => ({ ...bank, parts: groups(bank.items, (i) => i.type, 'No type', typeOrder) }));
  const bankLabels = new Map(byPlace.map(({ key, label }) => [key, label]));
  const byType = groups(items, (i) => i.type, 'No type', typeOrder).map((type) => ({
    ...type,
    parts: groups(type.items, (i) => i.place, 'Not set', []).map((bank) => ({ ...bank, label: bankLabels.get(bank.key) ?? bank.label })),
  }));
  return {
    total,
    count: items.length,
    invested,
    gain,
    gainPercent: invested > 0 ? Math.round((gain / invested) * 1000) / 10 : null,
    byType,
    byPlace,
    items: [...items].sort(biggestFirst),
    maturing: maturing.sort((a, b) => a.days - b.days || b.amount - a.amount),
    installments: installments.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)),
    updated,
  };
}

/** "today", "tomorrow" or "in 12 days". */
export function maturesText(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
