import { SLEEP_ID, timeMinutes } from './sleep';
import { richTextToPlain } from './fields';
import { CellValue, Collection, firstField } from './model';

const NAMED_LISTS: Record<string, string> = { 'c-events': 'event', 'c-tasks': 'task', 'c-schedule': 'schedule item', 'c-kaizen': 'improvement' };

function hasWords(value: CellValue | undefined): boolean {
  return typeof value === 'string' && value.replace(/[\u200B\u200C\u200D\uFEFF]/g, '').trim() !== '';
}

/** Dates and default values do not turn a blank new entry into a real one. */
export function newRecordError(collection: Collection, values: Record<string, CellValue>): string {
  if (collection.id === SLEEP_ID || (collection.fields.some((f) => f.id === 'sleep' && f.type === 'time')
    && collection.fields.some((f) => f.id === 'wake' && f.type === 'time'))) {
    if (!values['date']) return 'Enter the wake-up date.';
    return timeMinutes(values['sleep']) === null && timeMinutes(values['wake']) === null ? 'Enter a sleep or wake-up time.' : '';
  }
  const title = firstField(collection, 'text');
  const named = NAMED_LISTS[collection.id];
  if (named && title) {
    return hasWords(values[title.id]) ? '' : `Enter a name for this ${named}.`;
  }
  const body = firstField(collection, 'richtext');
  if (body && collection.id !== 'c-diary') {
    const hasTitle = title && hasWords(values[title.id]);
    const hasBody = hasWords(richTextToPlain(String(values[body.id] ?? '').replace(/&#(?:160|x0*a0);/gi, ' ')));
    return hasTitle || hasBody ? '' : title ? 'Add a title or write something before saving.' : 'Write something before saving.';
  }
  const details = collection.fields.filter((field) => field.type !== 'date' && field.type !== 'time');
  const fields = details.length ? details : collection.fields;
  const filled = fields.some((field) => {
    const value = values[field.id];
    if (field.type === 'richtext') return hasWords(richTextToPlain(String(value ?? '')));
    if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
    return value === true || hasWords(value);
  });
  return filled ? '' : 'Add some details before saving.';
}
