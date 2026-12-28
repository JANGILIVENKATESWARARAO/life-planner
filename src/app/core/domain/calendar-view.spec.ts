import { describe, expect, it } from 'vitest';
import { calendarDates, plannerCalendarTone, shiftCalendar, unifyStarterCalendar } from './calendar-view';
import { Block } from './model';
import { starterPlanner } from './templates';

const anchor = '2027-01-01';

describe('Calendar ranges', () => {
  it('keeps planner task and event colours distinct even when their list colours match', () => {
    const data = starterPlanner({ name: 'Test', currency: 'INR', theme: 'light' }, false, anchor);
    const events = data.collections.find((collection) => collection.id === 'c-events')!;
    const tasks = data.collections.find((collection) => collection.id === 'c-tasks')!;
    expect(plannerCalendarTone({ ...events, tone: 'sage' })).toBe('var(--color-planner-event)');
    expect(plannerCalendarTone({ ...tasks, tone: 'sage' })).toBe('var(--color-planner-task)');
    const custom = data.collections.find((collection) => collection.id === 'c-schedule')!;
    expect(plannerCalendarTone(custom)).toBe('var(--color-sage)');
  });

  it('uses Monday to Friday for work week and Monday to Sunday for week across New Year', () => {
    expect(calendarDates(anchor, 'work-week')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    expect(calendarDates(anchor, 'week').slice(-2)).toEqual(['2027-01-02', '2027-01-03']);
    expect(calendarDates(anchor, 'day', 3)).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
    expect(calendarDates(anchor, 'month').length).toBe(42);
  });

  it('moves by the current view and handles short months', () => {
    expect(shiftCalendar(anchor, 'day', -1, 3)).toBe('2026-12-29');
    expect(shiftCalendar(anchor, 'work-week', 1)).toBe('2027-01-08');
    expect(shiftCalendar('2027-01-31', 'month', 1)).toBe('2027-02-28');
  });

  it('merges the original layout without changing records or other calendar blocks', () => {
    const data = starterPlanner({ name: 'Test', currency: 'INR', theme: 'light' }, true, anchor);
    const modern = data.blocks.find((b) => b.pageId === 'p-calendar' && b.type === 'calendar')!;
    const legacy: Block = { ...modern, title: 'Events', w: 8, settings: { dateFieldId: 'date' } };
    const tasks: Block = { ...legacy, id: 'old-tasks', title: 'Tasks by day', collectionId: 'c-tasks', settings: { dateFieldId: 'my-date' } };
    const custom: Block = { ...tasks, id: 'custom', title: 'My other calendar', pageId: 'p-today' };
    const merged = unifyStarterCalendar({ ...data, blocks: [...data.blocks.filter((b) => b !== modern), legacy, tasks, custom] });
    expect(merged.records).toBe(data.records);
    expect(merged.collections).toBe(data.collections);
    expect(merged.blocks.find((b) => b.id === legacy.id)?.settings['taskDateFieldId']).toBe('my-date');
    expect(merged.blocks.filter((b) => b.pageId === 'p-calendar' && b.type === 'calendar').length).toBe(1);
    expect(merged.blocks.find((b) => b.id === custom.id)).toBe(custom);
    expect(unifyStarterCalendar(merged)).toBe(merged);
  });
});
