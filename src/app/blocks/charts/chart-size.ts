import { DestroyRef, ElementRef, Signal, afterNextRender, inject, signal } from '@angular/core';

/** Width of the host element in pixels, kept up to date with a ResizeObserver. Call from a field initializer. */
export function trackWidth(initial = 520): Signal<number> {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const destroyRef = inject(DestroyRef);
  const width = signal(initial);
  afterNextRender(() => {
    const read = () => width.set(Math.max(180, Math.round(host.nativeElement.getBoundingClientRect().width) || initial));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => read());
    observer.observe(host.nativeElement);
    destroyRef.onDestroy(() => observer.disconnect());
  });
  return width;
}

/** Shortens a label to fit, with an ellipsis. */
export function fitLabel(label: string, maxChars: number): string {
  return label.length > maxChars ? `${label.slice(0, Math.max(1, maxChars - 1))}…` : label;
}

let counter = 0;
/** A unique id for aria links inside one chart. */
export function chartId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}
