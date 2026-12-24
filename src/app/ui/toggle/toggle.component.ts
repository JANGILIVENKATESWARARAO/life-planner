import { Component, input, output } from '@angular/core';

/** An on/off switch with its label. */
@Component({
  selector: 'ui-toggle',
  templateUrl: './toggle.component.html',
  styleUrl: './toggle.component.scss',
  host: { class: 'block' },
})
export class ToggleComponent {
  readonly label = input.required<string>();
  readonly checked = input(false);
  readonly checkedChange = output<boolean>();
}
