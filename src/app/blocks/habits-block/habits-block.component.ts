import { Component, computed, inject, input, signal } from '@angular/core';
import { addDays, formatDate, startOfWeek, todayIso, weekDays } from '../../core/domain/dates';
import { Block, fieldOf, firstField } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** One row per habit, one box per day. A ticked box is one record in the habit log. */
@Component({
  selector: 'app-habits-block',
  imports: [EmptyStateComponent, IconComponent],
  templateUrl: './habits-block.component.html',
  styleUrl: './habits-block.component.scss',
  host: { class: 'block' },
})
export class HabitsBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly week = signal(startOfWeek(this.today));

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly habitField = computed(() => fieldOf(this.collection(), String(this.block().settings['habitFieldId'] ?? '')) ?? firstField(this.collection(), 'select'));
  readonly dateField = computed(() => fieldOf(this.collection(), String(this.block().settings['dateFieldId'] ?? '')) ?? firstField(this.collection(), 'date'));
  readonly days = computed(() => weekDays(this.week()).map((date) => ({ date, letter: formatDate(date, { weekday: 'narrow' }), name: formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' }), future: date > this.today, today: date === this.today })));
  readonly weekLabel = computed(() => (this.week() === startOfWeek(this.today) ? 'This week' : `Week of ${formatDate(this.week(), { month: 'short', day: 'numeric' })}`));
  private readonly checks = computed(() => {
    const habit = this.habitField();
    const date = this.dateField();
    const map = new Map<string, string>();
    if (!habit || !date) return map;
    for (const r of this.store.records(this.block().collectionId)) map.set(`${r.values[habit.id]}|${r.values[date.id]}`, r.id);
    return map;
  });
  readonly rows = computed(() => (this.habitField()?.options ?? []).map((name) => {
    const cells = this.days().map((d) => ({ ...d, done: this.checks().has(`${name}|${d.date}`) }));
    return { name, cells, count: cells.filter((c) => c.done).length };
  }));

  toggle(name: string, date: string): void {
    const habit = this.habitField();
    const dateField = this.dateField();
    if (!habit || !dateField) return;
    const existing = this.checks().get(`${name}|${date}`);
    if (existing) this.store.removeRecord(existing, true);
    else this.store.addRecord(this.block().collectionId, { [habit.id]: name, [dateField.id]: date });
  }
  shift(weeks: number): void {
    this.week.set(addDays(this.week(), weeks * 7));
  }
}
