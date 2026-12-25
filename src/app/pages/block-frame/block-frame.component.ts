import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { CdkDragHandle } from '@angular/cdk/drag-drop';
import { BLOCK_DEFS } from '../../core/domain/blocks';
import { insightCard } from '../../core/domain/insight-cards';
import { BLOCK_WIDTHS, Block, BlockWidth } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { BlockHostComponent } from '../../blocks/block-host/block-host.component';
import { IconComponent } from '../../ui/icon/icon.component';

const HEIGHTS: Record<string, number> = { s: 180, m: 280, l: 400 };

/**
 * The card around a block. In edit mode it shows a drag handle, settings and a resize edge.
 * Pull the right edge and the block snaps to a quarter, third, half, two thirds or full width.
 */
@Component({
  selector: 'app-block-frame',
  imports: [BlockHostComponent, CdkDragHandle, IconComponent],
  templateUrl: './block-frame.component.html',
  styleUrl: './block-frame.component.scss',
  host: {
    class: 'group/frame relative col-span-full block min-w-0 @min-[680px]/page:col-span-[min(12,max(6,var(--span)))] @min-[1000px]/page:col-span-(--span)',
    '[style.--span]': 'liveSpan()',
    '[style.--tone]': 'tone()',
    '[class.editing]': 'editing()',
    '[class.selected]': 'selected()',
    '[class.resizing]': 'resizeFrom() !== null',
  },
})
export class BlockFrameComponent {
  private readonly store = inject(PlannerStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly block = input.required<Block>();
  readonly editing = input(false);
  readonly selected = input(false);
  readonly openSettings = output<void>();
  readonly duplicate = output<void>();
  readonly remove = output<void>();

  /** Width while the edge is being pulled, before it is saved. */
  readonly dragSpan = signal<BlockWidth | null>(null);
  readonly resizeFrom = signal<number | null>(null);
  readonly liveSpan = computed(() => this.dragSpan() ?? this.block().w);
  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly tone = computed(() => `var(--color-${this.collection()?.tone ?? 'sage'})`);
  readonly label = computed(() => this.block().type === 'insights' ? insightCard(this.block().settings['card']).label : BLOCK_DEFS[this.block().type].label);
  readonly minHeight = computed(() => HEIGHTS[this.block().h] ?? null);
  readonly chromeless = computed(() => this.block().type === 'today' || (this.block().type === 'note' && this.block().settings['size'] === 'large'));
  readonly widthLabel = computed(() => ({ 3: 'Quarter', 4: 'Third', 6: 'Half', 8: 'Two thirds', 12: 'Full' })[this.liveSpan()]);

  startResize(event: PointerEvent): void {
    event.preventDefault();
    const grid = this.host.nativeElement.parentElement;
    if (!grid) return;
    const startX = event.clientX;
    const startWidth = this.host.nativeElement.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const column = (grid.getBoundingClientRect().width - gap * 11) / 12;
    this.resizeFrom.set(startX);
    const target = event.target as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const columns = (startWidth + (e.clientX - startX) + gap) / (column + gap);
      this.dragSpan.set(nearestWidth(columns));
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      const span = this.dragSpan();
      if (span && span !== this.block().w) this.store.updateBlock(this.block().id, { w: span });
      this.dragSpan.set(null);
      this.resizeFrom.set(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }

  /** Keyboard resizing: arrow keys step through the widths. */
  resizeWithKeys(event: KeyboardEvent): void {
    const index = BLOCK_WIDTHS.indexOf(this.block().w);
    const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : index;
    if (next === index || next < 0 || next >= BLOCK_WIDTHS.length) return;
    event.preventDefault();
    this.store.updateBlock(this.block().id, { w: BLOCK_WIDTHS[next] });
  }
}

export function nearestWidth(columns: number): BlockWidth {
  return BLOCK_WIDTHS.reduce((best, w) => (Math.abs(w - columns) < Math.abs(best - columns) ? w : best), BLOCK_WIDTHS[0]);
}
