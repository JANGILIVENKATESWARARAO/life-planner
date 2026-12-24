import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { CounterBlockComponent } from './counter-block.component';

describe('CounterBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('fills glasses up to the tapped one, and a second tap on the last one empties it', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'counter')!;
    const fixture = TestBed.createComponent(CounterBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.count()).toBe(4);
    fixture.componentInstance.tap(6);
    expect(fixture.componentInstance.count()).toBe(6);
    fixture.componentInstance.tap(6);
    expect(fixture.componentInstance.count()).toBe(5);
  });
});
