import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../storage/planner-store.service';
import { AssistantService } from './assistant.service';

function streamOf(...chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('AssistantService', () => {
  let service: AssistantService;

  beforeEach(async () => {
    TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    service = TestBed.inject(AssistantService);
    await service.whenLoaded();
    service.clear();
    service.updateSettings({ provider: 'groq', keys: { groq: 'gsk_test' }, includePlanner: false });
  });

  it('streams an answer into the chat', async () => {
    let sentTo = '';
    service.fetcher = async (url) => {
      sentTo = url;
      return streamOf('data: {"choices":[{"delta":{"content":"Hel"}}]}\n', 'data: {"choices":[{"delta":{"content":"lo"}}]}\n\ndata: [DONE]\n');
    };
    await service.send('Hi there');
    expect(sentTo).toContain('api.groq.com');
    expect(service.messages().map((m) => [m.role, m.text])).toEqual([['user', 'Hi there'], ['assistant', 'Hello']]);
    expect(service.busy()).toBe(false);
  });

  it('reads Groq daily request counts from the response and clears them on model change', async () => {
    service.fetcher = async () => new Response('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n', {
      status: 200, headers: { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '23' },
    });
    await service.send('Hi');
    expect(service.dailyQuota()).toEqual({ limit: 100, remaining: 23, source: 'groq-response' });
    service.setModel('another-model');
    expect(service.dailyQuota()).toBeNull();
  });

  it('does not make up a remaining count when the provider hides headers', async () => {
    service.fetcher = async () => streamOf('data: {"choices":[{"delta":{"content":"Hello"}}]}\n');
    await service.send('Hi');
    expect(service.dailyQuota()).toBeNull();
    expect(service.quotaUnavailable()).toBe(true);
  });

  it('reads OpenRouter free-model quota without using a chat request', async () => {
    service.updateSettings({ provider: 'openrouter', keys: { openrouter: 'test-key' }, models: {} });
    service.fetcher = async (url, init) => {
      expect(url).toBe('https://openrouter.ai/api/v1/key');
      expect(init.method).toBe('GET');
      return new Response(JSON.stringify({ data: { free_model_daily_requests: { limit: 50, remaining: 11 } } }), { status: 200 });
    };
    await service.refreshDailyQuota();
    expect(service.dailyQuota()).toEqual({ limit: 50, remaining: 11, source: 'openrouter-free' });
    service.updateSettings({ provider: 'gemini' });
    expect(service.dailyQuota()).toBeNull();
  });

  it('ignores an OpenRouter quota response after changing provider', async () => {
    service.updateSettings({ provider: 'openrouter', keys: { openrouter: 'test-key' }, models: {} });
    let finish!: (response: Response) => void;
    service.fetcher = () => new Promise<Response>((resolve) => { finish = resolve; });
    const pending = service.refreshDailyQuota();
    service.setProvider('gemini');
    finish(new Response(JSON.stringify({ data: { free_model_daily_requests: { limit: 50, remaining: 12 } } }), { status: 200 }));
    await pending;
    expect(service.dailyQuota()).toBeNull();
    expect(service.quotaBusy()).toBe(false);
  });

  it('shows a plain error when the key is wrong, and can retry', async () => {
    service.fetcher = async () => new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 });
    await service.send('Hi');
    const last = service.messages().at(-1)!;
    expect(last.error).toBe(true);
    expect(last.text).toContain('key was not accepted');
    service.fetcher = async () => streamOf('data: {"choices":[{"delta":{"content":"Fixed"}}]}\n');
    await service.retry();
    expect(service.messages().map((m) => m.text)).toEqual(['Hi', 'Fixed']);
  });

  it('creates a note the user asked for, and can undo it', async () => {
    const store = TestBed.inject(PlannerStore);
    const before = store.records('c-notes').length;
    service.fetcher = async () => streamOf(
      'data: {"choices":[{"delta":{"content":"Adding it now.\\n```planner-action\\n"}}]}\n',
      'data: {"choices":[{"delta":{"content":"[{\\"type\\":\\"create_note\\",\\"title\\":\\"Trip ideas\\",\\"content\\":\\"- [ ] Flights\\"}]\\n```"}}]}\n',
    );
    await service.send('Create a note called Trip ideas');
    const reply = service.messages().at(-1)!;
    expect(reply.text).toBe('Adding it now.');
    expect(reply.actions?.[0]).toMatchObject({ ok: true, kind: 'note', label: 'Created the note "Trip ideas"' });
    expect(store.records('c-notes').length).toBe(before + 1);
    service.undoAction(reply.id, 0);
    expect(store.records('c-notes').length).toBe(before);
    expect(service.messages().at(-1)!.actions?.[0].undone).toBe(true);
  });

  it('lists pending tasks exactly when reading is on', async () => {
    let body = '';
    service.updateSettings({ includePlanner: true });
    service.fetcher = async (_url, init) => {
      body = String(init.body);
      return streamOf('data: {"choices":[{"delta":{"content":"Here they are."}}]}\n');
    };
    await service.send('What is pending today?');
    expect(body).toContain('Due now');
    expect(body).toContain('planner-action');
  });
});
