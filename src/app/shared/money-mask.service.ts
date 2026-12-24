import { Injectable, signal } from '@angular/core';

/**
 * Provided by a page. When active, money amounts on that page start hidden and each one
 * has its own eye button. Other numbers (counts, minutes, percentages) still show.
 */
@Injectable()
export class MoneyMask {
  readonly active = signal(false);
}
