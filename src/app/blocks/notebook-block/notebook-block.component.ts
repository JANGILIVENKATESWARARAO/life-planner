import { Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { richTextToPlain } from '../../core/domain/fields';
import { Block, CellValue, PlannerRecord, firstField } from '../../core/domain/model';
import { newRecordError } from '../../core/domain/record-validation';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { RichTextComponent } from '../../ui/rich-text/rich-text.component';
import { NotebookFocusService } from './notebook-focus.service';
import { ReminderEditorComponent } from '../../shared/reminder-editor/reminder-editor.component';

/** Excel keeps at most 32,767 characters in one cell. We warn a little before that. */
export const EXCEL_CELL_LIMIT = 32767;
const WARN_AT = 30000;
const SAVE_DELAY = 600;

export interface NoteItem { record: PlannerRecord; title: string; preview: string; updated: string; pinned: boolean; }

/**
 * Notes with rich text. A list of notes on the left, the editor on the right.
 * On phones it shows one side at a time. Each note is one row of the list, so it lands in Excel too.
 */
@Component({
  selector: 'app-notebook-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, InputComponent, ReminderEditorComponent, RichTextComponent],
  templateUrl: './notebook-block.component.html',
  styleUrl: './notebook-block.component.scss',
  host: { class: 'block' },
})
export class NotebookBlockComponent implements OnDestroy {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  private readonly focus = inject(NotebookFocusService);
  readonly block = input.required<Block>();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly fields = computed(() => {
    const c = this.collection();
    return {
      title: firstField(c, 'text'),
      content: firstField(c, 'richtext'),
      updated: c?.fields.find((f) => f.id === 'updated' && f.type === 'date') ?? firstField(c, 'date'),
      pinned: firstField(c, 'checkbox'),
    };
  });

  readonly search = signal('');
  readonly selectedId = signal('');
  readonly remindOpen = signal(false);
  /** Phones: the editor is open instead of the list. */
  readonly editorOpen = signal(false);
  readonly creating = signal(false);
  readonly newTitle = signal('');
  readonly newContent = signal('');
  private readonly newValues = computed(() => {
    const { title, content } = this.fields();
    const values: Record<string, CellValue> = {};
    if (title) values[title.id] = this.newTitle().trim();
    if (content) values[content.id] = this.newContent();
    return values;
  });
  readonly newOverLimit = computed(() => this.newContent().length > EXCEL_CELL_LIMIT);
  readonly canSaveNew = computed(() => {
    const collection = this.collection();
    return !!collection && !newRecordError(collection, this.newValues()) && !this.newOverLimit();
  });
  /** Size of the note being edited, as it will be saved. */
  readonly size = signal(0);

  readonly notes = computed<NoteItem[]>(() => {
    const c = this.collection();
    const f = this.fields();
    if (!c) return [];
    return this.store.records(c.id)
      .map((record) => {
        const plain = f.content ? richTextToPlain(String(record.values[f.content.id] ?? '')) : '';
        return {
          record,
          title: (f.title ? String(record.values[f.title.id] ?? '') : '').trim(),
          preview: plain.length > 120 ? `${plain.slice(0, 117)}…` : plain,
          updated: f.updated ? String(record.values[f.updated.id] ?? '') : '',
          pinned: f.pinned ? Boolean(record.values[f.pinned.id]) : false,
        };
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated.localeCompare(a.updated) || b.record.created.localeCompare(a.record.created));
  });
  readonly shown = computed(() => {
    const term = this.search().trim().toLowerCase();
    if (!term) return this.notes();
    const f = this.fields();
    return this.notes().filter((n) => `${n.title} ${f.content ? richTextToPlain(String(n.record.values[f.content.id] ?? '')) : ''}`.toLowerCase().includes(term));
  });
  readonly current = computed(() => this.notes().find((n) => n.record.id === this.selectedId()) ?? this.notes()[0]);
  readonly content = computed(() => {
    const note = this.current();
    const field = this.fields().content;
    return note && field ? String(note.record.values[field.id] ?? '') : '';
  });
  readonly nearLimit = computed(() => this.size() > WARN_AT);
  readonly overLimit = computed(() => this.size() > EXCEL_CELL_LIMIT);

  private pending?: { id: string; html: string };
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const html = this.content();
      untracked(() => this.size.set(html.length));
    });
    // Opens a note asked for from elsewhere, like the Assistant's "Open note" button.
    effect(() => {
      const id = this.focus.noteId();
      if (!id || !this.notes().some((n) => n.record.id === id)) return;
      untracked(() => {
        this.open(id);
        this.focus.clear();
      });
    });
  }

  ngOnDestroy(): void {
    this.flush();
  }

  open(id: string): void {
    this.flush();
    this.creating.set(false);
    this.selectedId.set(id);
    this.editorOpen.set(true);
  }
  back(): void {
    this.flush();
    this.editorOpen.set(false);
  }

  newNote(): void {
    if (!this.collection() || !this.fields().content) return;
    this.flush();
    this.search.set('');
    this.creating.set(true);
    this.editorOpen.set(true);
  }

  cancelNew(): void {
    this.newTitle.set('');
    this.newContent.set('');
    this.creating.set(false);
    this.editorOpen.set(false);
  }

  saveNew(): void {
    const collection = this.collection();
    if (!collection || !this.creating() || !this.canSaveNew()) return;
    const id = this.store.addRecord(collection.id, { ...this.newValues(), ...this.stamp() });
    if (id) {
      this.cancelNew();
      this.open(id);
    }
  }

  rename(title: string): void {
    const note = this.current();
    const f = this.fields();
    if (!note || !f.title || title.trim() === note.title) return;
    this.store.updateRecord(note.record.id, { [f.title.id]: title.trim(), ...this.stamp() });
  }

  togglePin(): void {
    const note = this.current();
    const f = this.fields();
    if (note && f.pinned) this.store.updateRecord(note.record.id, { [f.pinned.id]: !note.pinned });
  }

  remove(): void {
    const note = this.current();
    if (!note) return;
    this.deletion.ask('Delete note?', `Delete "${note.title || 'this note'}"?`, () => {
      this.pending = undefined;
      clearTimeout(this.timer);
      this.store.removeRecord(note.record.id);
      this.selectedId.set('');
      this.editorOpen.set(false);
    });
  }

  /** Typing is saved a moment after you pause, so undo history stays useful. */
  edit(html: string): void {
    const note = this.current();
    if (!note) return;
    this.size.set(html.length);
    this.pending = { id: note.record.id, html };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY);
  }

  flush(): void {
    clearTimeout(this.timer);
    const pending = this.pending;
    const field = this.fields().content;
    this.pending = undefined;
    if (!pending || !field) return;
    this.store.updateRecord(pending.id, { [field.id]: pending.html, ...this.stamp() });
  }

  label(note: NoteItem): string {
    return note.title || 'Untitled note';
  }

  date(iso: string): string {
    if (!iso) return '';
    if (iso === todayIso()) return 'Today';
    const date = new Date(`${iso}T00:00:00`);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString([], { day: 'numeric', month: 'short' });
  }

  private stamp(): Record<string, string> {
    const updated = this.fields().updated;
    return updated ? { [updated.id]: todayIso() } : {};
  }
}
