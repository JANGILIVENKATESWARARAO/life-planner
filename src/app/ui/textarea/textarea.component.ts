import { Component, input, output } from '@angular/core';

let nextId = 0;

/**
 * A labelled multi-line box. "committed" fires when you leave it, "valueChange" on every key.
 * With submitOnEnter, Enter sends "submitted" and Shift+Enter adds a new line.
 */
@Component({
  selector: 'ui-textarea',
  templateUrl: './textarea.component.html',
  styleUrl: './textarea.component.scss',
  host: { class: 'grid min-w-0 gap-1.5' },
})
export class TextareaComponent {
  readonly label = input('');
  readonly value = input('');
  readonly rows = input(4);
  readonly placeholder = input('');
  readonly hideLabel = input(false);
  /** Grows with the text, up to about ten lines. */
  readonly autoGrow = input(false);
  readonly submitOnEnter = input(false);
  readonly committed = output<string>();
  readonly valueChange = output<string>();
  readonly submitted = output<string>();
  readonly id = `ui-textarea-${++nextId}`;

  onCommit(event: Event): void {
    this.committed.emit((event.target as HTMLTextAreaElement).value);
  }
  onInput(event: Event): void {
    this.valueChange.emit((event.target as HTMLTextAreaElement).value);
  }
  onKey(event: KeyboardEvent): void {
    if (!this.submitOnEnter() || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.submitted.emit((event.target as HTMLTextAreaElement).value);
  }
}
