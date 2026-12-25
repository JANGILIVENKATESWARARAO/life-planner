import { ChartOptions, ChartSort, DataRow, GroupBy, Measure, MEASURES, SORTS } from './chart-engine';
import { CellValue, Collection, Field, PlannerRecord, fieldOf, firstField, pick } from './model';
import { readValue } from './fields';

export function goalProgress(records: readonly PlannerRecord[], collection: Collection | undefined): { achieved: number; total: number } {
  const achievedField = collection?.fields.find((field) => field.type === 'checkbox' && field.id === 'done') ?? firstField(collection, 'checkbox');
  const achieved = achievedField ? records.filter((record) => readValue(record.values[achievedField.id], 'checkbox') === true).length : 0;
  return { achieved, total: records.length };
}

/** Chart kinds a chart block can draw. */
export const CHART_TYPES = ['bar', 'stackedBar', 'multiBar', 'horizontalBar', 'line', 'doughnut', 'progress', 'ring'] as const;
export type ChartType = (typeof CHART_TYPES)[number];
export const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: 'Bar', stackedBar: 'Stacked bar', multiBar: 'Multi bar', horizontalBar: 'Horizontal bar', line: 'Line',
  doughnut: 'Doughnut', progress: 'Progress bars', ring: 'Spinning ring',
};

/** Time buckets for "Group by". Fields are stored as "field:<id>". */
export const TIME_BUCKETS = ['month', 'week', 'day'] as const;
export const TIME_BUCKET_LABELS: Record<(typeof TIME_BUCKETS)[number], string> = { month: 'Month', week: 'Week', day: 'Day' };

export const isFieldKey = (key: unknown): key is string => typeof key === 'string' && key.startsWith('field:');
export const fieldKey = (field: Field) => `field:${field.id}`;
const fieldFromKey = (collection: Collection | undefined, key: unknown) =>
  isFieldKey(key) ? fieldOf(collection, key.slice(6)) : undefined;

/** Fields that make sensible groups: choices, text, checkboxes and ratings. */
export function groupableFields(collection: Collection | undefined): Field[] {
  return (collection?.fields ?? []).filter((f) => ['select', 'text', 'checkbox', 'rating'].includes(f.type));
}

export function labelOf(value: CellValue | undefined, field: Field): string {
  if (field.type === 'checkbox') return value ? 'Done' : 'Open';
  if (field.type === 'rating') return Number(value) > 0 ? `${value} ★` : 'No rating';
  const text = String(value ?? '').trim();
  return text || 'None';
}

export interface ChartUnit { unit: 'money' | 'number'; suffix: string; }

/** What the chart's numbers mean: money, minutes, or a plain count. */
export function chartUnit(collection: Collection | undefined, settings: Record<string, CellValue>): ChartUnit {
  const valueField = fieldOf(collection, String(settings['valueFieldId'] ?? ''));
  if (!valueField || settings['measure'] === 'count') return { unit: 'number', suffix: '' };
  if (valueField.type === 'money') return { unit: 'money', suffix: '' };
  return { unit: 'number', suffix: /min/i.test(valueField.name) ? 'min' : '' };
}

/**
 * Maps records to the chart engine's rows.
 * The engine groups by "category" and splits by "title", so the chosen fields are put there.
 */
export function chartRows(records: readonly PlannerRecord[], collection: Collection | undefined, settings: Record<string, CellValue>): DataRow[] {
  if (!collection) return [];
  const dateField = fieldOf(collection, String(settings['dateFieldId'] ?? '')) ?? firstField(collection, 'date');
  const valueField = fieldOf(collection, String(settings['valueFieldId'] ?? ''));
  const doneField = firstField(collection, 'checkbox');
  const groupField = fieldFromKey(collection, settings['groupBy']);
  const splitField = fieldFromKey(collection, settings['splitBy']);
  return records.map((r) => {
    const groupLabel = groupField ? labelOf(r.values[groupField.id], groupField) : '';
    const splitLabel = splitField ? labelOf(r.values[splitField.id], splitField) : '';
    return {
      id: r.id,
      // With a field group, the split goes in "title". With a time group, the split goes in "category".
      title: groupField ? splitLabel : '',
      category: groupField ? groupLabel : splitLabel,
      date: dateField ? String(r.values[dateField.id] ?? '') : '',
      amount: valueField ? Number(r.values[valueField.id]) || 0 : 1,
      done: doneField ? Boolean(r.values[doneField.id]) : false,
    };
  });
}

export function chartOptions(collection: Collection | undefined, settings: Record<string, CellValue>): ChartOptions {
  const groupKey = settings['groupBy'];
  const groupField = fieldFromKey(collection, groupKey);
  const splitField = fieldFromKey(collection, settings['splitBy']);
  const type = pick(settings['chartType'], CHART_TYPES, 'bar');
  const canSplit = type === 'stackedBar' || type === 'multiBar' || type === 'line';
  let groupBy: GroupBy;
  if (groupField) groupBy = 'category';
  else groupBy = groupKey === 'week' ? 'week' : groupKey === 'day' ? 'date' : groupKey === 'month' ? 'month' : 'category';
  const stackBy: GroupBy | '' = canSplit && splitField ? (groupField ? 'title' : 'category') : '';
  const hasValue = Boolean(fieldOf(collection, String(settings['valueFieldId'] ?? '')));
  return {
    groupBy,
    stackBy,
    measure: hasValue ? pick(settings['measure'], MEASURES, 'sum') : ('count' as Measure),
    sort: pick(settings['sort'], SORTS, 'auto') as ChartSort,
    limit: Number(settings['limit']) || 6,
  };
}
