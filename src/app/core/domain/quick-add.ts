import { taskPeriodField } from './task-period';
import { addDays, pad, parseIso } from './dates';
import { formatCell } from './fields';
import { CellValue, Collection, Field, blankValues, byOrder, firstField, titleField } from './model';

/* ----------------------------------------------------------------------------
 * Quick add: one line of plain words becomes a record.
 *   "spent 450 food"            -> Expenses, Amount 450, Category Food, today
 *   "yoga 30 min"               -> Workouts, Type Yoga, Minutes 30, today
 *   "call mom tomorrow 5pm"     -> Tasks, Title "Call mom", tomorrow, 17:00
 * The words that pick a collection come from its "quick words".
 * ------------------------------------------------------------------------- */

export interface QuickChip { field: string; value: string; }
export interface QuickParse {
  collection: Collection;
  values: Record<string, CellValue>;
  chips: QuickChip[];
  /** True when no quick word matched and the default collection was used. */
  guessed: boolean;
  /** Set for sleep lines: save into the existing row for this date field instead of adding a new one. */
  mergeOn?: string;
}

const SLEEP_WORDS = new Set(['slept', 'sleep', 'asleep', 'bed', 'bedtime']);
/** "up" only counts inside a sleep line, as in "bed 23:30 up 6:45". */
const WAKE_WORDS = new Set(['woke', 'wake', 'awake', 'wakeup', 'up']);
const STARTS_SLEEP_LINE = new Set([...SLEEP_WORDS, 'woke', 'wake', 'awake', 'wakeup']);
const DURATION_WORDS = new Set(['h', 'hr', 'hrs', 'hour', 'hours', 'min', 'mins', 'minutes']);

/**
 * "11:40pm", "23:40", "7", "7am" as "HH:MM", or '' when it is not a time.
 * A bedtime written without am/pm between 6 and 11 is read as evening ("slept 11:30" is 23:30).
 */
function clockWord(word: string, kind: 'sleep' | 'wake'): string {
  const t = /^(\d{1,2})(?:[:.](\d{2}))?(am|pm)?$/.exec(word);
  if (!t) return '';
  let h = Number(t[1]);
  const m = Number(t[2] ?? '0');
  if (t[3] === 'pm' && h < 12) h += 12;
  if (t[3] === 'am' && h === 12) h = 0;
  if (!t[3] && kind === 'sleep' && h >= 6 && h <= 11) h += 12;
  return h < 24 && m < 60 ? `${pad(h)}:${pad(m)}` : '';
}

/**
 * "slept 23:40 woke 7:10", "bed 11:30pm up 6:45 yesterday": a night in the sleep log.
 * The date is the wake-up date (today unless "yesterday"). One of the two times is enough.
 */
function parseSleepLine(words: string[], collections: readonly Collection[], today: string, currency: string): QuickParse | null {
  const list = byOrder(collections).find((c) => c.fields.some((f) => f.id === 'sleep' && f.type === 'time') && c.fields.some((f) => f.id === 'wake' && f.type === 'time'));
  const cleaned = words.map(clean);
  // Only lines that start with a sleep word, so "set up 3 meetings" stays a task.
  if (!list || !STARTS_SLEEP_LINE.has(cleaned[0])) return null;
  const values = blankValues(list);
  let sleep = '';
  let wake = '';
  let date = today;
  const rest: string[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const w = cleaned[i];
    const kind = SLEEP_WORDS.has(w) ? 'sleep' : WAKE_WORDS.has(w) ? 'wake' : '';
    if (kind) {
      // "slept at 23:40" and "woke up 7" both work.
      let j = i + 1;
      while (j < cleaned.length && ['at', 'up', 'around', 'by'].includes(cleaned[j])) j++;
      // "sleep 7 hours" is a length of sleep, not a clock time.
      const time = j < cleaned.length && !DURATION_WORDS.has(cleaned[j + 1] ?? '') ? clockWord(cleaned[j], kind) : '';
      if (time) {
        if (kind === 'sleep' && !sleep) sleep = time;
        if (kind === 'wake' && !wake) wake = time;
        i = j;
      }
      continue;
    }
    if (w === 'yesterday') { date = addDays(today, -1); continue; }
    if (w === 'today' || w === 'at' || w === 'and') continue;
    rest.push(words[i]);
  }
  if (!sleep && !wake) return null;
  values['date'] = date;
  if (sleep) values['sleep'] = sleep;
  if (wake) values['wake'] = wake;
  const note = list.fields.find((f) => f.id === 'note' && f.type === 'text');
  if (note && rest.length) values[note.id] = capitalize(rest.join(' ').replace(/[.,!?;:]+$/, ''));
  const chips: QuickChip[] = list.fields
    .filter((f) => values[f.id] !== '' && values[f.id] !== 0 && values[f.id] !== false)
    .map((f) => ({ field: f.name, value: formatCell(values[f.id], f, currency) }));
  return { collection: list, values, chips, guessed: false, mergeOn: 'date' };
}

