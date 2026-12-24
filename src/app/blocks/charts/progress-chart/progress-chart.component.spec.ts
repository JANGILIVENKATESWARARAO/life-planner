import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ProgressChartComponent } from './progress-chart.component';

describe('ProgressChartComponent', () => {
  it('marks a group that passes the target', async () => {
    await TestBed.configureTestingModule({ imports: [ProgressChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(ProgressChartComponent);
    fixture.componentRef.setInput('data', { keys: ['a', 'b'], labels: ['Food', 'Fun'], series: [{ key: 'value', label: 'Total', values: [120, 40] }], totals: [120, 40], grandTotal: 160, max: 120 });
    fixture.componentRef.setInput('target', 100);
    fixture.detectChanges();
    const [food, fun] = fixture.componentInstance.rows();
    expect(food.over).toBe(true);
    expect(food.width).toBe(100);
    expect(fun.percent).toBe(40);
  });
});
