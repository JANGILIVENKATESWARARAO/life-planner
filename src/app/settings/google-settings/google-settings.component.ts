import { Component, computed, inject } from '@angular/core';
import { TONES, Tone } from '../../core/domain/model';
import { GoogleAccount, MAX_GOOGLE_ACCOUNTS } from '../../core/google/google-calendar';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

/** Connect as many Google accounts as you like, pick which calendars show and their colours. Everything stays read-only. */
@Component({
  selector: 'app-google-settings',
  imports: [ButtonComponent, IconComponent, InputComponent, ToggleComponent],
  templateUrl: './google-settings.component.html',
  styleUrl: './google-settings.component.scss',
  host: { class: 'grid content-start gap-4' },
})
export class GoogleSettingsComponent {
  readonly google = inject(GoogleCalendarService);
  private readonly deletion = inject(DeleteConfirmService);
  readonly tones = TONES;
  readonly maxAccounts = MAX_GOOGLE_ACCOUNTS;
  readonly connected = computed(() => this.google.anyOn());
  readonly headline = computed(() => {
    switch (this.google.status()) {
      case 'setup': return 'Google Calendar is not set up';
      case 'off': return 'Ready to connect';
      case 'connecting': return 'Waiting for Google…';
      case 'on': return this.onCount() === 1 ? 'Connected to 1 Google account' : `Connected to ${this.onCount()} Google accounts`;
      case 'reconnect': return 'Sign in to Google again';
      case 'error': return 'Google did not load';
    }
  });
  readonly detail = computed(() => {
    const shown = this.google.shownCalendars().length;
    switch (this.google.status()) {
      case 'setup': return 'Do the one-time setup below, then add your Google accounts.';
      case 'off': return 'Click "Add Google account" and choose an account. Add as many as you like.';
      case 'connecting': return 'Finish signing in in the Google window.';
      case 'on': return `${shown} ${shown === 1 ? 'calendar' : 'calendars'} shown. Your events show in every calendar block.`;
      case 'reconnect': return 'Google sign-in lasts about an hour for each account, and ends when you close the tab. Your settings are kept.';
      case 'error': return 'Try again. If it keeps failing, check the message below.';
    }
  });
  private readonly onCount = computed(() => this.google.accounts().filter((a) => this.google.accountStatus(a.id).state === 'on').length);

  setClientId(value: string): void {
    this.google.setClientId(value);
  }
  name(account: GoogleAccount, index: number): string {
    return account.email || `Google account ${index + 1}`;
  }
  removeAccount(account: GoogleAccount, index: number): void {
    const name = this.name(account, index);
    this.deletion.ask('Remove Google account?', `Remove "${name}" from the planner? Nothing is deleted in Google.`, () => this.google.remove(account.id));
  }
  toneOf(tone: Tone): string {
    return `var(--color-${tone})`;
  }
}
