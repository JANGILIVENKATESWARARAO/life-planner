import { Component, computed, input, output, signal } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { PAGE_ICONS } from '../icon/icon-paths';
import { iconLibrary, loadIconLibrary } from '../icon/icon-library-loader';
import { InputComponent } from '../input/input.component';

let nextId = 0;
const MAX_SHOWN = 120;

/** Words people type that are not in icon names. */
const ALSO_KNOWN_AS: Record<string, string> = {
  money: 'wallet coins banknote piggy-bank receipt credit-card', health: 'heart-pulse pill activity stethoscope',
  gym: 'dumbbell bike activity', food: 'utensils apple pizza coffee salad', travel: 'plane luggage map car train',
  study: 'graduation-cap book school pencil', work: 'briefcase laptop building', family: 'users baby house heart',
  pet: 'dog cat paw-print', mood: 'smile laugh meh frown', water: 'droplet glass-water', sleep: 'moon bed',
  shopping: 'shopping-cart shopping-bag store', music: 'music headphones guitar', home: 'house sofa lamp',
};

/**
 * Pick one icon. Shows the suggested icons first; search covers 1,700 icons.
 * It is a real radio group, so arrow keys move between icons.
 */
@Component({
  selector: 'ui-icon-picker',
  imports: [IconComponent, InputComponent],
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
  readonly query = signal('');
  readonly loading = computed(() => !!this.query().trim() && !iconLibrary());

  readonly matches = computed(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const all = Object.keys(iconLibrary() ?? {});
    const extra = words.flatMap((w) => (ALSO_KNOWN_AS[w] ?? '').split(' ').filter(Boolean));
    const hit = (icon: string) => words.every((w) => icon.includes(w)) || extra.some((e) => icon === e || icon.startsWith(e + '-'));
    // Names that start with the word come first: "car" before "scarf".
    return [...new Set([...PAGE_ICONS.filter(hit), ...all.filter(hit)])]
      .sort((a, b) => Number(!a.startsWith(words[0])) - Number(!b.startsWith(words[0])) || a.length - b.length);
  });
  readonly shown = computed(() => {
    const list = this.query().trim() ? this.matches().slice(0, MAX_SHOWN) : [...this.icons()];
    // The current icon always stays visible, so the choice is never lost.
    return list.includes(this.value()) || this.query().trim() ? list : [this.value(), ...list];
  });

  search(text: string): void {
    this.query.set(text);
    if (text.trim()) void loadIconLibrary();
  }
  /** Icon names read better with spaces: "check-square" becomes "check square". */
  title(icon: string): string {
    return icon.replace(/-/g, ' ');
  }
}
