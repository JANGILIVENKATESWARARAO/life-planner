import { signal } from '@angular/core';

/** The big icon set lives in its own file, downloaded the first time it is needed. */
export const iconLibrary = signal<Record<string, string[]> | null>(null);
let loading: Promise<Record<string, string[]>> | null = null;

export function loadIconLibrary(): Promise<Record<string, string[]>> {
  loading ??= import('./icon-library').then((m) => {
    iconLibrary.set(m.ICON_LIBRARY);
    return m.ICON_LIBRARY;
  });
  return loading;
}
