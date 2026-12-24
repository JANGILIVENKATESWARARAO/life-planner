import { Component, computed, input } from '@angular/core';
import { Block } from '../../core/domain/model';

/** Free text. Edit it in the block settings. */
@Component({
  selector: 'app-note-block',
  templateUrl: './note-block.component.html',
  styleUrl: './note-block.component.scss',
  host: { class: 'block' },
})
export class NoteBlockComponent {
  readonly block = input.required<Block>();
  readonly text = computed(() => String(this.block().settings['text'] ?? ''));
  readonly large = computed(() => this.block().settings['size'] === 'large');
}
