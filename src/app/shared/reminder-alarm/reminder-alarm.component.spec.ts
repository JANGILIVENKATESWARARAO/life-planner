import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ReminderService } from '../../core/reminders/reminder.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ReminderAlarmComponent } from './reminder-alarm.component';

describe('ReminderAlarmComponent', () => {
  let reminders: ReminderService;
  beforeEach(() => {
    TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    reminders = TestBed.inject(ReminderService);
    reminders.now = () => new Date(2027, 0, 1, 10, 0);
  });

  it('shows a ringing reminder, refuses a bad custom snooze and accepts a good one', () => {
    reminders.add('Drink water', '2027-01-01', '09:30');
    reminders.check();
    const fixture = TestBed.createComponent(ReminderAlarmComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Drink water');
    const component = fixture.componentInstance;
    component.custom.set('abc');
    component.snoozeCustom();
    expect(component.customError()).toContain('whole minutes');
    expect(reminders.ringing().length).toBe(1);
    component.custom.set('45');
    component.snoozeCustom();
    expect(reminders.ringing()).toEqual([]);
    fixture.detectChanges();
    expect(root.querySelector('ui-dialog')).toBeNull();
  });
});
