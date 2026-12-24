import { Component, computed, input } from '@angular/core';

/** A thin bar from 0 to 100. Over 100 shows in the danger colour. */
@Component({
  selector: 'ui-progress-bar',
  templateUrl: './progress-bar.component.html',
  styleUrl: './progress-bar.component.scss',
  host: { class: 'block' },
})
export class ProgressBarComponent {
  readonly value = input(0);
  readonly tone = input('var(--color-primary)');
  readonly label = input('Progress');
  readonly width = computed(() => Math.max(0, Math.min(100, this.value())));
  readonly over = computed(() => this.value() > 100);
}
