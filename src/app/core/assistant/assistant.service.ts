import { Injectable, computed, inject, signal } from '@angular/core';
import { todayIso } from '../domain/dates';
import { createId } from '../domain/model';
import { idbGet, idbSet } from '../storage/idb';
import { PlannerStore } from '../storage/planner-store.service';
import {
  AssistantSettings, ChatMessage, DEFAULT_ASSISTANT_SETTINGS, ProviderId, SseParser, buildChatRequest, buildModelsRequest,
  deltaText, errorText, isReady, modelFor, parseModels, plannerContext, providerDef, readSettings, streamError, systemPrompt,
} from './assistant';
import { ActionResult, actionInstructions, parseActions, plannerSchema, resolveAction, visibleWhileStreaming } from './assistant-actions';
import { DailyQuota, groqDailyQuota, isOpenRouterFreeModel, openRouterDailyQuota } from './assistant-quota';

const SETTINGS_KEY = 'assistant-settings';
const CHAT_KEY = 'assistant-chat';
const CHAT_LIMIT = 100;

class AssistantError extends Error {}

/**
 * Sends your questions to the AI provider you picked, straight from this browser.
 * When the answer asks for a change (a note, a task, marking something done), the planner checks it
 * and saves it, then shows what it did with an Undo button.
 * Keys, settings and the chat stay in this browser (IndexedDB). They are never written to Excel.
 */
@Injectable({ providedIn: 'root' })
export class AssistantService {
  private readonly store = inject(PlannerStore);
  readonly settings = signal<AssistantSettings>(DEFAULT_ASSISTANT_SETTINGS);
  readonly messages = signal<ChatMessage[]>([]);
  readonly busy = signal(false);
  readonly loaded = signal(false);
  readonly provider = computed(() => providerDef(this.settings().provider));
  readonly model = computed(() => modelFor(this.settings()));
  readonly ready = computed(() => isReady(this.settings()));
  /** Last provider-reported snapshot; never an estimate from local message counts. */
  readonly dailyQuota = signal<DailyQuota | null>(null);
  readonly quotaUnavailable = signal(false);
  readonly quotaBusy = signal(false);
  readonly canCheckOpenRouterQuota = computed(() => this.ready() && this.settings().provider === 'openrouter' && isOpenRouterFreeModel(this.model()));
  private quotaGeneration = 0;

