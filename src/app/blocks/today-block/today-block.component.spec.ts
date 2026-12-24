import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { TodayBlockComponent } from './today-block.component';

describe('TodayBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Jangili Rao', currency: 'INR', theme: 'light' }, true);
  });

  it('greets by first name and shows one stone per list with something today', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'today')!;
    const fixture = TestBed.createComponent(TodayBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.greeting()).toContain('Jangili');
    const labels = fixture.componentInstance.stones().map((s) => s.label);
    expect(labels).toEqual(expect.arrayContaining(['Tasks', 'Schedule', 'Habit log', 'Water', 'Workouts']));
    const stones = [...fixture.nativeElement.querySelectorAll('.stone')] as HTMLElement[];
    expect(stones.length).toBe(labels.length);
    // Smallest on top, biggest at the base.
    const widths = stones.map((s) => parseFloat(s.style.width));
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });
});
