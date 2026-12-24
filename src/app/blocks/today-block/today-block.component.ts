import { Component, computed, inject, input } from '@angular/core';
import { dayPercent, dayStones } from '../../core/domain/day-progress';
import { formatDate, todayIso } from '../../core/domain/dates';
import { Block } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';

/**
 * The day at a glance. Each list is a stone in a small cairn; a stone fills with its colour
 * as you finish things, and glows when it is complete. The cairn breathes slowly.
 */
@Component({
  selector: 'app-today-block',
  templateUrl: './today-block.component.html',
  styleUrl: './today-block.component.scss',
  host: { class: 'block' },
})
export class TodayBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly weekday = formatDate(this.today, { weekday: 'long' });
  readonly date = formatDate(this.today, { month: 'long', day: 'numeric', year: 'numeric' });

  readonly greeting = computed(() => {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const name = this.store.profile().name.trim().split(' ')[0];
    return name ? `${part}, ${name}` : part;
  });
  readonly stones = computed(() => {
    const blocks = this.store.data()?.blocks ?? [];
    return dayStones(this.store.collections(), (id) => this.store.records(id), blocks, this.today);
  });
  readonly percent = computed(() => dayPercent(this.stones()));
  /**
   * A real cairn: the smallest stone on top, the biggest at the base. The top stone is the first list in
   * the legend, so they read in the same order. Upper stones sit in front of the ones below them.
   */
  readonly cairn = computed(() => {
    const list = this.stones();
    const n = list.length;
    return list.map((s, i) => ({ ...s, width: 54 + (i * 46) / Math.max(1, n - 1), tilt: [-2, 1.5, -1, 2, -1.5, 1][i % 6], delay: i * -0.7, layer: n - i }));
  });
}
