import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LineChartComponent } from './line-chart.component';

describe('LineChartComponent', () => {
  it('draws one path per series', async () => {
    await TestBed.configureTestingModule({ imports: [LineChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(LineChartComponent);
    fixture.componentRef.setInput('data', { keys: ['1', '2', '3'], labels: ['Dec 7', 'Dec 14', 'Dec 21'], series: [{ key: 'value', label: 'Total', values: [90, 150, 120] }], totals: [90, 150, 120], grandTotal: 360, max: 150 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('path[pathLength]').length).toBe(1);
    expect(fixture.componentInstance.geo().lines[0].line.startsWith('M')).toBe(true);
  });
});
