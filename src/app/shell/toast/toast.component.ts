import { Component, inject } from '@angular/core';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { ButtonComponent } from '../../ui/button/button.component';

/** A short message at the bottom, with Undo for anything you delete. */
@Component({
  selector: 'app-toast',
  imports: [ButtonComponent],
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
  host: { class: 'pointer-events-none fixed bottom-6 left-1/2 z-60 -translate-x-1/2 max-nav:bottom-[92px]' },
})
export class ToastComponent {
  readonly store = inject(PlannerStore);

  undo(): void {
    this.store.undo();
  }
}
