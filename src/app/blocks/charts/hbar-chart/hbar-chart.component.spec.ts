import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HbarChartComponent } from './hbar-chart.component';

describe('HbarChartComponent', () => {
  it('scales the longest bar to the full width', async () => {
    await TestBed.configureTestingModule({ imports: [HbarChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(HbarChartComponent);
    fixture.componentRef.setInput('data', { keys: ['a', 'b'], labels: ['Run', 'Yoga'], series: [{ key: 'value', label: 'Total', values: [40, 20] }], totals: [40, 20], grandTotal: 60, max: 40 });
    fixture.detectChanges();
    expect(fixture.componentInstance.rows()[0].width).toBe(100);
    expect(fixture.componentInstance.rows()[1].width).toBe(50);
  });
});
