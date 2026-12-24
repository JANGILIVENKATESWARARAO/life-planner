import { Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';

/** A centred dialog over a dimmed page. Click outside or press Escape to close. */
@Component({
  selector: 'ui-dialog',
  imports: [ButtonComponent, IconComponent],
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.scss',
  host: { class: 'fixed inset-0 z-50', '(document:keydown.escape)': 'closed.emit()' },
})
export class DialogComponent {
  readonly heading = input('');
  readonly width = input(520);
  readonly closed = output<void>();

  onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closed.emit();
  }
}
