import { DateRange, inRange } from './dates';
import { CellValue, Collection, Field, PlannerRecord, fieldOf, firstField } from './model';

export interface RecordQuery {
  range: DateRange;
  dateFieldId: string;
  /** Show only records whose checkbox is not ticked. */
  hideDone: boolean;
  search: string;
  sortFieldId: string;
  sortDir: 'asc' | 'desc';
}

export function recordsOf(records: readonly PlannerRecord[], collectionId: string): PlannerRecord[] {
  return records.filter((r) => r.collectionId === collectionId);
}

export function compareValues(a: CellValue | undefined, b: CellValue | undefined): number {
  const x = a ?? '';
  const y = b ?? '';
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  if (typeof x === 'boolean' || typeof y === 'boolean') return Number(Boolean(x)) - Number(Boolean(y));
  const sx = String(x);
  const sy = String(y);
  if (sx === '' && sy !== '') return 1;
  if (sy === '' && sx !== '') return -1;
  return sx.localeCompare(sy, undefined, { numeric: true });
}

/** Filters and sorts a collection's records the way a block asks. */
export function queryRecords(
  records: readonly PlannerRecord[],
  collection: Collection | undefined,
  q: Partial<RecordQuery>,
  today: string,
): PlannerRecord[] {
  if (!collection) return [];
  const dateField = fieldOf(collection, q.dateFieldId ?? '') ?? firstField(collection, 'date');
  const doneField = firstField(collection, 'checkbox');
  const range = q.range ?? 'all';
  const search = (q.search ?? '').trim().toLowerCase();
  let list = recordsOf(records, collection.id).filter((r) => {
    if (range !== 'all' && dateField && !inRange(String(r.values[dateField.id] ?? ''), range, today)) return false;
    if (q.hideDone && doneField && r.values[doneField.id]) return false;
    if (search && !Object.values(r.values).some((v) => String(v).toLowerCase().includes(search))) return false;
    return true;
  });
  const sortField = fieldOf(collection, q.sortFieldId ?? '') ?? dateField;
  const timeField = firstField(collection, 'time');
  const dir = q.sortDir === 'desc' ? -1 : 1;
  list = list.sort((a, b) => {
    const primary = sortField ? compareValues(a.values[sortField.id], b.values[sortField.id]) * dir : 0;
    if (primary !== 0) return primary;
    return timeField ? compareValues(a.values[timeField.id], b.values[timeField.id]) : a.created.localeCompare(b.created);
  });
  return list;
}

export interface PageSlice<T> { items: T[]; page: number; pages: number; from: number; to: number; total: number; }

/** One page of a list. Pages start at 1 and the page is kept in bounds. */
export function pageOf<T>(list: readonly T[], page: number, pageSize: number): PageSlice<T> {
  const size = Math.max(1, pageSize);
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  const items = list.slice(start, start + size);
  return { items, page: current, pages, from: list.length ? start + 1 : 0, to: start + items.length, total: list.length };
}

/** Sum of a number or money field over records. */
export function sumField(records: readonly PlannerRecord[], field: Field | undefined): number {
  if (!field) return records.length;
  return records.reduce((total, r) => total + (Number(r.values[field.id]) || 0), 0);
}
