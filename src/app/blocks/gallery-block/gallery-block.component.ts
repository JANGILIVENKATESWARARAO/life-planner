import { Component, computed, inject, input } from '@angular/core';
import { Block, PlannerRecord, fieldOf, firstField } from '../../core/domain/model';
import { recordTitle } from '../../core/domain/record-text';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

const AREA_TONES = ['sage', 'amber', 'rose', 'blue', 'plum', 'teal', 'sand'];

/** Picture cards with a caption. Without a picture, a card shows a soft colour field and the first letter. */
@Component({
  selector: 'app-gallery-block',
  imports: [EmptyStateComponent, IconComponent],
  templateUrl: './gallery-block.component.html',
  styleUrl: './gallery-block.component.scss',
  host: { class: 'block' },
})
export class GalleryBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  readonly block = input.required<Block>();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly imageField = computed(() => fieldOf(this.collection(), String(this.block().settings['imageFieldId'] ?? '')));
  readonly labelField = computed(() => fieldOf(this.collection(), String(this.block().settings['groupFieldId'] ?? '')));
  readonly doneField = computed(() => firstField(this.collection(), 'checkbox'));
  readonly size = computed(() => String(this.block().settings['size'] || 'm'));
  readonly cards = computed(() => {
    const image = this.imageField();
    const label = this.labelField();
    const done = this.doneField();
    const note = this.collection()?.fields.filter((f) => f.type === 'text')[1];
    const labels = label?.options ?? [];
    return this.store.records(this.block().collectionId).map((r) => {
      const tag = label ? String(r.values[label.id] ?? '') : '';
      const title = recordTitle(r, this.collection());
      return {
        record: r, title, tag, initial: title.charAt(0).toUpperCase(),
        note: note ? String(r.values[note.id] ?? '') : '',
        picture: image && /^https?:\/\//i.test(String(r.values[image.id] ?? '')) ? String(r.values[image.id]) : '',
        done: done ? Boolean(r.values[done.id]) : false,
        tone: `var(--color-${AREA_TONES[Math.max(0, labels.indexOf(tag)) % AREA_TONES.length]})`,
      };
    });
  });

  open(record: PlannerRecord): void {
    this.dialog.edit(record.collectionId, record.id);
  }
  add(): void {
    const collection = this.collection();
    if (collection) this.dialog.create(collection.id);
  }
}
