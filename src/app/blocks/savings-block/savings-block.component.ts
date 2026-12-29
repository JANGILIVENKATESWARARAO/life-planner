import { Component, computed, inject, input, signal } from '@angular/core';
import { BLOCK_DEFS } from '../../core/domain/blocks';
import { formatDate, todayIso } from '../../core/domain/dates';
import { formatAmount } from '../../core/domain/fields';
import { Block, CellValue, fieldOf } from '../../core/domain/model';
import { INSTALLMENT_DAYS, SAVINGS_HISTORY_ID, SAVINGS_ID, SavingsGroup, maturesText, savingsTrend, summarizeSavings } from '../../core/domain/savings';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { LineChartComponent } from '../charts/line-chart/line-chart.component';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ProgressBarComponent } from '../../ui/progress-bar/progress-bar.component';
import { SecretComponent } from '../../ui/secret/secret.component';
import { SegmentedComponent } from '../../ui/segmented/segmented.component';
import { SelectChoice } from '../../ui/select/select.component';

export type SavingsView = 'type' | 'place' | 'all' | 'trend';

/** What you have saved so far: one total, split by type (FD, RD, SIP...) and by bank or platform. */
@Component({
  selector: 'app-savings-block',
  imports: [ButtonComponent, IconComponent, LineChartComponent, ProgressBarComponent, SecretComponent, SegmentedComponent],
  templateUrl: './savings-block.component.html',
  styleUrl: './savings-block.component.scss',
  host: { class: 'block' },
})
export class SavingsBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  private readonly mask = inject(MoneyMask, { optional: true });
  private readonly today = todayIso();
  readonly block = input.required<Block>();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  /** Saved settings first, then sensible defaults for this list, so older cards keep working. */
  private readonly setting = (key: string): CellValue => {
    const saved = this.block().settings[key];
    return saved !== undefined ? saved : BLOCK_DEFS.savings.defaults(this.collection())[key] ?? '';
  };
  private readonly field = (key: string) => fieldOf(this.collection(), String(this.setting(key)));

  readonly summary = computed(() => summarizeSavings(this.store.records(this.block().collectionId), this.collection(), {
    value: this.field('valueFieldId'),
    invested: this.field('investedFieldId'),
    type: this.field('typeFieldId'),
    place: this.field('placeFieldId'),
    maturity: this.field('maturityFieldId'),
    updated: this.field('dateFieldId'),
  }, this.today));

  readonly installmentDays = INSTALLMENT_DAYS;
  readonly showsInstallments = computed(() => this.collection()?.id === SAVINGS_ID);
  /** Monthly totals live next to the starter Savings list only. */
  readonly hasHistory = computed(() => this.block().collectionId === SAVINGS_ID && Boolean(this.store.collection(SAVINGS_HISTORY_ID)));
  readonly trend = computed(() => savingsTrend(this.hasHistory() ? this.store.records(SAVINGS_HISTORY_ID) : [], this.today));
  readonly hasType = computed(() => Boolean(this.field('typeFieldId')));
  readonly hasPlace = computed(() => Boolean(this.field('placeFieldId')));
  readonly views = computed<SelectChoice[]>(() => [
    ...(this.hasType() ? [{ value: 'type', label: 'By type' }] : []),
    ...(this.hasPlace() ? [{ value: 'place', label: 'By bank' }] : []),
    { value: 'all', label: 'All' },
    ...(this.hasHistory() ? [{ value: 'trend', label: 'Over time' }] : []),
  ]);
  private readonly picked = signal<SavingsView>('type');
  /** Falls back to a view that exists when a field is not set. */
  readonly view = computed<SavingsView>(() => (this.views().some((v) => v.value === this.picked()) ? this.picked() : (this.views()[0].value as SavingsView)));
  readonly groups = computed<SavingsGroup[]>(() => (this.view() === 'place' ? this.summary().byPlace : this.summary().byType));

  /** The expanded bank or type in the current view. */
  readonly openGroup = signal<string | null>(null);

  /** The type under the pointer or focus, so the bar and the list light up together. */
  readonly active = signal('');

  readonly masked = computed(() => Boolean(this.mask?.active()));
  /** The chart draws amounts as •••• until the page eye is used. */
  readonly chartUnit = computed(() => (this.mask?.active() && !this.mask?.revealed() ? 'hidden' : 'money'));
  readonly currency = computed(() => this.store.currency());
  readonly goal = computed(() => Math.max(0, Number(this.setting('goal')) || 0));
  readonly goalPercent = computed(() => (this.goal() ? Math.round((this.summary().total / this.goal()) * 100) : 0));

  readonly placeCount = computed(() => this.summary().byPlace.filter((g) => g.label !== 'Not set').length);
  readonly updatedText = computed(() => (this.summary().updated ? formatDate(this.summary().updated, { day: 'numeric', month: 'short', year: 'numeric' }) : ''));
  readonly barLabel = computed(() => this.summary().byType.map((g) => `${g.label} ${g.share}%`).join(', '));

  money(value: number): string {
    return formatAmount(value, 'money', this.store.currency());
  }
  signed(value: number): string {
    return `${value > 0 ? '+' : value < 0 ? '−' : ''}${this.money(Math.abs(value))}`;
  }
  colour(slot: number): string {
    return `var(--palette-calm-${(slot % 6) + 1})`;
  }
  when(days: number): string {
    return maturesText(days);
  }
  shortDate(iso: string): string {
    return formatDate(iso, { day: 'numeric', month: 'short' });
  }
  detail(type: string, place: string): string {
    return [type, place].filter(Boolean).join(' · ');
  }

  setView(value: string): void {
    this.picked.set(value as SavingsView);
    this.active.set('');
    this.openGroup.set(null);
  }
  toggleGroup(key: string): void {
    this.openGroup.update((open) => (open === key ? null : key));
  }
  countText(count: number): string {
    return `${count} ${count === 1 ? 'item' : 'items'}`;
  }
  groupText(group: SavingsGroup): string {
    const parts = group.parts?.length ?? 0;
    const label = this.view() === 'type' ? 'banks / platforms' : 'types';
    return parts > 1 ? `${parts} ${label} · ${this.countText(group.count)}` : this.countText(group.count);
  }
  maturityText(iso: string): string {
    return formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  hover(key: string): void {
    if (this.view() === 'type') this.active.set(key);
  }
  add(): void {
    const list = this.collection();
    const updated = this.field('dateFieldId');
    if (list) this.dialog.create(list.id, updated ? { [updated.id]: this.today } : {});
  }
  open(recordId: string): void {
    const list = this.collection();
    if (list) this.dialog.edit(list.id, recordId);
  }
}
