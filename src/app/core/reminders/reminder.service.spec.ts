import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { REMINDERS_ID } from '../domain/reminders';
import { PlannerStore } from '../storage/planner-store.service';
import { ReminderService } from './reminder.service';

describe('ReminderService', () => {
  let store: PlannerStore;
  let reminders: ReminderService;
  let clock: Date;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    reminders = TestBed.inject(ReminderService);
    clock = new Date(2027, 0, 1, 10, 0);
    reminders.now = () => clock;
  });

  it('rings once when due, then snoozes and rings again later', () => {
    const task = store.addRecord('c-tasks', { title: 'Call the bank', date: '2027-01-01' });
    const id = reminders.add('Call the bank', '2027-01-01', '10:05', { collectionId: 'c-tasks', recordId: task });
    expect(reminders.forItem('c-tasks', task).map((r) => r.id)).toEqual([id]);
    reminders.check();
    expect(reminders.ringing()).toEqual([]);
    clock = new Date(2027, 0, 1, 10, 5);
    reminders.check();
    reminders.check();
    expect(reminders.ringing().map((r) => r.id)).toEqual([id]);
    expect(reminders.snooze(id, 7)).toBe(true);
    expect(reminders.ringing()).toEqual([]);
    expect(store.records(REMINDERS_ID)[0].values).toMatchObject({ date: '2027-01-01', time: '10:12', done: false });
    clock = new Date(2027, 0, 1, 10, 12);
    reminders.check();
    expect(reminders.ringing().map((r) => r.id)).toEqual([id]);
    reminders.done(id);
    expect(reminders.ringing()).toEqual([]);
    expect(reminders.forItem('c-tasks', task)).toEqual([]);
  });

  it('refuses a snooze that is not whole minutes', () => {
    const id = reminders.add('Stretch', '2027-01-01', '09:00');
    reminders.check();
    expect(reminders.snooze(id, 0)).toBe(false);
    expect(reminders.ringing().map((r) => r.id)).toEqual([id]);
  });
});
