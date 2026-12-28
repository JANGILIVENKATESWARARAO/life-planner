import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { IconComponent } from '../../ui/icon/icon.component';

@Component({
  selector: 'app-sync-status', imports: [IconComponent], templateUrl: './sync-status.component.html',
  styleUrl: './sync-status.component.scss', host: { class: 'block min-w-0' },
})
export class SyncStatusComponent {
  readonly sheets = inject(GoogleSheetsSyncService);
  private readonly store = inject(PlannerStore);
  private readonly router = inject(Router);
  readonly guest = computed(() => this.store.session() === 'guest');
  readonly state = computed(() => this.guest() ? 'off' : this.sheets.status());
  readonly hint = computed(() => this.guest() ? 'Sample data stays in this session.' : this.sheets.message() || null);
  readonly icon = computed(() => this.guest() ? 'user' : 'table');
  readonly label = computed(() => {
    if (this.guest()) return 'Guest demo';
    switch (this.sheets.status()) {
      case 'saving': return 'Saving to Google Sheets';
      case 'saved': return 'Saved to Google Sheets';
      case 'connecting': return 'Connecting to Google';
      case 'choose': return 'Choose which planner to keep';
      case 'waiting': return 'Waiting for Google Sheets';
      case 'reconnect': return 'Sign in to Google again';
      default: return 'Not saved to Google Sheets';
    }
  });
  act(): void {
    if (this.guest()) void this.router.navigate(['/settings'], { queryParams: { section: 'profile' } });
    else if (this.sheets.status() === 'reconnect') void this.sheets.reconnect();
    else void this.router.navigate(['/settings'], { queryParams: { section: 'sheets' } });
  }
}
