import { Component, input, output } from '@angular/core';

let nextId = 0;

/** A labelled multi-line box. "committed" fires when you leave it. */
@Component({
  selector: 'ui-textarea',
  templateUrl: './textarea.component.html',
  styleUrl: './textarea.component.scss',
  host: { class: 'grid gap-1.5' },
})
export class TextareaComponent {
  readonly label = input('');
  readonly value = input('');
  readonly rows = input(4);
  readonly placeholder = input('');
  readonly committed = output<string>();
  readonly id = `ui-textarea-${++nextId}`;

  onCommit(event: Event): void {
    this.committed.emit((event.target as HTMLTextAreaElement).value);
  }
}
