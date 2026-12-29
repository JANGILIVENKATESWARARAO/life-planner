import { CHART_TYPE_LABELS, CHART_TYPES, ChartType, TIME_BUCKET_LABELS, TIME_BUCKETS, fieldKey, groupableFields } from './chart-adapter';
import { MEASURE_LABEL, MEASURES, SORT_LABEL, SORTS } from './chart-engine';
import { DATE_RANGE_LABELS, DATE_RANGES } from './dates';
import { INSIGHT_CARDS } from './insight-cards';
import { SLEEP_DEFAULTS } from './sleep';
import { BlockType, CellValue, Collection, FieldType, firstField } from './model';

/* ----------------------------------------------------------------------------
 * Every block type declares its settings here. The settings panel is built from
 * this list, so a new block type needs no new form code.
 * ------------------------------------------------------------------------- */

export interface Choice { value: string; label: string; }

export type SettingKind = 'text' | 'textarea' | 'number' | 'toggle' | 'select' | 'field' | 'group' | 'fields' | 'palette';

export interface SettingDef {
  key: string;
  label: string;
  kind: SettingKind;
  /** Fixed choices for "select". */
  choices?: Choice[];
  /** Field types allowed for "field" and "group". */
  fieldTypes?: FieldType[];
  /** Label of the empty choice, when empty is allowed (e.g. "Count records"). */
  emptyLabel?: string;
  hint?: string;
  /** Show this setting only when it matters. */
  showIf?: (settings: Record<string, CellValue>) => boolean;
}

export interface BlockDef {
  type: BlockType;
  label: string;
  description: string;
  icon: string;
  needsCollection: boolean;
  defaultWidth: 3 | 4 | 6 | 8 | 12;
  settings: SettingDef[];
  /** Sensible starting settings for a collection. */
  defaults: (collection: Collection | undefined) => Record<string, CellValue>;
}

const choices = <T extends string>(values: readonly T[], labels: Record<T, string>): Choice[] => values.map((value) => ({ value, label: labels[value] }));
const isChart = (...types: ChartType[]) => (s: Record<string, CellValue>) => types.includes(s['chartType'] as ChartType);

