import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { TEMPLATES } from '../../core/domain/templates';
import { PlannerAuthService } from '../../core/auth/planner-auth.service';
import { GoogleSheetsSyncService } from '../../core/google/google-sheets-sync.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SegmentedComponent } from '../../ui/segmented/segmented.component';
import { SelectComponent } from '../../ui/select/select.component';
import { CURRENCIES } from '../../welcome/welcome.component';
import { PageDialogComponent } from '../../shell/page-dialog/page-dialog.component';
import { AssistantSettingsComponent } from '../assistant-settings/assistant-settings.component';
import { CollectionEditorComponent } from '../collection-editor/collection-editor.component';
import { GoogleSettingsComponent } from '../google-settings/google-settings.component';
import { ReminderSettingsComponent } from '../reminder-settings/reminder-settings.component';
import { MicrosoftSettingsComponent } from '../microsoft-settings/microsoft-settings.component';
import { SheetsSettingsComponent } from '../sheets-settings/sheets-settings.component';
import { YearCleanupComponent } from '../year-cleanup/year-cleanup.component';

type Section = 'profile' | 'lists' | 'pages' | 'sheets' | 'google' | 'microsoft' | 'reminders' | 'assistant' | 'templates';
const SECTIONS: { value: Section; label: string }[] = [
  { value: 'profile', label: 'You' }, { value: 'lists', label: 'Lists' }, { value: 'pages', label: 'Pages' },
  { value: 'sheets', label: 'Google Sheets' }, { value: 'google', label: 'Google Calendar' }, { value: 'microsoft', label: 'Microsoft Calendar' },
  { value: 'reminders', label: 'Reminders' }, { value: 'assistant', label: 'Groot' }, { value: 'templates', label: 'Templates' },
];

/** Settings only. Page design happens on the page itself. */
@Component({
  selector: 'app-settings-page',
  imports: [AssistantSettingsComponent, ButtonComponent, CdkDrag, CdkDragHandle, CdkDropList, CollectionEditorComponent, PageDialogComponent, GoogleSettingsComponent, MicrosoftSettingsComponent, ReminderSettingsComponent, SheetsSettingsComponent, IconComponent, InputComponent, SegmentedComponent, SelectComponent, YearCleanupComponent],
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.scss',
  host: { class: 'block' },
})
export class SettingsPageComponent {
  readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly auth = inject(PlannerAuthService);
  readonly sheets = inject(GoogleSheetsSyncService);
  private readonly router = inject(Router);
  /** From the URL: /settings?section=sheets */
  readonly section = input<string>('profile');
  readonly picked = signal<Section | null>(null);
  readonly current = computed<Section>(() => this.picked() ?? (this.sections().some((s) => s.value === this.section()) ? (this.section() as Section) : 'profile'));
  readonly sections = computed(() => this.store.session() === 'guest'
    ? SECTIONS.filter((entry) => ['profile', 'lists', 'pages', 'reminders', 'templates'].includes(entry.value)) : SECTIONS);
  readonly currencies = CURRENCIES;
  readonly themes = [{ value: 'system', label: 'Follow device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }];
  readonly templates = TEMPLATES;
  readonly selectedList = signal('');
  readonly listId = computed(() => this.selectedList() || this.store.collections()[0]?.id || '');
  /** Page whose name and icon are being changed, or 'new' for a new page. */
  readonly iconFor = signal('');
  readonly reorderAnnouncement = signal('');

  dropPage(event: CdkDragDrop<unknown>): void {
    const page = this.store.pages()[event.previousIndex];
    if (!page || event.previousIndex === event.currentIndex) return;
    this.store.movePageTo(page.id, event.currentIndex);
    this.announcePage(page.id);
  }
  movePageByKey(event: Event, id: string, step: -1 | 1): void {
    event.preventDefault();
    this.store.movePage(id, step);
    this.announcePage(id);
  }
  private announcePage(id: string): void {
    const pages = this.store.pages();
    const index = pages.findIndex((p) => p.id === id);
    if (index >= 0) this.reorderAnnouncement.set(`${pages[index].title}, position ${index + 1} of ${pages.length}.`);
  }

  show(section: string): void {
    this.picked.set(section as Section);
  }
  setName(name: string): void {
    this.store.setProfile({ name: name.trim() });
  }
  setCurrency(currency: string): void {
    this.store.setProfile({ currency });
  }
  setTheme(theme: string): void {
    this.store.setProfile({ theme: theme as 'light' | 'dark' | 'system' });
  }
  newList(): void {
    this.selectedList.set(this.store.addCollection('New list'));
  }
  renamePage(id: string, title: string): void {
    if (title.trim()) this.store.updatePage(id, { title: title.trim() });
  }
  addTemplate(id: string): void {
    this.store.addTemplate(id, false);
    const page = this.store.pages().at(-1);
    if (page) void this.router.navigate(['/p', page.id]);
  }
  leave(): void {
    if (this.store.session() === 'guest') {
      this.deletion.ask('Leave guest mode?', 'Discard the guest session? Your Google Sheet is not touched.', () => void this.sheets.leaveSession(), 'Leave guest mode');
    } else void this.auth.logout();
  }
  removePage(id: string, title: string): void {
    this.deletion.ask('Delete page?', `Delete "${title}" and its blocks? Its lists are kept.`, () => this.store.removePage(id));
  }
}
