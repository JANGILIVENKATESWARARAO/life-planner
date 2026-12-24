import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Block } from '../../core/domain/model';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

/**
 * Only https addresses (and http on this computer, for local apps) can be shown.
 * Anything else, like javascript: or data:, gives an empty string.
 */
export function safeEmbedUrl(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || local ? url.href : '';
  } catch {
    return '';
  }
}

const HEIGHTS: Record<string, string> = { screen: 'calc(100dvh - 13rem)', tall: '900px', medium: '600px' };

/** Shows another website inside the page, for example your own Hydra app. */
@Component({
  selector: 'app-embed-block',
  imports: [EmptyStateComponent, IconComponent],
  templateUrl: './embed-block.component.html',
  styleUrl: './embed-block.component.scss',
  host: { class: 'block' },
})
export class EmbedBlockComponent {
  private readonly sanitizer = inject(DomSanitizer);
  readonly block = input.required<Block>();

  readonly url = computed(() => safeEmbedUrl(this.block().settings['url']));
  readonly host = computed(() => (this.url() ? new URL(this.url()).host : ''));
  /** Safe to trust: the address was checked by safeEmbedUrl just above. */
  readonly frameUrl = computed<SafeResourceUrl | null>(() => (this.url() ? this.sanitizer.bypassSecurityTrustResourceUrl(this.url()) : null));
  readonly height = computed(() => HEIGHTS[String(this.block().settings['height'] ?? 'screen')] ?? HEIGHTS['screen']);
}
