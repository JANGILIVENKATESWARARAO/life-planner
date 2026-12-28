import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { CollectionEditorComponent } from './collection-editor.component';

describe('CollectionEditorComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('moves fields by drag and keyboard without changing record values', () => {
    const fixture = TestBed.createComponent(CollectionEditorComponent);
    fixture.componentRef.setInput('collectionId', 'c-expenses');
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const fields = [...store.collection('c-expenses')!.fields];
    const records = structuredClone(store.records('c-expenses'));
    c.dropField({ previousIndex: 0, currentIndex: 2 } as never);
    expect(store.collection('c-expenses')!.fields[2].id).toBe(fields[0].id);
    c.moveByKey(new KeyboardEvent('keydown'), fields[0], -1);
    expect(store.collection('c-expenses')!.fields[1].id).toBe(fields[0].id);
    expect(store.records('c-expenses')).toEqual(records);
    expect(c.reorderAnnouncement()).toContain('position 2');
  });

  it('adds a field, turns it into a choice field and sets its choices', () => {
    const fixture = TestBed.createComponent(CollectionEditorComponent);
    fixture.componentRef.setInput('collectionId', 'c-expenses');
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.addField();
    const field = store.collection('c-expenses')!.fields.at(-1)!;
    c.setType(field, 'select');
    c.setChoices(store.collection('c-expenses')!.fields.at(-1)!, 'UPI\nCard\nCash');
    expect(store.collection('c-expenses')!.fields.at(-1)!.options).toEqual(['UPI', 'Card', 'Cash']);
    expect(store.records('c-expenses').every((r) => field.id in r.values)).toBe(true);
  });
});
