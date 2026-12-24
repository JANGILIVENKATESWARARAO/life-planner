import { Component, computed, inject, input, signal } from '@angular/core';
import { DATE_RANGES, todayIso } from '../../core/domain/dates';
import { formatCell, formatMoney } from '../../core/domain/fields';
import { Block, Field, PlannerRecord, pick } from '../../core/domain/model';
import { compareValues, pageOf, queryRecords } from '../../core/domain/query';
import { MoneyMask } from '../../shared/money-mask.service';
import { SecretComponent } from '../../ui/secret/secret.component';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { PagerComponent } from '../../ui/pager/pager.component';

/** Rows and columns. Click a header to sort, a row to edit. Pages appear after the page size. */
@Component({
  selector: 'app-table-block',
  imports: [ButtonComponent, EmptyStateComponent, IconComponent, PagerComponent, SecretComponent],
  templateUrl: './table-block.component.html',
  styleUrl: './table-block.component.scss',
  host: { class: 'block' },
})
export class TableBlockComponent {
  private readonly store = inject(PlannerStore);
  private readonly dialog = inject(RecordDialogService);
  readonly block = input.required<Block>();
  readonly page = signal(1);
  readonly search = signal('');
  /** A header click overrides the block's saved sort until the page reloads. */
  readonly sortOverride = signal<{ fieldId: string; dir: 'asc' | 'desc' } | null>(null);
  private readonly today = todayIso();

  readonly collection = computed(() => this.store.collection(this.block().collectionId));
  readonly columns = computed<Field[]>(() => {
    const collection = this.collection();
    if (!collection) return [];
    const ids = String(this.block().settings['columns'] ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    const picked = ids.map((id) => collection.fields.find((f) => f.id === id)).filter((f): f is Field => Boolean(f));
    return picked.length ? picked : collection.fields;
  });
  readonly sort = computed(() => this.sortOverride() ?? {
    fieldId: String(this.block().settings['sortFieldId'] ?? ''),
    dir: (this.block().settings['sortDir'] === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc',
  });
  readonly rows = computed(() => {
    const s = this.block().settings;
    const list = queryRecords(this.store.records(this.block().collectionId), this.collection(), {
      range: pick(s['range'], DATE_RANGES, 'all'), dateFieldId: String(s['dateFieldId'] ?? ''), search: this.search(),
    }, this.today);
    const { fieldId, dir } = this.sort();
    return fieldId ? [...list].sort((a, b) => compareValues(a.values[fieldId], b.values[fieldId]) * (dir === 'desc' ? -1 : 1)) : list;
  });
  readonly pageSize = computed(() => Number(this.block().settings['pageSize']) || 5);
  /** The rows drop-down under the list saves into the block, so it is remembered. */
  setPageSize(size: number): void {
    this.store.updateBlockSettings(this.block().id, { pageSize: String(size) });
    this.page.set(1);
  }
  readonly slice = computed(() => pageOf(this.rows(), this.page(), this.pageSize()));
  readonly striped = computed(() => this.block().settings['striped'] !== false);
  readonly compact = computed(() => this.block().settings['density'] === 'compact');
  readonly searchable = computed(() => Boolean(this.block().settings['searchable']));
  readonly totals = computed(() => {
    if (!this.block().settings['totalRow']) return null;
    const cols = this.columns();
    if (!cols.some((f) => f.type === 'money' || f.type === 'number')) return null;
    return cols.map((f) => (f.type === 'money' || f.type === 'number' ? this.rows().reduce((sum, r) => sum + (Number(r.values[f.id]) || 0), 0) : null));
  });

  cell(record: PlannerRecord, field: Field): string {
    return formatCell(record.values[field.id], field, this.store.currency());
  }
  total(value: number | null, field: Field): string {
    if (value === null) return '';
    return field.type === 'money' ? formatMoney(value, this.store.currency()) : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
  }
  private readonly mask = inject(MoneyMask, { optional: true });
  /** Money cells on a Money page start hidden, each with its own eye. */
  masked(field: Field): boolean {
    return Boolean(this.mask?.active()) && field.type === 'money';
  }
  isNumeric(field: Field): boolean {
    return field.type === 'money' || field.type === 'number' || field.type === 'rating';
  }
  ariaSort(field: Field): 'ascending' | 'descending' | null {
    const s = this.sort();
    return s.fieldId === field.id ? (s.dir === 'asc' ? 'ascending' : 'descending') : null;
  }
  sortBy(field: Field): void {
    const s = this.sort();
    this.sortOverride.set({ fieldId: field.id, dir: s.fieldId === field.id && s.dir === 'asc' ? 'desc' : 'asc' });
    this.page.set(1);
  }
  onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.page.set(1);
  }
  toggle(record: PlannerRecord, field: Field, event: Event): void {
    event.stopPropagation();
    this.store.updateRecord(record.id, { [field.id]: !record.values[field.id] });
  }
  open(record: PlannerRecord): void {
    this.dialog.edit(record.collectionId, record.id);
  }
  addRow(): void {
    const collection = this.collection();
    if (collection) this.dialog.create(collection.id);
  }
}
