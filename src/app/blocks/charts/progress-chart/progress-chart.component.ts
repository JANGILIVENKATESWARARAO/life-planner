import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ChartData } from '../../../core/domain/chart-engine';
import { formatValue } from '../../chart-format';
import { colorAt } from '../../chart-format';

/**
 * One bar per group. With a target, each bar fills toward the target (and turns red past it).
 * Without one, each bar shows its share of the total.
 */
@Component({
  selector: 'app-progress-chart',
  templateUrl: './progress-chart.component.html',
  styleUrl: './progress-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class ProgressChartComponent {
  readonly data = input.required<ChartData>();
  readonly grouped = input(true);
  readonly target = input(0);
  readonly palette = input('calm');
  readonly unit = input('number');
  readonly currency = input('INR');
  readonly rows = computed(() => {
    const d = this.data();
    const target = this.target();
    const format = (v: number) => formatValue(v, this.unit(), this.currency());
    const list = this.grouped()
      ? d.labels.map((label, i) => ({ label, value: d.series.length > 1 ? d.totals[i] : d.series[0]?.values[i] ?? 0 }))
      : [{ label: 'Total', value: d.grandTotal }];
    const whole = list.reduce((a, r) => a + Math.max(0, r.value), 0);
    return list.map((r, i) => {
      const percent = target > 0 ? Math.round((r.value / target) * 100) : whole ? Math.round((r.value / whole) * 100) : 0;
      return {
        label: r.label,
        percent,
        width: Math.min(100, Math.max(0, percent)),
        over: target > 0 && r.value > target,
        text: target > 0 ? `${format(r.value)} of ${format(target)}` : format(r.value),
        color: colorAt(this.palette(), i),
        delay: i * 60,
      };
    });
  });
}
