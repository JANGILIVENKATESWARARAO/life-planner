import { Component, computed, inject, signal } from '@angular/core';
import { formatDate, formatTime, toIsoDate } from '../../core/domain/dates';
import { SNOOZE_CHOICES, validSnoozeMinutes } from '../../core/domain/reminders';
import { ReminderService } from '../../core/reminders/reminder.service';
import { RecordDialogService } from '../record-dialog/record-dialog.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';

/** The alarm: shows the reminder that is ringing, with Done and Snooze. It stays until you choose. */
@Component({
  selector: 'app-reminder-alarm',
  imports: [ButtonComponent, DialogComponent, IconComponent, InputComponent],
  templateUrl: './reminder-alarm.component.html',
  styleUrl: './reminder-alarm.component.scss',
  host: { class: 'contents' },
})
export class ReminderAlarmComponent {
  readonly reminders = inject(ReminderService);
  private readonly dialog = inject(RecordDialogService);
  readonly snoozeChoices = SNOOZE_CHOICES;
  readonly custom = signal('');
  readonly customError = signal('');
  readonly current = computed(() => this.reminders.ringing()[0] ?? null);
  readonly more = computed(() => Math.max(0, this.reminders.ringing().length - 1));

  label(minutes: number): string {
    return minutes >= 60 ? `${minutes / 60} h` : `${minutes} min`;
  }
  when(): string {
    const r = this.current();
    if (!r) return '';
    const date = String(r.values['date'] ?? '');
    const time = formatTime(String(r.values['time'] ?? '')) || '09:00';
    return date === toIsoDate(new Date()) ? `Today, ${time}` : `${formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}, ${time}`;
  }
  done(): void {
    const r = this.current();
    if (r) this.reminders.done(r.id);
    this.reset();
  }
  snooze(minutes: number): void {
    const r = this.current();
    if (r) this.reminders.snooze(r.id, minutes);
    this.reset();
  }
  snoozeCustom(event?: Event): void {
    event?.preventDefault();
    const minutes = validSnoozeMinutes(this.custom());
    if (minutes === null) {
      this.customError.set('Enter whole minutes, from 1 to 10080 (7 days).');
      return;
    }
    this.snooze(minutes);
  }
  open(): void {
    const r = this.current();
    const target = r ? this.reminders.target(r) : null;
    if (target) this.dialog.edit(target.collectionId, target.recordId);
  }
  /** Closing the window without choosing snoozes for 5 minutes, so nothing is lost. */
  dismiss(): void {
    this.snooze(5);
  }
  private reset(): void {
    this.custom.set('');
    this.customError.set('');
  }
}
