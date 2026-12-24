import { Component, input, output } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { PAGE_ICONS } from '../icon/icon-paths';

let nextId = 0;

/** Pick one icon from a grid. It is a real radio group, so arrow keys move between icons. */
@Component({
  selector: 'ui-icon-picker',
  imports: [IconComponent],
  templateUrl: './icon-picker.component.html',
  styleUrl: './icon-picker.component.scss',
  host: { class: 'grid min-w-0 gap-1.5' },
})
export class IconPickerComponent {
  readonly label = input('Icon');
  readonly value = input('list');
  readonly icons = input<readonly string[]>(PAGE_ICONS);
  readonly valueChange = output<string>();
  readonly name = `ui-icon-picker-${++nextId}`;

  /** Icon names read better with spaces: "check-square" becomes "check square". */
  title(icon: string): string {
    return icon.replace(/-/g, ' ');
  }
}
