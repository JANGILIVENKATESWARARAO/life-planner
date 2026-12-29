import { parseIso } from './dates';
import { CellValue, Collection, Field, FieldType, PlannerRecord, titleField } from './model';

/* ----------------------------------------------------------------------------
 * Savings: what you have put away so far, like bank balances, FDs, RDs,
 * stocks and SIPs. Each row is one account or investment with its current
 * value, so the total is always the sum of every row (no date range).
 * ------------------------------------------------------------------------- */

export const SAVINGS_ID = 'c-savings';

export const SAVINGS_TYPES = ['Bank account', 'FD', 'RD', 'Stocks', 'SIP / Mutual fund', 'PPF', 'EPF', 'NPS', 'Gold', 'Other'] as const;

/** Days ahead that count as "maturing soon". */
export const MATURING_DAYS = 90;

const field = (id: string, name: string, type: FieldType, options: string[] = []): Field => ({ id, name, type, options });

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
      field('note', 'Note', 'text'),
    ],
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
}

export interface SavingsItem {
  id: string;
  title: string;
  type: string;
  place: string;
  amount: number;
}

export interface MaturingItem extends SavingsItem {
  date: string;
  days: number;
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
  /** Latest "Updated" date, or empty. */
  updated: string;
}

const num = (value: CellValue | undefined) => Number(value) || 0;
const text = (value: CellValue | undefined) => String(value ?? '').trim();

export function daysUntil(date: string, today: string): number {
  return Math.round((parseIso(date).getTime() - parseIso(today).getTime()) / 86_400_000);
}

function groups(list: readonly SavingsItem[], keyOf: (item: SavingsItem) => string, empty: string, order: readonly string[]): SavingsGroup[] {
  const map = new Map<string, SavingsGroup>();
  for (const item of list) {
    const raw = keyOf(item);
    const key = raw.toLowerCase() || '\u0000';
    const group = map.get(key) ?? { key, label: raw || empty, amount: 0, fraction: 0, share: 0, count: 0, colour: 0 };
    group.amount += item.amount;
    group.count += 1;
    map.set(key, group);
  }
  const positive = [...map.values()].reduce((sum, g) => sum + Math.max(0, g.amount), 0);
  const sorted = [...map.values()].sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  const known = order.map((o) => o.toLowerCase());
  return sorted.map((g, i) => {
    const at = known.indexOf(g.key);
    const fraction = positive ? Math.max(0, g.amount) / positive : 0;
    return { ...g, fraction, share: Math.round(fraction * 100), colour: at >= 0 ? at : known.length + i };
  });
}

/** Everything the Savings card shows, from the rows of one list. */
export function summarizeSavings(records: readonly PlannerRecord[], collection: Collection | undefined, fields: SavingsFields, today: string): SavingsSummary {
  const name = titleField(collection);
  const items: SavingsItem[] = [];
  const maturing: MaturingItem[] = [];
  let invested = 0;
  let gain = 0;
  let updated = '';
  for (const r of records) {
    const item: SavingsItem = {
      id: r.id,
      title: (name ? text(r.values[name.id]) : '') || 'Untitled',
      type: fields.type ? text(r.values[fields.type.id]) : '',
      place: fields.place ? text(r.values[fields.place.id]) : '',
      amount: fields.value ? num(r.values[fields.value.id]) : 0,
    };
    items.push(item);
    const put = fields.invested ? num(r.values[fields.invested.id]) : 0;
    if (put > 0) { invested += put; gain += item.amount - put; }
    const on = fields.updated ? text(r.values[fields.updated.id]) : '';
    if (on > updated) updated = on;
    const due = fields.maturity ? text(r.values[fields.maturity.id]) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      const days = daysUntil(due, today);
      if (days >= 0 && days <= MATURING_DAYS) maturing.push({ ...item, date: due, days });
    }
  }
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  return {
    total,
    count: items.length,
    invested,
    gain,
    gainPercent: invested > 0 ? Math.round((gain / invested) * 1000) / 10 : null,
    byType: groups(items, (i) => i.type, 'No type', fields.type?.options ?? []),
    byPlace: groups(items, (i) => i.place, 'Not set', []),
    items: [...items].sort((a, b) => b.amount - a.amount || a.title.localeCompare(b.title)),
    maturing: maturing.sort((a, b) => a.days - b.days || b.amount - a.amount),
    updated,
  };
}

/** "today", "tomorrow" or "in 12 days". */
export function maturesText(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}
