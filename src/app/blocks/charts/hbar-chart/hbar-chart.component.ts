import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ChartData } from '../../../core/domain/chart-engine';
import { formatValue } from '../../chart-format';
import { colorAt } from '../../chart-format';

/** Horizontal bars as plain HTML rows, so long labels wrap instead of being cut off. */
@Component({
  selector: 'app-hbar-chart',
  templateUrl: './hbar-chart.component.html',
  styleUrl: './hbar-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class HbarChartComponent {
  readonly data = input.required<ChartData>();
  readonly palette = input('calm');
  readonly unit = input('number');
  readonly currency = input('INR');
  readonly showValues = input(true);
  readonly rows = computed(() => {
    const d = this.data();
    const values = d.series.length > 1 ? d.totals : d.series[0]?.values ?? [];
    const peak = Math.max(0, ...values) || 1;
    return d.labels.map((label, i) => ({
      label,
      width: Math.max(0, (values[i] / peak) * 100),
      text: formatValue(values[i] ?? 0, this.unit(), this.currency()),
      color: colorAt(this.palette(), i),
      delay: i * 50,
    }));
  });
}
