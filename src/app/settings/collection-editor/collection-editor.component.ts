import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { FIELD_TYPE_LABELS } from '../../core/domain/fields';
import { FIELD_TYPES, Field, FieldType, TONES, Tone } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectComponent } from '../../ui/select/select.component';
import { TextareaComponent } from '../../ui/textarea/textarea.component';

/** Shape a list: its name, colour, quick add words and fields. Each field is one Excel column. */
@Component({
  selector: 'app-collection-editor',
  imports: [ButtonComponent, CdkDrag, CdkDragHandle, CdkDropList, IconComponent, InputComponent, SelectComponent, TextareaComponent],
  templateUrl: './collection-editor.component.html',
  styleUrl: './collection-editor.component.scss',
  host: { class: 'grid gap-4' },
})
export class CollectionEditorComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly collectionId = input.required<string>();
  readonly deleted = output<void>();

  readonly collection = computed(() => this.store.collection(this.collectionId()));
  readonly count = computed(() => this.store.records(this.collectionId()).length);
  readonly usedOn = computed(() => {
    const blocks = (this.store.data()?.blocks ?? []).filter((b) => b.collectionId === this.collectionId());
    return [...new Set(blocks.map((b) => this.store.page(b.pageId)?.title).filter(Boolean))].join(', ');
  });
  readonly typeChoices = FIELD_TYPES.map((t) => ({ value: t, label: FIELD_TYPE_LABELS[t] }));
  readonly tones = TONES;

  rename(name: string): void {
    if (name.trim()) this.store.updateCollection(this.collectionId(), { name: name.trim() });
  }
  setTone(tone: Tone): void {
    this.store.updateCollection(this.collectionId(), { tone });
  }
  setQuickWords(text: string): void {
    this.store.updateCollection(this.collectionId(), { quickWords: text.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean) });
  }
  quickWords(): string {
    return (this.collection()?.quickWords ?? []).filter((w) => w !== '*').join(', ');
  }
  renameField(field: Field, name: string): void {
    if (name.trim()) this.store.updateField(this.collectionId(), field.id, { name: name.trim() });
  }
  setType(field: Field, type: string): void {
    this.store.updateField(this.collectionId(), field.id, { type: type as FieldType, options: type === 'select' && !field.options.length ? ['Option 1'] : field.options });
  }
  setChoices(field: Field, text: string): void {
    this.store.updateField(this.collectionId(), field.id, { options: text.split('\n').map((o) => o.trim()).filter(Boolean) });
  }
  readonly reorderAnnouncement = signal('');
  dropField(event: CdkDragDrop<unknown>): void {
    const field = this.collection()?.fields[event.previousIndex];
    if (!field || event.previousIndex === event.currentIndex) return;
    this.store.moveFieldTo(this.collectionId(), field.id, event.currentIndex);
    this.announceField(field.id);
  }
  moveByKey(event: Event, field: Field, step: -1 | 1): void {
    event.preventDefault();
    this.store.moveField(this.collectionId(), field.id, step);
    this.announceField(field.id);
  }
  private announceField(id: string): void {
    const fields = this.collection()?.fields ?? [];
    const index = fields.findIndex((field) => field.id === id);
    if (index >= 0) this.reorderAnnouncement.set(`${fields[index].name}, position ${index + 1} of ${fields.length}.`);
  }
  removeField(field: Field): void {
    const listId = this.collectionId();
    this.deletion.ask('Delete field?', `Remove "${field.name}" from this list? Its values will no longer be shown.`, () => this.store.removeField(listId, field.id));
  }
  addField(): void {
    this.store.addField(this.collectionId(), 'New field', 'text');
  }
  removeList(): void {
    const list = this.collection();
    if (!list) return;
    this.deletion.ask('Delete list?', `Delete "${list.name}" and all its items? Blocks using it will lose their list connection.`, () => {
      this.store.removeCollection(list.id);
      this.deleted.emit();
    });
  }
}
