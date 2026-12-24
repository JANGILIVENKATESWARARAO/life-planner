import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { BoardBlockComponent } from './board-block.component';

describe('BoardBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
    store.addTemplate('reading', true);
  });

  it('makes one column per status with the books in it', () => {
    const page = store.pages().find((p) => p.title === 'Reading')!;
    const block = store.blocks(page.id).find((b) => b.type === 'board')!;
    const fixture = TestBed.createComponent(BoardBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    const columns = fixture.componentInstance.columns();
    expect(columns.map((c) => c.name)).toEqual(['Want to read', 'Reading', 'Finished']);
    expect(columns.reduce((n, c) => n + c.cards.length, 0)).toBe(5);
  });
});
