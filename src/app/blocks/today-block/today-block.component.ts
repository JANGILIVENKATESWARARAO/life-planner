import { Component, computed, inject, input } from '@angular/core';
import { DAILY_MOODS, dailyLog, moodIcon } from '../../core/domain/check-in';
import { dayPercent, dayStones } from '../../core/domain/day-progress';
import { formatDate, todayIso } from '../../core/domain/dates';
import { Block, Collection, Field, PlannerRecord } from '../../core/domain/model';
import { IconComponent } from '../../ui/icon/icon.component';
import { MoodPickerComponent } from '../../ui/mood-picker/mood-picker.component';
import { ProgressBarComponent } from '../../ui/progress-bar/progress-bar.component';
import { PlannerStore } from '../../core/storage/planner-store.service';

/**
 * The day at a glance. Each list is a stone in a small cairn; a stone fills with its colour
 * as you finish things, and glows when it is complete. The cairn breathes slowly.
 */
@Component({
  selector: 'app-today-block',
  imports: [IconComponent, MoodPickerComponent, ProgressBarComponent],
  templateUrl: './today-block.component.html',
  styleUrl: './today-block.component.scss',
  host: { class: 'block' },
})
export class TodayBlockComponent {
  private readonly store = inject(PlannerStore);
  readonly block = input.required<Block>();
  readonly today = todayIso();
  readonly weekday = formatDate(this.today, { weekday: 'long' });
  readonly date = formatDate(this.today, { month: 'long', day: 'numeric', year: 'numeric' });

  readonly greeting = computed(() => {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const name = this.store.profile().name.trim().split(' ')[0];
    return name ? `${part}, ${name}` : part;
  });
  readonly stones = computed(() => {
    const blocks = this.store.data()?.blocks ?? [];
    return dayStones(this.store.collections(), (id) => this.store.records(id), blocks, this.today);
  });
  readonly percent = computed(() => dayPercent(this.stones()));

  /** Mood and energy for today, saved in the daily log (one row per day). */
  readonly checkin = computed(() => {
    const collection = dailyLog(this.store.collections());
    if (!collection) return null;
    const date = collection.fields.find((f) => f.type === 'date')!;
    const mood = collection.fields.find((f) => f.type === 'select' && /mood|feel/i.test(`${f.id} ${f.name}`));
    const energy = collection.fields.find((f) => (f.type === 'rating' || f.type === 'number') && /energy/i.test(`${f.id} ${f.name}`));
    const record = this.store.records(collection.id).find((r) => r.values[date.id] === this.today);
    return {
      collection, date, mood, energy, record,
      moods: DAILY_MOODS.map((value) => ({ value, icon: moodIcon(value) })),
      moodValue: mood && record ? String(record.values[mood.id] ?? '') : '',
      energyValue: energy && record ? Number(record.values[energy.id]) || 0 : 0,
      levels: [1, 2, 3, 4, 5],
    };
  });

  setMood(value: string): void {
    const c = this.checkin();
    if (c?.mood) this.save(c, c.mood, c.moodValue === value ? '' : value);
  }
  setEnergy(level: number): void {
    const c = this.checkin();
    if (c?.energy) this.save(c, c.energy, c.energyValue === level ? 0 : level);
  }
  private save(c: { collection: Collection; date: Field; record?: PlannerRecord }, field: Field, value: string | number): void {
    if (c.record) this.store.updateRecord(c.record.id, { [field.id]: value });
    else this.store.addRecord(c.collection.id, { [c.date.id]: this.today, [field.id]: value });
  }
  /**
   * A real cairn: the smallest stone on top, the biggest at the base. The top stone is the first list in
   * the legend, so they read in the same order. Upper stones sit in front of the ones below them.
   */
  readonly cairn = computed(() => {
    const list = this.stones();
    const n = list.length;
    return list.map((s, i) => ({ ...s, width: 54 + (i * 46) / Math.max(1, n - 1), tilt: [-2, 1.5, -1, 2, -1.5, 1][i % 6], delay: i * -0.7, layer: n - i }));
  });
}
