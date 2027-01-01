import { Component, computed, inject, signal } from '@angular/core';
import { formatDate, formatTime } from '../../core/domain/dates';
import { suggestedTime } from '../../core/domain/reminders';
import { ReminderService } from '../../core/reminders/reminder.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';

/** Turn on notifications, test the alarm, see what is coming up and add a reminder of its own. */
@Component({
  selector: 'app-reminder-settings',
  imports: [ButtonComponent, IconComponent, InputComponent],
  templateUrl: './reminder-settings.component.html',
  styleUrl: './reminder-settings.component.scss',
  host: { class: 'grid gap-4' },
})
export class ReminderSettingsComponent {
  readonly reminders = inject(ReminderService);
  readonly title = signal('');
  private readonly first = suggestedTime(new Date());
  readonly date = signal(this.first.date);
  readonly time = signal(this.first.time);
  readonly message = signal('');
  readonly status = computed(() => ({
    granted: 'On. Reminders show as notifications on this device.',
    denied: 'Blocked. Allow notifications for this site in your browser settings.',
    default: 'Off. Turn them on to get alerts while the planner is in the background.',
    unsupported: 'This browser cannot show notifications. Reminders still ring inside the planner.',
  }[this.reminders.permission()]));

  label(date: unknown, time: unknown): string {
    return `${formatDate(String(date ?? ''), { weekday: 'short', month: 'short', day: 'numeric' })}, ${formatTime(String(time ?? '')) || '09:00'}`;
  }
  add(event: Event): void {
    event.preventDefault();
    if (!this.title().trim()) {
      this.message.set('Enter what to remind you about.');
      return;
    }
    const id = this.reminders.add(this.title(), this.date(), this.time());
    this.message.set(id ? `Reminder set for ${this.label(this.date(), this.time())}.` : 'Could not add the reminder.');
    if (id) this.title.set('');
  }
}
