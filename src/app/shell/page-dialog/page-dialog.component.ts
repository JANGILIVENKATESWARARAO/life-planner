import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { IconPickerComponent } from '../../ui/icon-picker/icon-picker.component';
import { InputComponent } from '../../ui/input/input.component';

/** Create a page, or change a page's name and icon. Without a pageId it creates a new page. */
@Component({
  selector: 'app-page-dialog',
  imports: [ButtonComponent, DialogComponent, IconComponent, IconPickerComponent, InputComponent],
  templateUrl: './page-dialog.component.html',
  styleUrl: './page-dialog.component.scss',
  host: { class: 'contents' },
})
export class PageDialogComponent {
  private readonly store = inject(PlannerStore);
  private readonly router = inject(Router);
  readonly pageId = input('');
  readonly closed = output<void>();

  readonly page = computed(() => (this.pageId() ? this.store.page(this.pageId()) : undefined));
  private readonly typedTitle = signal<string | null>(null);
  private readonly pickedIcon = signal<string | null>(null);
  readonly title = computed(() => this.typedTitle() ?? this.page()?.title ?? '');
  readonly icon = computed(() => this.pickedIcon() ?? this.page()?.icon ?? 'list');
  readonly heading = computed(() => (this.page() ? 'Page name and icon' : 'New page'));

  setTitle(title: string): void {
    this.typedTitle.set(title);
  }
  setIcon(icon: string): void {
    this.pickedIcon.set(icon);
  }

  save(): void {
    const page = this.page();
    const title = this.title().trim();
    if (page) {
      this.store.updatePage(page.id, { title: title || page.title, icon: this.icon() });
    } else {
      const id = this.store.addPage(title || 'New page', this.icon());
      void this.router.navigate(['/p', id]);
    }
    this.closed.emit();
  }
}
