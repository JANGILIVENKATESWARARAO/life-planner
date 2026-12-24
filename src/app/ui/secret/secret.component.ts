import { Component, input, output, signal } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** A hidden value with its own eye button. Click the eye to show it, click again to hide it. */
@Component({
  selector: 'ui-secret',
  imports: [IconComponent],
  templateUrl: './secret.component.html',
  styleUrl: './secret.component.scss',
  host: { class: 'inline-flex max-w-full items-center gap-1 align-middle' },
})
export class SecretComponent {
  readonly text = input.required<string>();
  /** What the value is, for the button label: "amount", "Spent this month". */
  readonly label = input('amount');
  readonly revealedChange = output<boolean>();
  readonly revealed = signal(false);

  toggle(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.revealed.update((on) => !on);
    this.revealedChange.emit(this.revealed());
  }
}
