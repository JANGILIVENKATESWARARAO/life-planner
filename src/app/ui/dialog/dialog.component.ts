import { Component, ElementRef, inject, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';

/** A centred dialog over a dimmed page. Click outside or press Escape to close. */
@Component({
  selector: 'ui-dialog',
  imports: [ButtonComponent, IconComponent],
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.scss',
  host: { class: 'fixed inset-0 z-50', '(document:keydown.escape)': 'onEscape()' },
})
export class DialogComponent {
  private readonly element = inject(ElementRef<HTMLElement>);
  readonly heading = input('');
  readonly width = input(520);
  readonly closed = output<void>();

  onEscape(): void {
    const dialogs = document.querySelectorAll('ui-dialog [role="dialog"]');
    if (dialogs.length && this.element.nativeElement.contains(dialogs[dialogs.length - 1])) this.closed.emit();
  }

  onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closed.emit();
  }
}
