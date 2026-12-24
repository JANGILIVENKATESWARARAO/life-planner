import { Injectable, signal } from '@angular/core';

const KEY = 'life-planner-nav-collapsed';

function readSaved(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Whether the side menu is collapsed to icons. Remembered in this browser. Wide screens only. */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  readonly navCollapsed = signal(readSaved());

  toggleNav(): void {
    this.setNavCollapsed(!this.navCollapsed());
  }

  setNavCollapsed(collapsed: boolean): void {
    this.navCollapsed.set(collapsed);
    try {
      localStorage.setItem(KEY, collapsed ? '1' : '0');
    } catch {
      /* Private mode: it still works until the page reloads. */
    }
  }
}
