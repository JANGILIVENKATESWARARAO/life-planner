import { Component, inject, signal } from '@angular/core';
import { ExcelSyncService } from '../core/storage/excel-sync.service';
import { PlannerStore } from '../core/storage/planner-store.service';
import { ButtonComponent } from '../ui/button/button.component';
import { IconComponent } from '../ui/icon/icon.component';
import { InputComponent } from '../ui/input/input.component';
import { SelectComponent } from '../ui/select/select.component';

export const CURRENCIES = [
  { value: 'INR', label: 'Indian rupee (₹)' }, { value: 'USD', label: 'US dollar ($)' },
  { value: 'EUR', label: 'Euro (€)' }, { value: 'GBP', label: 'British pound (£)' },
];

/** The first screen: your name, your currency, and where to start. */
@Component({
  selector: 'app-welcome',
  imports: [ButtonComponent, IconComponent, InputComponent, SelectComponent],
  templateUrl: './welcome.component.html',
  styleUrl: './welcome.component.scss',
  host: { class: 'block' },
})
export class WelcomeComponent {
  private readonly store = inject(PlannerStore);
  readonly sync = inject(ExcelSyncService);
  readonly name = signal('');
  readonly currency = signal('INR');
  readonly currencies = CURRENCIES;
  readonly notes = signal<string[]>([]);
  readonly busy = signal(false);

  start(sample: boolean): void {
    this.store.start({ name: this.name().trim(), currency: this.currency(), theme: 'system' }, sample);
  }
  async startWithFile(): Promise<void> {
    this.start(false);
    await this.sync.linkNewFile();
  }
  async open(): Promise<void> {
    this.busy.set(true);
    await this.sync.openFile();
    this.busy.set(false);
  }
  async import(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.busy.set(true);
    this.notes.set(await this.sync.importFile(file));
    this.busy.set(false);
  }
}
