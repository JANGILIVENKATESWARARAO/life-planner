import { Injectable, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { PlannerStore } from './planner-store.service';

/** Applies the theme from the profile: light, dark, or follow the system. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly store = inject(PlannerStore);
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(this.media?.matches ?? false);

  constructor() {
    this.media?.addEventListener('change', (event) => this.systemDark.set(event.matches));
    effect(() => {
      const choice = this.store.profile().theme;
      const dark = choice === 'dark' || (choice === 'system' && this.systemDark());
      this.document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
    });
  }
}
