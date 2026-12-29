import { Component, computed, inject, input } from '@angular/core';
import { chartUnit } from '../../core/domain/chart-adapter';
import { MEASURES, aggregate } from '../../core/domain/chart-engine';
import { DATE_RANGES, addDays, addMonths, inRange, monthKey, startOfWeek, todayIso } from '../../core/domain/dates';
import { formatAmount } from '../../core/domain/fields';
import { Block, PlannerRecord, fieldOf, firstField, pick } from '../../core/domain/model';
import { queryRecords } from '../../core/domain/query';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { SecretComponent } from '../../ui/secret/secret.component';
import { ProgressBarComponent } from '../../ui/progress-bar/progress-bar.component';

/** One number that matters, with how it compares to the period before. */
@Component({
  selector: 'app-stat-block',
  imports: [ProgressBarComponent, SecretComponent],
  templateUrl: './stat-block.component.html',
  styleUrl: './stat-block.component.scss',
  host: { class: 'grid h-full content-end gap-2.5' },
})
export class StatBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  private readonly today = todayIso();
  private readonly mask = inject(MoneyMask, { optional: true });

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly s = computed(() => this.block().settings);
  readonly range = computed(() => pick(this.s()['range'], DATE_RANGES, 'thisMonth'));
  readonly valueField = computed(() => fieldOf(this.collection(), String(this.s()['valueFieldId'] ?? '')));
  readonly measure = computed(() => (this.valueField() ? pick(this.s()['measure'], MEASURES, 'sum') : 'count'));
  /** Colour spending changes without changing the meaning of other stat cards. */
  readonly isMonthlySpending = computed(() => this.block().pageId === 'p-money'
    && this.block().collectionId === 'c-expenses'
    && this.range() === 'thisMonth'
    && this.valueField()?.id === 'amount'
    && this.measure() === 'sum');
  private readonly records = computed(() => queryRecords(this.store.records(this.block().collectionId), this.collection(), { range: this.range(), dateFieldId: String(this.s()['dateFieldId'] ?? '') }, this.today));
  private readonly values = (list: readonly PlannerRecord[]): number[] => {
    const field = this.valueField();
    return list.map((r) => (field ? Number(r.values[field.id]) || 0 : 1));
  };
  readonly value = computed(() => aggregate(this.values(this.records()), this.measure()));
  readonly unit = computed(() => chartUnit(this.collection(), this.s()));
  readonly display = computed(() => formatAmount(this.value(), this.unit().unit, this.store.currency(), this.unit().suffix));
  readonly target = computed(() => Number(this.s()['target']) || 0);
  /** Money amounts follow the page-level eye button. */
  readonly masked = computed(() => Boolean(this.mask?.active()) && this.unit().unit === 'money');
  readonly percent = computed(() => (this.target() ? Math.round((this.value() / this.target()) * 100) : 0));
  readonly caption = computed(() => String(this.s()['caption'] ?? '') || (this.target() ? `${this.percent()}% of ${this.masked() && !this.mask?.revealed() ? '••••' : formatAmount(this.target(), this.unit().unit, this.store.currency(), this.unit().suffix)}` : `${this.records().length} ${this.records().length === 1 ? 'item' : 'items'}`));

  /** Change against last week or last month, for those ranges only. */
  readonly change = computed(() => {
    const range = this.range();
    if (range !== 'thisMonth' && range !== 'thisWeek') return null;
    const collection = this.collection();
    const dateField = fieldOf(collection, String(this.s()['dateFieldId'] ?? '')) ?? firstField(collection, 'date');
    if (!dateField) return null;
    const shifted = range === 'thisMonth' ? `${addMonths(monthKey(this.today), -1)}-${this.today.slice(8, 10)}` : addDays(this.today, -7);
    const previous = this.store.records(this.block().collectionId).filter((r) => {
      const date = String(r.values[dateField.id] ?? '');
      // Same part of the last period: up to the same day, so the comparison is fair.
      return inRange(date, range, shifted) && date <= shifted && (range === 'thisMonth' || date >= startOfWeek(shifted));
    });
    const before = aggregate(this.values(previous), this.measure());
    if (!before) return null;
    const delta = Math.round(((this.value() - before) / before) * 100);
    return { delta, size: Math.abs(delta), arrow: delta > 0 ? '▲' : delta < 0 ? '▼' : '', label: range === 'thisMonth' ? 'vs last month' : 'vs last week' };
  });
}
