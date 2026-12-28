import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { ChartBlockComponent } from './chart-block.component';

describe('ChartBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('follows the page visibility for money charts', () => {
    const mask = TestBed.inject(MoneyMask);
    mask.active.set(true);
    mask.revealed.set(false);
    const block = store.blocks('p-money').find((b) => b.type === 'chart' && b.collectionId === 'c-expenses')!;
    const fixture = TestBed.createComponent(ChartBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.shownUnit()).toBe('hidden');
    expect(fixture.nativeElement.textContent).not.toContain('Show amounts');
    mask.revealed.set(true);
    fixture.detectChanges();
    expect(fixture.componentInstance.shownUnit()).toBe('money');
    mask.revealed.set(false);
    fixture.detectChanges();
    expect(fixture.componentInstance.shownUnit()).toBe('hidden');
    mask.active.set(false);
  });

  it('counts achieved goals out of all goals, even for a chart saved before the fix', () => {
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    const block = store.blocks('p-vision').find((item) => item.title === 'Achieved so far')!;
    const fixture = TestBed.createComponent(ChartBlockComponent);
    fixture.componentRef.setInput('block', { ...block, settings: { ...block.settings, goalProgress: false, target: 6 } });
    fixture.detectChanges();
    const chart = fixture.componentInstance;
    expect(chart.target()).toBe(0);
    for (let i = 0; i < 6; i++) store.addRecord('c-goals', { title: `Goal ${i}`, done: i === 0 });
    expect(chart.total()).toBe(1);
    expect(chart.target()).toBe(6);
    store.addRecord('c-goals', { title: 'One more goal', done: false });
    expect(chart.total()).toBe(1);
    expect(chart.target()).toBe(7);
  });

  it('leaves counts visible even when the source field is money', () => {
    const mask = TestBed.inject(MoneyMask);
    mask.active.set(true);
    mask.revealed.set(false);
    const source = store.blocks('p-money').find((b) => b.type === 'chart' && b.collectionId === 'c-expenses')!;
    const fixture = TestBed.createComponent(ChartBlockComponent);
    fixture.componentRef.setInput('block', { ...source, settings: { ...source.settings, measure: 'count' } });
    fixture.detectChanges();
    expect(fixture.componentInstance.shownUnit()).toBe('number');
    mask.active.set(false);
  });

  it('draws each chart type from the Money and Fitness pages', () => {
    const blocks = [...store.blocks('p-money'), ...store.blocks('p-fitness')].filter((b) => b.type === 'chart');
    const types = new Set<string>();
    for (const block of blocks) {
      const fixture = TestBed.createComponent(ChartBlockComponent);
      fixture.componentRef.setInput('block', block);
      fixture.detectChanges();
      types.add(fixture.componentInstance.type());
      expect(fixture.nativeElement.querySelector('ui-empty-state')).toBeNull();
    }
    expect([...types].sort()).toEqual(['doughnut', 'horizontalBar', 'line', 'ring', 'stackedBar']);
  });
});
