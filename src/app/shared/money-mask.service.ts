import { Injectable, signal } from '@angular/core';

/** Shared with the page and its record dialog. Only monetary amounts are masked. */
@Injectable({ providedIn: 'root' })
export class MoneyMask {
  readonly active = signal(false);
  readonly revealed = signal(false);
}
