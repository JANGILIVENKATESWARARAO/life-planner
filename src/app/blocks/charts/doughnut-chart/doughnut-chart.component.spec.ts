import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DoughnutChartComponent } from './doughnut-chart.component';

describe('DoughnutChartComponent', () => {
  it('shows the total in the middle until a slice is hovered', async () => {
    await TestBed.configureTestingModule({ imports: [DoughnutChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(DoughnutChartComponent);
    fixture.componentRef.setInput('data', { keys: ['a', 'b'], labels: ['Food', 'Fun'], series: [{ key: 'value', label: 'Total', values: [75, 25] }], totals: [75, 25], grandTotal: 100, max: 75 });
    fixture.detectChanges();
    expect(fixture.componentInstance.center().label).toBe('Total');
    fixture.componentInstance.hover.set(1);
    expect(fixture.componentInstance.center().label).toBe('Fun · 25%');
  });
});
