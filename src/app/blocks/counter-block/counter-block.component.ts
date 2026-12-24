import { Component, computed, inject, input } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { Block, fieldOf, firstField } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** Tap to count today, like glasses of water. Each tap fills one more glass. */
@Component({
  selector: 'app-counter-block',
  imports: [EmptyStateComponent, IconComponent],
  templateUrl: './counter-block.component.html',
  styleUrl: './counter-block.component.scss',
  host: { class: 'block' },
})
export class CounterBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  readonly today = todayIso();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly valueField = computed(() => fieldOf(this.collection(), String(this.block().settings['valueFieldId'] ?? '')) ?? firstField(this.collection(), 'number'));
  readonly dateField = computed(() => fieldOf(this.collection(), String(this.block().settings['dateFieldId'] ?? '')) ?? firstField(this.collection(), 'date'));
  readonly goal = computed(() => Math.max(1, Math.min(24, Number(this.block().settings['goal']) || 8)));
  readonly symbol = computed(() => String(this.block().settings['symbol'] || 'glass'));
  readonly count = computed(() => {
    const value = this.valueField();
    const date = this.dateField();
    if (!value || !date) return 0;
    const record = this.store.records(this.block().collectionId).find((r) => r.values[date.id] === this.today);
    return Number(record?.values[value.id]) || 0;
  });
  readonly slots = computed(() => Array.from({ length: Math.max(this.goal(), this.count()) }, (_, i) => i + 1));

  set(value: number): void {
    const field = this.valueField();
    const date = this.dateField();
    if (!field || !date) return;
    this.store.upsertForDate(this.block().collectionId, date.id, this.today, { [field.id]: Math.max(0, value) });
  }
  /** Tapping the last full glass empties it, so a mistake is one tap to undo. */
  tap(slot: number): void {
    this.set(slot === this.count() ? slot - 1 : slot);
  }
}
