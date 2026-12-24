import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ADDABLE_BLOCKS, BLOCK_DEFS, BlockDef } from '../../core/domain/blocks';
import { BlockType } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectComponent } from '../../ui/select/select.component';
import { SidePanelComponent } from '../../ui/side-panel/side-panel.component';

/** Pick a block type, then the list it shows. The new block lands at the top of the page. */
@Component({
  selector: 'app-add-block',
  imports: [ButtonComponent, IconComponent, InputComponent, SelectComponent, SidePanelComponent],
  templateUrl: './add-block.component.html',
  styleUrl: './add-block.component.scss',
  host: { class: 'contents' },
})
export class AddBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly pageId = input.required<string>();
  readonly closed = output<void>();
  readonly added = output<string>();

  readonly defs = ADDABLE_BLOCKS.map((t) => BLOCK_DEFS[t]);
  readonly picked = signal<BlockDef | null>(null);
  readonly collectionId = signal('');
  readonly newListName = signal('');
  readonly listChoices = computed(() => [...this.store.collections().map((c) => ({ value: c.id, label: c.name })), { value: '__new', label: 'A new list…' }]);

  pick(type: BlockType): void {
    const def = BLOCK_DEFS[type];
    this.picked.set(def);
    if (!def.needsCollection) this.add();
    else if (!this.collectionId()) this.collectionId.set(this.store.collections()[0]?.id ?? '__new');
  }

  add(): void {
    const def = this.picked();
    if (!def) return;
    let collectionId = this.collectionId();
    if (def.needsCollection && collectionId === '__new') collectionId = this.store.addCollection(this.newListName() || 'New list');
    const id = this.store.addBlock(this.pageId(), def.type, def.needsCollection ? collectionId : '');
    this.added.emit(id);
  }
}
