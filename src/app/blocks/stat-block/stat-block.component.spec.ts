import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { StatBlockComponent } from './stat-block.component';

describe('StatBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('adds up money spent this month', () => {
    const block = store.blocks('p-money').find((b) => b.type === 'stat' && b.collectionId === 'c-expenses')!;
    const fixture = TestBed.createComponent(StatBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelector('p').textContent).toContain('₹');
  });
});
