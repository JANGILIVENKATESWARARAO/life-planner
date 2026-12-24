import { Component, inject, input } from '@angular/core';
import { MoneyMask } from '../../shared/money-mask.service';

/** A monetary value controlled by the page-level eye button. */
@Component({
  selector: 'ui-secret',
  templateUrl: './secret.component.html',
  styleUrl: './secret.component.scss',
  host: { class: 'inline-flex max-w-full items-center gap-1 align-middle' },
})
export class SecretComponent {
  readonly text = input.required<string>();
  readonly label = input('amount');
  readonly mask = inject(MoneyMask);
}
