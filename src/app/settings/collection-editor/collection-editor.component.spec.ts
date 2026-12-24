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
