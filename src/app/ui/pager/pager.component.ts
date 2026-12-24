import { Component, computed, input, output } from '@angular/core';
import { pageList } from '../../core/domain/chart-engine';
import { IconComponent } from '../icon/icon.component';
import { SelectComponent } from '../select/select.component';

/**
 * "6 to 10 of 30" with page buttons and, when pageSize is set, a rows-per-page drop-down.
 * Hidden when the list fits the smallest page (5 or fewer rows).
 */
@Component({
  selector: 'ui-pager',
  imports: [IconComponent, SelectComponent],
  templateUrl: './pager.component.html',
  styleUrl: './pager.component.scss',
  host: { class: 'block' },
})
export class PagerComponent {
  readonly page = input(1);
  readonly pages = input(1);
  readonly from = input(0);
  readonly to = input(0);
  readonly total = input(0);
  /** Rows per page. 0 hides the drop-down. */
  readonly pageSize = input(0);
  readonly sizes = input<readonly number[]>([5, 10, 20, 50]);
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();
  readonly list = computed(() => pageList(this.page(), this.pages()));
  readonly showSize = computed(() => this.pageSize() > 0 && this.total() > Math.min(...this.sizes()));
  readonly visible = computed(() => this.pages() > 1 || this.showSize());
  readonly sizeChoices = computed(() => {
    const sizes = [...new Set([...this.sizes(), this.pageSize()].filter((n) => n > 0))].sort((a, b) => a - b);
    return sizes.map((n) => ({ value: String(n), label: String(n) }));
  });
  setSize(value: string): void {
    const n = Number(value);
    if (n > 0 && n !== this.pageSize()) this.pageSizeChange.emit(n);
  }
}
