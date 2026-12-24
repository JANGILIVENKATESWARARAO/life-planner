import { Component, input } from '@angular/core';

/** A quiet message for empty lists and charts. Put a button inside for the next step. */
@Component({
  selector: 'ui-empty-state',
  templateUrl: './empty-state.component.html',
  styleUrl: './empty-state.component.scss',
  host: { class: 'grid justify-items-center gap-3 rounded-md border border-dashed border-line-strong px-4 py-6 text-center' },
})
export class EmptyStateComponent {
  readonly message = input.required<string>();
}
