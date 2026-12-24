import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { buildChart } from '../../../core/domain/chart-engine';
import { BarChartComponent } from './bar-chart.component';

describe('BarChartComponent', () => {
  it('stacks every series into one bar per label', async () => {
    await TestBed.configureTestingModule({ imports: [BarChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(BarChartComponent);
    const rows = [
      { id: '1', title: 'a', date: '2026-11-02', category: 'Food', amount: 10, done: false },
      { id: '2', title: 'b', date: '2026-12-02', category: 'Food', amount: 5, done: false },
      { id: '3', title: 'c', date: '2026-12-03', category: 'Fun', amount: 7, done: false },
    ];
    fixture.componentRef.setInput('data', buildChart(rows, { groupBy: 'month', stackBy: 'category', measure: 'sum', sort: 'auto', limit: 12 }));
    fixture.componentRef.setInput('stacked', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.geo().bars.length).toBe(3);
    expect(fixture.nativeElement.querySelectorAll('rect[rx]').length).toBe(3);
  });
});
