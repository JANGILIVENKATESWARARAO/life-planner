import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ReminderService } from '../../core/reminders/reminder.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ReminderSettingsComponent } from './reminder-settings.component';

describe('ReminderSettingsComponent', () => {
  it('adds a reminder of its own and lists it as coming up', () => {
    TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const fixture = TestBed.createComponent(ReminderSettingsComponent);
    const component = fixture.componentInstance;
    component.add(new Event('submit'));
    expect(component.message()).toContain('Enter what');
    component.title.set('Pay rent');
    component.date.set('2099-01-05');
    component.time.set('08:00');
    component.add(new Event('submit'));
    TestBed.inject(ReminderService).check();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Pay rent');
  });
});
