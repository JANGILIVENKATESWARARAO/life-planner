import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { CellValue, PlannerRecord } from '../domain/model';
import { REMINDERS_ID, dueReminders, isPending, parseTarget, reminderAt, snoozeTo, targetKey, upcomingReminders, validSnoozeMinutes } from '../domain/reminders';
import { recordTitle } from '../domain/record-text';
import { PlannerStore } from '../storage/planner-store.service';

const CHECK_EVERY = 15_000;
type Permission = 'granted' | 'denied' | 'default' | 'unsupported';

/**
 * Rings reminders while the planner is open in a browser tab (it can be in the background):
 * an OS notification plus an alarm sound that repeats until you press Done or Snooze.
 */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private readonly store = inject(PlannerStore);
  /** Reminders ringing now, oldest first. */
  readonly ringing = signal<PlannerRecord[]>([]);
  readonly permission = signal<Permission>(currentPermission());
  readonly upcoming = computed(() => upcomingReminders(this.store.records(REMINDERS_ID), new Date(this.tick())));
  /** Swappable in tests. */
  now: () => Date = () => new Date();

  private readonly tick = signal(Date.now());
  private readonly rung = new Set<string>();
  private readonly shown = new Map<string, Notification>();
  private readonly channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('life-planner-reminders');
  private timer?: ReturnType<typeof setInterval>;
  private audio?: AudioContext;
  private beeper?: ReturnType<typeof setInterval>;

  constructor() {
    // Another tab already rang or handled it: stay quiet here.
    if (this.channel) this.channel.onmessage = (event: MessageEvent<{ id?: string }>) => {
      const id = event.data?.id;
      if (!id) return;
      this.rung.add(id);
      this.stopRinging(id);
    };
    effect(() => {
      const on = !!this.store.data();
      untracked(() => (on ? this.start() : this.stop()));
    });
  }

  /** Looks for reminders that are due now. Runs every 15 seconds and when you come back to the tab. */
  check(): void {
    this.tick.set(this.now().getTime());
    if (!this.store.data()) return;
    const due = dueReminders(this.store.records(REMINDERS_ID), this.now()).filter((r) => !this.rung.has(this.ringKey(r)));
    if (!due.length) return;
    for (const record of due) {
      this.rung.add(this.ringKey(record));
      this.channel?.postMessage({ id: this.ringKey(record) });
      this.notify(record);
    }
    this.ringing.update((list) => [...list, ...due.filter((r) => !list.some((x) => x.id === r.id))]);
    this.startSound();
  }

  /** Adds a reminder for any item, or a reminder of its own when there is no item. */
  add(title: string, date: string, time: string, target?: { collectionId: string; recordId: string }): string {
    void this.askPermission();
    this.unlockSound();
    return this.store.addRecord(REMINDERS_ID, {
      title: title.trim() || 'Reminder', date, time, target: target ? targetKey(target.collectionId, target.recordId) : '', done: false,
    });
  }

  /** Pending reminders for one item. */
  forItem(collectionId: string, recordId: string): PlannerRecord[] {
    const key = targetKey(collectionId, recordId);
    return this.store.records(REMINDERS_ID).filter((r) => isPending(r) && r.values['target'] === key)
      .sort((a, b) => (reminderAt(a)?.getTime() ?? 0) - (reminderAt(b)?.getTime() ?? 0));
  }

  done(id: string): void {
    this.store.updateRecord(id, { done: true });
    this.handled(id);
  }

  /** Rings again after the chosen number of minutes. */
  snooze(id: string, minutes: number): boolean {
    const valid = validSnoozeMinutes(minutes);
    if (valid === null) return false;
    const next: Record<string, CellValue> = snoozeTo(this.now(), valid);
    this.store.updateRecord(id, next);
    this.handled(id);
    return true;
  }

  remove(id: string): void {
    this.store.removeRecord(id, true);
    this.handled(id);
  }

  title(record: PlannerRecord): string {
    return recordTitle(record, this.store.collection(REMINDERS_ID));
  }

  /** The item a reminder is for, when it still exists. */
  target(record: PlannerRecord): { collectionId: string; recordId: string; name: string } | null {
    const target = parseTarget(record.values['target']);
    if (!target) return null;
    const collection = this.store.collection(target.collectionId);
    const item = this.store.records(target.collectionId).find((r) => r.id === target.recordId);
    return collection && item ? { ...target, name: collection.name } : null;
  }

  async askPermission(): Promise<Permission> {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch { /* Some browsers only allow this from a click. */ }
    }
    this.permission.set(currentPermission());
    return this.permission();
  }

  /** Plays the alarm and shows a notification right now, to check sound and permission. */
  test(): void {
    this.unlockSound();
    void this.askPermission().then(() => {
      if (this.permission() === 'granted') this.show('Test reminder', 'This is how a reminder looks and sounds.', 'life-planner-test');
      this.beepOnce();
    });
  }

  private handled(id: string): void {
    this.channel?.postMessage({ id: `handled:${id}` });
    this.stopRinging(id);
  }

  private stopRinging(key: string): void {
    const id = key.startsWith('handled:') ? key.slice(8) : key.split('@')[0];
    this.shown.get(id)?.close();
    this.shown.delete(id);
    this.ringing.update((list) => list.filter((r) => r.id !== id));
    if (!this.ringing().length) this.stopSound();
  }

  /** A reminder snoozed to a new time is a new ring. */
  private ringKey(record: PlannerRecord): string {
    return `${record.id}@${record.values['date']} ${record.values['time']}`;
  }

  private notify(record: PlannerRecord): void {
    if (currentPermission() !== 'granted') return;
    const target = this.target(record);
    this.show(this.title(record), target ? `${target.name} reminder. Open the planner to snooze or mark it done.` : 'Open the planner to snooze or mark it done.', record.id);
  }

  private show(title: string, body: string, tag: string): void {
    try {
      const note = new Notification(title, { body, tag, requireInteraction: true, silent: false, icon: '/favicon.svg' });
      note.onclick = () => { window.focus(); note.close(); };
      this.shown.set(tag, note);
    } catch {
      // Some mobile browsers only show notifications from an installed app.
    }
  }

  private start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.check(), CHECK_EVERY);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible);
    if (typeof window !== 'undefined') window.addEventListener('pointerdown', this.unlockSound, { once: true });
    this.check();
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisible);
    this.ringing.set([]);
    this.stopSound();
  }

  private readonly onVisible = () => { if (document.visibilityState === 'visible') this.check(); };

  /** Browsers only allow sound after you have clicked the page once. */
  private readonly unlockSound = () => {
    const Ctx = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!Ctx) return;
    try {
      this.audio ??= new Ctx();
      void this.audio.resume().catch(() => undefined);
    } catch { /* No sound on this device. */ }
  };

  private startSound(): void {
    if (this.beeper) return;
    this.beepOnce();
    this.beeper = setInterval(() => this.beepOnce(), 1600);
  }

  private stopSound(): void {
    clearInterval(this.beeper);
    this.beeper = undefined;
  }

  /** Two short rising tones, like a phone alarm. */
  private beepOnce(): void {
    const ctx = this.audio;
    if (!ctx || ctx.state !== 'running') return;
    const start = ctx.currentTime;
    [0, 0.28].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i ? 1046 : 880;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + offset);
      osc.stop(start + offset + 0.26);
    });
  }
}

function currentPermission(): Permission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}
