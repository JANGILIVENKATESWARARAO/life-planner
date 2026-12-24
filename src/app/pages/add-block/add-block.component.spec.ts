import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { AddBlockComponent } from './add-block.component';

describe('AddBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('adds a block on a new list at the top of the page', () => {
    const fixture = TestBed.createComponent(AddBlockComponent);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const lists = store.collections().length;
    c.pick('table');
    c.collectionId.set('__new');
    c.newListName.set('Groceries');
    c.add();
    expect(store.collections().length).toBe(lists + 1);
    const first = store.blocks('p-today')[0];
    expect(first.type).toBe('table');
    expect(store.collection(first.collectionId)!.name).toBe('Groceries');
  });

  it('adds blocks without a list straight away', () => {
    const fixture = TestBed.createComponent(AddBlockComponent);
    fixture.componentRef.setInput('pageId', 'p-today');
    fixture.detectChanges();
    fixture.componentInstance.pick('note');
    expect(store.blocks('p-today')[0].type).toBe('note');
  });
});
