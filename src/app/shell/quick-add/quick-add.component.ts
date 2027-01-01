import { Component, ElementRef, afterNextRender, computed, inject, output, signal, viewChild } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { parseQuickAdd } from '../../core/domain/quick-add';
import { taskPeriodChoices, taskPeriodField } from '../../core/domain/task-period';
import { newRecordError } from '../../core/domain/record-validation';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { DialogComponent } from '../../ui/dialog/dialog.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { SelectComponent } from '../../ui/select/select.component';

const EXAMPLES = ['spent 450 food', 'yoga 30 min', 'call mom tomorrow 5pm', 'slept 23:40 woke 7:10', 'habit morning walk'];

/**
 * Type one line, see it understood as you type, press Enter.
 * The chips show exactly what will be saved, so nothing is a surprise.
 */
import { VoiceButtonComponent, joinSpoken } from '../../ui/voice-button/voice-button.component';

@Component({
  selector: 'app-quick-add',
  imports: [ButtonComponent, DialogComponent, IconComponent, SelectComponent, VoiceButtonComponent],
  templateUrl: './quick-add.component.html',
  styleUrl: './quick-add.component.scss',
  host: { class: 'contents' },
})
export class QuickAddComponent {
  private readonly store = inject(PlannerStore);
  readonly closed = output<void>();
  readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  readonly text = signal('');
  /** Set when you pick a list by hand instead of letting the words decide. */
  readonly forced = signal('');
  readonly saved = signal<string[]>([]);
  readonly examples = EXAMPLES;

  readonly collections = computed(() => this.store.collections());
  readonly listChoices = computed(() => [{ value: '', label: 'Let the words decide' }, ...this.collections().map((c) => ({ value: c.id, label: c.name }))]);
  readonly parsed = computed(() => {
    const forced = this.collections().find((c) => c.id === this.forced());
    const pool = forced ? [{ ...forced, quickWords: [...forced.quickWords, '*'] }] : this.collections();
    return parseQuickAdd(this.text(), pool, todayIso(), this.store.currency());
  });
  readonly periodField = computed(() => taskPeriodField(this.parsed()?.collection));
  readonly periodChoices = computed(() => taskPeriodChoices(this.periodField()));
  readonly period = signal('');
  readonly saveError = computed(() => {
    const result = this.parsed();
    return result ? newRecordError(result.collection, result.values) : '';
  });
  readonly tone = computed(() => `var(--color-${this.parsed()?.collection.tone ?? 'sage'})`);

  constructor() {
    afterNextRender(() => {
      if (typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches) this.box()?.nativeElement.focus();
    });
  }

  dictate(spoken: string): void {
    this.text.update((text) => joinSpoken(text, spoken));
  }
  onInput(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value);
  }
  useExample(example: string): void {
    this.text.set(example);
    const box = this.box()?.nativeElement;
    if (box) {
      box.value = example;
      box.focus();
    }
  }
  save(event: Event): void {
    event.preventDefault();
    const result = this.parsed();
    if (!result || this.saveError()) return;
    if (result.mergeOn) {
      // A night in the sleep log: fill in the row for that wake-up date, keeping the other time.
      const filled = Object.fromEntries(Object.entries(result.values).filter(([key, value]) => key !== result.mergeOn && value !== '' && value !== 0));
      this.store.upsertForDate(result.collection.id, result.mergeOn, String(result.values[result.mergeOn]), filled);
    } else {
      const field = this.periodField();
      const when = field?.options.includes(this.period()) ? { [field.id]: this.period() } : {};
      if (!this.store.addRecord(result.collection.id, { ...result.values, ...when })) return;
    }
    this.period.set('');
    this.saved.update((list) => [`${result.collection.name}: ${this.text().trim()}`, ...list].slice(0, 4));
    this.text.set('');
    const box = this.box()?.nativeElement;
    if (box) box.value = '';
  }
}
