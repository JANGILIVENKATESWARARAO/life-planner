import { Component, computed, inject, input, signal } from '@angular/core';
import { addDays, formatDate, startOfWeek, todayIso, weekDays } from '../../core/domain/dates';
import { Block, fieldOf, firstField } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { InputComponent } from '../../ui/input/input.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** One row per habit, one box per day. A ticked box is one record in the habit log. */
@Component({
  selector: 'app-habits-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, InputComponent],
  templateUrl: './habits-block.component.html',
  styleUrl: './habits-block.component.scss',
  host: { class: 'block' },
})
export class HabitsBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly week = signal(startOfWeek(this.today));
  readonly canManage = computed(() => this.block().pageId === 'p-today' && this.habitField()?.type === 'select');
  readonly habitName = signal('');
  readonly habitMessage = signal('');
  readonly removing = signal('');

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

  addHabit(): void {
    const field = this.habitField();
    const name = this.habitName().trim();
    if (!field || !this.canManage() || !name) return;
    const sameName = (other: string) => other.toLowerCase() === name.toLowerCase();
    if (field.options.some(sameName)) {
      this.habitMessage.set('That habit is already on your list.');
      return;
    }
    const previousName = this.store.records(this.block().collectionId)
      .map((record) => String(record.values[field.id] ?? '')).find(sameName);
    this.store.updateField(this.block().collectionId, field.id, { options: [...field.options, previousName ?? name] });
    this.habitName.set('');
    this.habitMessage.set(`Added ${previousName ?? name}.`);
  }
  removeHabit(): void {
    const field = this.habitField();
    const name = this.removing();
    if (!field || !this.canManage() || !field.options.includes(name)) return;
    this.store.updateField(this.block().collectionId, field.id, { options: field.options.filter((option) => option !== name) });
    this.removing.set('');
    this.habitMessage.set(`Removed ${name} from the tracker. Its history was kept.`);
  }

  toggle(name: string, date: string): void {
    const habit = this.habitField();
    const dateField = this.dateField();
    if (!habit || !dateField) return;
    const existing = this.checks().get(`${name}|${date}`);
    if (existing) this.deletion.ask('Remove habit check-in?', `Remove the "${name}" check-in for ${date}?`, () => this.store.removeRecord(existing, true));
    else this.store.addRecord(this.block().collectionId, { [habit.id]: name, [dateField.id]: date });
  }
  shift(weeks: number): void {
    this.week.set(addDays(this.week(), weeks * 7));
  }
}
