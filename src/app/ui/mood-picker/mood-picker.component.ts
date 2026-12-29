import { Component, input, output } from '@angular/core';
import { DAILY_MOODS, moodIcon } from '../../core/domain/check-in';
import { IconComponent } from '../icon/icon.component';

/** Shared five-face mood picker for the daily check-in. */
@Component({
  selector: 'ui-mood-picker',
  imports: [IconComponent],
  templateUrl: './mood-picker.component.html',
  styleUrl: './mood-picker.component.scss',
  host: { class: 'flex flex-wrap items-center gap-3' },
})
export class MoodPickerComponent {
  readonly label = input('How are you feeling?');
  readonly value = input('');
  readonly valueChange = output<string>();
  readonly moods = DAILY_MOODS.map((value) => ({ value, icon: moodIcon(value) }));
}
