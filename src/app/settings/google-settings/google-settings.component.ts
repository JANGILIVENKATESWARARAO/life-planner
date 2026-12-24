import { Component, computed, inject } from '@angular/core';
import { TONES, Tone } from '../../core/domain/model';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

/** Connect Google Calendar, pick which calendars show and their colours. Everything stays read-only. */
@Component({
  selector: 'app-google-settings',
  imports: [ButtonComponent, IconComponent, InputComponent, ToggleComponent],
  templateUrl: './google-settings.component.html',
  styleUrl: './google-settings.component.scss',
  host: { class: 'grid content-start gap-4' },
})
export class GoogleSettingsComponent {
  readonly google = inject(GoogleCalendarService);
  readonly tones = TONES;
  readonly connected = computed(() => this.google.status() === 'on');
  readonly headline = computed(() => {
    switch (this.google.status()) {
      case 'setup': return 'Google Calendar is not set up';
      case 'off': return 'Ready to connect';
      case 'connecting': return 'Waiting for Google…';
      case 'on': return 'Connected to Google Calendar';
      case 'reconnect': return 'Sign in to Google again';
      case 'error': return 'Google did not load';
    }
  });
  readonly detail = computed(() => {
    const shown = this.google.shownCalendars().length;
    switch (this.google.status()) {
      case 'setup': return 'Do the one-time setup below, then connect.';
      case 'off': return 'Click Connect and choose your Google account.';
      case 'connecting': return 'Finish signing in in the Google window.';
      case 'on': return `${shown} ${shown === 1 ? 'calendar' : 'calendars'} shown${this.google.settings().tasks ? ', plus Google Tasks' : ''}. Your events show in every calendar block.`;
      case 'reconnect': return 'Google sign-in lasts about an hour, and ends when you close the tab. Your settings are kept.';
      case 'error': return 'Try again. If it keeps failing, check the message below.';
    }
  });

  setClientId(value: string): void {
    this.google.setClientId(value);
  }
  toneOf(tone: Tone): string {
    return `var(--color-${tone})`;
  }
}
