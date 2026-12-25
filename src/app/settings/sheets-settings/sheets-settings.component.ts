import { Component, computed, inject, signal } from '@angular/core';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';

/** Jangili's planner sheet. Filled in for you; paste another link to use a different sheet. */
export const PLANNER_SHEET = 'https://docs.google.com/spreadsheets/d/11fnLihUayBPFJf82eKTMjtDDgAIb4R7mDvoBynOmPkg/edit';

/** Link a Google Sheet as the planner's data source, see where things stand, and choose when both sides changed. */
@Component({
  selector: 'app-sheets-settings',
  imports: [ButtonComponent, IconComponent, InputComponent],
  templateUrl: './sheets-settings.component.html',
  styleUrl: './sheets-settings.component.scss',
  host: { class: 'grid content-start gap-4' },
})
export class SheetsSettingsComponent {
  readonly sheets = inject(GoogleSheetsSyncService);
  readonly google = inject(GoogleCalendarService);
  readonly link = signal(PLANNER_SHEET);
  readonly origin = typeof location === 'undefined' ? '' : location.origin;
  readonly busy = computed(() => ['connecting', 'saving'].includes(this.sheets.status()));
  readonly headline = computed(() => {
    switch (this.sheets.status()) {
      case 'off': return 'No Google Sheet linked';
      case 'connecting': return 'Talking to Google…';
      case 'choose': return 'Choose which planner to keep';
      case 'saving': return `Saving to ${this.sheets.title() || 'your sheet'}…`;
      case 'saved': return `Saved to ${this.sheets.title() || 'your Google Sheet'}`;
      case 'waiting': return 'Google Sheets is not answering';
      case 'reconnect': return 'Sign in to Google again';
      case 'error': return 'Not saved to Google Sheets';
    }
  });
  readonly detail = computed(() => {
    switch (this.sheets.status()) {
      case 'off': return 'Paste your sheet link below. Everything you add in the planner is then saved to the sheet.';
      case 'connecting': return 'Finish signing in in the Google window.';
      case 'choose': return 'Both this browser and the sheet changed since the last save.';
      case 'saving': return 'Your change is safe in this browser and is on its way to the sheet.';
      case 'saved': return 'Edits you make in Google Sheets are read back when you return to this tab.';
      case 'waiting': return 'Your changes are safe in this browser. The planner tries again by itself.';
      case 'reconnect': return 'Google sign-in lasts about an hour and ends when you close the tab. Nothing is lost.';
      case 'error': return 'Your changes are safe in this browser. See the message below.';
    }
  });

  setClientId(value: string): void {
    this.google.setClientId(value);
  }
  connect(): void {
    void this.sheets.connect(this.link() || this.sheets.url());
  }
}
