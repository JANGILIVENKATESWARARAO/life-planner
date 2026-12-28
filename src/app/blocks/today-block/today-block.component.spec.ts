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
    const bars = fixture.nativeElement.querySelectorAll('ui-progress-bar [role="progressbar"]');
    expect(bars.length).toBe(labels.length);
    expect(bars[0].getAttribute('aria-label')).toBe(`${labels[0]} progress`);
    // Smallest on top, biggest at the base.
    const widths = stones.map((s) => parseFloat(s.style.width));
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });

  it('saves the mood and energy for today in the daily log', () => {
    const fixture = TestBed.createComponent(TodayBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-today')[0]);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    (el.querySelector('button[aria-label="Great"]') as HTMLButtonElement).click();
    (el.querySelector('button[aria-label="Energy 2 of 5"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const c = fixture.componentInstance.checkin()!;
    expect(c.moods.map((mood) => mood.value)).toEqual(['Hard', 'Low', 'Okay', 'Good', 'Great']);
    expect(c.moodValue).toBe('Great');
    expect(c.energyValue).toBe(2);
    expect(el.querySelector('button[aria-label="Great"]')!.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelectorAll('[data-on]').length).toBe(2);
  });
});
