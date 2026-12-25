import { Injectable, signal } from '@angular/core';

export interface EmbedSlot { url: string; title: string; el: HTMLElement; }
const MAX_KEPT = 3;

/**
 * Keeps embedded websites (like Hydraa) loaded while you use other pages, so coming back is instant.
 * Pages show a placeholder; the app draws the live frame exactly over it.
 */
@Injectable({ providedIn: 'root' })
export class EmbedKeeperService {
  /** Addresses kept loaded, most recent last. */
  readonly kept = signal<string[]>([]);
  /** The placeholder currently on screen, if any. */
  readonly active = signal<EmbedSlot | null>(null);

  keep(url: string): void {
    if (!url) return;
    this.kept.update((list) => [...list.filter((u) => u !== url), url].slice(-MAX_KEPT));
  }
  show(slot: EmbedSlot): void {
    this.keep(slot.url);
    this.active.set(slot);
  }
  hide(el: HTMLElement): void {
    if (this.active()?.el === el) this.active.set(null);
  }
}
