import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ChartBlockComponent } from './chart-block.component';

describe('ChartBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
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
