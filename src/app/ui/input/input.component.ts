import { Component, input, output } from '@angular/core';

let nextId = 0;

/** A labelled text, number, date, time or password box. "committed" fires on Enter or when you leave the box. */
@Component({
  selector: 'ui-input',
  templateUrl: './input.component.html',
  styleUrl: './input.component.scss',
  host: { class: 'grid min-w-0 gap-1.5' },
})
export class InputComponent {
  readonly label = input('');
  readonly type = input<'text' | 'number' | 'date' | 'time' | 'url' | 'search' | 'password'>('text');
  /** "title" is a big, borderless box for note titles. */
  readonly size = input<'md' | 'title'>('md');
  readonly value = input<string | number>('');
  readonly placeholder = input('');
  readonly hint = input('');
  readonly hideLabel = input(false);
  readonly autofocus = input(false);
  readonly valueChange = output<string>();
  readonly committed = output<string>();
  readonly id = `ui-input-${++nextId}`;

  onInput(event: Event): void {
    this.valueChange.emit((event.target as HTMLInputElement).value);
  }
  onCommit(event: Event): void {
    this.committed.emit((event.target as HTMLInputElement).value);
  }
}
