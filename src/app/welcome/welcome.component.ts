import { Component, inject, signal } from '@angular/core';
import { GoogleCalendarService } from '../core/google/google-calendar.service';
import { loadGoogleIdentity } from '../core/google/google-identity';
import { GoogleSheetsSyncService } from '../core/google/google-sheets-sync.service';
import { PlannerStore } from '../core/storage/planner-store.service';
import { ButtonComponent } from '../ui/button/button.component';
import { InputComponent } from '../ui/input/input.component';

export const CURRENCIES = [
  { value: 'INR', label: 'Indian rupee (₹)' }, { value: 'USD', label: 'US dollar ($)' },
  { value: 'EUR', label: 'Euro (€)' }, { value: 'GBP', label: 'British pound (£)' },
];

@Component({
  selector: 'app-welcome', imports: [ButtonComponent, InputComponent],
  templateUrl: './welcome.component.html', styleUrl: './welcome.component.scss', host: { class: 'block' },
})
export class WelcomeComponent {
  private readonly store = inject(PlannerStore);
  readonly sheets = inject(GoogleSheetsSyncService);
  readonly google = inject(GoogleCalendarService);
  readonly choice = signal<'choose' | 'user'>('choose');
  readonly client = signal('');
  readonly error = signal('');

  chooseUser(): void {
    this.choice.set('user');
    void loadGoogleIdentity().catch(() => undefined);
  }

  async signIn(): Promise<void> {
    this.error.set('');
    if (this.client().trim() && !this.google.setClientId(this.client().trim())) {
      this.error.set('Enter a valid Google OAuth client ID.');
      return;
    }
    await this.sheets.openOwner();
  }

  guest(): void { this.store.beginSession('guest'); }
}
