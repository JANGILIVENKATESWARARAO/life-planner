import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ChartData, doughnutSegments } from '../../../core/domain/chart-engine';
import { formatValue } from '../../chart-format';
import { colorAt } from '../../chart-format';

const SIZE = 200;

/** Doughnut with the total in the middle. Hovering a slice or legend row shows that slice instead. */
@Component({
  selector: 'app-doughnut-chart',
  templateUrl: './doughnut-chart.component.html',
  styleUrl: './doughnut-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: '@container block min-w-0' },
})
export class DoughnutChartComponent {
  readonly data = input.required<ChartData>();
  readonly palette = input('calm');
  readonly unit = input('number');
  readonly currency = input('INR');
  readonly showLegend = input(true);
  readonly hover = signal(-1);
  readonly size = SIZE;

  readonly slices = computed(() => {
    const d = this.data();
    const values = d.series.length > 1 ? d.totals : d.series[0]?.values ?? [];
    return doughnutSegments(values, SIZE / 2, SIZE / 2, SIZE / 2 - 6, SIZE / 2 - 34).map((s) => ({
      ...s,
      label: d.labels[s.index],
      color: colorAt(this.palette(), s.index),
      text: formatValue(s.value, this.unit(), this.currency()),
      delay: s.index * 70,
    }));
  });
  readonly total = computed(() => this.slices().reduce((a, s) => a + s.value, 0));
  readonly center = computed(() => {
    const slice = this.slices().find((s) => s.index === this.hover());
    return slice
      ? { value: slice.text, label: `${slice.label} · ${slice.percent}%` }
      : { value: formatValue(this.total(), this.unit(), this.currency()), label: 'Total' };
  });
  readonly summary = computed(() => `Doughnut chart. ${this.slices().map((s) => `${s.label} ${s.percent}%`).join(', ')}`);
}
