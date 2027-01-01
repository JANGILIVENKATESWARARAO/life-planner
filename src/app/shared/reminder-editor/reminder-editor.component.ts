import { Component, computed, inject, input, signal } from '@angular/core';
import { formatDate, formatTime } from '../../core/domain/dates';
import { suggestedTime } from '../../core/domain/reminders';
import { ReminderService } from '../../core/reminders/reminder.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';

/** "Remind me" for one item: its reminders, and a date and time to add another. */
@Component({
  selector: 'app-reminder-editor',
  imports: [ButtonComponent, IconComponent, InputComponent],
  templateUrl: './reminder-editor.component.html',
  styleUrl: './reminder-editor.component.scss',
  host: { class: 'grid gap-2' },
})
export class ReminderEditorComponent {
  readonly reminders = inject(ReminderService);
  readonly collectionId = input.required<string>();
  readonly recordId = input.required<string>();
  readonly title = input('');
  /** The item's own date and time, used as the first suggestion. */
  readonly itemDate = input('');
  readonly itemTime = input('');

  readonly list = computed(() => this.reminders.forItem(this.collectionId(), this.recordId()));
  private readonly picked = signal<{ date?: string; time?: string }>({});
  readonly suggestion = computed(() => suggestedTime(new Date(), this.itemDate(), this.itemTime()));
  readonly date = computed(() => this.picked().date ?? this.suggestion().date);
  readonly time = computed(() => this.picked().time ?? this.suggestion().time);
  readonly message = signal('');

  setDate(date: string): void { this.picked.update((p) => ({ ...p, date })); }
  setTime(time: string): void { this.picked.update((p) => ({ ...p, time })); }

  label(date: unknown, time: unknown): string {
    const day = formatDate(String(date ?? ''), { weekday: 'short', month: 'short', day: 'numeric' });
    return `${day}, ${formatTime(String(time ?? '')) || '09:00'}`;
  }
  add(): void {
    const date = this.date();
    const time = this.time();
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) {
      this.message.set('Pick a date for the reminder.');
      return;
    }
    const id = this.reminders.add(this.title(), date, time, { collectionId: this.collectionId(), recordId: this.recordId() });
    this.message.set(id ? `Reminder set for ${this.label(date, time)}.` : 'Could not add the reminder.');
    this.picked.set({});
  }
}
