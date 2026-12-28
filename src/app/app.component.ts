import { isolatedEntry } from './isolated-setup/isolated-site';
import { Component, effect, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PlannerAuthService } from './core/auth/planner-auth.service';
import { SheetsSettingsComponent } from './settings/sheets-settings/sheets-settings.component';
import { PlannerStore } from './core/storage/planner-store.service';
import { ThemeService } from './core/storage/theme.service';
import { RecordDialogComponent } from './shared/record-dialog/record-dialog.component';
import { RecordDialogService } from './shared/record-dialog/record-dialog.service';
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
  imports: [ButtonComponent, DialogComponent, EmbedKeeperComponent, PageDialogComponent, QuickAddComponent, RecordDialogComponent, RouterOutlet, SheetsSettingsComponent, SideNavComponent, ToastComponent, WelcomeComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  host: { class: 'block', '(document:keydown)': 'onKey($event)' },
})
export class AppComponent {
  readonly auth = inject(PlannerAuthService);
  readonly store = inject(PlannerStore);
  readonly deletion = inject(DeleteConfirmService);
  readonly layout = inject(LayoutService);
  readonly quickAdd = signal(false);
  readonly newPage = signal(false);
  private readonly keeper = inject(EmbedKeeperService);
  private readonly records = inject(RecordDialogService);
  private preloaded = false;
  private preloadTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(ThemeService);
    if (isolatedEntry(window.location) === 'sample') {
      this.store.beginSession('guest');
    } else {
      this.store.beginSession('landing');
      // Opens your planner again when your sign-in from earlier is still valid.
      void this.auth.resume();
    }
    // Start loading embedded sites (like Hydraa) quietly after the app opens, so their page shows at once.
    effect(() => {
      const data = this.store.data();
      if (!data) {
        clearTimeout(this.preloadTimer);
        this.preloaded = false;
        this.keeper.kept.set([]);
        this.keeper.active.set(null);
        this.records.close();
        this.quickAdd.set(false);
        this.newPage.set(false);
        return;
      }
      if (this.store.session() !== 'owner') return;
      if (this.preloaded) return;
      this.preloaded = true;
      const urls = [...new Set(data.blocks.filter((block) => block.type === 'embed').map((block) => safeEmbedUrl(block.settings['url'])).filter(Boolean))];
      if (urls.length) this.preloadTimer = setTimeout(() => urls.forEach((url) => this.keeper.keep(url)), 1500);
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
