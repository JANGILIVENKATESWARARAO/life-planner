import { Injectable, computed, inject, signal } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { InsightPeriod, buildInsightCharts, buildInsights } from '../../core/domain/insights';
import { PlannerStore } from '../../core/storage/planner-store.service';

/** Cards on the same page share the spending filter and calculate each data set only once. */
@Injectable({ providedIn: 'root' })
export class InsightsState {
  private readonly store = inject(PlannerStore);
  private readonly today = todayIso();
  readonly period = signal<InsightPeriod>('month');
  readonly insights = computed(() => {
    const data = this.store.data();
    return data ? buildInsights(data, this.today, this.period(), this.store.currency()) : null;
  });
  readonly charts = computed(() => {
    const data = this.store.data();
    return data ? buildInsightCharts(data, this.today, this.period()) : null;
  });
}
