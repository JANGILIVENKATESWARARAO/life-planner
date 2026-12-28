import { Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { GoogleCalendarService } from '../google/google-calendar.service';
// Type-only imports: the Microsoft sign-in library is loaded only when it is needed, to keep the first load small.
import type { MicrosoftCalendarService } from '../microsoft/microsoft-calendar.service';
import type { SavedMicrosoftConnection } from '../microsoft/microsoft-calendar';
import { PlannerStore } from '../storage/planner-store.service';
import { CONFIG_URL, Fetcher, apiProblem, callApi } from './planner-api';

/** What is kept on the server for the owner. Client IDs are public, so this holds no secrets. */
export interface PlannerConnections {
  googleClientId: string;
  microsoft: SavedMicrosoftConnection[];
}

const SAVE_DELAY = 800;

/**
 * Keeps your Google and Microsoft client IDs on your planner account, so you enter them once
 * and they load after every sign-in, on any device. Sign-in tokens stay in the browser tab.
 */
@Injectable({ providedIn: 'root' })
export class PlannerConfigService {
  private readonly google = inject(GoogleCalendarService);
  private readonly injector = inject(Injector);
  private readonly microsoft = signal<MicrosoftCalendarService | null>(null);
  private readonly store = inject(PlannerStore);

  /** idle: not signed in · loading · ready: loaded and saving changes · error: could not load */
  readonly state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly message = signal('');
  readonly saving = signal(false);
  readonly current = computed<PlannerConnections>(() => ({ googleClientId: this.google.settings().clientId, microsoft: this.microsoft()?.savedRows() ?? [] }));

  /** Swappable in tests. */
  fetcher: Fetcher = (url, init) => fetch(url, init);

  private lastSaved = '';
  private timer?: ReturnType<typeof setTimeout>;
  private loadId = 0;

  constructor() {
    effect(() => {
      const value = this.current();
      const active = this.state() === 'ready' && this.store.session() === 'owner';
      untracked(() => {
        if (active) this.queue(value);
      });
    });
  }

  /** Loads the saved settings after sign-in. The first time, this browser's settings are saved instead. */
  async load(): Promise<void> {
    const id = ++this.loadId;
    this.state.set('loading');
    this.message.set('');
    const microsoft = await this.microsoftService();
    await Promise.all([this.google.ready, microsoft.ready]);
    const answer = await callApi<{ config: PlannerConnections | null }>(this.fetcher, CONFIG_URL);
    if (id !== this.loadId || this.store.session() !== 'owner') return;
    if (!answer.ok) {
      this.state.set('error');
      this.message.set(apiProblem(answer, 'Could not load your saved connections.'));
      return;
    }
    const saved = answer.body.config;
    if (saved) {
      if (typeof saved.googleClientId === 'string') this.google.setClientId(saved.googleClientId);
      if (Array.isArray(saved.microsoft)) await microsoft.applySaved(saved.microsoft);
      if (id !== this.loadId) return;
      this.lastSaved = JSON.stringify({ googleClientId: saved.googleClientId ?? '', microsoft: saved.microsoft ?? [] });
    } else {
      this.lastSaved = '';
    }
    this.state.set('ready');
  }

  /** Try loading again after a problem. */
  retry(): void {
    if (this.store.session() === 'owner') void this.load();
  }

  /** Forget everything about the session (after sign-out). The settings in this browser stay. */
  reset(): void {
    this.loadId++;
    clearTimeout(this.timer);
    this.lastSaved = '';
    this.saving.set(false);
    this.message.set('');
    this.state.set('idle');
  }

  private async microsoftService(): Promise<MicrosoftCalendarService> {
    const loaded = this.microsoft();
    if (loaded) return loaded;
    const { MicrosoftCalendarService: Service } = await import('../microsoft/microsoft-calendar.service');
    const service = this.injector.get(Service);
    this.microsoft.set(service);
    return service;
  }

  private queue(value: PlannerConnections): void {
    const text = JSON.stringify(value);
    clearTimeout(this.timer);
    if (text === this.lastSaved) return;
    this.timer = setTimeout(() => void this.push(text), SAVE_DELAY);
  }

  private async push(text: string): Promise<void> {
    if (this.state() !== 'ready' || this.store.session() !== 'owner') return;
    this.saving.set(true);
    const answer = await callApi(this.fetcher, CONFIG_URL, { method: 'PUT', body: text });
    this.saving.set(false);
    if (answer.ok) {
      this.lastSaved = text;
      this.message.set('');
    } else {
      this.message.set(apiProblem(answer, 'Could not save your connections to your account. They are kept in this browser.'));
    }
  }
}
