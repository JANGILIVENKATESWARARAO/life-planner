import { Component, computed, inject, input, signal } from '@angular/core';
import { DATE_RANGES, todayIso } from '../../core/domain/dates';
import { Block, PlannerRecord, firstField, pick, titleField } from '../../core/domain/model';
import { pageOf, queryRecords } from '../../core/domain/query';
import { recordMeta, recordMoney, recordTitle } from '../../core/domain/record-text';
import { taskPeriodChoices, taskPeriodField } from '../../core/domain/task-period';
import { ButtonComponent } from '../../ui/button/button.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectComponent } from '../../ui/select/select.component';
import { MoneyMask } from '../../shared/money-mask.service';
import { SecretComponent } from '../../ui/secret/secret.component';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { PagerComponent } from '../../ui/pager/pager.component';

/** Tick things off. A finished item checks itself and fades, then slides down the list. */
@Component({
  selector: 'app-checklist-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, InputComponent, PagerComponent, SecretComponent, SelectComponent],
  templateUrl: './checklist-block.component.html',
  styleUrl: './checklist-block.component.scss',
  host: { class: 'block' },
})
export class ChecklistBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  private readonly dialog = inject(RecordDialogService);
  readonly block = input.required<Block>();
  readonly page = signal(1);
  readonly today = todayIso();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly taskPeriod = computed(() => taskPeriodField(this.collection()));
  readonly periodChoices = computed(() => taskPeriodChoices(this.taskPeriod()));
  readonly newTitle = signal('');
  readonly period = signal('');
  readonly doneField = computed(() => firstField(this.collection(), 'checkbox'));
  readonly range = computed(() => pick(this.block().settings['range'], DATE_RANGES, 'all'));
  readonly items = computed(() => {
    const s = this.block().settings;
    return queryRecords(this.store.records(this.block().collectionId), this.collection(), {
      range: this.range(), dateFieldId: String(s['dateFieldId'] ?? ''), hideDone: Boolean(s['hideDone']),
      sortFieldId: String(s['sortFieldId'] ?? ''), sortDir: s['sortDir'] === 'desc' ? 'desc' : 'asc',
    }, this.today);
  });
  readonly pageSize = computed(() => Number(this.block().settings['pageSize']) || 8);
  /** The rows drop-down under the list saves into the block, so it is remembered. */
  setPageSize(size: number): void {
    this.store.updateBlockSettings(this.block().id, { pageSize: String(size) });
    this.page.set(1);
  }
  readonly slice = computed(() => pageOf(this.items(), this.page(), this.pageSize()));
  readonly doneCount = computed(() => {
    const done = this.doneField();
    return done ? this.items().filter((r) => r.values[done.id]).length : 0;
  });
  readonly showAdd = computed(() => this.block().settings['showAdd'] !== false);
  readonly showDate = computed(() => this.range() !== 'today');

  title(record: PlannerRecord): string {
    return recordTitle(record, this.collection());
  }
  private readonly mask = inject(MoneyMask, { optional: true });
  /** On a Money page the amount is shown on its own, hidden behind an eye. */
  money(record: PlannerRecord): string {
    return this.mask?.active() ? recordMoney(record, this.collection(), this.store.currency()) : '';
  }
  meta(record: PlannerRecord): string {
    return recordMeta(record, this.collection(), this.store.currency(), this.showDate(), !this.mask?.active());
  }
  isDone(record: PlannerRecord): boolean {
    const done = this.doneField();
    return done ? Boolean(record.values[done.id]) : false;
  }
  toggle(record: PlannerRecord): void {
    const done = this.doneField();
    if (done) this.store.updateRecord(record.id, { [done.id]: !record.values[done.id] });
  }
  open(record: PlannerRecord): void {
    this.dialog.edit(record.collectionId, record.id);
  }
  remove(record: PlannerRecord): void {
    this.deletion.ask('Delete item?', `Delete "${this.title(record)}"?`, () => this.store.removeRecord(record.id));
  }

  /** New items get today's date when the list shows today or later. */
  add(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const box = form.elements.namedItem('title') as HTMLInputElement | null;
    const text = (box?.value ?? this.newTitle()).trim();
    const collection = this.collection();
    const title = titleField(collection);
    if (!text || !collection || !title) return;
    const date = firstField(collection, 'date');
    const preset = date && ['today', 'upcoming', 'thisWeek', 'thisMonth'].includes(this.range()) ? { [date.id]: this.today } : {};
    const period = this.taskPeriod();
    const when = period?.options.includes(this.period()) ? { [period.id]: this.period() } : {};
    if (!this.store.addRecord(collection.id, { ...preset, ...when, [title.id]: text })) return;
    if (box) box.value = '';
    this.newTitle.set('');
    this.period.set('');
  }
}
