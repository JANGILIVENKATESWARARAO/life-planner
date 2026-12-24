import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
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
  private readonly router = inject(Router);

  readonly label = computed(() => {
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
    const status = this.sync.status();
    if (status === 'reconnect') void this.sync.reconnect();
    else if (status === 'error' || status === 'waiting') void this.sync.flush();
    else void this.router.navigate(['/settings'], { queryParams: { section: 'excel' } });
  }
}
