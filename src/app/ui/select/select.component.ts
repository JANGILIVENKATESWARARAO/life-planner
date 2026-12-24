import { Component, input, output } from '@angular/core';

export interface SelectChoice { value: string; label: string; }
let nextId = 0;

/** A labelled drop-down. */
@Component({
  selector: 'ui-select',
  templateUrl: './select.component.html',
  styleUrl: './select.component.scss',
  host: { class: 'grid min-w-0 gap-1.5' },
})
export class SelectComponent {
  readonly label = input('');
  readonly value = input('');
  readonly choices = input<readonly SelectChoice[]>([]);
  readonly hideLabel = input(false);
  readonly hint = input('');
  readonly valueChange = output<string>();
  readonly id = `ui-select-${++nextId}`;

  onChange(event: Event): void {
    this.valueChange.emit((event.target as HTMLSelectElement).value);
  }
}