/** Words that only choose the collection and never belong in the title. */
const FILLER = new Set(['spent', 'paid', 'bought', 'expense', 'task', 'todo', 'add', 'event', 'goal', 'log', 'note', 'habit', 'did', 'earned', 'income', 'bill', 'on', 'for', 'at', 'the', 'a', 'an', 'to', 'of']);
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const clean = (word: string) => word.toLowerCase().replace(/^[#@]/, '').replace(/[.,!?;:]+$/, '');
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function pickCollection(words: string[], collections: readonly Collection[]): { collection: Collection | undefined; index: number } {
  const ordered = byOrder(collections);
  for (let i = 0; i < Math.min(words.length, 2); i++) {
    const word = clean(words[i]);
    const found = ordered.find((c) => c.quickWords.some((q) => q.toLowerCase() === word) || c.name.toLowerCase() === word);
    if (found) return { collection: found, index: i };
  }
  const fallback = ordered.find((c) => c.quickWords.includes('*')) ?? ordered[0];
  return { collection: fallback, index: -1 };
}

/** Next date for a weekday name, counting today. */
function nextWeekday(name: string, today: string): string {
  const target = WEEKDAYS.findIndex((d) => d.startsWith(name.slice(0, 3)));
  const now = parseIso(today).getDay();
  return addDays(today, (target - now + 7) % 7);
}

export function parseQuickAdd(text: string, collections: readonly Collection[], today: string, currency = 'INR'): QuickParse | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length || !collections.length) return null;
  const sleepLine = parseSleepLine(words, collections, today, currency);
  if (sleepLine) return sleepLine;
  const { collection, index } = pickCollection(words, collections);
  if (!collection) return null;

  const values = blankValues(collection);
  const used = new Set<number>();
  const set = (field: Field | undefined, value: CellValue, ...wordIndexes: number[]) => {
    if (!field) return false;
    values[field.id] = value;
    wordIndexes.forEach((i) => used.add(i));
    return true;
  };
  const filled = new Set<string>();
  const fill = (field: Field | undefined, value: CellValue, ...wordIndexes: number[]) => {
    if (!field || filled.has(field.id)) return false;
    filled.add(field.id);
    return set(field, value, ...wordIndexes);
  };

  const keyword = index >= 0 ? clean(words[index]) : '';
  // Filler keywords ("spent", "task") only pick the list. Real words ("call", "yoga") stay in the title.
  if (index >= 0 && FILLER.has(keyword)) used.add(index);

  const dateField = firstField(collection, 'date');
  const timeField = firstField(collection, 'time');
  const minutesField = collection.fields.find((f) => f.type === 'number' && /min/i.test(f.name));
  const moneyField = firstField(collection, 'money');
  const numberField = collection.fields.find((f) => f.type === 'number' && f !== minutesField);
  const ratingField = firstField(collection, 'rating');
  const checkField = firstField(collection, 'checkbox');
  // The picker owns this field, so titles like “Morning walk” keep every word.
  const period = taskPeriodField(collection);
  const selects = collection.fields.filter((f) => f.type === 'select' && f !== period);

  // Pass 1 reads dates, times and durations. Pass 2 reads amounts, ratings and choices,
  // so "ran 5k 1.5 hours" takes 90 minutes and keeps "5k" in the title.
  const readWord = (raw: string, i: number, pass: 1 | 2) => {
    if (used.has(i)) return;
    const w = clean(raw);
    const next = words[i + 1] ? clean(words[i + 1]) : '';
    if (pass === 2) return readValueWord(raw, w, next, i);
    // Dates
    if (dateField && !filled.has(dateField.id)) {
      if (w === 'today') return void fill(dateField, today, i);
      if (w === 'tomorrow' || w === 'tmrw') return void fill(dateField, addDays(today, 1), i);
      if (w === 'yesterday') return void fill(dateField, addDays(today, -1), i);
      if (WEEKDAYS.some((d) => d === w || d.slice(0, 3) === w)) return void fill(dateField, nextWeekday(w, today), i);
      const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(w);
      if (iso) return void fill(dateField, `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`, i);
      const dm = /^(\d{1,2})\/(\d{1,2})$/.exec(w);
      if (dm) return void fill(dateField, `${today.slice(0, 4)}-${pad(dm[2])}-${pad(dm[1])}`, i);
      const monthHere = MONTHS.indexOf(w.slice(0, 3));
      if (monthHere >= 0 && /^\d{1,2}$/.test(next)) {
        return void fill(dateField, `${today.slice(0, 4)}-${pad(monthHere + 1)}-${pad(next)}`, i, i + 1);
      }
      if (/^\d{1,2}$/.test(w) && MONTHS.indexOf(next.slice(0, 3)) >= 0) {
        return void fill(dateField, `${today.slice(0, 4)}-${pad(MONTHS.indexOf(next.slice(0, 3)) + 1)}-${pad(w)}`, i, i + 1);
      }
    }
    // Times: 5pm, 5:30pm, 17:30, "at 9"
    if (timeField && !filled.has(timeField.id)) {
      const t = /^(\d{1,2})(?::(\d{2}))?(am|pm)$/.exec(w) ?? (/^\d{1,2}:\d{2}$/.test(w) ? /^(\d{1,2}):(\d{2})()$/.exec(w) : null);
      if (t) {
        let h = Number(t[1]);
        if (t[3] === 'pm' && h < 12) h += 12;
        if (t[3] === 'am' && h === 12) h = 0;
        if (h < 24) return void fill(timeField, `${pad(h)}:${t[2] ?? '00'}`, i);
      }
      if (w === 'at' && /^\d{1,2}$/.test(next)) return void fill(timeField, `${pad(Number(next))}:00`, i, i + 1);
    }
    // Durations: 30 min, 30min, 1h, 1.5 hours
    const duration = /^(\d+(?:\.\d+)?)(min|mins|minutes|m|h|hr|hrs|hour|hours)?$/.exec(w);
    if (minutesField && duration) {
      const unit = duration[2] ?? (/^(min|mins|minutes|m|h|hr|hrs|hour|hours)$/.test(next) ? next : '');
      if (unit) {
        const minutes = /^h/.test(unit) ? Math.round(Number(duration[1]) * 60) : Number(duration[1]);
        return void fill(minutesField, minutes, ...(duration[2] ? [i] : [i, i + 1]));
      }
    }
  };
  const readValueWord = (raw: string, w: string, next: string, i: number) => {
    // Money and numbers: 450, ₹450, 1.2k. A bare number falls back to minutes ("walk 40").
    const amount = /^[₹$€£]?(\d+(?:\.\d+)?)(k)?$/.exec(w);
    if (amount) {
      const n = Number(amount[1]) * (amount[2] ? 1000 : 1);
      if (fill(moneyField, n, i) || fill(numberField, n, i) || (!amount[2] && fill(minutesField, n, i))) return;
    }
    // Ratings: 4*, ★★★★
    if (ratingField && (/^[1-5]\*$/.test(w) || /^★{1,5}$/.test(raw))) {
      return void fill(ratingField, raw.startsWith('★') ? raw.length : Number(w[0]), i);
    }
    if (checkField && (w === 'done' || (w === 'paid' && keyword !== 'paid'))) return void fill(checkField, true, i);
    // Choices, including two-word choices like "Morning walk"
    for (const field of selects) {
      if (filled.has(field.id)) continue;
      const two = `${w} ${next}`;
      const option = field.options.find((o) => o.toLowerCase() === two) ?? field.options.find((o) => o.toLowerCase() === w);
      if (option) {
        const span = option.toLowerCase() === two ? [i, i + 1] : [i];
        return void fill(field, option, ...span);
      }
    }
  };
  words.forEach((raw, i) => readWord(raw, i, 1));
  words.forEach((raw, i) => readWord(raw, i, 2));

  // The keyword itself may be a choice, as in "yoga 30 min".
  if (keyword && !FILLER.has(keyword)) {
    for (const field of selects) {
      const option = field.options.find((o) => o.toLowerCase() === keyword);
      if (option && !filled.has(field.id)) fill(field, option);
    }
  }

  const title = titleField(collection);
  if (title && title.type === 'text') {
    const rest = words.filter((_, i) => !used.has(i));
    // Drop leading filler like "for" in "spent 450 for lunch".
    while (rest.length && FILLER.has(clean(rest[0]))) rest.shift();
    let text = rest.join(' ').replace(/[.,!?;:]+$/, '').trim();
    if (!text && keyword && !FILLER.has(keyword)) text = capitalize(keyword);
    if (!text) {
      const chosen = selects.map((f) => String(values[f.id] ?? '')).find(Boolean);
      if (chosen) text = chosen;
    }
    values[title.id] = capitalize(text);
  }
  if (dateField && !filled.has(dateField.id)) values[dateField.id] = today;

  const chips: QuickChip[] = collection.fields
    .filter((f) => values[f.id] !== '' && values[f.id] !== 0 && values[f.id] !== false)
    .map((f) => ({ field: f.name, value: formatCell(values[f.id], f, currency) }));
  return { collection, values, chips, guessed: index < 0 };
}
