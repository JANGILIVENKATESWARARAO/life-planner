import { Component, computed, effect, inject, signal } from '@angular/core';
import { CellValue, Field, blankValues, firstField } from '../../core/domain/model';
import { readValue, richTextToPlain } from '../../core/domain/fields';
import { recordTitle } from '../../core/domain/record-text';
import { newRecordError } from '../../core/domain/record-validation';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../money-mask.service';
import { DeleteConfirmService } from '../delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectComponent } from '../../ui/select/select.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';
import { RecordDialogService } from './record-dialog.service';
import { ReminderEditorComponent } from '../reminder-editor/reminder-editor.component';
import { REMINDERS_ID } from '../../core/domain/reminders';

/** Edits every field of one record. Built from the collection's fields, so it fits any list. */
@Component({
  selector: 'app-record-dialog',
  imports: [ButtonComponent, DialogComponent, InputComponent, ReminderEditorComponent, SelectComponent, ToggleComponent],
  templateUrl: './record-dialog.component.html',
  styleUrl: './record-dialog.component.scss',
  host: { class: 'contents' },
})
export class RecordDialogComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly dialog = inject(RecordDialogService);
  readonly moneyMask = inject(MoneyMask);
  readonly starList = [1, 2, 3, 4, 5];

  readonly collection = computed(() => this.store.collection(this.dialog.state()?.collectionId ?? ''));
  readonly record = computed(() => {
    const state = this.dialog.state();
    return state?.recordId ? this.store.records(state.collectionId).find((r) => r.id === state.recordId) : undefined;
  });
  /** Values being edited. Saved on "Save" for new records, right away for existing ones. */
  readonly draft = signal<Record<string, CellValue>>({});
  readonly saveError = signal('');
  /** Saved items can have reminders; a reminder itself cannot. */
  readonly canRemind = computed(() => !!this.record() && this.collection()?.id !== REMINDERS_ID);
  readonly itemDate = computed(() => { const f = firstField(this.collection(), 'date'); return f ? String(this.draft()[f.id] ?? '') : ''; });
  readonly itemTime = computed(() => { const f = firstField(this.collection(), 'time'); return f ? String(this.draft()[f.id] ?? '') : ''; });
  readonly heading = computed(() => {
    const record = this.record();
    const collection = this.collection();
    return record ? recordTitle(record, collection) : `New in ${collection?.name ?? 'list'}`;
  });

  constructor() {
    effect(() => {
      const state = this.dialog.state();
      const collection = this.collection();
      this.saveError.set('');
      if (!state || !collection) return;
      const existing = state.recordId ? this.store.records(state.collectionId).find((r) => r.id === state.recordId) : undefined;
      this.draft.set(existing ? { ...existing.values } : { ...blankValues(collection), ...state.preset });
    });
  }

  choicesFor(field: Field) {
    return [{ value: '', label: 'None' }, ...field.options.map((o) => ({ value: o, label: o }))];
  }

  valueOf(field: Field): CellValue {
    return this.draft()[field.id] ?? '';
  }
  /** Older records store blank money fields as zero, so those two cases cannot be separated. */
  maskedMoneyState(field: Field): 'empty' | 'empty-or-zero' | 'set' {
    const value = this.draft()[field.id];
    if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return 'empty';
    if ((typeof value === 'number' && value === 0) || (typeof value === 'string' && Number(value) === 0)) return 'empty-or-zero';
    return 'set';
  }
  stars(field: Field): number {
    return Number(this.valueOf(field)) || 0;
  }
  text(field: Field): string {
    return String(this.valueOf(field) ?? '');
  }
  plain(field: Field): string {
    return richTextToPlain(this.text(field));
  }

  set(field: Field, raw: unknown): void {
    this.saveError.set('');
    const value = readValue(raw, field.type, field.options);
    this.draft.update((d) => ({ ...d, [field.id]: value }));
    const record = this.record();
    if (record) this.store.updateRecord(record.id, { [field.id]: value });
  }

  save(): void {
    const state = this.dialog.state();
    const list = this.collection();
    if (!state || state.recordId || !list) return;
    const error = newRecordError(list, this.draft());
    if (error) {
      this.saveError.set(error);
      return;
    }
    if (this.store.addRecord(list.id, this.draft())) this.dialog.close();
  }

  remove(): void {
    const record = this.record();
    if (!record) return;
    this.deletion.ask('Delete item?', 'This item will be removed from its list.', () => {
      this.store.removeRecord(record.id);
      this.dialog.close();
    });
  }
}
