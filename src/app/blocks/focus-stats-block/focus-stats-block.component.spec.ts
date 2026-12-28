import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { FocusStatsBlockComponent } from './focus-stats-block.component';

describe('FocusStatsBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('shows today against the daily goal', () => {
    const block = store.blocks('p-productivity').find((b) => b.type === 'focusStats')!;
    const fixture = TestBed.createComponent(FocusStatsBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.goal()).toBe(120);
    expect(c.percent()).toBe(21);
    expect(c.duration(135)).toBe('2 h 15 min');
    expect(fixture.nativeElement.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('21');
  });
});
