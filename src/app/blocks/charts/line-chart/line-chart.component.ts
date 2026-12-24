import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ChartData, Point, areaPath, linePath, ticks } from '../../../core/domain/chart-engine';
import { formatValue } from '../../chart-format';
import { colorAt } from '../../chart-format';
import { fitLabel, trackWidth } from '../chart-size';

const PAD = { left: 56, right: 14, top: 18, bottom: 30 };

/** One line per series. The line draws itself in on first render. */
@Component({
  selector: 'app-line-chart',
  templateUrl: './line-chart.component.html',
  styleUrl: './line-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class LineChartComponent {
  readonly data = input.required<ChartData>();
  readonly palette = input('calm');
  readonly unit = input('number');
  readonly currency = input('INR');
  readonly height = input(220);
  readonly smooth = input(true);
  readonly fill = input(true);
  readonly showLegend = input(false);
  readonly showValues = input(false);
  readonly width = trackWidth();
  readonly hover = signal(-1);

  readonly geo = computed(() => {
    const d = this.data();
    const width = this.width();
    const height = this.height();
    const plotW = Math.max(40, width - PAD.left - PAD.right);
    const plotH = Math.max(40, height - PAD.top - PAD.bottom);
    const count = d.labels.length;
    const tickValues = ticks(d.max);
    const top = tickValues[tickValues.length - 1] || 1;
    const x = (i: number) => (count <= 1 ? PAD.left + plotW / 2 : PAD.left + (i / (count - 1)) * plotW);
    const y = (v: number) => PAD.top + plotH - (Math.max(0, v) / top) * plotH;
    const baseline = y(0);
    const step = Math.max(1, Math.ceil(54 / (plotW / Math.max(1, count - 1 || 1))));
    const lines = d.series.map((s, si) => {
      const points: Point[] = s.values.map((v, i) => [x(i), y(v)]);
      return {
        key: s.key,
        label: s.label,
        color: colorAt(this.palette(), si),
        line: linePath(points, this.smooth(), PAD.top, baseline),
        area: this.fill() ? areaPath(points, baseline, this.smooth(), PAD.top) : '',
        dots: points.map((p, i) => ({ x: p[0], y: p[1], i })),
      };
    });
    return {
      width, height, lines, baseline,
      left: PAD.left,
      right: width - PAD.right,
      top: PAD.top,
      yTicks: tickValues.map((t) => ({ y: y(t), text: formatValue(t, this.unit(), this.currency(), true) })),
      xLabels: d.labels.map((label, i) => ({ x: x(i), text: fitLabel(label, 10), show: i % step === 0 || i === count - 1 })),
      hits: d.labels.map((_, i) => {
        const half = count <= 1 ? plotW / 2 : plotW / (count - 1) / 2;
        return { x: x(i) - half, w: half * 2, cx: x(i), index: i };
      }),
      values: this.showValues() && count <= 12 ? (d.series[0]?.values ?? []).map((v, i) => ({ x: x(i), y: y(v) - 10, text: formatValue(v, this.unit(), this.currency(), true) })) : [],
    };
  });

  readonly tip = computed(() => {
    const i = this.hover();
    const d = this.data();
    if (i < 0 || i >= d.labels.length) return null;
    const g = this.geo();
    return {
      x: g.hits[i].cx,
      left: Math.min(Math.max(g.hits[i].cx, 70), g.width - 70),
      label: d.labels[i],
      lines: d.series.map((s, si) => ({ label: d.series.length > 1 ? s.label : '', value: formatValue(s.values[i] ?? 0, this.unit(), this.currency()), color: colorAt(this.palette(), si) })),
    };
  });

  readonly summary = computed(() => {
    const d = this.data();
    return `Line chart. ${d.series.map((s) => `${d.series.length > 1 ? s.label + ': ' : ''}${d.labels.map((l, i) => `${l} ${formatValue(s.values[i] ?? 0, this.unit(), this.currency())}`).join(', ')}`).join('. ')}`;
  });
}
