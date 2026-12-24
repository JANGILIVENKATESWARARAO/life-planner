import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { MdBlock, MdInline, parseMarkdown } from '../../core/assistant/assistant';

/**
 * Shows an AI answer with headings, lists, tables, code and links. It is drawn with Angular
 * templates only (never innerHTML), so an answer can never run code on the page.
 */
@Component({
  selector: 'app-markdown-view',
  imports: [NgTemplateOutlet],
  templateUrl: './markdown-view.component.html',
  styleUrl: './markdown-view.component.scss',
  host: { class: 'grid min-w-0 gap-2.5 text-base leading-[1.6] wrap-anywhere' },
})
export class MarkdownViewComponent {
  readonly text = input('');
  readonly blocks = computed<MdBlock[]>(() => parseMarkdown(this.text()));

  /** Template helpers, so the template can read each block kind with its own fields. */
  inline(block: MdBlock): MdInline[] {
    return 'inline' in block ? block.inline : [];
  }
  items(block: MdBlock): MdInline[][] {
    return 'items' in block ? block.items : [];
  }
  start(block: MdBlock): number {
    return 'start' in block ? block.start : 1;
  }
  code(block: MdBlock): string {
    return block.kind === 'code' ? block.text : '';
  }
  head(block: MdBlock): MdInline[][] {
    return block.kind === 'table' ? block.head : [];
  }
  rows(block: MdBlock): MdInline[][][] {
    return block.kind === 'table' ? block.rows : [];
  }
  level(block: MdBlock): number {
    return block.kind === 'h' ? block.level : 0;
  }
}
