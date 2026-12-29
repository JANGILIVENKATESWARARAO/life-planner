import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { formatDate, pad, todayIso } from '../../core/domain/dates';
import { Block } from '../../core/domain/model';
import { SLEEP_DEFAULTS, sleepDuration, sleepEntry, sleepWeek, timeMinutes, wakeDateFor } from '../../core/domain/sleep';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { InputComponent } from '../../ui/input/input.component';
import { PagerComponent } from '../../ui/pager/pager.component';

@Component({
  selector: 'app-sleep-block',
  imports: [ButtonComponent, InputComponent, PagerComponent],
  templateUrl: './sleep-block.component.html',
  styleUrl: './sleep-block.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SleepBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  private readonly today = todayIso();
  readonly block = input.required<Block>();
  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly bedtime = computed(() => timeMinutes(this.block().settings['bedtime']) === null ? SLEEP_DEFAULTS.bedtime : String(this.block().settings['bedtime']));
  readonly wakeTime = computed(() => timeMinutes(this.block().settings['wakeTime']) === null ? SLEEP_DEFAULTS.wakeTime : String(this.block().settings['wakeTime']));
  readonly entries = computed(() => this.store.records(this.block().collectionId)
    .map((record) => sleepEntry(record, timeMinutes(this.bedtime())!, timeMinutes(this.wakeTime())!))
    .sort((a, b) => b.date.localeCompare(a.date)));
  readonly todaysEntry = computed(() => this.entries().find((entry) => entry.date === this.today));
  readonly week = computed(() => sleepWeek(this.entries(), this.today));
  readonly pageSize = 7;
  readonly requestedPage = signal(1);
  readonly pages = computed(() => Math.max(1, Math.ceil(this.entries().length / this.pageSize)));
  readonly page = computed(() => Math.min(this.requestedPage(), this.pages()));
  readonly offset = computed(() => (this.page() - 1) * this.pageSize);
  readonly visible = computed(() => this.entries().slice(this.offset(), this.offset() + this.pageSize));
  readonly duration = sleepDuration;
  /** What the last one-tap button saved, shown under the buttons. */
  readonly saved = signal('');
  /** Clock used by the one-tap buttons. Tests can replace it. */
  now: () => Date = () => new Date();

  dateLabel(date: string): string {
    return formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' }) || 'No date';
  }

  /** One tap at bedtime or on waking: saves the current time on the right wake-up date. */
  stamp(kind: 'sleep' | 'wake'): void {
    const list = this.collection();
    if (!list) return;
    const now = this.now();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const date = wakeDateFor(kind, now);
    this.store.upsertForDate(list.id, 'date', date, { [kind]: time });
    this.saved.set(kind === 'sleep'
      ? `Bedtime ${time} saved${date === this.today ? '' : ' for tomorrow morning'}.`
      : `Wake-up ${time} saved.`);
  }

  /** The time boxes for last night save as soon as you leave them. */
  setTime(kind: 'sleep' | 'wake', value: string): void {
    const list = this.collection();
    if (!list || (value && timeMinutes(value) === null)) return;
    const existing = this.todaysEntry();
    if (existing) this.store.updateRecord(existing.id, { [kind]: value });
    else if (value) this.store.upsertForDate(list.id, 'date', this.today, { [kind]: value });
  }

  logToday(): void {
    const existing = this.todaysEntry();
    if (existing) this.edit(existing.id);
    else this.add();
  }

  add(): void {
    const collection = this.collection();
    if (collection) this.dialog.create(collection.id, { date: this.today });
  }

  edit(id: string): void {
    const collection = this.collection();
    if (collection) this.dialog.edit(collection.id, id);
  }
}
