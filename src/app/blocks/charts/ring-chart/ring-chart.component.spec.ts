import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RingChartComponent } from './ring-chart.component';

describe('RingChartComponent', () => {
  it('works out the percent of the target', async () => {
    await TestBed.configureTestingModule({ imports: [RingChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(RingChartComponent);
    fixture.componentRef.setInput('value', 45);
    fixture.componentRef.setInput('target', 60);
    fixture.detectChanges();
    expect(fixture.componentInstance.percent()).toBe(75);
  });
});
