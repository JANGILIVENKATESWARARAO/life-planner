import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../money-mask.service';
import { RecordDialogComponent } from './record-dialog.component';
import { RecordDialogService } from './record-dialog.service';

describe('RecordDialogComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('keeps a money field hidden in the editor until amounts are revealed', () => {
    const mask = TestBed.inject(MoneyMask);
    mask.active.set(true);
    mask.revealed.set(false);
    const fixture = TestBed.createComponent(RecordDialogComponent);
    const dialog = TestBed.inject(RecordDialogService);
    dialog.create('c-expenses', { amount: 5678 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input[type="number"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('••••');
    mask.revealed.set(true);
    fixture.detectChanges();
    const amount: HTMLInputElement = fixture.nativeElement.querySelector('input[type="number"]');
    expect(amount.value).toBe('5678');
    dialog.close();
    mask.active.set(false);
  });

  it('keeps the form open if an event has a date but no name', () => {
    const fixture = TestBed.createComponent(RecordDialogComponent);
    const dialog = TestBed.inject(RecordDialogService);
    const before = store.records('c-events').length;
    dialog.create('c-events', { date: '2027-01-02', title: '   ' });
    fixture.detectChanges();
    fixture.componentInstance.save();
    fixture.detectChanges();
    expect(store.records('c-events').length).toBe(before);
    expect(dialog.state()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Enter a name');
  });

  it('builds one control per field and saves a new record', () => {
    const fixture = TestBed.createComponent(RecordDialogComponent);
    const dialog = TestBed.inject(RecordDialogService);
    const before = store.records('c-tasks').length;
    dialog.create('c-tasks', { title: 'Write tests' });
    fixture.detectChanges();
    const fields = store.collection('c-tasks')!.fields.length;
    expect(fixture.nativeElement.querySelectorAll('ui-input, ui-select, ui-toggle').length).toBe(fields);
    fixture.componentInstance.save();
    expect(store.records('c-tasks').length).toBe(before + 1);
    expect(dialog.state()).toBeNull();
  });
});
