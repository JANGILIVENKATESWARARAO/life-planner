import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragPlaceholder, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { InsightsState } from '../../blocks/insights-block/insights-state.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { PageDialogComponent } from '../../shell/page-dialog/page-dialog.component';
import { ButtonComponent } from '../../ui/button/button.component';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { AddBlockComponent } from '../add-block/add-block.component';
import { BlockFrameComponent } from '../block-frame/block-frame.component';
import { BlockSettingsComponent } from '../block-settings/block-settings.component';

/**
 * One page: a 12-column grid of blocks. "Edit page" turns on dragging, resizing and settings,
 * right on the page. There is no separate designer.
 */
@Component({
  selector: 'app-page-view',
  imports: [AddBlockComponent, BlockFrameComponent, BlockSettingsComponent, ButtonComponent, CdkDrag, CdkDragPlaceholder, CdkDropList, DialogComponent, EmptyStateComponent, IconComponent, PageDialogComponent],
  providers: [InsightsState],
  templateUrl: './page-view.component.html',
  styleUrl: './page-view.component.scss',
  host: { class: '@container/page block', '[class.finance-warning-open]': 'isMoneyPage() && moneyAccess() === "locked"' },
})
export class PageViewComponent {
  private readonly store = inject(PlannerStore);
  private readonly router = inject(Router);
  /** From the route: /p/:pageId */
  readonly pageId = input.required<string>();

  readonly editing = signal(false);
  readonly panel = signal<'none' | 'add' | 'settings'>('none');
  readonly selectedBlock = signal('');
  readonly iconDialog = signal(false);

  readonly isMoneyPage = computed(() => {
    const page = this.page();
    return this.pageId() === 'p-money' || page?.title.trim().toLowerCase() === 'money'
      || this.blocks().some((block) => this.store.collection(block.collectionId)?.fields.some((field) => field.type === 'money'));
  });
  // Re-lock on navigation even when Angular reuses this route component.
  readonly moneyAccess = linkedSignal({
    source: this.pageId,
    computation: (): 'locked' | 'visible' => 'locked',
  });
  /** Pages that show amounts get the eye: Money pages and Insights. Only Money pages ask first. */
  readonly hasAmounts = computed(() => this.isMoneyPage() || this.blocks().some((block) => block.type === 'insights'));
  readonly canShowBlocks = computed(() => !this.isMoneyPage() || this.moneyAccess() === 'visible');

  readonly page = computed(() => this.store.page(this.pageId()));
  readonly blocks = computed(() => this.store.blocks(this.pageId()));
  readonly sharedWater = computed(() => this.pageId() === 'p-hydra'
    ? this.store.blocks('p-today').find((block) => block.type === 'counter' && block.collectionId === 'c-daily'
      && (!block.settings['valueFieldId'] || block.settings['valueFieldId'] === 'water'))
    : undefined);

  readonly mask = inject(MoneyMask);

  constructor() {
    // Navigation hides amounts again, even if the router reuses this component.
    effect(() => {
      this.pageId();
      this.mask.revealed.set(false);
      this.mask.active.set(this.hasAmounts());
    });
    // Leaving a page closes its editor.
    effect(() => {
      this.pageId();
      this.editing.set(false);
      this.panel.set('none');
      this.iconDialog.set(false);
    });
    effect(() => {
      if (this.store.loaded() && this.store.data() && !this.page()) void this.router.navigate(['/p', this.store.visiblePages()[0]?.id ?? 'p-today']);
    });
  }

  acceptMoneyWarning(): void {
    if (this.isMoneyPage() && this.moneyAccess() === 'locked') this.moneyAccess.set('visible');
  }
  toggleMoneyVisibility(): void {
    this.mask.revealed.update((visible) => !visible);
  }
  ngOnDestroy(): void {
    this.mask.revealed.set(false);
    this.mask.active.set(false);
  }
  leaveMoneyPage(): void {
    const fallback = this.store.visiblePages().find((page) => page.id !== this.pageId());
    if (fallback) void this.router.navigate(['/p', fallback.id]);
    else void this.router.navigate(['/settings']);
  }
  toggleEditing(): void {
    if (!this.canShowBlocks()) return;
    this.editing.update((on) => !on);
    if (!this.editing()) this.panel.set('none');
  }
  rename(event: Event): void {
    const title = (event.target as HTMLElement).textContent?.trim() ?? '';
    const page = this.page();
    if (page && title && title !== page.title) this.store.updatePage(page.id, { title });
    else if (page) (event.target as HTMLElement).textContent = page.title;
  }
  blurOnEnter(event: Event): void {
    event.preventDefault();
    (event.target as HTMLElement).blur();
  }
  openSettings(blockId: string): void {
    this.selectedBlock.set(blockId);
    this.panel.set('settings');
  }
  onAdded(blockId: string): void {
    this.openSettings(blockId);
  }
  drop(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex === event.currentIndex) return;
    const ids = this.blocks().map((b) => b.id);
    moveItemInArray(ids, event.previousIndex, event.currentIndex);
    this.store.reorderBlocks(this.pageId(), ids);
  }
  duplicateBlock(blockId: string): void {
    this.store.duplicateBlock(blockId);
  }
  removeBlock(blockId: string): void {
    if (this.selectedBlock() === blockId) this.panel.set('none');
    this.store.removeBlock(blockId);
  }
  removePage(): void {
    const page = this.page();
    if (!page || page.locked) return;
    this.store.removePage(page.id);
  }
}
