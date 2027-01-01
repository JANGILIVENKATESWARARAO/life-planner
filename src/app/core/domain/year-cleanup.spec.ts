import { describe, expect, it } from 'vitest';
import { PlannerData, PlannerRecord } from './model';
import { starterPlanner } from './templates';
import { olderThanYear } from './year-cleanup';

const row = (id: string, collectionId: string, values: PlannerRecord['values']): PlannerRecord => ({ id, collectionId, created: '2026-12-01T00:00:00', values });

function planner(records: PlannerRecord[]): PlannerData {
  const data = starterPlanner({ name: 'Test', currency: 'INR', theme: 'light' }, false, '2027-01-01');
  return { ...data, records };
}

describe('olderThanYear', () => {
  it('picks dated rows from earlier years and keeps this year and undated rows', () => {
    const result = olderThanYear(planner([
      row('t1', 'c-tasks', { title: 'Old', date: '2026-12-31' }),
      row('t2', 'c-tasks', { title: 'New', date: '2027-01-01' }),
      row('t3', 'c-tasks', { title: 'No date', date: '' }),
      row('d1', 'c-diary', { date: '2025-06-01', entry: '<p>Hi</p>' }),
    ]), 2027);
    expect(result.ids.sort()).toEqual(['d1', 't1']);
    expect(result.lists.map((l) => [l.collectionId, l.count])).toEqual([['c-tasks', 1], ['c-diary', 1]]);
  });

  it('keeps savings, goals and notes from earlier years', () => {
    const data = planner([
      row('g1', 'c-goals', { title: 'Run' }),
      row('n1', 'c-notes', { title: 'Note', updated: '2026-05-01' }),
      row('s1', 'c-savings', { name: 'FD', start: '2026-03-03' }),
    ]);
    expect(data.collections.some((c) => c.id === 'c-savings')).toBe(true);
    expect(olderThanYear(data, 2027).ids).toEqual([]);
    expect(olderThanYear(data, 2027).kept).toContain('Goals');
  });

  it('removes a reminder together with the old row it belongs to', () => {
    const result = olderThanYear(planner([
      row('t1', 'c-tasks', { title: 'Old', date: '2026-12-31' }),
      row('r1', 'c-reminders', { title: 'Old', date: '2027-01-05', time: '09:00', target: 'c-tasks/t1', done: false }),
      row('r2', 'c-reminders', { title: 'Mine', date: '2027-01-05', time: '09:00', target: '', done: false }),
    ]), 2027);
    expect(result.ids.sort()).toEqual(['r1', 't1']);
  });
});
