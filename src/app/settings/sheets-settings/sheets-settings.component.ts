import { Component, computed, inject } from '@angular/core';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { ButtonComponent } from '../../ui/button/button.component';

@Component({
  selector: 'app-sheets-settings', imports: [ButtonComponent], templateUrl: './sheets-settings.component.html',
  styleUrl: './sheets-settings.component.scss', host: { class: 'grid content-start gap-4' },
})
export class SheetsSettingsComponent {
  readonly sheets = inject(GoogleSheetsSyncService);
  readonly busy = computed(() => ['connecting', 'saving'].includes(this.sheets.status()));
}
