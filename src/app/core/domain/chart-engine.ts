/**
 * Pure maths for tab widgets: grouping rows, chart series, SVG geometry and table paging.
 * No Angular imports, so the same code is unit tested and reused by the clickable preview.
 */

/** One row a widget can read. Every data source is mapped to this shape. */
export interface DataRow {
  id: string;
  title: string;
  date: string;
  category: string;
  amount: number;
  done: boolean;
}

export const GROUP_BYS = ['category', 'month', 'week', 'date', 'title', 'status'] as const;
export type GroupBy = (typeof GROUP_BYS)[number];
export const GROUP_LABEL: Record<GroupBy, string> = {
  category: 'Category', month: 'Month', week: 'Week', date: 'Day', title: 'Name', status: 'Done / open',
};
export const MEASURES = ['sum', 'count', 'average', 'max', 'min'] as const;
export type Measure = (typeof MEASURES)[number];
export const MEASURE_LABEL: Record<Measure, string> = {
  sum: 'Total', count: 'Count of rows', average: 'Average', max: 'Highest', min: 'Lowest',
};
export const RANGES = ['all', 'thisMonth', 'lastMonth', 'last30', 'last90', 'thisYear'] as const;
export type DateRange = (typeof RANGES)[number];
export const RANGE_LABEL: Record<DateRange, string> = {
  all: 'All time', thisMonth: 'This month', lastMonth: 'Last month', last30: 'Last 30 days', last90: 'Last 90 days', thisYear: 'This year',
};
export const SORTS = ['auto', 'value-desc', 'value-asc', 'label'] as const;
export type ChartSort = (typeof SORTS)[number];
export const SORT_LABEL: Record<ChartSort, string> = {
  auto: 'Automatic', 'value-desc': 'Biggest first', 'value-asc': 'Smallest first', label: 'A to Z',
};
const TIME_GROUPS: readonly GroupBy[] = ['month', 'week', 'date'];
export const isTimeGroup = (by: GroupBy | '') => by !== '' && TIME_GROUPS.includes(by);

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
function weekStartIso(iso: string): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIso(d);
}

