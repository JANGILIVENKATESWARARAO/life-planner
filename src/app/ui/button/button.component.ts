import { Component, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm' | 'icon';

/** The one button style. Use on <button> or <a>: <button ui-button variant="primary">. */
@Component({
  selector: 'button[ui-button], a[ui-button]',
  templateUrl: './button.component.html',
  styleUrl: './button.component.scss',
  host: { class: 'inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-line bg-surface px-4 text-base font-medium leading-none text-ink no-underline transition-[background-color,border-color,color,scale] duration-150 hover:bg-surface-muted active:scale-97 [&[disabled]]:pointer-events-none [&[disabled]]:opacity-45 data-[variant=primary]:border-transparent data-[variant=primary]:bg-primary data-[variant=primary]:text-on-primary data-[variant=primary]:hover:bg-primary-hover data-[variant=ghost]:border-transparent data-[variant=ghost]:bg-transparent data-[variant=ghost]:text-ink-muted data-[variant=ghost]:hover:bg-surface-muted data-[variant=ghost]:hover:text-ink data-[variant=danger]:border-danger/40 data-[variant=danger]:bg-transparent data-[variant=danger]:text-danger data-[variant=danger]:hover:bg-danger-soft data-[size=sm]:min-h-8 data-[size=sm]:px-3 data-[size=sm]:text-sm data-[size=icon]:size-9 data-[size=icon]:min-h-9 data-[size=icon]:p-0 max-nav:max-w-full max-nav:whitespace-normal max-nav:text-center max-nav:leading-tight max-nav:py-2 max-nav:min-h-11 max-nav:data-[size=sm]:min-h-11 max-nav:data-[size=icon]:size-11 max-nav:data-[size=icon]:min-h-11 max-nav:data-[size=icon]:p-0', '[attr.data-variant]': 'variant()', '[attr.data-size]': 'size()' },
})
export class ButtonComponent {
  readonly variant = input<ButtonVariant>('secondary');
  readonly size = input<ButtonSize>('md');
}
