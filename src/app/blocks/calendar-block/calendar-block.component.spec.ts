import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { CalendarBlockComponent } from './calendar-block.component';

describe('CalendarBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('shows events and completed tasks together in the only starter calendar', () => {
    const calendars = store.blocks('p-calendar').filter((b) => b.type === 'calendar');
    expect(calendars.length).toBe(1);
    const fixture = TestBed.createComponent(CalendarBlockComponent);
    const calendar = fixture.componentInstance;
    const date = calendar.today;
    store.addRecord('c-events', { title: 'Meeting', date, time: '09:30' });
    store.addRecord('c-tasks', { title: 'Paid rent', date, done: true });
    fixture.componentRef.setInput('block', calendars[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="gridcell"]').length).toBe(42);
    expect(calendar.selectedItems().map((item) => [item.title, item.kind, item.done])).toEqual([
      ['Paid rent', 'task', true], ['Meeting', 'event', false],
    ]);
    calendar.setView('day');
    expect(calendar.days()[0].slots[9][0].title).toBe('Meeting');
    expect(calendar.days()[0].untimed[0].title).toBe('Paid rent');
    calendar.setDayCount('3');
    expect(calendar.days().length).toBe(3);
    calendar.setView('work-week');
    expect(calendar.days().length).toBe(5);
    calendar.setView('week');
    expect(calendar.days().length).toBe(7);
  });
});
