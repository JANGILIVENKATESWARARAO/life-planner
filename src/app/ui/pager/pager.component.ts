import { Component, computed, input, output } from '@angular/core';
import { pageList } from '../../core/domain/chart-engine';
import { IconComponent } from '../icon/icon.component';

/** "6 to 10 of 30" with page buttons. Hidden when everything fits on one page. */
@Component({
  selector: 'ui-pager',
  imports: [IconComponent],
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
  readonly pageChange = output<number>();
  readonly list = computed(() => pageList(this.page(), this.pages()));
}
