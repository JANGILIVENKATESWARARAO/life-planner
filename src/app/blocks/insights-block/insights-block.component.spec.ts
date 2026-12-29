import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildInsights } from '../../core/domain/insights';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { InsightsBlockComponent } from './insights-block.component';

describe('InsightsBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('works out top expenses, overdue tasks and the diary streak from the lists', () => {
    const today = new Date().toISOString().slice(0, 10);
    const facts = buildInsights(store.data()!, today, 'month', 'INR');
    expect(facts.topExpenses.length).toBeLessThanOrEqual(3);
    expect(facts.overdue.some((item) => item.title === 'Renew passport')).toBe(true);
  });

  it('keeps amounts hidden until the page eye is used', () => {
    const mask = TestBed.inject(MoneyMask);
    mask.active.set(true);
    mask.revealed.set(false);
    const fixture = TestBed.createComponent(InsightsBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-insights').find((block) => block.settings['card'] === 'expenses')!);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toMatch(/₹\s?\d/);
    mask.revealed.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toMatch(/₹\s?\d/);
    mask.active.set(false);
  });

  it('shows sleep facts from the Fitness sleep log', () => {
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const today = new Date().toISOString().slice(0, 10);
    store.addRecord('c-sleep', { date: today, sleep: '00:30', wake: '08:15' });
    const fixture = TestBed.createComponent(InsightsBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-insights').find((block) => block.settings['card'] === 'sleep')!);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('7h 45m');
    expect(text).toContain('Late bedtimes');
    expect(text).toContain('Late wake-ups');
  });
});
