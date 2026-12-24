import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { BlockSettingsComponent } from './block-settings.component';

describe('BlockSettingsComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('shows only the settings that matter for the chart type', () => {
    const chart = store.blocks('p-money').find((b) => b.type === 'chart' && b.settings['chartType'] === 'ring')!;
    const fixture = TestBed.createComponent(BlockSettingsComponent);
    fixture.componentRef.setInput('blockId', chart.id);
    fixture.detectChanges();
    const keys = () => fixture.componentInstance.settings().map((s) => s.key);
    expect(keys()).toContain('target');
    expect(keys()).not.toContain('groupBy');
    fixture.componentInstance.set('chartType', 'stackedBar');
    fixture.detectChanges();
    expect(keys()).toContain('groupBy');
    expect(keys()).toContain('splitBy');
    expect(keys()).not.toContain('target');
  });

  it('turns table columns on and off and reorders them', () => {
    const table = store.blocks('p-money').find((b) => b.type === 'table')!;
    const fixture = TestBed.createComponent(BlockSettingsComponent);
    fixture.componentRef.setInput('blockId', table.id);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const first = c.columnIds('columns')[0];
    c.moveColumn('columns', first, 1);
    expect(c.columnIds('columns')[1]).toBe(first);
    c.toggleColumn('columns', first);
    expect(c.columnIds('columns')).not.toContain(first);
  });
});
