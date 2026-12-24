import { Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';

/** A panel that slides in from the right, for settings next to the thing you are editing. */
@Component({
  selector: 'ui-side-panel',
  imports: [ButtonComponent, IconComponent],
  templateUrl: './side-panel.component.html',
  styleUrl: './side-panel.component.scss',
  host: { class: 'fixed inset-y-0 right-0 z-40 flex w-[min(400px,100vw)] max-nav:w-full', '(document:keydown.escape)': 'closed.emit()' },
})
export class SidePanelComponent {
  readonly heading = input.required<string>();
  readonly subheading = input('');
  readonly closed = output<void>();
}
