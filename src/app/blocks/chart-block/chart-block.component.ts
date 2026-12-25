import { Component, computed, inject, input } from '@angular/core';
import { CHART_TYPES, chartOptions, chartRows, chartUnit, goalProgress, isFieldKey } from '../../core/domain/chart-adapter';
import { aggregate, buildChart } from '../../core/domain/chart-engine';
import { DATE_RANGES, todayIso } from '../../core/domain/dates';
import { Block, pick } from '../../core/domain/model';
import { queryRecords } from '../../core/domain/query';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { BarChartComponent } from '../charts/bar-chart/bar-chart.component';
import { DoughnutChartComponent } from '../charts/doughnut-chart/doughnut-chart.component';
import { HbarChartComponent } from '../charts/hbar-chart/hbar-chart.component';
import { LineChartComponent } from '../charts/line-chart/line-chart.component';
import { ProgressChartComponent } from '../charts/progress-chart/progress-chart.component';
import { RingChartComponent } from '../charts/ring-chart/ring-chart.component';

const HEIGHTS: Record<string, number> = { s: 160, m: 220, l: 300 };

/** One chart over one list. The chart type, grouping and colours come from the block settings. */
@Component({
  selector: 'app-chart-block',
  imports: [EmptyStateComponent, BarChartComponent, DoughnutChartComponent, HbarChartComponent, LineChartComponent, ProgressChartComponent, RingChartComponent],
  templateUrl: './chart-block.component.html',
  styleUrl: './chart-block.component.scss',
  host: { class: 'block' },
})
export class ChartBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  private readonly today = todayIso();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly settings = computed(() => this.block().settings);
  readonly type = computed(() => pick(this.settings()['chartType'], CHART_TYPES, 'bar'));
  readonly records = computed(() => queryRecords(this.store.records(this.block().collectionId), this.collection(), {
    range: pick(this.settings()['range'], DATE_RANGES, 'all'), dateFieldId: String(this.settings()['dateFieldId'] ?? ''),
  }, this.today));
  readonly rows = computed(() => chartRows(this.records(), this.collection(), this.settings()));
  readonly options = computed(() => chartOptions(this.collection(), this.settings()));
  readonly data = computed(() => buildChart(this.rows(), this.options()));
  readonly unit = computed(() => {
    const u = chartUnit(this.collection(), this.settings());
    return u.unit === 'money' ? 'money' : u.suffix === 'min' ? 'min' : 'number';
  });
  private readonly mask = inject(MoneyMask, { optional: true });
  /** Money chart values follow the page-level eye button. */
  readonly moneyMasked = computed(() => Boolean(this.mask?.active()) && this.unit() === 'money');
  readonly shownUnit = computed(() => (this.moneyMasked() && !this.mask?.revealed() ? 'hidden' : this.unit()));
  readonly achievementRing = computed(() => this.type() === 'ring' && (
    this.settings()['goalProgress'] === true ||
    (this.block().pageId === 'p-vision' && this.block().collectionId === 'c-goals' && this.block().title === 'Achieved so far')));
  readonly completion = computed(() => goalProgress(this.records(), this.collection()));
  readonly total = computed(() => this.achievementRing() ? this.completion().achieved : aggregate(this.rows().map((r) => r.amount), this.options().measure));
  readonly height = computed(() => HEIGHTS[String(this.settings()['height'])] ?? 220);
  readonly palette = computed(() => String(this.settings()['palette'] || 'calm'));
  readonly currency = this.store.currency;
  readonly grouped = computed(() => isFieldKey(this.settings()['groupBy']) || ['month', 'week', 'day'].includes(String(this.settings()['groupBy'])));
  readonly flag = (key: string) => Boolean(this.settings()[key]);
  readonly target = computed(() => this.achievementRing() ? this.completion().total : Number(this.settings()['target']) || 0);
}
