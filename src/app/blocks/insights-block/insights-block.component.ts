import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { todayIso } from '../../core/domain/dates';
import { INSIGHT_PERIODS, InsightItem, InsightPeriod, buildInsightCharts, buildInsights, hasChartData } from '../../core/domain/insights';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { BarChartComponent } from '../charts/bar-chart/bar-chart.component';
import { DoughnutChartComponent } from '../charts/doughnut-chart/doughnut-chart.component';
import { LineChartComponent } from '../charts/line-chart/line-chart.component';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { SecretComponent } from '../../ui/secret/secret.component';
import { SegmentedComponent } from '../../ui/segmented/segmented.component';

/**
 * Cards with plain facts from your lists: top expenses, spending against last month,
 * overdue and due-today tasks, bills, the week ahead and your diary streak.
 * Amounts follow the page eye, like on Money.
 */
@Component({
  selector: 'app-insights-block',
  imports: [BarChartComponent, ButtonComponent, DoughnutChartComponent, IconComponent, LineChartComponent, SecretComponent, SegmentedComponent],
  templateUrl: './insights-block.component.html',
  styleUrl: './insights-block.component.scss',
  host: { class: 'block @container/insights' },
})
export class InsightsBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mask = inject(MoneyMask);
  readonly currency = computed(() => this.store.currency());
  /** Money charts follow the page eye: hidden amounts draw as ••••. */
  readonly moneyUnit = computed(() => (this.mask.active() && !this.mask.revealed() ? 'hidden' : 'money'));
  readonly hasData = hasChartData;
  readonly periods = INSIGHT_PERIODS;
  readonly period = signal<InsightPeriod>('month');
  readonly today = todayIso();

  readonly insights = computed(() => {
    const data = this.store.data();
    return data ? buildInsights(data, this.today, this.period(), this.store.currency()) : null;
  });
  readonly charts = computed(() => {
    const data = this.store.data();
    return data ? buildInsightCharts(data, this.today, this.period()) : null;
  });
  readonly periodLabel = computed(() => (this.period() === 'day' ? 'today' : this.period() === 'week' ? 'this week' : 'this month'));

  jump(event: MouseEvent, id: string): void {
    event.preventDefault();
    const heading = this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }

  setPeriod(value: string): void {
    if (value === 'day' || value === 'week' || value === 'month') this.period.set(value);
  }
  open(item: InsightItem): void {
    this.dialog.edit(item.collectionId, item.recordId);
  }
  writeDiary(): void {
    const page = this.store.data()?.blocks.find((b) => b.type === 'diary')?.pageId ?? 'p-diary';
    void this.router.navigate(['/p', page]);
  }
}
