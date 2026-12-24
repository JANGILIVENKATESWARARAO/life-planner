import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { ChartData, ticks } from '../../../core/domain/chart-engine';
import { formatValue } from '../../chart-format';
import { colorAt } from '../../chart-format';
import { fitLabel, trackWidth } from '../chart-size';

const PAD = { left: 56, right: 8, top: 22, bottom: 30 };

/** Vertical bars. With `stacked`, every series is stacked on the one before it. */
@Component({
  selector: 'app-bar-chart',
  templateUrl: './bar-chart.component.html',
  styleUrl: './bar-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class BarChartComponent {
  readonly data = input.required<ChartData>();
  readonly stacked = input(false);
  readonly palette = input('calm');
  readonly unit = input('number');
  readonly currency = input('INR');
  readonly height = input(220);
  readonly showValues = input(false);
  readonly showLegend = input(false);
  readonly width = trackWidth();
  readonly hover = signal(-1);

  readonly geo = computed(() => {
    const d = this.data();
    const width = this.width();
    const height = this.height();
    const plotW = Math.max(40, width - PAD.left - PAD.right);
    const plotH = Math.max(40, height - PAD.top - PAD.bottom);
    const count = Math.max(1, d.labels.length);
    const stack = this.stacked() && d.series.length > 1;
    const peak = stack ? Math.max(0, ...d.totals) : d.max;
    const tickValues = ticks(peak);
    const top = tickValues[tickValues.length - 1] || 1;
    const band = plotW / count;
    const barW = Math.min(56, band * 0.62);
    const y = (v: number) => PAD.top + plotH - (Math.max(0, v) / top) * plotH;
    const step = Math.max(1, Math.ceil(46 / band));
    const series = stack ? d.series : d.series.slice(0, 1);
    const bars: { key: string; x: number; y: number; w: number; h: number; color: string; delay: number; index: number }[] = [];
    d.labels.forEach((_, i) => {
      const x = PAD.left + band * i + (band - barW) / 2;
      let base = 0;
      series.forEach((s, si) => {
        const v = Math.max(0, s.values[i] ?? 0);
        if (!v) return;
        const y0 = y(base);
        const y1 = y(base + v);
        bars.push({ key: `${i}-${si}`, x, y: y1, w: barW, h: Math.max(1, y0 - y1), color: colorAt(this.palette(), stack ? si : 0), delay: i * 40, index: i });
        base += v;
      });
    });
    return {
      width, height, bars,
      baseline: y(0),
      left: PAD.left,
      right: width - PAD.right,
      yTicks: tickValues.map((t) => ({ y: y(t), text: formatValue(t, this.unit(), this.currency(), true) })),
      xLabels: d.labels.map((label, i) => ({ x: PAD.left + band * i + band / 2, text: fitLabel(label, Math.max(3, Math.floor((band * step) / 7))), show: i % step === 0 })),
      values: d.labels.map((_, i) => {
        const v = stack ? d.totals[i] : d.series[0]?.values[i] ?? 0;
        return { x: PAD.left + band * i + band / 2, y: y(v) - 7, text: formatValue(v, this.unit(), this.currency(), true), show: v > 0 && band >= 30 };
      }),
      bands: d.labels.map((label, i) => ({ x: PAD.left + band * i, w: band, label, index: i })),
      legend: stack ? d.series.map((s, si) => ({ label: s.label, color: colorAt(this.palette(), si) })) : [],
    };
  });

  readonly tip = computed(() => {
    const i = this.hover();
    const d = this.data();
    if (i < 0 || i >= d.labels.length) return null;
    const g = this.geo();
    const stack = this.stacked() && d.series.length > 1;
    const lines = (stack ? d.series : d.series.slice(0, 1))
      .map((s, si) => ({ label: stack ? s.label : '', value: formatValue(s.values[i] ?? 0, this.unit(), this.currency()), color: colorAt(this.palette(), stack ? si : 0) }))
      .filter((_, si) => !stack || (d.series[si].values[i] ?? 0) !== 0);
    return {
      left: Math.min(Math.max(g.bands[i].x + g.bands[i].w / 2, 70), g.width - 70),
      label: d.labels[i],
      lines,
      total: stack ? formatValue(d.totals[i], this.unit(), this.currency()) : '',
    };
  });

  readonly summary = computed(() => {
    const d = this.data();
    return `Bar chart. ${d.labels.map((l, i) => `${l}: ${formatValue(this.stacked() ? d.totals[i] : d.series[0]?.values[i] ?? 0, this.unit(), this.currency())}`).join(', ')}`;
  });
}
