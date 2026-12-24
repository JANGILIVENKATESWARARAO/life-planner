import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TEMPLATES } from '../../core/domain/templates';
import { ExcelSyncService } from '../../core/storage/excel-sync.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SegmentedComponent } from '../../ui/segmented/segmented.component';
import { SelectComponent } from '../../ui/select/select.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';
import { CURRENCIES } from '../../welcome/welcome.component';
import { CollectionEditorComponent } from '../collection-editor/collection-editor.component';
import { GoogleSettingsComponent } from '../google-settings/google-settings.component';

type Section = 'profile' | 'lists' | 'pages' | 'excel' | 'google' | 'templates';
const SECTIONS: { value: Section; label: string }[] = [
  { value: 'profile', label: 'You' }, { value: 'lists', label: 'Lists' }, { value: 'pages', label: 'Pages' },
  { value: 'excel', label: 'Excel file' }, { value: 'google', label: 'Google Calendar' }, { value: 'templates', label: 'Templates' },
];

/** Settings only. Page design happens on the page itself. */
@Component({
  selector: 'app-settings-page',
  imports: [ButtonComponent, CollectionEditorComponent, GoogleSettingsComponent, IconComponent, InputComponent, SegmentedComponent, SelectComponent, ToggleComponent],
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.scss',
  host: { class: 'block' },
})
export class SettingsPageComponent {
  readonly store = inject(PlannerStore);
  readonly sync = inject(ExcelSyncService);
  private readonly router = inject(Router);
  /** From the URL: /settings?section=excel */
  readonly section = input<string>('profile');
  readonly picked = signal<Section | null>(null);
  readonly current = computed<Section>(() => this.picked() ?? (SECTIONS.some((s) => s.value === this.section()) ? (this.section() as Section) : 'profile'));
  readonly sections = SECTIONS;
  readonly currencies = CURRENCIES;
  readonly themes = [{ value: 'system', label: 'Follow device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }];
  readonly templates = TEMPLATES;
  readonly withSample = signal(true);
  readonly selectedList = signal('');
  readonly listId = computed(() => this.selectedList() || this.store.collections()[0]?.id || '');
  readonly notes = signal<string[]>([]);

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
    this.store.addTemplate(id, this.withSample());
    const page = this.store.pages().at(-1);
    if (page) void this.router.navigate(['/p', page.id]);
  }
  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.notes.set(await this.sync.importFile(file));
    input.value = '';
  }
  startOver(): void {
    this.store.reset();
    void this.sync.unlink();
  }
}