export const PALETTES = ['calm', 'warm', 'cool', 'vivid', 'mono'] as const;
export const PALETTE_LABELS: Record<(typeof PALETTES)[number], string> = { calm: 'Calm', warm: 'Warm', cool: 'Cool', vivid: 'Vivid', mono: 'Mono' };
export const HEIGHT_CHOICES: Choice[] = [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large' }];

const RANGE: SettingDef = { key: 'range', label: 'Dates to show', kind: 'select', choices: choices(DATE_RANGES, DATE_RANGE_LABELS) };
const DATE_FIELD: SettingDef = { key: 'dateFieldId', label: 'Date field', kind: 'field', fieldTypes: ['date'], emptyLabel: 'No date field' };
const SORT_FIELD: SettingDef = { key: 'sortFieldId', label: 'Sort by', kind: 'field', emptyLabel: 'Date, then time' };
const SORT_DIR: SettingDef = { key: 'sortDir', label: 'Order', kind: 'select', choices: [{ value: 'asc', label: 'Smallest or oldest first' }, { value: 'desc', label: 'Biggest or newest first' }] };
const VALUE_FIELD: SettingDef = { key: 'valueFieldId', label: 'Number to add up', kind: 'field', fieldTypes: ['number', 'money', 'rating'], emptyLabel: 'Count records' };
const MEASURE: SettingDef = { key: 'measure', label: 'How to combine', kind: 'select', choices: choices(MEASURES, MEASURE_LABEL), showIf: (s) => Boolean(s['valueFieldId']) };

const dateId = (c: Collection | undefined) => firstField(c, 'date')?.id ?? '';
const valueId = (c: Collection | undefined) => firstField(c, 'money', 'number')?.id ?? '';

export const BLOCK_DEFS: Record<BlockType, BlockDef> = {
  today: {
    type: 'today', label: 'Day overview', description: 'The date, your progress, and a stone for each list that fills as you finish things.',
    icon: 'sun', needsCollection: false, defaultWidth: 12, settings: [], defaults: () => ({}),
  },
  checklist: {
    type: 'checklist', label: 'Checklist', description: 'Tick things off. Great for tasks, schedules and bills.',
    icon: 'check', needsCollection: true, defaultWidth: 6,
    settings: [RANGE, DATE_FIELD, { key: 'hideDone', label: 'Hide finished items', kind: 'toggle' }, { key: 'showAdd', label: 'Show the add row', kind: 'toggle' }, SORT_FIELD, SORT_DIR,
      { key: 'pageSize', label: 'Items per page', kind: 'select', choices: ['5', '8', '12', '20'].map((v) => ({ value: v, label: v })) }],
    defaults: (c) => ({ range: 'all', dateFieldId: dateId(c), hideDone: false, showAdd: true, sortFieldId: '', sortDir: 'asc', pageSize: '8' }),
  },
  table: {
    type: 'table', label: 'Table', description: 'Rows and columns with sorting, search, totals and pages.',
    icon: 'table', needsCollection: true, defaultWidth: 12,
    settings: [{ key: 'columns', label: 'Columns, in order', kind: 'fields' }, RANGE, DATE_FIELD, SORT_FIELD, SORT_DIR,
      { key: 'pageSize', label: 'Rows per page', kind: 'select', choices: ['5', '10', '20', '50'].map((v) => ({ value: v, label: v })) },
      { key: 'striped', label: 'Striped rows', kind: 'toggle' }, { key: 'searchable', label: 'Search box', kind: 'toggle' },
      { key: 'totalRow', label: 'Total row for money and numbers', kind: 'toggle' },
      { key: 'density', label: 'Row height', kind: 'select', choices: [{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }] }],
    defaults: (c) => ({ columns: (c?.fields ?? []).slice(0, 5).map((f) => f.id).join(','), range: 'all', dateFieldId: dateId(c), sortFieldId: dateId(c), sortDir: 'desc', pageSize: '5', striped: true, searchable: true, totalRow: true, density: 'comfortable' }),
  },
  chart: {
    type: 'chart', label: 'Chart', description: 'Line, bar, stacked bar, multi bar, horizontal bar, doughnut, progress bars or a spinning ring.',
    icon: 'chart', needsCollection: true, defaultWidth: 6,
    settings: [
      { key: 'chartType', label: 'Chart type', kind: 'select', choices: choices(CHART_TYPES, CHART_TYPE_LABELS) },
      { key: 'groupBy', label: 'Group by', kind: 'group', showIf: (s) => s['chartType'] !== 'ring' },
      { key: 'splitBy', label: 'Split into', kind: 'group', emptyLabel: 'No split', showIf: isChart('stackedBar', 'multiBar', 'line') },
      VALUE_FIELD, MEASURE, RANGE, DATE_FIELD,
      { key: 'target', label: 'Target', kind: 'number', hint: 'Progress bars and the ring fill up to this number.', showIf: isChart('progress', 'ring') },
      { key: 'limit', label: 'Most groups to show', kind: 'number', showIf: (s) => s['chartType'] !== 'ring' && s['chartType'] !== 'line' },
      { key: 'sort', label: 'Group order', kind: 'select', choices: choices(SORTS, SORT_LABEL), showIf: (s) => s['chartType'] !== 'ring' && s['chartType'] !== 'line' },
      { key: 'palette', label: 'Colours', kind: 'palette' },
      { key: 'height', label: 'Height', kind: 'select', choices: HEIGHT_CHOICES, showIf: (s) => !['progress', 'ring', 'doughnut'].includes(String(s['chartType'])) },
      { key: 'legend', label: 'Show legend', kind: 'toggle', showIf: isChart('stackedBar', 'multiBar', 'line', 'doughnut') },
      { key: 'values', label: 'Show values on bars', kind: 'toggle', showIf: isChart('bar', 'stackedBar', 'multiBar', 'horizontalBar') },
      { key: 'smooth', label: 'Smooth line', kind: 'toggle', showIf: isChart('line') },
      { key: 'fill', label: 'Fill under the line', kind: 'toggle', showIf: isChart('line') },
    ],
    defaults: (c) => {
      const group = groupableFields(c).find((f) => f.type === 'select');
      return { chartType: 'bar', groupBy: group ? fieldKey(group) : 'month', splitBy: '', valueFieldId: valueId(c), measure: 'sum', range: 'all', dateFieldId: dateId(c), target: 0, limit: 6, sort: 'auto', palette: 'calm', height: 'm', legend: true, values: false, smooth: true, fill: true };
    },
  },
  stat: {
    type: 'stat', label: 'Big number', description: 'One number that matters, like money spent this month.',
    icon: 'hash', needsCollection: true, defaultWidth: 3,
    settings: [VALUE_FIELD, MEASURE, RANGE, DATE_FIELD, { key: 'target', label: 'Target (optional)', kind: 'number' }, { key: 'caption', label: 'Caption', kind: 'text' }],
    defaults: (c) => ({ valueFieldId: valueId(c), measure: 'sum', range: 'thisMonth', dateFieldId: dateId(c), target: 0, caption: '' }),
  },
  counter: {
    type: 'counter', label: 'Daily counter', description: 'Tap to count something each day, like glasses of water.',
    icon: 'drop', needsCollection: true, defaultWidth: 4,
    settings: [{ key: 'valueFieldId', label: 'Number to count', kind: 'field', fieldTypes: ['number'] }, DATE_FIELD, { key: 'goal', label: 'Daily goal', kind: 'number' },
      { key: 'symbol', label: 'Symbol', kind: 'select', choices: [{ value: 'glass', label: 'Glasses' }, { value: 'dot', label: 'Dots' }, { value: 'bar', label: 'Bars' }] }],
    defaults: (c) => ({ valueFieldId: firstField(c, 'number')?.id ?? '', dateFieldId: dateId(c), goal: 8, symbol: 'glass' }),
  },
  habits: {
    type: 'habits', label: 'Habit grid', description: 'One row per habit, one box per day of the week.',
    icon: 'grid', needsCollection: true, defaultWidth: 8,
    settings: [{ key: 'habitFieldId', label: 'Habit choice field', kind: 'field', fieldTypes: ['select'], hint: 'Each choice becomes a row. Add habits as choices in Settings.' }, DATE_FIELD],
    defaults: (c) => ({ habitFieldId: firstField(c, 'select')?.id ?? '', dateFieldId: dateId(c) }),
  },
  board: {
    type: 'board', label: 'Board', description: 'Cards in columns. Drag a card to move it to another column.',
    icon: 'columns', needsCollection: true, defaultWidth: 12,
    settings: [{ key: 'groupFieldId', label: 'Columns from', kind: 'field', fieldTypes: ['select'] }, { key: 'columns', label: 'Shown on each card', kind: 'fields' }, RANGE, DATE_FIELD],
    defaults: (c) => ({ groupFieldId: firstField(c, 'select')?.id ?? '', columns: (c?.fields ?? []).filter((f) => f.type !== 'select').slice(1, 3).map((f) => f.id).join(','), range: 'all', dateFieldId: dateId(c) }),
  },
  calendar: {
    type: 'calendar', label: 'Calendar', description: 'A month view. Click a day to see or add what is on it.',
    icon: 'calendar', needsCollection: true, defaultWidth: 12,
    settings: [DATE_FIELD, { key: 'hideGoogle', label: 'Hide Google Calendar events', kind: 'toggle' }],
    defaults: (c) => ({ dateFieldId: dateId(c) }),
  },
  gallery: {
    type: 'gallery', label: 'Gallery', description: 'Pictures with a caption. Made for a vision board.',
    icon: 'image', needsCollection: true, defaultWidth: 12,
    settings: [{ key: 'imageFieldId', label: 'Picture link field', kind: 'field', fieldTypes: ['url'], emptyLabel: 'No pictures' },
      { key: 'groupFieldId', label: 'Label field', kind: 'field', fieldTypes: ['select', 'text'], emptyLabel: 'None' },
      { key: 'size', label: 'Card size', kind: 'select', choices: [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large' }] }],
    defaults: (c) => ({ imageFieldId: firstField(c, 'url')?.id ?? '', groupFieldId: firstField(c, 'select')?.id ?? '', size: 'm' }),
  },
  note: {
    type: 'note', label: 'Note', description: 'Free text: a quote, a plan, a reminder.',
    icon: 'note', needsCollection: false, defaultWidth: 4,
    settings: [{ key: 'text', label: 'Text', kind: 'textarea' }, { key: 'size', label: 'Text size', kind: 'select', choices: [{ value: 'body', label: 'Normal' }, { value: 'large', label: 'Large' }] }],
    defaults: () => ({ text: 'Write anything here.', size: 'body' }),
  },
  insights: {
    type: 'insights', label: 'Insights card', description: 'Choose one card for spending, tasks, check-ins, or your diary streak.',
    icon: 'sparkle', needsCollection: false, defaultWidth: 6,
    settings: [{ key: 'card', label: 'Card', kind: 'select', choices: [...INSIGHT_CARDS] }],
    defaults: () => ({ card: 'overview' }),
  },
  focus: {
    type: 'focus', label: 'Focus timer', description: 'Pomodoro, 52 / 17, deep work, Kaizen or your own timer. Every session is saved.',
    icon: 'timer', needsCollection: false, defaultWidth: 6, settings: [], defaults: () => ({}),
  },
  focusStats: {
    type: 'focusStats', label: 'Focus stats', description: 'Focus minutes today and this week, your streak and how well you focused.',
    icon: 'chart', needsCollection: false, defaultWidth: 6,
    settings: [{ key: 'goal', label: 'Daily focus goal (minutes)', kind: 'number' }], defaults: () => ({ goal: 120 }),
  },
  kaizen: {
    type: 'kaizen', label: 'Kaizen', description: 'One small improvement a day. Tick it off and note what you learned.',
    icon: 'target', needsCollection: false, defaultWidth: 6, settings: [], defaults: () => ({}),
  },
  notebook: {
    type: 'notebook', label: 'Notebook', description: 'Notes with headings, lists, checklists and links.',
    icon: 'notebook', needsCollection: true, defaultWidth: 12, settings: [], defaults: () => ({}),
  },
  assistant: {
    type: 'assistant', label: 'Groot', description: 'Chat with Groot, your assistant, using an AI model of your choice. It can read your planner if you allow it.',
    icon: 'bot', needsCollection: false, defaultWidth: 12, settings: [], defaults: () => ({}),
  },
  diary: {
    type: 'diary', label: 'Diary', description: 'One page a day, with mood and "on this day" from past years.',
    icon: 'book', needsCollection: true, defaultWidth: 12, settings: [], defaults: () => ({}),
  },
  sleep: {
    type: 'sleep', label: 'Sleep log', description: 'Track bedtime, wake-up time and overnight sleep.',
    icon: 'clock', needsCollection: true, defaultWidth: 12,
    settings: [
      { key: 'bedtime', label: 'Target bedtime', kind: 'text', hint: '24-hour time, for example 23:00.' },
      { key: 'wakeTime', label: 'Target wake-up time', kind: 'text', hint: '24-hour time, for example 07:30.' },
    ],
    defaults: () => ({ ...SLEEP_DEFAULTS }),
  },
  savings: {
    type: 'savings', label: 'Savings', description: 'Everything you have saved: bank accounts, FDs, RDs, stocks and SIPs, by type and by bank.',
    icon: 'coins', needsCollection: true, defaultWidth: 12,
    settings: [
      { key: 'valueFieldId', label: 'Current value', kind: 'field', fieldTypes: ['money', 'number'] },
      { key: 'investedFieldId', label: 'Amount invested', kind: 'field', fieldTypes: ['money', 'number'], emptyLabel: 'Not used', hint: 'Used to show your gain or loss.' },
      { key: 'typeFieldId', label: 'Type field', kind: 'field', fieldTypes: ['select'], emptyLabel: 'No type' },
      { key: 'placeFieldId', label: 'Bank or platform field', kind: 'field', fieldTypes: ['text', 'select'], emptyLabel: 'None' },
      { key: 'maturityFieldId', label: 'Maturity date field', kind: 'field', fieldTypes: ['date'], emptyLabel: 'None' },
      { key: 'dateFieldId', label: 'Last updated field', kind: 'field', fieldTypes: ['date'], emptyLabel: 'None' },
      { key: 'goal', label: 'Savings goal (optional)', kind: 'number' },
    ],
    defaults: (c) => {
      const has = (id: string, ...types: FieldType[]) => c?.fields.find((f) => f.id === id && types.includes(f.type))?.id;
      const maturity = has('maturity', 'date') ?? '';
      return {
        valueFieldId: has('amount', 'money', 'number') ?? valueId(c),
        investedFieldId: has('invested', 'money', 'number') ?? '',
        typeFieldId: has('type', 'select') ?? firstField(c, 'select')?.id ?? '',
        placeFieldId: has('place', 'text', 'select') ?? '',
        maturityFieldId: maturity,
        dateFieldId: has('date', 'date') ?? c?.fields.find((f) => f.type === 'date' && f.id !== maturity)?.id ?? '',
        goal: 0,
      };
    },
  },
  embed: {
    type: 'embed', label: 'Web page', description: 'Show another website, like your own app, inside this page.',
    icon: 'globe', needsCollection: false, defaultWidth: 12,
    settings: [
      { key: 'url', label: 'Web address', kind: 'text', hint: 'Starts with https://. Some sites do not allow being shown inside other sites.' },
      { key: 'height', label: 'Height', kind: 'select', choices: [{ value: 'screen', label: 'Fill the screen' }, { value: 'tall', label: 'Tall' }, { value: 'medium', label: 'Medium' }] },
    ],
    defaults: () => ({ url: '', height: 'screen' }),
  },
};

export const ADDABLE_BLOCKS: BlockType[] = ['checklist', 'table', 'chart', 'stat', 'counter', 'habits', 'board', 'calendar', 'gallery', 'note', 'today', 'embed', 'insights', 'savings', 'focus', 'focusStats', 'kaizen'];

/** Choices for a "group" setting: time buckets plus groupable fields. */
export function groupChoices(collection: Collection | undefined, includeTime: boolean, emptyLabel?: string): Choice[] {
  const list: Choice[] = [];
  if (emptyLabel) list.push({ value: '', label: emptyLabel });
  if (includeTime) list.push(...TIME_BUCKETS.map((b) => ({ value: b, label: `By ${TIME_BUCKET_LABELS[b].toLowerCase()}` })));
  list.push(...groupableFields(collection).map((f) => ({ value: fieldKey(f), label: f.name })));
  return list;
}

/** Choices for a "field" setting. */
export function fieldChoices(collection: Collection | undefined, def: SettingDef): Choice[] {
  const fields = (collection?.fields ?? []).filter((f) => !def.fieldTypes || def.fieldTypes.includes(f.type));
  const list = fields.map((f) => ({ value: f.id, label: f.name }));
  return def.emptyLabel ? [{ value: '', label: def.emptyLabel }, ...list] : list;
}

export function visibleSettings(def: BlockDef, settings: Record<string, CellValue>): SettingDef[] {
  return def.settings.filter((s) => !s.showIf || s.showIf(settings));
}
