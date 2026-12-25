import { Component, computed, inject, signal } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { KAIZEN_AREAS, KAIZEN_LIST, buildKaizen, kaizenPrompt } from '../../core/domain/productivity';
import { PlannerRecord } from '../../core/domain/model';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectComponent } from '../../ui/select/select.component';

/**
 * Kaizen: get 1% better each day with one small, easy change.
 * Plan it, tick it off, and note what you learned. Small wins add up: 1.01 to the power of the days.
 */
@Component({
  selector: 'app-kaizen-block',
  imports: [ButtonComponent, IconComponent, InputComponent, SelectComponent],
  templateUrl: './kaizen-block.component.html',
  styleUrl: './kaizen-block.component.scss',
  host: { class: 'block' },
})
export class KaizenBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly today = todayIso();
  readonly prompt = kaizenPrompt(this.today);
  readonly areas = KAIZEN_AREAS.map((a) => ({ value: a, label: a }));
  readonly text = signal('');
  readonly area = signal<string>(KAIZEN_AREAS[0]);
  readonly error = signal('');

  readonly hasList = computed(() => !!this.store.collection(KAIZEN_LIST));
  readonly summary = computed(() => {
    const data = this.store.data();
    return data ? buildKaizen(data, this.today) : null;
  });

  add(): void {
    const improvement = this.text().trim();
    if (!improvement) {
      this.error.set('Write one small improvement first.');
      return;
    }
    const id = this.store.addRecord(KAIZEN_LIST, { date: this.today, improvement, area: this.area(), status: 'Planned', learned: '' });
    if (!id) {
      this.error.set('Could not save. Is the Kaizen list still there?');
      return;
    }
    this.text.set('');
    this.error.set('');
  }
  done(item: PlannerRecord): boolean {
    return item.values['status'] === 'Done';
  }
  toggle(item: PlannerRecord): void {
    this.store.updateRecord(item.id, { status: this.done(item) ? 'Planned' : 'Done' });
  }
  learned(item: PlannerRecord, text: string): void {
    if (text.trim() !== String(item.values['learned'] ?? '')) this.store.updateRecord(item.id, { learned: text.trim() });
  }
  remove(item: PlannerRecord): void {
    this.deletion.ask('Delete improvement?', `Delete "${this.label(item, 'improvement')}"?`, () => this.store.removeRecord(item.id));
  }
  label(item: PlannerRecord, key: string): string {
    return String(item.values[key] ?? '');
  }
}
