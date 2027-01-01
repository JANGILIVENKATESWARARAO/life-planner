import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ReminderService } from '../../core/reminders/reminder.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ReminderEditorComponent } from './reminder-editor.component';

describe('ReminderEditorComponent', () => {
  it("adds a reminder for the item at the item's date and time", () => {
    const store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const task = store.addRecord('c-events', { title: 'Dentist', date: '2027-01-08', time: '10:00' });
    const fixture = TestBed.createComponent(ReminderEditorComponent);
    fixture.componentRef.setInput('collectionId', 'c-events');
    fixture.componentRef.setInput('recordId', task);
    fixture.componentRef.setInput('title', 'Dentist');
    fixture.componentRef.setInput('itemDate', '2027-01-08');
    fixture.componentRef.setInput('itemTime', '10:00');
    fixture.detectChanges();
    fixture.componentInstance.setTime('09:15');
    fixture.componentInstance.add();
    fixture.detectChanges();
    const list = TestBed.inject(ReminderService).forItem('c-events', task);
    expect(list.map((r) => [r.values['title'], r.values['date'], r.values['time']])).toEqual([['Dentist', '2027-01-08', '09:15']]);
    expect(fixture.nativeElement.textContent).toContain('Reminder set for');
  });
});
