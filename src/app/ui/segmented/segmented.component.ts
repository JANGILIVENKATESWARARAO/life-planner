import { Component, input, output } from '@angular/core';
import { SelectChoice } from '../select/select.component';

/** A row of choices where one is picked, like a pill-shaped radio group. */
@Component({
  selector: 'ui-segmented',
  templateUrl: './segmented.component.html',
  styleUrl: './segmented.component.scss',
  host: { class: 'block' },
})
export class SegmentedComponent {
  readonly label = input.required<string>();
  readonly choices = input<readonly SelectChoice[]>([]);
  readonly value = input('');
  readonly valueChange = output<string>();
}
