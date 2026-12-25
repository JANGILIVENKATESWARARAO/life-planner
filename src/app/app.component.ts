import { Component, effect, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ExcelSyncService } from './core/storage/excel-sync.service';
import { GoogleSheetsSyncService } from './core/google/google-sheets-sync.service';
import { PlannerStore } from './core/storage/planner-store.service';
import { ThemeService } from './core/storage/theme.service';
import { RecordDialogComponent } from './shared/record-dialog/record-dialog.component';
import { DeleteConfirmService } from './shared/delete-confirm.service';
import { ButtonComponent } from './ui/button/button.component';
import { DialogComponent } from './ui/dialog/dialog.component';
import { EmbedKeeperComponent } from './shell/embed-keeper/embed-keeper.component';
import { EmbedKeeperService } from './shell/embed-keeper/embed-keeper.service';
import { safeEmbedUrl } from './blocks/embed-block/embed-block.component';
import { LayoutService } from './shell/layout.service';
import { PageDialogComponent } from './shell/page-dialog/page-dialog.component';
import { QuickAddComponent } from './shell/quick-add/quick-add.component';
import { SideNavComponent } from './shell/side-nav/side-nav.component';
import { ToastComponent } from './shell/toast/toast.component';
import { WelcomeComponent } from './welcome/welcome.component';

/** Loads the planner, then shows the welcome screen or the app. Ctrl+K opens quick add, Ctrl+Z undoes. */
@Component({
  selector: 'app-root',
  imports: [ButtonComponent, DialogComponent, EmbedKeeperComponent, PageDialogComponent, QuickAddComponent, RecordDialogComponent, RouterOutlet, SideNavComponent, ToastComponent, WelcomeComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  host: { class: 'block', '(document:keydown)': 'onKey($event)' },
})
export class AppComponent {
  readonly store = inject(PlannerStore);
  readonly deletion = inject(DeleteConfirmService);
  private readonly sync = inject(ExcelSyncService);
  private readonly sheets = inject(GoogleSheetsSyncService);
  readonly layout = inject(LayoutService);
  readonly quickAdd = signal(false);
  readonly newPage = signal(false);
  private readonly keeper = inject(EmbedKeeperService);
  private preloaded = false;

  constructor() {
    inject(ThemeService);
    void this.store.load().then(() => Promise.all([this.sync.restore(), this.sheets.restore()]));
    // Start loading embedded sites (like Hydraa) quietly after the app opens, so their page shows at once.
    effect(() => {
      const data = this.store.data();
      if (!data || this.preloaded) return;
      this.preloaded = true;
      const urls = [...new Set(data.blocks.filter((block) => block.type === 'embed').map((block) => safeEmbedUrl(block.settings['url'])).filter(Boolean))];
      if (urls.length) setTimeout(() => urls.forEach((url) => this.keeper.keep(url)), 1500);
    });
  }

  onKey(event: KeyboardEvent): void {
    const mod = event.metaKey || event.ctrlKey;
    const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName));
    if (mod && event.key.toLowerCase() === 'k' && this.store.data()) {
      event.preventDefault();
      this.quickAdd.update((open) => !open);
    } else if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey && !typing && this.store.canUndo()) {
      event.preventDefault();
      this.store.undo();
    }
  }
}
