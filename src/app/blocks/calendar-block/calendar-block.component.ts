import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { addMonths, formatDate, formatTime12, monthGrid, monthKey, todayIso } from '../../core/domain/dates';
import { Block, PlannerRecord, fieldOf, firstField } from '../../core/domain/model';
import { ShownGoogleItem, timeLabel } from '../../core/google/google-calendar';
import { GoogleCalendarService } from '../../core/google/google-calendar.service';
import { recordTitle } from '../../core/domain/record-text';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** One thing on a day: a record from your list, or a read-only Google event or task. */
export interface DayEntry {
  key: string;
  title: string;
  /** CSS colour for the pill. */
  tone: string;
  done: boolean;
  sort: string;
  record?: PlannerRecord;
  google?: ShownGoogleItem;
}

/** A month view. Pick a day to see what is on it and add more. Google Calendar events show here too, read-only. */
@Component({
  selector: 'app-calendar-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent],
  templateUrl: './calendar-block.component.html',
  styleUrl: './calendar-block.component.scss',
  host: { class: 'block' },
})
export class CalendarBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  private readonly router = inject(Router);
  readonly google = inject(GoogleCalendarService);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly month = signal(monthKey(this.today));
  readonly selected = signal(this.today);
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly dateField = computed(() => fieldOf(this.collection(), String(this.block().settings['dateFieldId'] ?? '')) ?? firstField(this.collection(), 'date'));
  /** Google is shown unless this block hides it. */
  readonly showGoogle = computed(() => this.block().settings['hideGoogle'] !== true);
  private readonly localByDay = computed(() => {
    const field = this.dateField();
    const map = new Map<string, PlannerRecord[]>();
    if (!field) return map;
    for (const r of this.store.records(this.block().collectionId)) {
      const day = String(r.values[field.id] ?? '');
      if (!day) continue;
      const list = map.get(day) ?? [];
      list.push(r);
      map.set(day, list);
    }
    return map;
  });
  private readonly byDay = computed(() => {
    const time = firstField(this.collection(), 'time');
    const google = this.showGoogle() ? this.google.byDay(this.month()) : new Map<string, ShownGoogleItem[]>();
    const map = new Map<string, DayEntry[]>();
    this.localByDay().forEach((records, day) => {
      map.set(day, records.map((record) => ({
        key: record.id, title: this.name(record), tone: 'var(--tone)', done: false, record,
        sort: time ? String(record.values[time.id] ?? '') || '99' : '99',
      })));
    });
    google.forEach((items, day) => {
      const list = map.get(day) ?? [];
      for (const item of items) {
        list.push({ key: `g:${item.id}`, title: item.title, tone: `var(--color-${item.tone})`, done: item.done, google: item, sort: item.allDay ? '' : item.start === day ? item.time : '' });
      }
      map.set(day, list);
    });
    map.forEach((list) => list.sort((a, b) => a.sort.localeCompare(b.sort)));
    return map;
  });
  readonly title = computed(() => formatDate(`${this.month()}-01`, { month: 'long', year: 'numeric' }));
  readonly days = computed(() => monthGrid(this.month()).map((date) => {
    const items = this.byDay().get(date) ?? [];
    return { date, day: Number(date.slice(8, 10)), inMonth: monthKey(date) === this.month(), today: date === this.today, items: items.slice(0, 2), more: Math.max(0, items.length - 2), count: items.length, label: formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }) };
  }));
  readonly selectedItems = computed(() => this.byDay().get(this.selected()) ?? []);
  readonly selectedLabel = computed(() => formatDate(this.selected(), { weekday: 'long', month: 'long', day: 'numeric' }));

  constructor() {
    // Fetch Google events for the month on screen, and again when Google asks for a refresh.
    effect(() => {
      const month = this.month();
      const ready = this.google.status() === 'on' && this.showGoogle();
      this.google.version();
      if (ready) untracked(() => void this.google.load(month));
    });
  }

  name(record: PlannerRecord): string {
    return recordTitle(record, this.collection());
  }
  time(record: PlannerRecord): string {
    const field = firstField(this.collection(), 'time');
    return field ? formatTime12(String(record.values[field.id] ?? '')) : '';
  }
  shift(months: number): void {
    this.month.set(addMonths(this.month(), months));
  }
  goToday(): void {
    this.month.set(monthKey(this.today));
    this.selected.set(this.today);
  }
  pick(date: string): void {
    this.selected.set(date);
    if (monthKey(date) !== this.month()) this.month.set(monthKey(date));
  }
  when(entry: DayEntry): string {
    if (entry.google) return timeLabel(entry.google, this.selected());
    return (entry.record && this.time(entry.record)) || 'All day';
  }
  setUpGoogle(): void {
    void this.router.navigate(['/settings'], { queryParams: { section: 'google' } });
  }
  open(record: PlannerRecord): void {
    this.dialog.edit(record.collectionId, record.id);
  }
  add(): void {
    const field = this.dateField();
    const collection = this.collection();
    if (field && collection) this.dialog.create(collection.id, { [field.id]: this.selected() });
  }
}
