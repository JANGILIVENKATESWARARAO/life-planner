import { Component, computed, inject, signal } from '@angular/core';
import { PlannerConfigService } from '../../core/auth/planner-config.service';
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
  readonly config = inject(PlannerConfigService);
  readonly client = signal('');
  readonly error = signal('');
  /** Shows the client ID box again, to change a saved ID. */
  readonly editing = signal(false);
  readonly savedClientId = computed(() => this.google.settings().clientId);
  readonly showClientBox = computed(() => this.editing() || !this.savedClientId());
  readonly loadingConfig = computed(() => this.config.state() === 'loading');
  constructor() { void loadGoogleIdentity().catch(() => undefined); }

  async connect(): Promise<void> {
    this.error.set('');
    const client = (this.showClientBox() ? this.client().trim() : '') || this.savedClientId();
    if (!client || !this.google.setClientId(client)) {
      this.error.set('Enter a Web application client ID ending in .apps.googleusercontent.com.');
      return;
    }
    this.editing.set(false);
    this.client.set('');
    await this.sheets.openOwner();
  }
  readonly busy = computed(() => ['connecting', 'saving'].includes(this.sheets.status()));
}
