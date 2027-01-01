import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { YearCleanupComponent } from './year-cleanup.component';

describe('YearCleanupComponent', () => {
  it('removes last year after one confirmation and keeps this year', () => {
    const store: PlannerStore = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    store.addRecord('c-tasks', { title: 'Old task', date: '2026-12-30' });
    store.addRecord('c-tasks', { title: 'New task', date: '2027-01-01' });
    const fixture = TestBed.createComponent(YearCleanupComponent);
    const component = fixture.componentInstance;
    component.year.set(2027);
    fixture.detectChanges();
    expect(component.total()).toBe(1);
    component.remove();
    expect(store.records('c-tasks')).toHaveLength(2);
    TestBed.inject(DeleteConfirmService).confirm();
    expect(store.records('c-tasks').map((r) => r.values['title'])).toEqual(['New task']);
    store.undo();
    expect(store.records('c-tasks')).toHaveLength(2);
  });
});
