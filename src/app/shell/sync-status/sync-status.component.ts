import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { ExcelSyncService } from '../../core/storage/excel-sync.service';
import { IconComponent } from '../../ui/icon/icon.component';

/** Where your data is right now, in plain words, with the one action that helps. */
@Component({
  selector: 'app-sync-status',
  imports: [IconComponent],
  templateUrl: './sync-status.component.html',
  styleUrl: './sync-status.component.scss',
  host: { class: 'block min-w-0' },
})
export class SyncStatusComponent {
  readonly sync = inject(ExcelSyncService);
  readonly sheets = inject(GoogleSheetsSyncService);
  private readonly router = inject(Router);

  /** Google Sheets is the data source when linked, so its state wins. */
  readonly useSheets = computed(() => this.sheets.linked());
  readonly state = computed(() => {
    if (!this.useSheets()) return this.sync.status();
    const status = this.sheets.status();
    return status === 'choose' || status === 'connecting' ? 'reconnect' : status;
  });
  readonly hint = computed(() => (this.useSheets() ? this.sheets.message() : this.sync.message()) || null);
  readonly icon = computed(() => (this.useSheets() ? 'table' : this.sync.status() === 'off' ? 'link' : 'file'));

  readonly label = computed(() => {
    if (this.useSheets()) {
      const sheet = this.sheets.title() || 'Google Sheets';
      switch (this.sheets.status()) {
        case 'saving': return `Saving to ${sheet}`;
        case 'saved': return `Saved to ${sheet}`;
        case 'connecting': return 'Connecting to Google';
        case 'choose': return 'Choose which planner to keep';
        case 'waiting': return 'Google Sheets is busy';
        case 'reconnect': return 'Sign in to Google again';
        default: return 'Not saved to Google Sheets';
      }
    }
    const file = this.sync.fileName();
    switch (this.sync.status()) {
      case 'off': return 'Saved in this browser';
      case 'saving': return `Saving to ${file}`;
      case 'saved': return `Saved to ${file}`;
      case 'waiting': return 'Excel has the file open';
      case 'reconnect': return 'Reconnect to Excel';
      case 'error': return 'Not saved to Excel';
    }
  });

  act(): void {
    if (this.useSheets()) {
      const status = this.sheets.status();
      if (status === 'reconnect') void this.sheets.reconnect();
      else if (status === 'error' || status === 'waiting') void this.sheets.flush();
      else void this.router.navigate(['/settings'], { queryParams: { section: 'sheets' } });
      return;
    }
    const status = this.sync.status();
    if (status === 'reconnect') void this.sync.reconnect();
    else if (status === 'error' || status === 'waiting') void this.sync.flush();
    else void this.router.navigate(['/settings'], { queryParams: { section: 'excel' } });
  }
}
