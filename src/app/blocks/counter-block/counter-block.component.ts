import { DecimalPipe } from '@angular/common';
import { Router } from '@angular/router';
import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { Block, fieldOf, firstField } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectChoice, SelectComponent } from '../../ui/select/select.component';
import { ProgressBarComponent } from '../../ui/progress-bar/progress-bar.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';

interface HydraaToday { date: string; totalMl: number; goalMl: number; glassMl: number; drinks: SelectChoice[]; }
interface HydraaDrink { id: string; drinkType: string; amount: number; date: string; timestamp: number; }
const HYDRAA_ORIGIN = 'https://test--jangililifeplanner.netlify.app';

/** Tap to count today, like glasses of water. Each tap fills one more glass. */
@Component({
  selector: 'app-counter-block',
  imports: [ButtonComponent, DecimalPipe, EmptyStateComponent, InputComponent, ProgressBarComponent, SelectComponent],
  templateUrl: './counter-block.component.html',
  styleUrl: './counter-block.component.scss',
  host: { class: 'block', '(document:visibilitychange)': 'refreshOnReturn()' },
})
export class CounterBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly router = inject(Router);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly hydraa = computed(() => window.location.origin === HYDRAA_ORIGIN && this.store.session() === 'owner' &&
    this.block().pageId === 'p-today' && this.block().collectionId === 'c-daily' && this.valueField()?.id === 'water');
  /** The Today water card links to the Hydraa page, unless that page is hidden or already open. */
  readonly hydraaPage = computed(() => {
    const page = this.store.page('p-hydra');
    return this.block().pageId === 'p-today' && this.block().collectionId === 'c-daily' && this.valueField()?.id === 'water' && !!page && !page.hidden;
  });
  readonly intake = signal<HydraaToday | null>(null);
  readonly hydraaBusy = signal(false);
  readonly hydraaError = signal('');
  readonly hydraaNotice = signal('');
  readonly addingDrink = signal(false);
  readonly kind = signal('water');
  readonly amount = signal('250');
  readonly pendingDrink = signal<HydraaDrink | null>(null);
  private request?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.request?.abort());
    effect(() => {
      if (this.hydraa()) untracked(() => void this.refreshHydraa());
      else untracked(() => {
        this.request?.abort();
        this.intake.set(null);
        this.pendingDrink.set(null);
        this.hydraaError.set('');
        this.hydraaNotice.set('');
        this.addingDrink.set(false);
      });
    });
  }


  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly valueField = computed(() => fieldOf(this.collection(), String(this.block().settings['valueFieldId'] ?? '')) ?? firstField(this.collection(), 'number'));
  readonly dateField = computed(() => fieldOf(this.collection(), String(this.block().settings['dateFieldId'] ?? '')) ?? firstField(this.collection(), 'date'));
  readonly goal = computed(() => Math.max(1, Math.min(24, Number(this.block().settings['goal']) || 8)));
  readonly symbol = computed(() => String(this.block().settings['symbol'] || 'glass'));
  readonly count = computed(() => {
    const value = this.valueField();
    const date = this.dateField();
    if (!value || !date) return 0;
    const record = this.store.records(this.block().collectionId).find((r) => r.values[date.id] === this.today);
    return Number(record?.values[value.id]) || 0;
  });
  readonly slots = computed(() => Array.from({ length: Math.max(this.goal(), this.count()) }, (_, i) => i + 1));

  onHydraaPage(): boolean {
    return this.router.url.split(/[?#]/)[0].replace(/\/+$/, '') === '/p/p-hydra';
  }

  openHydraa(): void {
    void this.router.navigate(['/p', 'p-hydra']);
  }

  refreshOnReturn(): void {
    if (document.visibilityState === 'visible') void this.refreshHydraa();
  }

  async refreshHydraa(): Promise<void> {
    if (this.pendingDrink()) return;
    await this.callHydraa();
  }

  async logDrink(drinkType: string, rawAmount: string | number): Promise<void> {
    const summary = this.intake();
    if (!this.hydraa() || !summary || this.pendingDrink() || this.hydraaBusy()) return;
    const amount = Number(rawAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 2000 || !summary.drinks.some((drink) => drink.value === drinkType)) {
      this.hydraaError.set('Choose a drink and enter a whole amount from 1 to 2,000 ml.');
      return;
    }
    const drink = { id: crypto.randomUUID(), drinkType, amount, date: summary.date, timestamp: Date.now() };
    this.pendingDrink.set(drink);
    await this.callHydraa(drink);
  }

  async retryDrink(): Promise<void> {
    const drink = this.pendingDrink();
    if (drink) await this.callHydraa(drink);
  }

  private async callHydraa(drink?: HydraaDrink): Promise<void> {
    if (!this.hydraa() || this.hydraaBusy()) return;
    const controller = new AbortController();
    this.request = controller;
    this.hydraaBusy.set(true);
    this.hydraaError.set('');
    this.hydraaNotice.set('');
    try {
      const response = await fetch('/api/hydraa/today', {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal,
        ...(drink ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(drink) } : {}),
      });
      if (controller.signal.aborted || !this.hydraa()) return;
      if (!response.ok) {
        if (drink && [400, 409].includes(response.status)) {
          this.pendingDrink.set(null);
          this.intake.set(null);
        }
        if (response.status === 401) { this.pendingDrink.set(null); this.intake.set(null); }
        this.hydraaError.set(response.status === 503 ? 'Hydraa is not set up on this branch yet.' :
          response.status === 401 ? 'Sign in to Life Planner again.' :
          response.status === 400 || response.status === 409 ? 'Could not confirm this entry. Refresh Hydraa and check the day and drink type.' : 'Could not confirm with Hydraa. Try again.');
        return;
      }
      const value = await response.json() as HydraaToday;
      if (controller.signal.aborted || !this.hydraa()) return;
      if (!value || typeof value.date !== 'string' || value.glassMl !== 250 || !Number.isFinite(value.totalMl) || !Number.isFinite(value.goalMl) || !Array.isArray(value.drinks)) throw new Error('Invalid Hydraa summary');
      this.intake.set(value);
      if (!value.drinks.some((option) => option.value === this.kind())) this.kind.set('water');
      if (drink) {
        this.pendingDrink.set(null);
        this.addingDrink.set(false);
        this.hydraaNotice.set(`Saved ${drink.amount} ml to Hydraa.`);
      }
    } catch {
      if (!controller.signal.aborted && this.hydraa()) this.hydraaError.set('Could not confirm with Hydraa. Try again.');
    } finally {
      if (this.request === controller) {
        this.request = undefined;
        this.hydraaBusy.set(false);
      }
    }
  }

  set(value: number): void {
    if (this.hydraa()) return;
    const field = this.valueField();
    const date = this.dateField();
    if (!field || !date) return;
    this.store.upsertForDate(this.block().collectionId, date.id, this.today, { [field.id]: Math.max(0, value) });
  }
  /** Tapping the last full glass empties it, so a mistake is one tap to undo. */
  tap(slot: number): void {
    this.set(slot === this.count() ? slot - 1 : slot);
  }
}
