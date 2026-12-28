import { Component, computed, inject, input } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { buildFocusStats } from '../../core/domain/productivity';
import { Block } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { BarChartComponent } from '../charts/bar-chart/bar-chart.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** Focus minutes today against your goal, the last 7 days, your streak and how well you focused. */
@Component({
  selector: 'app-focus-stats-block',
  imports: [BarChartComponent, IconComponent],
  templateUrl: './focus-stats-block.component.html',
  styleUrl: './focus-stats-block.component.scss',
  host: { class: 'block' },
})
export class FocusStatsBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  readonly stats = computed(() => {
    const data = this.store.data();
    return data ? buildFocusStats(data, todayIso()) : null;
  });
  readonly goal = computed(() => Math.max(5, Number(this.block().settings['goal']) || 120));
  readonly percent = computed(() => Math.min(100, Math.round(((this.stats()?.todayMinutes ?? 0) / this.goal()) * 100)));
  readonly hasList = computed(() => !!this.store.collection('c-focus'));

  duration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  }
}
