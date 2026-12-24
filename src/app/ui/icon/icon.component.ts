import { Component, computed, effect, input } from '@angular/core';
import { ICON_PATHS } from './icon-paths';
import { iconLibrary, loadIconLibrary } from './icon-library-loader';

/**
 * Line icons drawn with currentColor, so they follow the text colour and theme.
 * Built-in icons draw at once; any other name comes from the big icon set, loaded on first use.
 */
@Component({
  selector: 'ui-icon',
  templateUrl: './icon.component.html',
  styleUrl: './icon.component.scss',
  host: { class: 'inline-flex flex-none leading-[0]', 'aria-hidden': 'true' },
})
export class IconComponent {
  readonly name = input.required<string>();
  readonly size = input(18);
  readonly paths = computed(() => ICON_PATHS[this.name()] ?? iconLibrary()?.[this.name()] ?? ICON_PATHS['list']);

  constructor() {
    effect(() => {
      if (!ICON_PATHS[this.name()] && !iconLibrary()) void loadIconLibrary();
    });
  }
}
