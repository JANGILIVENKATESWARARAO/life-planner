import { REMINDERS_ID, targetKey } from './reminders';
import { SAVINGS_HISTORY_ID, SAVINGS_ID } from './savings';
import { PlannerData, firstField } from './model';

/**
 * Lists that are not day-by-day logs. Their rows are kept even when their date is in an older year:
 * a deposit that started last year is still yours, and so are your goals, books and notes.
 */
export const KEPT_LISTS: readonly string[] = [SAVINGS_ID, SAVINGS_HISTORY_ID, 'c-goals', 'c-books', 'c-notes'];

export interface YearCleanupList { collectionId: string; name: string; count: number; }
export interface YearCleanup { year: number; ids: string[]; lists: YearCleanupList[]; kept: string[]; }

/**
 * Rows dated before 1 January of `year` in every dated list except KEPT_LISTS.
 * Rows without a date stay. Reminders for a removed row are removed with it.
 */
export function olderThanYear(data: PlannerData, year: number): YearCleanup {
  const start = `${year}-01-01`;
  const ids = new Set<string>();
  const removedKeys = new Set<string>();
  for (const collection of data.collections) {
    if (KEPT_LISTS.includes(collection.id)) continue;
    const date = firstField(collection, 'date');
    if (!date) continue;
    for (const record of data.records) {
      if (record.collectionId !== collection.id) continue;
      const value = String(record.values[date.id] ?? '');
      if (/^\d{4}-\d{2}-\d{2}/.test(value) && value < start) {
        ids.add(record.id);
        removedKeys.add(targetKey(collection.id, record.id));
      }
    }
  }
  for (const record of data.records) {
    if (record.collectionId === REMINDERS_ID && removedKeys.has(String(record.values['target'] ?? ''))) ids.add(record.id);
  }
  const lists = data.collections
    .map((c) => ({ collectionId: c.id, name: c.name, count: data.records.filter((r) => r.collectionId === c.id && ids.has(r.id)).length }))
    .filter((l) => l.count > 0);
  const kept = data.collections.filter((c) => KEPT_LISTS.includes(c.id)).map((c) => c.name);
  return { year, ids: [...ids], lists, kept };
}
