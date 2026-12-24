import { ChangeDetectionStrategy, Component, afterNextRender, computed, input, signal } from '@angular/core';
import { formatValue } from '../../chart-format';
import { colorAt } from '../../chart-format';

const RADIUS = 78;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring that spins into place and fills to value / target. Past 100% a second lap shows in red. */
@Component({
  selector: 'app-ring-chart',
  templateUrl: './ring-chart.component.html',
  styleUrl: './ring-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid min-w-0 place-items-center' },
})
export class RingChartComponent {
  readonly value = input(0);
  readonly target = input(0);
  readonly palette = input('calm');
  readonly unit = input('number');
  readonly currency = input('INR');
  readonly radius = RADIUS;
  readonly circumference = CIRCUMFERENCE;
  /** False until after the first render, so the fill animates from empty. */
  readonly ready = signal(false);
  constructor() {
    afterNextRender(() => requestAnimationFrame(() => this.ready.set(true)));
  }
  readonly percent = computed(() => (this.target() > 0 ? Math.round((this.value() / this.target()) * 100) : 0));
  readonly offset = computed(() => {
    const share = Math.min(1, Math.max(0, this.percent() / 100));
    return this.ready() ? CIRCUMFERENCE * (1 - share) : CIRCUMFERENCE;
  });
  readonly overOffset = computed(() => {
    const extra = Math.min(1, Math.max(0, this.percent() / 100 - 1));
    return this.ready() ? CIRCUMFERENCE * (1 - extra) : CIRCUMFERENCE;
  });
  readonly color = computed(() => colorAt(this.palette(), 0));
  readonly valueText = computed(() => formatValue(this.value(), this.unit(), this.currency()));
  readonly targetText = computed(() => formatValue(this.target(), this.unit(), this.currency()));
}
