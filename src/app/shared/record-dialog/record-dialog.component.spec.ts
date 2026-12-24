import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogComponent } from './record-dialog.component';
import { RecordDialogService } from './record-dialog.service';

describe('RecordDialogComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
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
