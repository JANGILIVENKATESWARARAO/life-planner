import { Component, inject, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { LayoutService } from '../layout.service';
import { SyncStatusComponent } from '../sync-status/sync-status.component';

/**
 * Your pages, quick add and settings. A sidebar on wide screens (it can collapse to icons),
 * a bottom bar on phones. "New page" asks the app to open the page dialog.
 */
@Component({
  selector: 'app-side-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, SyncStatusComponent],
  templateUrl: './side-nav.component.html',
  styleUrl: './side-nav.component.scss',
  host: { class: 'group/nav block min-w-0', '[attr.data-collapsed]': 'layout.navCollapsed() || null' },
})
export class SideNavComponent {
  readonly store = inject(PlannerStore);
  readonly layout = inject(LayoutService);
  readonly quickAdd = output<void>();
  readonly newPage = output<void>();
  /** The planner works for every year; the name shows the current one. */
  readonly year = new Date().getFullYear();
  readonly isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
}
