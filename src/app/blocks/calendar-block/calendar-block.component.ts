import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { formatDate, formatTime12, monthGrid, monthKey, pad, todayIso } from '../../core/domain/dates';
import { CALENDAR_VIEWS, CalendarView, calendarDates, plannerCalendarTone, shiftCalendar } from '../../core/domain/calendar-view';
import { Block, PlannerRecord, fieldOf, firstField } from '../../core/domain/model';
import { ShownGoogleItem, timeLabel } from '../../core/google/google-calendar';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { MicrosoftCalendarService } from '../../core/microsoft/microsoft-calendar.service';
import { recordTitle } from '../../core/domain/record-text';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

import { SelectComponent } from '../../ui/select/select.component';

/** One thing on a day: a record from your list, or a read-only Google event or task. */
export interface DayEntry {
  key: string;
  title: string;
  /** CSS colour for the pill. */
  tone: string;
  done: boolean;
  time: string;
  source: string;
  kind: 'task' | 'event';
  record?: PlannerRecord;
  google?: ShownGoogleItem;
  microsoft?: ShownGoogleItem;
}

/** One calendar for planner records and read-only Google items. */
@Component({
  selector: 'app-calendar-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, NgTemplateOutlet, SelectComponent],
  templateUrl: './calendar-block.component.html',
  styleUrl: './calendar-block.component.scss',
  host: { class: 'block' },
})
export class CalendarBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  private readonly router = inject(Router);
  readonly google = inject(GoogleCalendarService);
  readonly microsoft = inject(MicrosoftCalendarService);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly selected = signal(this.today);
  private readonly anchor = signal(this.today);
  readonly month = computed(() => monthKey(this.anchor()));
  readonly view = signal<CalendarView>('month');
  readonly views = CALENDAR_VIEWS;
  readonly dayCount = signal(1);
  readonly dayCounts = Array.from({ length: 7 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? '1 day' : `${i + 1} days` }));
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  readonly hours = Array.from({ length: 24 }, (_, hour) => ({ hour, label: formatTime12(`${pad(hour)}:00`) }));

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly dateField = computed(() => fieldOf(this.collection(), String(this.block().settings['dateFieldId'] ?? '')) ?? firstField(this.collection(), 'date'));
  readonly taskCollection = computed(() => this.block().settings['includePlannerTasks'] === true && this.block().collectionId !== 'c-tasks' ? this.store.collection('c-tasks') : undefined);
  readonly taskDateField = computed(() => fieldOf(this.taskCollection(), String(this.block().settings['taskDateFieldId'] ?? '')) ?? firstField(this.taskCollection(), 'date'));
  readonly showMicrosoft = computed(() => this.store.session() !== 'guest');
  readonly showGoogle = computed(() => this.showMicrosoft() && this.block().settings['hideGoogle'] !== true);
  readonly dates = computed(() => calendarDates(this.anchor(), this.view(), this.dayCount()));
  private readonly monthForDate = computed(() => {
    const month = this.month();
    const grid = new Set(monthGrid(month));
    return new Map(this.dates().map((date) => [date, grid.has(date) ? month : monthKey(date)]));
  });
  private readonly byDay = computed(() => {
    const map = new Map<string, DayEntry[]>();
    const append = (day: string, entry: DayEntry) => {
      const list = map.get(day) ?? [];
      list.push(entry);
      map.set(day, list);
    };
    for (const [collection, date] of [[this.collection(), this.dateField()], [this.taskCollection(), this.taskDateField()]] as const) {
      if (!collection || !date) continue;
      const time = firstField(collection, 'time');
      const done = firstField(collection, 'checkbox');
      for (const record of this.store.records(collection.id)) {
        const day = String(record.values[date.id] ?? '');
        if (!day) continue;
        append(day, {
          key: `p:${collection.id}:${record.id}`, title: recordTitle(record, collection),
          tone: plannerCalendarTone(collection), done: !!done && record.values[done.id] === true, record,
          time: time ? String(record.values[time.id] ?? '') : '', source: collection.name,
          kind: collection.id === 'c-tasks' ? 'task' : 'event',
        });
      }
    }
    if (this.showGoogle()) {
      const months = this.monthForDate();
      const data = new Map([...new Set(months.values())].map((month) => [month, this.google.byDay(month)]));
      months.forEach((month, day) => {
        for (const item of data.get(month)?.get(day) ?? []) {
          append(day, { key: `g:${item.kind}:${item.id}`, title: item.title, tone: `var(--color-${item.tone})`,
            done: item.done, google: item, time: item.allDay || item.start !== day ? '' : item.time, source: item.source, kind: item.kind });
        }
      });
    }
    if (this.showMicrosoft()) {
      const months = this.monthForDate();
      const outlook = new Map([...new Set(months.values())].map((month) => [month, this.microsoft.byDay(month)]));
      months.forEach((month, day) => {
        for (const item of outlook.get(month)?.get(day) ?? []) {
          append(day, { key: `m:${item.id}`, title: item.title, tone: `var(--color-${item.tone})`,
            done: item.done, microsoft: item, time: item.allDay || item.start !== day ? '' : item.time, source: item.source, kind: item.kind });
        }
      });
    }
    map.forEach((entries) => entries.sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title)));
    return map;
  });
  readonly title = computed(() => {
    if (this.view() === 'month') return formatDate(`${this.month()}-01`, { month: 'long', year: 'numeric' });
    const [first, ...rest] = this.dates();
    const last = rest.at(-1);
    const start = formatDate(first, { month: 'short', day: 'numeric', year: 'numeric' });
    return last ? `${start} to ${formatDate(last, { month: 'short', day: 'numeric', year: 'numeric' })}` : start;
  });
  readonly days = computed(() => this.dates().map((date) => {
    const entries = this.byDay().get(date) ?? [];
    const slots: DayEntry[][] = Array.from({ length: 24 }, () => []);
    const untimed: DayEntry[] = [];
    for (const entry of entries) {
      if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(entry.time)) slots[Number(entry.time.slice(0, 2))].push(entry);
      else untimed.push(entry);
    }
    return { date, day: Number(date.slice(8, 10)), inMonth: monthKey(date) === this.month(), today: date === this.today,
      items: entries.slice(0, 2), more: Math.max(0, entries.length - 2), count: entries.length, slots, untimed,
      label: formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }), shortLabel: formatDate(date, { weekday: 'short', day: 'numeric' }) };
  }));
  readonly selectedItems = computed(() => this.byDay().get(this.selected()) ?? []);
  readonly selectedLabel = computed(() => formatDate(this.selected(), { weekday: 'long', month: 'long', day: 'numeric' }));

  constructor() {
    effect(() => {
      const months = new Set(this.monthForDate().values());
      const ready = this.google.status() === 'on' && this.showGoogle();
      this.google.version();
      if (ready) untracked(() => { for (const month of months) void this.google.load(month); });
    });
    effect(() => {
      if (!this.showMicrosoft()) return;
      const months = new Set(this.monthForDate().values());
      this.microsoft.version();
      untracked(() => { for (const month of months) this.microsoft.load(month); });
    });
  }

  setView(value: string): void {
    const view = CALENDAR_VIEWS.find((choice) => choice.value === value)?.value;
    if (!view) return;
    this.view.set(view);
    this.moveTo(this.selected());
  }
  setDayCount(value: string): void {
    const count = Number(value);
    if (Number.isInteger(count) && count >= 1 && count <= 7) {
      this.dayCount.set(count);
      if (!this.dates().includes(this.selected())) this.selected.set(this.anchor());
    }
  }
  shift(direction: number): void { this.moveTo(shiftCalendar(this.anchor(), this.view(), direction, this.dayCount())); }
  goToday(): void { this.moveTo(this.today); }
  pick(date: string): void {
    if (this.view() === 'month') this.moveTo(date);
    else this.selected.set(date);
  }
  private moveTo(date: string): void {
    this.anchor.set(date);
    const range = this.dates();
    this.selected.set(range.includes(date) ? date : range[0]);
  }
  when(entry: DayEntry, day: string): string {
    if (entry.google || entry.microsoft) return timeLabel((entry.google || entry.microsoft)!, day);
    return formatTime12(entry.time) || (entry.kind === 'task' ? 'Due' : 'All day');
  }
  setUpGoogle(): void {
    void this.router.navigate(['/settings'], { queryParams: { section: 'google' } });
  }
  setUpMicrosoft(): void {
    void this.router.navigate(['/settings'], { queryParams: { section: 'microsoft' } });
  }
  open(record: PlannerRecord): void {
    this.dialog.edit(record.collectionId, record.id);
  }
  add(task = false): void {
    const field = task ? this.taskDateField() : this.dateField();
    const collection = task ? this.taskCollection() : this.collection();
    if (field && collection) this.dialog.create(collection.id, { [field.id]: this.selected() });
  }
}
