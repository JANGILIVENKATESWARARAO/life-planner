import { describe, expect, it } from 'vitest';
import { starterPlanner, upgradePlanner } from './templates';
import { PlannerRecord } from './model';
import { REMINDERS_ID, dueReminders, ensureReminders, parseTarget, reminderAt, snoozeTo, suggestedTime, targetKey, upcomingReminders, validSnoozeMinutes } from './reminders';

const row = (id: string, date: string, time: string, done = false): PlannerRecord =>
  ({ id, collectionId: REMINDERS_ID, created: '2027-01-01T09:00:00', values: { title: id, date, time, target: '', done } });

describe('reminders', () => {
  it('rings what is due, oldest first, and skips done or undated reminders', () => {
    const now = new Date(2027, 0, 1, 10, 0);
    const list = [row('later', '2027-01-01', '10:30'), row('b', '2027-01-01', '09:59'), row('a', '2026-12-31', '22:00'), row('done', '2027-01-01', '08:00', true), row('bad', '', '08:00')];
    expect(dueReminders(list, now).map((r) => r.id)).toEqual(['a', 'b']);
    expect(upcomingReminders(list, now).map((r) => r.id)).toEqual(['later']);
    expect(reminderAt(row('no-time', '2027-01-02', ''))?.getHours()).toBe(9);
  });

  it('snoozes by minutes across midnight and checks typed minutes', () => {
    expect(snoozeTo(new Date(2027, 0, 1, 23, 58), 5)).toEqual({ date: '2027-01-02', time: '00:03' });
    expect(validSnoozeMinutes('45')).toBe(45);
    expect(validSnoozeMinutes('0')).toBeNull();
    expect(validSnoozeMinutes('2.5')).toBeNull();
    expect(validSnoozeMinutes('10081')).toBeNull();
  });

  it("suggests the item's own date and time, or the next half hour after one hour", () => {
    expect(suggestedTime(new Date(2027, 0, 1, 10, 10), '2027-01-05', '18:00')).toEqual({ date: '2027-01-05', time: '18:00' });
    expect(suggestedTime(new Date(2027, 0, 1, 10, 10))).toEqual({ date: '2027-01-01', time: '11:30' });
    expect(suggestedTime(new Date(2027, 0, 1, 23, 40))).toEqual({ date: '2027-01-02', time: '01:00' });
  });

  it('links a reminder to its item', () => {
    expect(parseTarget(targetKey('c-tasks', 'r-1'))).toEqual({ collectionId: 'c-tasks', recordId: 'r-1' });
    expect(parseTarget('')).toBeNull();
  });

  it('is part of new planners and is added once to older ones', () => {
    const fresh = starterPlanner({ name: 'T', currency: 'INR', theme: 'light' }, false, '2027-01-01');
    expect(fresh.collections.some((c) => c.id === REMINDERS_ID)).toBe(true);
    const old = { ...fresh, collections: fresh.collections.filter((c) => c.id !== REMINDERS_ID) };
    const upgraded = upgradePlanner(old);
    expect(upgraded.collections.filter((c) => c.id === REMINDERS_ID)).toHaveLength(1);
    expect(upgraded.records).toEqual(old.records);
    expect(ensureReminders(upgraded)).toBe(upgraded);
  });
});
