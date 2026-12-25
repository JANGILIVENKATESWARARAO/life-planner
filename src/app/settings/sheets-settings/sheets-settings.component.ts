import { Component, computed, inject, signal } from '@angular/core';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { loadGoogleIdentity } from '../../core/google/google-identity';
import { InputComponent } from '../../ui/input/input.component';
import { ButtonComponent } from '../../ui/button/button.component';

@Component({
  selector: 'app-sheets-settings', imports: [ButtonComponent, InputComponent], templateUrl: './sheets-settings.component.html',
  styleUrl: './sheets-settings.component.scss', host: { class: 'grid content-start gap-4' },
})
export class SheetsSettingsComponent {
  readonly sheets = inject(GoogleSheetsSyncService);
  readonly google = inject(GoogleCalendarService);
  readonly client = signal('');
  readonly error = signal('');
  constructor() { void loadGoogleIdentity().catch(() => undefined); }

  async connect(): Promise<void> {
    this.error.set('');
    const client = this.client().trim() || this.google.settings().clientId;
    if (!client || !this.google.setClientId(client)) {
      this.error.set('Enter a Web application client ID ending in .apps.googleusercontent.com.');
      return;
    }
    await this.sheets.openOwner();
  }
  readonly busy = computed(() => ['connecting', 'saving'].includes(this.sheets.status()));
}
