import { Component, inject, output } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { SyncStatusComponent } from '../sync-status/sync-status.component';

/** Your pages, quick add and settings. A sidebar on wide screens, a bottom bar on phones. */
@Component({
  selector: 'app-side-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive, SyncStatusComponent],
  templateUrl: './side-nav.component.html',
  styleUrl: './side-nav.component.scss',
  host: { class: 'block' },
})
export class SideNavComponent {
  readonly store = inject(PlannerStore);
  private readonly router = inject(Router);
  readonly quickAdd = output<void>();
  readonly isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

  newPage(): void {
    const id = this.store.addPage('New page');
    void this.router.navigate(['/p', id]);
  }
}
