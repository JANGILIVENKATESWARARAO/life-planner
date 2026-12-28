import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { safeEmbedUrl } from '../../blocks/embed-block/embed-block.component';
import { EmbedKeeperService } from './embed-keeper.service';

interface Box { top: number; left: number; width: number; height: number; }

/**
 * Draws each kept website once, for the whole app. The frame on screen sits exactly over its
 * page placeholder; the others stay loaded but hidden. Moving an iframe in the page would reload it,
 * so the frames never move in the page: only their position changes.
 */
@Component({
  selector: 'app-embed-keeper',
  templateUrl: './embed-keeper.component.html',
  styleUrl: './embed-keeper.component.scss',
  host: { class: 'contents' },
})
export class EmbedKeeperComponent {
  private readonly keeper = inject(EmbedKeeperService);
  private readonly sanitizer = inject(DomSanitizer);
  readonly box = signal<Box | null>(null);
  readonly activeUrl = computed(() => this.keeper.active()?.url ?? '');
  readonly activeTitle = computed(() => this.keeper.active()?.title ?? '');
  /** Only addresses that pass safeEmbedUrl are trusted as frame sources. */
  readonly frames = computed(() => this.keeper.kept()
    .map((url) => safeEmbedUrl(url))
    .filter(Boolean)
    .map((url) => ({ url, src: this.trusted(url) })));
  private readonly cache = new Map<string, SafeResourceUrl>();
  private raf = 0;

  constructor() {
    effect((onCleanup) => {
      const slot = this.keeper.active();
      if (!slot || typeof requestAnimationFrame === 'undefined') {
        this.box.set(null);
        return;
      }
      let last = '';
      const follow = () => {
        const r = slot.el.getBoundingClientRect();
        const key = `${r.top}|${r.left}|${r.width}|${r.height}`;
        if (key !== last) {
          last = key;
          this.box.set({ top: r.top, left: r.left, width: r.width, height: r.height });
        }
        this.raf = requestAnimationFrame(follow);
      };
      follow();
      onCleanup(() => cancelAnimationFrame(this.raf));
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.raf));
  }

  private trusted(url: string): SafeResourceUrl {
    let src = this.cache.get(url);
    if (!src) {
      src = this.sanitizer.bypassSecurityTrustResourceUrl(url);
      this.cache.set(url, src);
    }
    return src;
  }
}
