import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ExcelSyncService } from './core/storage/excel-sync.service';
import { PlannerStore } from './core/storage/planner-store.service';
import { ThemeService } from './core/storage/theme.service';
import { RecordDialogComponent } from './shared/record-dialog/record-dialog.component';
import { QuickAddComponent } from './shell/quick-add/quick-add.component';
import { SideNavComponent } from './shell/side-nav/side-nav.component';
import { ToastComponent } from './shell/toast/toast.component';
import { WelcomeComponent } from './welcome/welcome.component';

/** Loads the planner, then shows the welcome screen or the app. Ctrl+K opens quick add, Ctrl+Z undoes. */
@Component({
  selector: 'app-root',
  imports: [QuickAddComponent, RecordDialogComponent, RouterOutlet, SideNavComponent, ToastComponent, WelcomeComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  host: { class: 'block', '(document:keydown)': 'onKey($event)' },
})
export class AppComponent {
  readonly store = inject(PlannerStore);
  private readonly sync = inject(ExcelSyncService);
  readonly quickAdd = signal(false);

  constructor() {
    inject(ThemeService);
    void this.store.load().then(() => this.sync.restore());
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
