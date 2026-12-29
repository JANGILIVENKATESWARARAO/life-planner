import { Component, ElementRef, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { INSIGHT_PERIODS, InsightItem, hasChartData } from '../../core/domain/insights';
import { insightCard } from '../../core/domain/insight-cards';
import { Block } from '../../core/domain/model';
import { InsightsState } from './insights-state.service';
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
  private readonly state = inject(InsightsState);
  readonly block = input<Block>();
  readonly card = computed(() => insightCard(this.block()?.settings['card']).value);
  readonly title = computed(() => this.block()?.title || insightCard(this.card()).label);
  readonly headingId = computed(() => `insight-${this.block()?.id ?? 'preview'}`);
  readonly periods = INSIGHT_PERIODS;
  readonly period = this.state.period;
  readonly insights = this.state.insights;
  readonly charts = this.state.charts;
  readonly periodLabel = computed(() => (this.period() === 'day' ? 'today' : this.period() === 'week' ? 'this week' : 'this month'));

  jumpHref(card: string): string | null {
    const page = this.block()?.pageId;
    const target = page && this.store.blocks(page).find((block) => block.type === 'insights' && block.settings['card'] === card);
    return target ? `#insight-${target.id}` : null;
  }
  jump(event: MouseEvent, card: string): void {
    const href = this.jumpHref(card);
    if (!href) return;
    event.preventDefault();
    const heading = this.host.nativeElement.ownerDocument.getElementById(href.slice(1));
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start' });
  }

  setPeriod(value: string): void {
    if (value === 'day' || value === 'week' || value === 'month') this.period.set(value);
  }
  open(item: InsightItem): void {
    this.dialog.edit(item.collectionId, item.recordId);
  }
  /** "45m" or "1h 10m" for the change in average sleep. */
  sleepChange(minutes: number): string {
    const size = Math.abs(minutes);
    return size >= 60 ? `${Math.floor(size / 60)}h ${size % 60}m` : `${size}m`;
  }
  openSleep(): void {
    const page = this.charts()?.sleep.pageId ?? 'p-fitness';
    void this.router.navigate(['/p', page]);
  }
  writeDiary(): void {
    const page = this.store.data()?.blocks.find((b) => b.type === 'diary')?.pageId ?? 'p-diary';
    void this.router.navigate(['/p', page]);
  }
}
