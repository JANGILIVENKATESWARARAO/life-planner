import { Injectable, computed, inject, signal } from '@angular/core';
import { toIsoDate, todayIso } from '../domain/dates';
import { createId } from '../domain/model';
import { idbGet, idbSet } from '../storage/idb';
import { PlannerStore } from '../storage/planner-store.service';
import {
  AssistantSettings, ChatMessage, DEFAULT_ASSISTANT_SETTINGS, PROVIDERS, ProviderId, SseParser, buildChatRequest, buildModelsRequest,
  deltaText, errorText, isReady, modelFor, parseModels, plannerContext, providerDef, readSettings, streamError, systemPrompt,
} from './assistant';
import { ActionResult, actionInstructions, nextDayPlans, parseActions, plannerSchema, resolveAction, visibleWhileStreaming } from './assistant-actions';
import {
  DailyQuota, FREE_CHAT_MODELS, UsageDay, UsageView, countUse, groqDailyQuota, isOpenRouterFreeModel, knownDailyLimit,
  openRouterDailyQuota, readUsage, usageKey, usageView, usedToday,
} from './assistant-quota';

const SETTINGS_KEY = 'assistant-settings';
const CHAT_KEY = 'assistant-chat';
const CHAT_LIMIT = 100;
const USAGE_KEY = 'assistant-usage';

/** One entry in the model switcher: a model of the current service, or another service you already set up. */
export interface ModelChoice { value: string; label: string; }
const choiceValue = (provider: ProviderId, model: string) => `${provider}|${model}`;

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
  /** Requests sent from this browser today. The provider may count more (other devices share the allowance). */
  readonly usage = signal<UsageDay | null>(null);
  /** Model names loaded from each service, for the switcher above the chat. */
  readonly modelLists = signal<Partial<Record<ProviderId, string[]>>>({});
  private readonly modelsAsked = new Set<string>();
  readonly modelChoices = computed<ModelChoice[]>(() => {
    const s = this.settings();
    const current = this.model();
    const loaded = this.modelLists()[s.provider] ?? [];
    const usable = s.provider === 'openrouter' ? loaded.filter(isOpenRouterFreeModel) : loaded;
    const names = [...new Set([current, ...(FREE_CHAT_MODELS[s.provider] ?? []), ...usable])].filter(Boolean);
    const own = names.map((model) => ({ value: choiceValue(s.provider, model), label: this.modelLabel(s.provider, model) }));
    const others = PROVIDERS.filter((p) => p.id !== s.provider && isReady({ ...s, provider: p.id }))
      .map((p) => ({ value: choiceValue(p.id, modelFor({ ...s, provider: p.id })), label: `Switch to ${p.label.replace(/ \(.*\)$/, '')} · ${modelFor({ ...s, provider: p.id })}` }));
    return [...own, ...others];
  });
  readonly currentChoice = computed(() => choiceValue(this.settings().provider, this.model()));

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
      const [settings, chat, usage] = await Promise.all([idbGet<unknown>(SETTINGS_KEY), idbGet<ChatMessage[]>(CHAT_KEY), idbGet<unknown>(USAGE_KEY)]);
      this.settings.set(readSettings(settings));
      this.usage.set(readUsage(usage));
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

  /** Picks a model (or another service you set up) from the switcher above the chat. */
  chooseModel(value: string): void {
    const at = value.indexOf('|');
    const provider = value.slice(0, at) as ProviderId;
    const model = value.slice(at + 1).trim();
    if (at < 0 || !PROVIDERS.some((p) => p.id === provider) || !model || this.busy()) return;
    const s = this.settings();
    if (provider === s.provider && model === this.model()) return;
    this.updateSettings({ provider, models: { ...s.models, [provider]: model } });
    void this.ensureModels();
  }

  /** Loads the model list of the current service once, quietly. The switcher still works without it. */
  async ensureModels(): Promise<void> {
    const s = this.settings();
    const key = `${s.provider}|${s.keys[s.provider] ?? ''}|${s.baseUrl}`;
    if (!this.ready() || this.modelsAsked.has(key)) return;
    this.modelsAsked.add(key);
    try {
      const list = await this.loadModels();
      this.modelLists.update((all) => ({ ...all, [s.provider]: list }));
    } catch {
      this.modelsAsked.delete(key);
    }
  }

  private modelLabel(provider: ProviderId, model: string): string {
    const limit = knownDailyLimit(provider, model);
    return limit === null ? model : `${model} · ${limit} free a day`;
  }

  /** Requests used today from this browser for the current model, and how many are left when the allowance is known. */
  usageToday(): UsageView {
    const s = this.settings();
    const model = this.model();
    return usageView(usedToday(this.usage(), usageKey(s.provider, model), todayIso()), knownDailyLimit(s.provider, model));
  }

  private countRequest(settings: AssistantSettings): void {
    const next = countUse(this.usage(), usageKey(settings.provider, modelFor(settings)), todayIso());
    this.usage.set(next);
    void idbSet(USAGE_KEY, next).catch(() => undefined);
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
      if (!response.ok || !response.body) {
        throw new AssistantError(errorText(response.status, await response.text().catch(() => ''), def, response.headers.get('retry-after') ?? ''));
      }
      this.countRequest(settings);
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

  /** True when an answer added dated items that can be copied to the next day. */
  canRepeat(message: ChatMessage): boolean {
    const data = this.store.data();
    return Boolean(data && message.role === 'assistant' && message.actions?.length && nextDayPlans(data, message.actions, this.dayOf(message), todayIso()).length);
  }

  /**
   * Copies the items an answer added (a routine, for example) to the next day, not done.
   * Items already there are skipped. The copies show as a new answer with Open and Undo.
   */
  repeatNextDay(messageId: string): void {
    const data = this.store.data();
    const message = this.messages().find((m) => m.id === messageId);
    if (!data || !message?.actions?.length || this.busy()) return;
    const plans = nextDayPlans(data, message.actions, this.dayOf(message), todayIso());
    if (!plans.length) return;
    const results: ActionResult[] = [];
    let skipped = 0;
    for (const plan of plans) {
      if (plan.duplicate) { skipped++; continue; }
      const recordId = this.store.addRecord(plan.collectionId, plan.values);
      results.push(recordId
        ? { ok: true, kind: 'item', label: plan.label, collectionId: plan.collectionId, recordId }
        : { ok: false, kind: 'item', label: 'The planner could not save a copy.', collectionId: '', recordId: '' });
    }
    const added = results.filter((r) => r.ok).length;
    const text = added
      ? `Repeated ${added} ${added === 1 ? 'item' : 'items'} for the next day.${skipped ? ` Skipped ${skipped} already there.` : ''}`
      : 'Everything is already on the next day. Nothing was added.';
    const reply: ChatMessage = { ...this.message('assistant', text), ...(results.length ? { actions: results } : {}) };
    this.messages.update((list) => [...list, reply]);
    void idbSet(CHAT_KEY, this.messages().slice(-CHAT_LIMIT)).catch(() => undefined);
  }

  /** The local day an answer was given on. */
  private dayOf(message: ChatMessage): string {
    const at = new Date(message.at);
    if (Number.isNaN(at.getTime())) return todayIso();
    return toIsoDate(at);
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
