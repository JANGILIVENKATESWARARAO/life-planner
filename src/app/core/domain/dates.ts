export const pad = (n: number | string) => String(n).padStart(2, '0');

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function todayIso(): string {
  return toIsoDate(new Date());
}
export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function addDays(iso: string, days: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}
export function startOfWeek(iso: string): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIsoDate(d);
}
export function weekDays(iso: string): string[] {
  const start = startOfWeek(iso);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}
export function addMonths(key: string, months: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + months, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function daysInMonth(key: string): number {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
/** Monday-first grid of 6 weeks for a month view. */
export function monthGrid(key: string): string[] {
  const first = startOfWeek(`${key}-01`);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}
export function formatDate(iso: string, options: Intl.DateTimeFormatOptions): string {
  if (!iso) return '';
  return parseIso(iso).toLocaleDateString('en-US', options);
}
/** 24-hour time everywhere: "09:30", "15:00". */
export function formatTime(hhmm: string): string {
  if (!/^\d{1,2}:\d{2}$/.test(hhmm)) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${pad(h)}:${pad(m)}`;
}
/** Old name kept so files that still use it show 24-hour time too. */
export const formatTime12 = formatTime;
export function percent(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

export const DATE_RANGES = ['all', 'today', 'thisWeek', 'thisMonth', 'last30', 'last90', 'thisYear', 'upcoming', 'overdue'] as const;
export type DateRange = (typeof DATE_RANGES)[number];
export const DATE_RANGE_LABELS: Record<DateRange, string> = {
  all: 'Any date', today: 'Today', thisWeek: 'This week', thisMonth: 'This month', last30: 'Last 30 days',
  last90: 'Last 90 days', thisYear: 'This year', upcoming: 'Today and later', overdue: 'Before today',
};

/** Does an ISO date fall in a range, counted from "today"? Empty dates only pass "Any date". */
export function inRange(date: string, range: DateRange, today: string): boolean {
  if (range === 'all') return true;
  if (!date) return false;
  switch (range) {
    case 'today': return date === today;
    case 'thisWeek': return date >= startOfWeek(today) && date <= addDays(startOfWeek(today), 6);
    case 'thisMonth': return monthKey(date) === monthKey(today);
    case 'last30': return date > addDays(today, -30) && date <= today;
    case 'last90': return date > addDays(today, -90) && date <= today;
    case 'thisYear': return date.slice(0, 4) === today.slice(0, 4);
    case 'upcoming': return date >= today;
    case 'overdue': return date < today;
  }
}
