import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quick-add';
import { starterPlanner } from './templates';

const today = '2026-12-24';
const collections = starterPlanner({ name: 'T', currency: 'INR', theme: 'light' }, false, today).collections;
const read = (text: string) => {
  const r = parseQuickAdd(text, collections, today)!;
  return { list: r.collection.name, v: Object.fromEntries(r.collection.fields.map((f) => [f.name, r.values[f.id]])) };
};

describe('parseQuickAdd', () => {
  it('reads an expense', () => {
    const r = read('spent 450 food');
    expect(r.list).toBe('Expenses');
    expect(r.v['Amount']).toBe(450);
    expect(r.v['Category']).toBe('Food');
    expect(r.v['Date']).toBe(today);
  });
  it('reads a task with a day and a time', () => {
    const r = read('call mom tomorrow 5pm');
    expect(r.list).toBe('Tasks');
    expect(r.v['Task']).toBe('Call mom');
    expect(r.v['Date']).toBe('2026-12-25');
    expect(r.v['Time']).toBe('17:00');
  });
  it('reads a workout duration and keeps distances in the title', () => {
    const r = read('ran 5k 1.5 hours');
    expect(r.list).toBe('Workouts');
    expect(r.v['Minutes']).toBe(90);
    expect(r.v['Session']).toBe('Ran 5k');
  });
  it('reads month names and "at 11"', () => {
    const r = read('meeting with Karl 28 dec at 11');
    expect(r.list).toBe('Events');
    expect(r.v['Date']).toBe('2026-12-28');
    expect(r.v['Time']).toBe('11:00');
  });
  it('falls back to Tasks', () => {
    expect(read('buy milk').list).toBe('Tasks');
  });
});
