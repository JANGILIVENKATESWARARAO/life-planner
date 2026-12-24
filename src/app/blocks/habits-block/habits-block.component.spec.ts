import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { todayIso } from '../../core/domain/dates';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { HabitsBlockComponent } from './habits-block.component';

describe('HabitsBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('adds a habit log record when a box is ticked and removes it on the next tap', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'habits')!;
    const fixture = TestBed.createComponent(HabitsBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.rows().length).toBe(4);
    fixture.componentInstance.toggle('Journal', todayIso());
    expect(store.records('c-habits').length).toBe(1);
    fixture.componentInstance.toggle('Journal', todayIso());
    expect(store.records('c-habits').length).toBe(0);
  });
});
