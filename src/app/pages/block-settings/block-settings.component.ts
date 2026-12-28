import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { BLOCK_DEFS, Choice, HEIGHT_CHOICES, PALETTE_LABELS, PALETTES, SettingDef, fieldChoices, groupChoices, visibleSettings } from '../../core/domain/blocks';
import { BLOCK_WIDTHS, CellValue, Field } from '../../core/domain/model';
import { chartUnit } from '../../core/domain/chart-adapter';
import { MoneyMask } from '../../shared/money-mask.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { colorAt } from '../../blocks/chart-format';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SegmentedComponent } from '../../ui/segmented/segmented.component';
import { SelectComponent } from '../../ui/select/select.component';
import { SidePanelComponent } from '../../ui/side-panel/side-panel.component';
import { TextareaComponent } from '../../ui/textarea/textarea.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

const WIDTH_LABELS: Record<number, string> = { 3: '¼', 4: '⅓', 6: '½', 8: '⅔', 12: 'Full' };

/**
 * Settings for one block, built from the block type's settings list.
 * Every change saves at once, so the block updates on the page while you edit.
 */
@Component({
  selector: 'app-block-settings',
  imports: [ButtonComponent, CdkDrag, CdkDragHandle, CdkDropList, IconComponent, InputComponent, SegmentedComponent, SelectComponent, SidePanelComponent, TextareaComponent, ToggleComponent],
  templateUrl: './block-settings.component.html',
  styleUrl: './block-settings.component.scss',
  host: { class: 'contents' },
})
export class BlockSettingsComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  private readonly moneyMask = inject(MoneyMask);
  readonly blockId = input.required<string>();

  hiddenMoneyTarget(key: string): boolean {
    const block = this.block();
    return key === 'target' && this.moneyMask.active() && !this.moneyMask.revealed()
      && !!block && chartUnit(this.collection(), block.settings).unit === 'money';
  }
  readonly closed = output<void>();

  readonly block = computed(() => this.store.data()?.blocks.find((b) => b.id === this.blockId()));
  readonly def = computed(() => { const b = this.block(); return b ? BLOCK_DEFS[b.type] : undefined; });
  readonly collection = computed(() => this.store.collection(this.block()?.collectionId ?? ''));
  readonly settings = computed(() => {
    const def = this.def();
    const block = this.block();
    return def && block ? visibleSettings(def, block.settings) : [];
  });
  readonly listChoices = computed<Choice[]>(() => [{ value: '', label: 'Pick a list' }, ...this.store.collections().map((c) => ({ value: c.id, label: c.name }))]);
  readonly widthChoices: Choice[] = BLOCK_WIDTHS.map((w) => ({ value: String(w), label: WIDTH_LABELS[w] }));
  readonly heightChoices: Choice[] = [{ value: 'auto', label: 'Fit content' }, ...HEIGHT_CHOICES];
  readonly paletteChoices: Choice[] = PALETTES.map((p) => ({ value: p, label: PALETTE_LABELS[p] }));
  readonly swatchIndexes = [0, 1, 2, 3, 4, 5];

  value(key: string): CellValue {
    return this.block()?.settings[key] ?? '';
  }
  text(key: string): string {
    return String(this.value(key) ?? '');
  }
  choicesFor(setting: SettingDef): Choice[] {
    switch (setting.kind) {
      case 'field': return fieldChoices(this.collection(), setting);
      case 'group': return groupChoices(this.collection(), setting.key === 'groupBy', setting.emptyLabel);
      default: return setting.choices ?? [];
    }
  }
  swatch(palette: string, i: number): string {
    return colorAt(palette, i);
  }

  set(key: string, value: CellValue): void {
    const block = this.block();
    if (block) this.store.updateBlockSettings(block.id, { [key]: value });
  }
  setNumber(key: string, raw: string): void {
    this.set(key, Number(raw) || 0);
  }
  rename(title: string): void {
    const block = this.block();
    if (block) this.store.updateBlock(block.id, { title: title.trim() });
  }
  setList(collectionId: string): void {
    const block = this.block();
    if (block) this.store.changeBlockCollection(block.id, collectionId);
  }
  setWidth(value: string): void {
    const block = this.block();
    if (block) this.store.updateBlock(block.id, { w: Number(value) as (typeof BLOCK_WIDTHS)[number] });
  }
  setHeight(value: string): void {
    const block = this.block();
    if (block) this.store.updateBlock(block.id, { h: value as 'auto' | 's' | 'm' | 'l' });
  }

  /* Column picker: which fields, in which order. */
  columnIds(key: string): string[] {
    return this.text(key).split(',').map((id) => id.trim()).filter(Boolean);
  }
  orderedFields(key: string): { field: Field; on: boolean }[] {
    const fields = this.collection()?.fields ?? [];
    const ids = this.columnIds(key);
    const on = ids.map((id) => fields.find((f) => f.id === id)).filter((f): f is Field => Boolean(f));
    return [...on.map((field) => ({ field, on: true })), ...fields.filter((f) => !ids.includes(f.id)).map((field) => ({ field, on: false }))];
  }
  toggleColumn(key: string, fieldId: string): void {
    const ids = this.columnIds(key);
    this.set(key, (ids.includes(fieldId) ? ids.filter((id) => id !== fieldId) : [...ids, fieldId]).join(','));
  }
  readonly reorderAnnouncement = signal('');
  moveColumn(key: string, fieldId: string, step: -1 | 1): void {
    const ids = this.columnIds(key);
    this.moveColumnTo(key, fieldId, ids.indexOf(fieldId) + step);
  }
  dropColumn(key: string, event: CdkDragDrop<unknown>): void {
    const active = this.orderedFields(key).filter((item) => item.on);
    const field = active[event.previousIndex]?.field;
    if (!field || !active.length) return;
    const to = Math.max(0, Math.min(event.currentIndex, active.length - 1));
    const ids = this.columnIds(key);
    const visible = active.map((item) => item.field.id);
    const from = visible.indexOf(field.id);
    if (from === to) return;
    visible.splice(from, 1);
    visible.splice(to, 0, field.id);
    this.set(key, [...visible, ...ids.filter((id) => !visible.includes(id))].join(','));
    this.announceColumn(key, field.id);
  }
  moveColumnByKey(event: Event, key: string, fieldId: string, step: -1 | 1): void {
    event.preventDefault();
    this.moveColumn(key, fieldId, step);
    this.announceColumn(key, fieldId);
  }
  private moveColumnTo(key: string, fieldId: string, to: number): void {
    const ids = this.columnIds(key);
    const from = ids.indexOf(fieldId);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(from, 1);
    ids.splice(to, 0, fieldId);
    this.set(key, ids.join(','));
  }
  private announceColumn(key: string, fieldId: string): void {
    const visible = this.orderedFields(key).filter((item) => item.on);
    const index = visible.findIndex((item) => item.field.id === fieldId);
    if (index >= 0) this.reorderAnnouncement.set(`${visible[index].field.name}, position ${index + 1} of ${visible.length}.`);
  }

  duplicate(): void {
    const block = this.block();
    if (block) this.store.duplicateBlock(block.id);
  }
  remove(): void {
    const block = this.block();
    if (!block) return;
    this.deletion.ask('Remove block?', `Remove "${block.title || 'this block'}" from this page? Its list is kept.`, () => {
      this.store.removeBlock(block.id);
      this.closed.emit();
    });
  }
}
