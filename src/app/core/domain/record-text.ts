import { formatDate, formatTime } from './dates';
import { formatCell } from './fields';
import { Collection, PlannerRecord, firstField, titleField } from './model';
import { taskPeriodField } from './task-period';

/** The name of a record, for lists and cards. */
export function recordTitle(record: PlannerRecord, collection: Collection | undefined): string {
  const field = titleField(collection);
  const text = field ? String(record.values[field.id] ?? '').trim() : '';
  if (text) return text;
  const choice = collection?.fields.find((f) => f.type === 'select' && record.values[f.id]);
  return choice ? String(record.values[choice.id]) : 'Untitled';
}

/** A short second line: time, date, amount or a choice. */
export function recordMeta(record: PlannerRecord, collection: Collection | undefined, currency: string, showDate: boolean, includeMoney = true): string {
  if (!collection) return '';
  const parts: string[] = [];
  const time = firstField(collection, 'time');
  const date = firstField(collection, 'date');
  const money = firstField(collection, 'money');
  const minutes = collection.fields.find((f) => f.type === 'number' && /min/i.test(f.name));
  if (showDate && date && record.values[date.id]) parts.push(formatDate(String(record.values[date.id]), { weekday: 'short', month: 'short', day: 'numeric' }));
  const period = taskPeriodField(collection);
  if (period && record.values[period.id]) parts.push(String(record.values[period.id]));
  if (time && record.values[time.id]) parts.push(formatTime(String(record.values[time.id])));
  if (includeMoney && money && Number(record.values[money.id])) parts.push(formatCell(record.values[money.id], money, currency));
  if (minutes && Number(record.values[minutes.id])) parts.push(`${record.values[minutes.id]} min`);
  return parts.join(' · ');
}

/** The record's amount, when its list has a money field and the amount is not zero. */
export function recordMoney(record: PlannerRecord, collection: Collection | undefined, currency: string): string {
  const money = firstField(collection, 'money');
  return money && Number(record.values[money.id]) ? formatCell(record.values[money.id], money, currency) : '';
}
