import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { addMonths, monthKey, todayIso } from '../../core/domain/dates';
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

  it('colours only the monthly spending arrow: up red, down green, and no change neutral', () => {
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const month = monthKey(todayIso());
    store.addRecord('c-expenses', { title: 'Previous', date: `${addMonths(month, -1)}-01`, amount: 100 });
    const current = store.addRecord('c-expenses', { title: 'Current', date: `${month}-01`, amount: 200 });
    const block = store.blocks('p-money').find((b) => b.type === 'stat' && b.collectionId === 'c-expenses')!;
    const fixture = TestBed.createComponent(StatBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();

    let arrow = fixture.nativeElement.querySelector('[data-change-arrow]') as HTMLElement;
    expect(arrow.textContent).toContain('▲');
    expect(arrow.classList.contains('text-danger')).toBe(true);
    expect(arrow.classList.contains('text-success')).toBe(false);

    store.updateRecord(current, { amount: 50 });
    fixture.detectChanges();
    arrow = fixture.nativeElement.querySelector('[data-change-arrow]') as HTMLElement;
    expect(arrow.textContent).toContain('▼');
    expect(arrow.classList.contains('text-success')).toBe(true);
    expect(arrow.classList.contains('text-danger')).toBe(false);

    store.updateRecord(current, { amount: 100 });
    fixture.detectChanges();
    arrow = fixture.nativeElement.querySelector('[data-change-arrow]') as HTMLElement;
    expect(arrow.textContent?.trim()).toBe('');
    expect(arrow.classList.contains('text-success')).toBe(false);
    expect(arrow.classList.contains('text-danger')).toBe(false);

    store.updateRecord(current, { amount: 200 });
    fixture.componentRef.setInput('block', { ...block, pageId: 'another-page' });
    fixture.detectChanges();
    arrow = fixture.nativeElement.querySelector('[data-change-arrow]') as HTMLElement;
    expect(arrow.textContent).toContain('▲');
    expect(arrow.classList.contains('text-success')).toBe(false);
    expect(arrow.classList.contains('text-danger')).toBe(false);
  });
});
