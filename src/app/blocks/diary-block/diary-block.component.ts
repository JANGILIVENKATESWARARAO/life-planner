import { Component, OnDestroy, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { DAILY_MOODS, dailyLog } from '../../core/domain/check-in';
import { addDays, formatDate, todayIso } from '../../core/domain/dates';
import { richTextToPlain } from '../../core/domain/fields';
import { Block, CellValue, PlannerRecord, firstField } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { RichTextComponent } from '../../ui/rich-text/rich-text.component';
import { MoodPickerComponent } from '../../ui/mood-picker/mood-picker.component';

const SAVE_DELAY = 600;

export interface DiaryDay { record: PlannerRecord; date: string; title: string; preview: string; mood: string; }

/** Same month and day, earlier years. Works for every year, so 29 February only matches leap years. */
export function onThisDay<T extends { date: string }>(days: readonly T[], date: string): T[] {
  return days.filter((d) => d.date.slice(5) === date.slice(5) && d.date < date).sort((a, b) => b.date.localeCompare(a.date));
}

/** Days in a row with an entry, ending today (or yesterday, if today is still empty). */
export function streak(dates: ReadonlySet<string>, today: string): number {
  let day = dates.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (dates.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

/**
 * Your diary: one page per day. Pick a day, write, set a mood. Nothing is saved for a day until you
 * write something. "On this day" shows what you wrote on the same date in earlier years.
 */
@Component({
  selector: 'app-diary-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, InputComponent, MoodPickerComponent, RichTextComponent],
  templateUrl: './diary-block.component.html',
  styleUrl: './diary-block.component.scss',
  host: { class: 'block' },
})
export class DiaryBlockComponent implements OnDestroy {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly block = input.required<Block>();
  readonly today = signal(todayIso());

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly fields = computed(() => {
    const c = this.collection();
    return { date: firstField(c, 'date'), title: firstField(c, 'text'), entry: firstField(c, 'richtext') };
  });

  /** The same daily log and fields that Today uses. Diary mood columns stay untouched. */
  readonly dailyMood = computed(() => {
    const collection = dailyLog(this.store.collections());
    const date = collection?.fields.find((f) => f.type === 'date');
    const mood = collection?.fields.find((f) => f.type === 'select' && /mood|feel/i.test(`${f.id} ${f.name}`));
    return collection && date && mood ? { collection, date, mood } : null;
  });
  readonly moodsByDate = computed(() => {
    const daily = this.dailyMood();
    const moods = new Map<string, string>();
    if (!daily) return moods;
    for (const record of this.store.records(daily.collection.id)) {
      const date = String(record.values[daily.date.id] ?? '');
      // Today also uses the first daily-log row for a date.
      if (date && !moods.has(date)) moods.set(date, String(record.values[daily.mood.id] ?? ''));
    }
    return moods;
  });
  readonly selectedMood = computed(() => this.moodForDate(this.day()));

  /** The day on screen. Opens on today. */
  readonly day = linkedSignal(() => this.today());
  readonly editorOpen = signal(false);

  readonly days = computed<DiaryDay[]>(() => {
    const c = this.collection();
    const f = this.fields();
    if (!c || !f.date) return [];
    return this.store.records(c.id)
      .map((record) => {
        const plain = f.entry ? richTextToPlain(String(record.values[f.entry.id] ?? '')) : '';
        return {
          record,
          date: String(record.values[f.date!.id] ?? ''),
          title: f.title ? String(record.values[f.title.id] ?? '').trim() : '',
          preview: plain.length > 110 ? `${plain.slice(0, 107)}…` : plain,
          mood: this.moodForDate(String(record.values[f.date!.id] ?? '')),
        };
      })
      .filter((d) => d.date)
      .sort((a, b) => b.date.localeCompare(a.date) || a.record.created.localeCompare(b.record.created));
  });
  readonly current = computed(() => this.days().find((d) => d.date === this.day()));
  readonly entryHtml = computed(() => {
    const entry = this.current();
    const field = this.fields().entry;
    return entry && field ? String(entry.record.values[field.id] ?? '') : '';
  });
  readonly memories = computed(() => onThisDay(this.days(), this.day()));
  readonly streak = computed(() => streak(new Set(this.days().map((d) => d.date)), this.today()));
  readonly isToday = computed(() => this.day() === this.today());

  private pending?: { date: string; html: string };
  private timer?: ReturnType<typeof setTimeout>;

  ngOnDestroy(): void {
    this.flush();
  }

  go(date: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    this.flush();
    this.day.set(date > this.today() ? this.today() : date);
    this.editorOpen.set(true);
  }
  step(days: number): void {
    this.go(addDays(this.day(), days));
  }
  back(): void {
    this.flush();
    this.editorOpen.set(false);
  }

  /** Typing is saved a moment after you pause. */
  edit(html: string): void {
    this.pending = { date: this.day(), html };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY);
  }
  flush(): void {
    clearTimeout(this.timer);
    const pending = this.pending;
    const field = this.fields().entry;
    this.pending = undefined;
    if (pending && field) this.save(pending.date, { [field.id]: pending.html }, richTextToPlain(pending.html).trim() !== '');
  }
  setTitle(title: string): void {
    const field = this.fields().title;
    if (field && title.trim() !== (this.current()?.title ?? '')) this.save(this.day(), { [field.id]: title.trim() }, title.trim() !== '');
  }
  setMood(mood: string): void {
    const daily = this.dailyMood();
    if (!daily || !(DAILY_MOODS as readonly string[]).includes(mood)) return;
    const next = this.selectedMood() === mood ? '' : mood;
    this.store.upsertForDate(daily.collection.id, daily.date.id, this.day(), { [daily.mood.id]: next });
  }

  private moodForDate(date: string): string {
    return this.moodsByDate().get(date) ?? '';
  }
  remove(): void {
    const entry = this.current();
    if (!entry) return;
    this.deletion.ask('Delete diary entry?', 'Delete this day’s diary entry?', () => {
      this.pending = undefined;
      clearTimeout(this.timer);
      this.store.removeRecord(entry.record.id);
    });
  }

  /** Updates the day's entry, or creates it when there is something worth keeping. */
  private save(date: string, values: Record<string, CellValue>, worthCreating: boolean): void {
    const c = this.collection();
    const dateField = this.fields().date;
    if (!c || !dateField) return;
    const existing = this.days().find((d) => d.date === date);
    if (existing) this.store.updateRecord(existing.record.id, values);
    else if (worthCreating) this.store.addRecord(c.id, { [dateField.id]: date, ...values });
  }

  long(iso: string): string {
    return formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  short(iso: string): string {
    if (iso === this.today()) return 'Today';
    if (iso === addDays(this.today(), -1)) return 'Yesterday';
    return formatDate(iso, { day: 'numeric', month: 'short', year: iso.slice(0, 4) === this.today().slice(0, 4) ? undefined : 'numeric' });
  }
  yearsAgo(iso: string): string {
    const years = Number(this.day().slice(0, 4)) - Number(iso.slice(0, 4));
    return years === 1 ? '1 year ago' : `${years} years ago`;
  }
}
