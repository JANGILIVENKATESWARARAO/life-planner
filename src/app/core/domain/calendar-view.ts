import { addDays, addMonths, daysInMonth, monthGrid, monthKey, startOfWeek, pad } from './dates';
import { Collection, PlannerData } from './model';

/** Core planner categories have distinct colours even if their list colours match. */
export function plannerCalendarTone(collection: Collection): string {
  if (collection.id === 'c-events') return 'var(--color-planner-event)';
  if (collection.id === 'c-tasks') return 'var(--color-planner-task)';
  return `var(--color-${collection.tone})`;
}

export const CALENDAR_VIEWS = [
  { value: 'day', label: 'Day' }, { value: 'work-week', label: 'Work week' },
  { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' },
] as const;
export type CalendarView = typeof CALENDAR_VIEWS[number]['value'];

export function calendarDates(anchor: string, view: CalendarView, dayCount = 1): string[] {
  if (view === 'month') return monthGrid(monthKey(anchor));
  const start = view === 'day' ? anchor : startOfWeek(anchor);
  const count = view === 'day' ? dayCount : view === 'work-week' ? 5 : 7;
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

export function shiftCalendar(anchor: string, view: CalendarView, direction: number, dayCount = 1): string {
  if (view !== 'month') return addDays(anchor, direction * (view === 'day' ? dayCount : 7));
  const month = addMonths(monthKey(anchor), direction);
  return `${month}-${pad(Math.min(Number(anchor.slice(8)), daysInMonth(month)))}`;
}

/** Merge only the original pair. No changes to lists, records, or custom calendar blocks. */
export function unifyStarterCalendar(data: PlannerData): PlannerData {
  const blocks = data.blocks.filter((b) => b.pageId === 'p-calendar' && b.type === 'calendar');
  const events = blocks.find((b) => b.collectionId === 'c-events' && b.title === 'Events');
  const tasks = blocks.find((b) => b.collectionId === 'c-tasks' && b.title === 'Tasks by day');
  if (!events || !tasks) return data;
  return {
    ...data,
    blocks: data.blocks.filter((b) => b.id !== tasks.id).map((b) => b.id !== events.id ? b : ({
      ...b, title: 'Calendar', w: 12,
      settings: { ...b.settings, includePlannerTasks: true, taskDateFieldId: tasks.settings['dateFieldId'] ?? '' },
    })),
  };
}
