import { DOCUMENT } from '@angular/common';
import { Injectable, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { pad, todayIso } from '../core/domain/dates';
import { FOCUS_LIST, FocusPhase, TechniqueId, kaizenFocusMinutes, phaseMinutes, technique } from '../core/domain/productivity';
import { PlannerStore } from '../core/storage/planner-store.service';

const STORAGE_KEY = 'planner.focus-timer.v1';
const MINUTE = 60_000;

export interface TimerState {
  technique: TechniqueId;
  phase: FocusPhase;
  status: 'idle' | 'running' | 'paused';
  /** When the running phase ends (ms since 1970). */
  endsAt: number;
  /** Time left while paused or idle. */
  remainingMs: number;
  durationMs: number;
  /** Focus rounds finished in this cycle (for the Pomodoro long break). */
  round: number;
  intention: string;
  taskId: string;
  startDate: string;
  startTime: string;
  customFocus: number;
  customBreak: number;
  sound: boolean;
  alerts: boolean;
  autoBreaks: boolean;
}

export interface SavedSession { id: string; minutes: number; completed: boolean; taskId: string; task: string; }

const DEFAULTS: TimerState = {
  technique: 'pomodoro', phase: 'focus', status: 'idle', endsAt: 0, remainingMs: 25 * MINUTE, durationMs: 25 * MINUTE, round: 0,
  intention: '', taskId: '', startDate: '', startTime: '', customFocus: 30, customBreak: 5, sound: true, alerts: false, autoBreaks: true,
};

function readSaved(): TimerState {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<TimerState>) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * One focus timer for the whole app, so it keeps running when you open another tab.
 * The end time is saved, so a reload (or a sleeping laptop) does not lose time.
 * Each focus phase is saved as a row in the Focus sessions list.
 */
@Injectable({ providedIn: 'root' })
export class FocusTimerService implements OnDestroy {
  private readonly store = inject(PlannerStore);
  private readonly doc = inject(DOCUMENT);
  readonly state = signal<TimerState>(this.store.session() === 'legacy' ? readSaved() : { ...DEFAULTS });
  readonly now = signal(Date.now());
  /** The session just saved, so the timer can ask how well it went. */
  readonly lastSession = signal<SavedSession | null>(null);
  /** Read aloud by screen readers when a phase ends. */
  readonly message = signal('');

  readonly remainingMs = computed(() => {
    const s = this.state();
    return s.status === 'running' ? Math.max(0, s.endsAt - this.now()) : s.remainingMs;
  });
  readonly progress = computed(() => {
    const s = this.state();
    return s.durationMs > 0 ? Math.min(1, Math.max(0, 1 - this.remainingMs() / s.durationMs)) : 0;
  });
  readonly display = computed(() => clock(this.remainingMs()));
  readonly kaizenMinutes = computed(() => kaizenFocusMinutes(this.store.data()));

  private ticker?: ReturnType<typeof setInterval>;
  private audio?: AudioContext;
  private readonly baseTitle: string;

  constructor() {
    this.baseTitle = this.doc.title;
    let session = this.store.session();
    effect(() => {
      const next = this.store.session();
      if (next === session) return;
      session = next;
      this.reset();
      this.state.set({ ...DEFAULTS });
    });
    effect(() => {
      const s = this.state();
      if (this.store.session() !== 'legacy') return;
      try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode: the timer still works */ }
    });
    effect(() => {
      const s = this.state();
      const label = s.phase === 'focus' ? 'Focus' : 'Break';
      this.doc.title = s.status === 'running' ? `${this.display()} · ${label}` : this.baseTitle;
    });
    this.doc.addEventListener?.('visibilitychange', this.onVisible);
    if (this.state().status === 'running') this.startTicking();
  }

  ngOnDestroy(): void {
    this.stopTicking();
    this.doc.removeEventListener?.('visibilitychange', this.onVisible);
  }
  private readonly onVisible = () => this.tick();

  /** Minutes for a phase with the current settings. */
  minutesFor(phase: FocusPhase, s: TimerState = this.state()): number {
    return phaseMinutes(s.technique, phase, { focus: s.customFocus, rest: s.customBreak }, this.kaizenMinutes());
  }

  setTechnique(id: TechniqueId): void {
    if (this.state().status !== 'idle') return;
    this.state.update((s) => ({ ...s, technique: technique(id).id, round: 0 }));
    this.toPhase('focus', 0, false);
  }
  setCustom(focus: number, rest: number): void {
    if (this.state().status !== 'idle') return;
    const clamp = (n: number, max: number) => Math.min(max, Math.max(1, Math.round(n) || 1));
    this.state.update((s) => ({ ...s, customFocus: clamp(focus, 180), customBreak: clamp(rest, 60) }));
    this.toPhase(this.state().phase, this.state().round, false);
  }
  setIntention(text: string, taskId = ''): void {
    this.state.update((s) => ({ ...s, intention: text, taskId }));
  }
  toggleSound(): void {
    this.state.update((s) => ({ ...s, sound: !s.sound }));
  }
  toggleAutoBreaks(): void {
    this.state.update((s) => ({ ...s, autoBreaks: !s.autoBreaks }));
  }
  async toggleAlerts(): Promise<void> {
    if (this.state().alerts) {
      this.state.update((s) => ({ ...s, alerts: false }));
      return;
    }
    const N = (globalThis as { Notification?: typeof Notification }).Notification;
    if (!N) {
      this.message.set('This browser cannot show alerts. The sound will still play.');
      return;
    }
    const permission = N.permission === 'default' ? await N.requestPermission() : N.permission;
    this.state.update((s) => ({ ...s, alerts: permission === 'granted' }));
    if (permission !== 'granted') this.message.set('Alerts are blocked for this site. Allow them in your browser settings.');
  }

  start(): void {
    const s = this.state();
    if (s.status === 'running') return;
    this.unlockAudio();
    const now = Date.now();
    this.now.set(now);
    if (s.status === 'paused') {
      this.state.set({ ...s, status: 'running', endsAt: now + s.remainingMs });
    } else {
      const duration = this.minutesFor(s.phase) * MINUTE;
      const startedFocus = s.phase === 'focus';
      const date = new Date(now);
      this.state.set({
        ...s, status: 'running', durationMs: duration, remainingMs: duration, endsAt: now + duration,
        startDate: startedFocus ? todayIso() : s.startDate, startTime: startedFocus ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : s.startTime,
      });
      if (startedFocus) this.lastSession.set(null);
    }
    this.startTicking();
  }

  pause(): void {
    const s = this.state();
    if (s.status !== 'running') return;
    this.state.set({ ...s, status: 'paused', remainingMs: Math.max(0, s.endsAt - Date.now()) });
    this.stopTicking();
  }

  /** Ends the current phase now. A focus phase of a minute or more is saved as "Stopped early". */
  stop(): void {
    const s = this.state();
    if (s.status === 'idle') return;
    const elapsed = s.durationMs - this.currentRemaining();
    if (s.phase === 'focus' && elapsed >= MINUTE) {
      const saved = this.save(s, elapsed, false);
      this.message.set(saved ? `Saved ${saved.minutes} min of focus.` : 'Could not save this session. Is the Focus sessions list still there?');
    }
    this.toPhase('focus', s.round, false);
  }

  /** Throws away the running phase and starts the cycle again. Nothing is saved. */
  reset(): void {
    this.toPhase('focus', 0, false);
  }

  rate(rating: number): void {
    const last = this.lastSession();
    if (!last) return;
    this.store.updateRecord(last.id, { rating: Math.min(5, Math.max(1, Math.round(rating))) });
  }

  /** Called every second while running, and when the tab becomes visible again. */
  tick(): void {
    const now = Date.now();
    this.now.set(now);
    const s = this.state();
    if (s.status === 'running' && now >= s.endsAt) this.complete();
  }

  private complete(): void {
    const s = this.state();
    if (s.phase === 'focus') {
      const saved = this.save(s, s.durationMs, true);
      const round = s.round + 1;
      const t = technique(s.technique);
      const next: FocusPhase = t.longEvery && round % t.longEvery === 0 ? 'long' : 'break';
      const rest = this.minutesFor(next);
      this.notify('Focus session done', `${saved ? `Saved ${saved.minutes} min. ` : ''}Take a ${rest} minute ${next === 'long' ? 'long ' : ''}break.`);
      this.toPhase(next, round, s.autoBreaks);
    } else {
      this.notify('Break is over', 'Ready for the next focus session?');
      this.toPhase('focus', s.round, false);
    }
  }

  private toPhase(phase: FocusPhase, round: number, run: boolean): void {
    const s = this.state();
    const duration = this.minutesFor(phase, s) * MINUTE;
    const now = Date.now();
    this.now.set(now);
    this.state.set({ ...s, phase, round, status: run ? 'running' : 'idle', durationMs: duration, remainingMs: duration, endsAt: now + duration });
    if (run) this.startTicking();
    else this.stopTicking();
  }

  private currentRemaining(): number {
    const s = this.state();
    return s.status === 'running' ? Math.max(0, s.endsAt - Date.now()) : s.remainingMs;
  }

  private save(s: TimerState, ms: number, completed: boolean): SavedSession | null {
    if (!this.store.collection(FOCUS_LIST)) return null;
    const minutes = Math.max(1, Math.round(ms / MINUTE));
    const task = s.intention.trim();
    const id = this.store.addRecord(FOCUS_LIST, {
      date: s.startDate || todayIso(), time: s.startTime, task, minutes,
      technique: technique(s.technique).label, result: completed ? 'Completed' : 'Stopped early', rating: 0,
    });
    if (!id) return null;
    const saved = { id, minutes, completed, taskId: s.taskId, task };
    this.lastSession.set(saved);
    return saved;
  }

  private notify(title: string, body: string): void {
    this.message.set(`${title}. ${body}`);
    if (this.state().sound) this.chime();
    globalThis.navigator?.vibrate?.([180, 80, 180]);
    const N = (globalThis as { Notification?: typeof Notification }).Notification;
    if (this.state().alerts && N?.permission === 'granted') {
      try { new N(title, { body, tag: 'planner-focus' }); } catch { /* some phones only allow alerts from a service worker */ }
    }
  }

  private unlockAudio(): void {
    if (!this.state().sound) return;
    const Ctx = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctx) return;
    try {
      this.audio ??= new Ctx();
      void this.audio.resume?.();
    } catch { /* no sound on this device */ }
  }

  /** Three soft rising notes. */
  private chime(): void {
    const ctx = this.audio;
    if (!ctx) return;
    [523, 659, 784].forEach((frequency, i) => {
      const at = ctx.currentTime + i * 0.22;
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      tone.connect(gain).connect(ctx.destination);
      tone.start(at);
      tone.stop(at + 0.55);
    });
  }

  private startTicking(): void {
    if (this.ticker) return;
    this.ticker = setInterval(() => this.tick(), 1000);
    this.tick();
  }
  private stopTicking(): void {
    clearInterval(this.ticker);
    this.ticker = undefined;
  }
}
