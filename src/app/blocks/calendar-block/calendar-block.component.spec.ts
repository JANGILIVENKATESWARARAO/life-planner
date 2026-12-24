import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { CalendarBlockComponent } from './calendar-block.component';

describe('CalendarBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it("shows a 6-week month and today's events", () => {
    const block = store.blocks('p-calendar').find((b) => b.type === 'calendar' && b.collectionId === 'c-events')!;
    const fixture = TestBed.createComponent(CalendarBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="gridcell"]').length).toBe(42);
    expect(fixture.componentInstance.selectedItems().length).toBe(1);
  });
});