  /** Swappable in tests. */
  fetcher: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init);
  private controller?: AbortController;
  private readonly loading: Promise<void>;

  constructor() {
    this.loading = this.load();
  }

  whenLoaded(): Promise<void> {
    return this.loading;
  }

  private async load(): Promise<void> {
    try {
      const [settings, chat] = await Promise.all([idbGet<unknown>(SETTINGS_KEY), idbGet<ChatMessage[]>(CHAT_KEY)]);
      this.settings.set(readSettings(settings));
      if (Array.isArray(chat)) this.messages.set(chat.filter((m) => m && typeof m.text === 'string'));
    } catch (error) {
      console.error('Could not read the assistant settings', error);
    } finally {
      this.loaded.set(true);
    }
  }

  updateSettings(patch: Partial<AssistantSettings>): void {
    const before = this.settings();
    const next = { ...before, ...patch };
    this.settings.set(next);
    if (!this.sameQuotaContext(before, next)) this.clearQuota();
    void idbSet(SETTINGS_KEY, next).catch((e) => console.error('Could not save the assistant settings', e));
  }

  private sameQuotaContext(a: AssistantSettings, b: AssistantSettings): boolean {
    return a.provider === b.provider && modelFor(a) === modelFor(b) && a.keys[a.provider] === b.keys[b.provider];
  }

  private clearQuota(): void {
    this.quotaGeneration++;
    this.dailyQuota.set(null);
    this.quotaUnavailable.set(false);
    this.quotaBusy.set(false);
  }

  /** Refresh the free-model allowance without spending a chat request. */
  async refreshDailyQuota(): Promise<void> {
    const settings = this.settings();
    if (!this.canCheckOpenRouterQuota() || this.quotaBusy()) return;
    const key = settings.keys.openrouter;
    if (!key) return;
    const generation = ++this.quotaGeneration;
    this.quotaBusy.set(true);
    this.quotaUnavailable.set(false);
    try {
      const response = await this.fetcher('https://openrouter.ai/api/v1/key', {
        method: 'GET', headers: { Authorization: `Bearer ${key}` },
      });
      const quota = response.ok ? openRouterDailyQuota(await response.json()) : null;
      if (generation !== this.quotaGeneration || !this.sameQuotaContext(settings, this.settings())) return;
      this.dailyQuota.set(quota);
      this.quotaUnavailable.set(!quota);
    } catch {
      if (generation === this.quotaGeneration && this.sameQuotaContext(settings, this.settings())) {
        this.dailyQuota.set(null);
        this.quotaUnavailable.set(true);
      }
    } finally {
      if (generation === this.quotaGeneration) this.quotaBusy.set(false);
    }
  }
  setProvider(provider: ProviderId): void {
    this.updateSettings({ provider });
  }
  setKey(key: string): void {
    const s = this.settings();
    this.updateSettings({ keys: { ...s.keys, [s.provider]: key.trim() } });
  }
  setModel(model: string): void {
    const s = this.settings();
    this.updateSettings({ models: { ...s.models, [s.provider]: model.trim() } });
  }

  async send(text: string): Promise<void> {
    const question = text.trim();
    if (!question || this.busy()) return;
    const user = this.message('user', question);
    const history = [...this.messages(), user];
    this.messages.set([...history, this.message('assistant', '')]);
    await this.answer(history);
  }

  /** Asks the last question again, after an error. */
  async retry(): Promise<void> {
    if (this.busy()) return;
    const list = this.messages();
    const lastUser = list.map((m) => m.role).lastIndexOf('user');
    if (lastUser < 0) return;
    const history = list.slice(0, lastUser + 1);
    this.messages.set([...history, this.message('assistant', '')]);
    await this.answer(history);
  }

  stop(): void {
    this.controller?.abort();
  }

  clear(): void {
    this.stop();
    this.messages.set([]);
    void idbSet(CHAT_KEY, []);
  }

  /** Model names the provider offers to your key. */
  async loadModels(): Promise<string[]> {
    const settings = this.settings();
    const def = providerDef(settings.provider);
    const { url, init } = buildModelsRequest(settings);
    let response: Response;
    try {
      response = await this.fetcher(url, init);
    } catch {
      throw new Error(errorText(0, '', def));
    }
    if (!response.ok) throw new Error(errorText(response.status, await response.text().catch(() => ''), def));
    return parseModels(def.kind, await response.json());
  }

  private async answer(history: ChatMessage[]): Promise<void> {
    const reply = this.messages().at(-1)!;
    const settings = this.settings();
    const def = providerDef(settings.provider);
    const controller = new AbortController();
    this.controller = controller;
    this.busy.set(true);
    if (settings.provider === 'openrouter') this.clearQuota();
    let text = '';
    let receivedResponse = false;
    try {
      const data = this.store.data();
      const today = todayIso();
      const context = settings.includePlanner && data ? plannerContext(data, today) : '';
      const actions = data ? actionInstructions(plannerSchema(data), today) : '';
      const system = systemPrompt(this.store.profile().name, today, context, actions);
      const origin = typeof location !== 'undefined' ? location.origin : '';
      const { url, init } = buildChatRequest(settings, system, history, origin);
      let response: Response;
      try {
        response = await this.fetcher(url, { ...init, signal: controller.signal });
      } catch (error) {
        if (controller.signal.aborted) throw error;
        throw new AssistantError(errorText(0, '', def));
      }
      receivedResponse = true;
      if (settings.provider === 'groq' && this.sameQuotaContext(settings, this.settings())) {
        const quota = groqDailyQuota(response.headers);
        this.dailyQuota.set(quota);
        this.quotaUnavailable.set(!quota);
      }
      if (!response.ok || !response.body) throw new AssistantError(errorText(response.status, await response.text().catch(() => ''), def));
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = new SseParser();
      const read = (payloads: string[]) => {
        for (const payload of payloads) {
          let json: unknown;
          try { json = JSON.parse(payload); } catch { continue; }
          const problem = streamError(json);
          if (problem) throw new AssistantError(problem);
          text += deltaText(def.kind, json);
        }
        this.patch(reply.id, { text: visibleWhileStreaming(text) });
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        read(parser.push(decoder.decode(value, { stream: true })));
      }
      read(parser.end());
      const { visible, actions: asked, problems } = parseActions(text);
      const results = [...asked.map((a) => this.apply(a, today)), ...problems.map((label): ActionResult => ({ ok: false, kind: 'item', label, collectionId: '', recordId: '' }))];
      if (!visible && !results.length) this.patch(reply.id, { text: 'The model sent an empty answer. Try again, or pick another model.', error: true });
      else this.patch(reply.id, results.length ? { text: visible, actions: results } : { text: visible });
    } catch (error) {
      // A stopped answer never makes changes: only its words are kept.
      if (controller.signal.aborted) this.patch(reply.id, text ? { text: visibleWhileStreaming(text) || 'Stopped.' } : { text: 'Stopped.', error: true });
      else this.patch(reply.id, { text: error instanceof AssistantError ? error.message : errorText(0, '', def), error: true });
    } finally {
      this.busy.set(false);
      this.controller = undefined;
      if (receivedResponse && settings.provider === 'openrouter' && this.sameQuotaContext(settings, this.settings())) {
        void this.refreshDailyQuota();
      }
      void idbSet(CHAT_KEY, this.messages().slice(-CHAT_LIMIT)).catch(() => undefined);
    }
  }

  /** Checks one change and saves it. Nothing is saved when the check fails. */
  private apply(action: Parameters<typeof resolveAction>[1], today: string): ActionResult {
    const data = this.store.data();
    if (!data) return { ok: false, kind: 'item', label: 'The planner is not open yet.', collectionId: '', recordId: '' };
    const plan = resolveAction(data, action, today);
    if (!plan.ok) return { ok: false, kind: 'item', label: plan.label, collectionId: '', recordId: '' };
    if (plan.mode === 'add') {
      const recordId = this.store.addRecord(plan.collectionId, plan.values);
      return recordId
        ? { ok: true, kind: plan.kind, label: plan.label, collectionId: plan.collectionId, recordId }
        : { ok: false, kind: plan.kind, label: 'The planner could not save it.', collectionId: '', recordId: '' };
    }
    this.store.updateRecord(plan.recordId, plan.values);
    return { ok: true, kind: 'update', label: plan.label, collectionId: plan.collectionId, recordId: plan.recordId, before: plan.before };
  }

  /** Reverses one change the assistant made: removes what it added, or puts the old values back. */
  undoAction(messageId: string, index: number): void {
    const message = this.messages().find((m) => m.id === messageId);
    const result = message?.actions?.[index];
    if (!message || !result?.ok || result.undone) return;
    if (result.kind === 'update' && result.before) this.store.updateRecord(result.recordId, result.before);
    else this.store.removeRecord(result.recordId, true);
    const actions = message.actions!.map((a, i) => (i === index ? { ...a, undone: true } : a));
    this.patch(messageId, { actions });
    void idbSet(CHAT_KEY, this.messages().slice(-CHAT_LIMIT)).catch(() => undefined);
  }

  /** True while the item an action made or changed still exists. */
  exists(result: ActionResult): boolean {
    return Boolean(result.recordId) && this.store.records(result.collectionId).some((r) => r.id === result.recordId);
  }

  private message(role: ChatMessage['role'], text: string): ChatMessage {
    return { id: createId('m'), role, text, at: new Date().toISOString() };
  }

  private patch(id: string, patch: Partial<ChatMessage>): void {
    this.messages.update((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }
}