/** The group a row falls into, with a readable label. */
export function groupOf(row: DataRow, by: GroupBy): { key: string; label: string } {
  switch (by) {
    case 'category': {
      const key = row.category.trim() || 'Uncategorized';
      return { key, label: key };
    }
    case 'title': {
      const key = row.title.trim() || 'Untitled';
      return { key, label: key };
    }
    case 'status':
      return row.done ? { key: '1', label: 'Done' } : { key: '0', label: 'Open' };
    case 'month': {
      if (!row.date) return { key: '', label: 'No date' };
      const key = row.date.slice(0, 7);
      return { key, label: parseIso(`${key}-01`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }) };
    }
    case 'week': {
      if (!row.date) return { key: '', label: 'No date' };
      const key = weekStartIso(row.date);
      return { key, label: parseIso(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
    }
    case 'date':
      if (!row.date) return { key: '', label: 'No date' };
      return { key: row.date, label: parseIso(row.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
  }
}

export function aggregate(values: readonly number[], measure: Measure): number {
  if (measure === 'count') return values.length;
  if (values.length === 0) return 0;
  switch (measure) {
    case 'sum': return Math.round(values.reduce((a, v) => a + v * 100, 0)) / 100;
    case 'average': return Math.round((values.reduce((a, v) => a + v, 0) / values.length) * 100) / 100;
    case 'max': return Math.max(...values);
    case 'min': return Math.min(...values);
  }
}

/** Keeps rows inside a date range and, when set, one category. Rows without a date only pass "All time". */
export function filterRows(rows: readonly DataRow[], range: DateRange, category: string, today: string): DataRow[] {
  const month = today.slice(0, 7);
  const lastMonthDate = parseIso(`${month}-01`);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonth = toIso(lastMonthDate).slice(0, 7);
  const daysAgo = (n: number) => { const d = parseIso(today); d.setDate(d.getDate() - n); return toIso(d); };
  const inRange = (date: string): boolean => {
    if (range === 'all') return true;
    if (!date) return false;
    switch (range) {
      case 'thisMonth': return date.startsWith(month);
      case 'lastMonth': return date.startsWith(lastMonth);
      case 'last30': return date > daysAgo(30) && date <= today;
      case 'last90': return date > daysAgo(90) && date <= today;
      case 'thisYear': return date.startsWith(today.slice(0, 4));
    }
  };
  const wanted = category.trim().toLowerCase();
  return rows.filter((r) => inRange(r.date) && (!wanted || r.category.trim().toLowerCase() === wanted));
}

export interface Series { key: string; label: string; values: number[]; }
export interface ChartData { keys: string[]; labels: string[]; series: Series[]; totals: number[]; grandTotal: number; max: number; }
export interface ChartOptions { groupBy: GroupBy; stackBy: GroupBy | ''; measure: Measure; sort: ChartSort; limit: number; }

/**
 * Builds labels and one or more series. Time groups stay in date order.
 * Other groups keep the top `limit` and fold the rest into "Other".
 */
export function buildChart(rows: readonly DataRow[], o: ChartOptions): ChartData {
  const groups = new Map<string, { label: string; rows: DataRow[] }>();
  for (const row of rows) {
    const g = groupOf(row, o.groupBy);
    if (!groups.has(g.key)) groups.set(g.key, { label: g.label, rows: [] });
    groups.get(g.key)!.rows.push(row);
  }
  let entries = [...groups.entries()].map(([key, g]) => ({ key, label: g.label, rows: g.rows, value: aggregate(g.rows.map((r) => r.amount), o.measure) }));
  const time = isTimeGroup(o.groupBy);
  const sort = o.sort === 'auto' ? (time ? 'label' : 'value-desc') : o.sort;
  if (sort === 'label') entries.sort((a, b) => (time ? a.key.localeCompare(b.key) : a.label.localeCompare(b.label)));
  if (sort === 'value-desc') entries.sort((a, b) => b.value - a.value);
  if (sort === 'value-asc') entries.sort((a, b) => a.value - b.value);
  const limit = Math.max(1, Math.floor(o.limit || 0)) || 12;
  if (entries.length > limit) {
    if (time) entries = entries.slice(-limit);
    else {
      const rest = entries.slice(limit - 1);
      const restRows = rest.flatMap((e) => e.rows);
      entries = [...entries.slice(0, limit - 1), { key: '__other', label: 'Other', rows: restRows, value: aggregate(restRows.map((r) => r.amount), o.measure) }];
    }
  }
  const keys = entries.map((e) => e.key);
  const labels = entries.map((e) => e.label);
  let series: Series[];
  if (o.stackBy && o.stackBy !== o.groupBy) {
    const stackKeys = new Map<string, string>();
    const stackTotals = new Map<string, number>();
    for (const e of entries) for (const r of e.rows) {
      const s = groupOf(r, o.stackBy);
      stackKeys.set(s.key, s.label);
      stackTotals.set(s.key, (stackTotals.get(s.key) ?? 0) + Math.abs(r.amount));
    }
    const order = [...stackKeys.keys()].sort((a, b) => (isTimeGroup(o.stackBy) ? a.localeCompare(b) : (stackTotals.get(b) ?? 0) - (stackTotals.get(a) ?? 0)));
    series = order.map((sk) => ({
      key: sk,
      label: stackKeys.get(sk) ?? sk,
      values: entries.map((e) => {
        const inStack = e.rows.filter((r) => groupOf(r, o.stackBy as GroupBy).key === sk);
        return inStack.length || o.measure === 'count' ? aggregate(inStack.map((r) => r.amount), o.measure) : 0;
      }),
    }));
  } else {
    series = [{ key: 'value', label: MEASURE_LABEL[o.measure], values: entries.map((e) => e.value) }];
  }
  const totals = keys.map((_, i) => Math.round(series.reduce((a, s) => a + s.values[i] * 100, 0)) / 100);
  const grandTotal = aggregate(rows.map((r) => r.amount), o.measure);
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  return { keys, labels, series, totals, grandTotal, max };
}

/** A round axis maximum: 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (value <= step * power) return step * power;
  return 10 * power;
}
/** Evenly spaced axis ticks from 0 to a round maximum, with round steps (62.5 never shows up). */
export function ticks(max: number, count = 4): number[] {
  const top = niceMax(max);
  const isNice = (step: number) => {
    const m = step / 10 ** Math.floor(Math.log10(step));
    return [1, 2, 2.5, 5].some((n) => Math.abs(m - n) < 1e-9) && (top < 10 || Number.isInteger(step));
  };
  const steps = [count, 5, 4, 3, 2].find((n) => isNice(top / n)) ?? count;
  return Array.from({ length: steps + 1 }, (_, i) => Math.round((top / steps) * i * 100) / 100);
}
export type Point = readonly [number, number];
/** Straight or smooth path through points. Smooth uses Catmull-Rom with clamped control points so lines never overshoot the chart. */
export function linePath(points: readonly Point[], smooth: boolean, minY = -Infinity, maxY = Infinity): string {
  if (points.length === 0) return '';
  const f = (n: number) => Math.round(n * 10) / 10;
  if (points.length === 1 || !smooth) return points.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])},${f(p[1])}`).join(' ');
  const clamp = (y: number) => Math.min(maxY, Math.max(minY, y));
  let d = `M${f(points[0][0])},${f(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, clamp(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, clamp(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}
export function areaPath(points: readonly Point[], baseY: number, smooth: boolean, minY = -Infinity): string {
  if (points.length === 0) return '';
  const line = linePath(points, smooth, minY, baseY);
  const f = (n: number) => Math.round(n * 10) / 10;
  return `${line} L${f(points[points.length - 1][0])},${f(baseY)} L${f(points[0][0])},${f(baseY)} Z`;
}

export interface Segment { index: number; start: number; end: number; value: number; percent: number; path: string; }
const polar = (cx: number, cy: number, r: number, angle: number): Point => [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
/** One doughnut slice between two angles (radians, 0 = 12 o'clock, clockwise). */
export function arcPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const sweep = Math.min(end - start, Math.PI * 2 - 0.0001);
  const a0 = start - Math.PI / 2;
  const a1 = a0 + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const f = (n: number) => Math.round(n * 100) / 100;
  const [x0, y0] = polar(cx, cy, outer, a0);
  const [x1, y1] = polar(cx, cy, outer, a1);
  const [x2, y2] = polar(cx, cy, inner, a1);
  const [x3, y3] = polar(cx, cy, inner, a0);
  return `M${f(x0)},${f(y0)} A${outer},${outer} 0 ${large} 1 ${f(x1)},${f(y1)} L${f(x2)},${f(y2)} A${inner},${inner} 0 ${large} 0 ${f(x3)},${f(y3)} Z`;
}
/** Slices for positive values, with a small gap between them. */
export function doughnutSegments(values: readonly number[], cx: number, cy: number, outer: number, inner: number, gap = 0.025): Segment[] {
  const positive = values.map((v) => Math.max(0, v));
  const total = positive.reduce((a, v) => a + v, 0);
  if (!total) return [];
  const count = positive.filter((v) => v > 0).length;
  const usable = Math.PI * 2 - (count > 1 ? gap * count : 0);
  let angle = 0;
  const out: Segment[] = [];
  positive.forEach((value, index) => {
    if (!value) return;
    const sweep = (value / total) * usable;
    out.push({ index, start: angle, end: angle + sweep, value, percent: Math.round((value / total) * 1000) / 10, path: arcPath(cx, cy, outer, inner, angle, angle + sweep) });
    angle += sweep + (count > 1 ? gap : 0);
  });
  return out;
}

export const TABLE_COLUMNS = ['title', 'date', 'category', 'amount', 'done'] as const;
export type TableColumn = (typeof TABLE_COLUMNS)[number];
export const COLUMN_LABEL: Record<TableColumn, string> = { title: 'Name', date: 'Date', category: 'Category', amount: 'Amount', done: 'Done' };
/** Reads "title, amount" style text into known columns, in that order, without repeats. */
export function parseColumns(text: string): TableColumn[] {
  const wanted = text.split(',').map((c) => c.trim().toLowerCase());
  const out: TableColumn[] = [];
  for (const w of wanted) {
    const match = TABLE_COLUMNS.find((c) => c === w);
    if (match && !out.includes(match)) out.push(match);
  }
  return out.length ? out : ['title', 'date', 'category', 'amount'];
}
export interface TableQuery { page: number; pageSize: number; sortKey: TableColumn | ''; sortDir: 'asc' | 'desc'; search: string; }
export interface TableView { rows: DataRow[]; total: number; pages: number; page: number; from: number; to: number; sum: number; }
/** Search, sort and page rows. The page is clamped so deleting the last row of a page never shows an empty page. */
export function tableView(rows: readonly DataRow[], q: TableQuery): TableView {
  const size = Math.max(1, Math.floor(q.pageSize) || 5);
  const needle = q.search.trim().toLowerCase();
  let list = needle ? rows.filter((r) => `${r.title} ${r.category} ${r.date} ${r.amount}`.toLowerCase().includes(needle)) : [...rows];
  if (q.sortKey) {
    const key = q.sortKey;
    const dir = q.sortDir === 'desc' ? -1 : 1;
    list = list.sort((a, b) => {
      const x = a[key];
      const y = b[key];
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return c * dir || a.id.localeCompare(b.id);
    });
  }
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = Math.min(Math.max(1, Math.floor(q.page) || 1), pages);
  const start = (page - 1) * size;
  const pageRows = list.slice(start, start + size);
  const sum = Math.round(list.reduce((a, r) => a + r.amount * 100, 0)) / 100;
  return { rows: pageRows, total: list.length, pages, page, from: list.length ? start + 1 : 0, to: start + pageRows.length, sum };
}
/** Page numbers to show, with 0 standing for a gap: 1 … 4 5 6 … 12. */
export function pageList(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  const out: number[] = [];
  sorted.forEach((p, i) => { if (i && p - sorted[i - 1] > 1) out.push(0); out.push(p); });
  return out;
}

/** Parses rows pasted from Excel or CSV: name, date, category, amount, done. A header row is skipped. */
export function parsePastedRows(text: string): Omit<DataRow, 'id'>[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: Omit<DataRow, 'id'>[] = [];
  for (const line of lines) {
    const cells = (line.includes('\t') ? line.split('\t') : line.split(',')).map((c) => c.trim());
    const [title = '', date = '', category = '', amount = '', done = ''] = cells;
    if (!title) continue;
    if (out.length === 0 && /^(name|title|entry|item)$/i.test(title) && !/\d/.test(amount)) continue;
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
    const value = Number(amount.replace(/[^0-9.-]/g, ''));
    out.push({ title, date: iso, category, amount: Number.isFinite(value) ? value : 0, done: /^(true|yes|y|1|x|done)$/i.test(done) });
  }
  return out;
}

/** Short number for axis ticks: 1.2K, 45K, 3M. */
export function compactNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}
