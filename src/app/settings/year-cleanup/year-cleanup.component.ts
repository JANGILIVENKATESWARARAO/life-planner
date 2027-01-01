import { Component, computed, inject, signal } from '@angular/core';
import { todayIso } from '../../core/domain/dates';
import { olderThanYear } from '../../core/domain/year-cleanup';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';

/** Start the year fresh: remove every dated row from earlier years, after one confirmation. Undo brings it back. */
@Component({
  selector: 'app-year-cleanup',
  imports: [ButtonComponent, IconComponent],
  templateUrl: './year-cleanup.component.html',
  styleUrl: './year-cleanup.component.scss',
  host: { class: 'grid gap-3' },
})
export class YearCleanupComponent {
  private readonly store = inject(PlannerStore);
  private readonly deletion = inject(DeleteConfirmService);
  readonly year = signal(Number(todayIso().slice(0, 4)));
  readonly cleanup = computed(() => {
    const data = this.store.data();
    return data ? olderThanYear(data, this.year()) : { year: this.year(), ids: [], lists: [], kept: [] };
  });
  readonly total = computed(() => this.cleanup().ids.length);

  remove(): void {
    const { ids, lists, kept, year } = this.cleanup();
    if (!ids.length) return;
    const detail = `This removes ${ids.length} ${ids.length === 1 ? 'item' : 'items'} dated before 1 January ${year}: `
      + lists.map((l) => `${l.name} ${l.count}`).join(', ') + '.'
      + (kept.length ? ` ${kept.join(', ')} are kept.` : '')
      + ' Your Excel file and Google Sheet update on the next save.';
    this.deletion.ask(`Remove data before ${year}?`, detail, () => {
      this.store.removeRecords(ids, `Removed ${ids.length} ${ids.length === 1 ? 'item' : 'items'} from before ${year}.`);
    }, `Remove ${ids.length}`);
  }
}
