import { Component, computed, inject, input } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { DATE_RANGES, todayIso } from '../../core/domain/dates';
import { formatCell } from '../../core/domain/fields';
import { Block, Field, PlannerRecord, fieldOf, firstField, pick } from '../../core/domain/model';
import { queryRecords } from '../../core/domain/query';
import { recordTitle } from '../../core/domain/record-text';
import { MoneyMask } from '../../shared/money-mask.service';
import { SecretComponent } from '../../ui/secret/secret.component';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** Cards in columns, one column per choice. Drag a card to another column to change it. */
@Component({
  selector: 'app-board-block',
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, EmptyStateComponent, IconComponent, SecretComponent],
  templateUrl: './board-block.component.html',
  styleUrl: './board-block.component.scss',
  host: { class: 'block' },
})
export class BoardBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  readonly block = input.required<Block>();
  private readonly today = todayIso();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly groupField = computed(() => fieldOf(this.collection(), String(this.block().settings['groupFieldId'] ?? '')) ?? firstField(this.collection(), 'select'));
  readonly cardFields = computed<Field[]>(() => {
    const ids = String(this.block().settings['columns'] ?? '').split(',').filter(Boolean);
    return ids.map((id) => fieldOf(this.collection(), id)).filter((f): f is Field => Boolean(f));
  });
  readonly columns = computed(() => {
    const field = this.groupField();
    if (!field) return [];
    const records = queryRecords(this.store.records(this.block().collectionId), this.collection(), {
      range: pick(this.block().settings['range'], DATE_RANGES, 'all'), dateFieldId: String(this.block().settings['dateFieldId'] ?? ''),
    }, this.today);
    const names = [...field.options];
    if (records.some((r) => !field.options.includes(String(r.values[field.id] ?? '')))) names.push('');
    return names.map((name) => ({ name, label: name || 'No ' + field.name.toLowerCase(), cards: records.filter((r) => (field.options.includes(String(r.values[field.id] ?? '')) ? r.values[field.id] === name : name === '')) }));
  });

  title(record: PlannerRecord): string {
    return recordTitle(record, this.collection());
  }
  private readonly mask = inject(MoneyMask, { optional: true });
  masked(field: Field): boolean {
    return Boolean(this.mask?.active()) && field.type === 'money';
  }
  detail(record: PlannerRecord, field: Field): string {
    return formatCell(record.values[field.id], field, this.store.currency());
  }
  open(record: PlannerRecord): void {
    this.dialog.edit(record.collectionId, record.id);
  }
  add(column: string): void {
    const field = this.groupField();
    const collection = this.collection();
    if (field && collection) this.dialog.create(collection.id, { [field.id]: column });
  }
  drop(event: CdkDragDrop<string>): void {
    const field = this.groupField();
    const record = event.item.data as PlannerRecord;
    if (!field || event.previousContainer === event.container) return;
    this.store.updateRecord(record.id, { [field.id]: event.container.data });
  }
}
