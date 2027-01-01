import { describe, expect, it } from 'vitest';
import { starterPlanner } from '../domain/templates';
import {
  DEFAULT_ASSISTANT_SETTINGS, SseParser, buildChatRequest, buildModelsRequest, deltaText, errorText, isReady, parseInline, parseMarkdown,
  parseModels, plannerContext, providerDef, readSettings, systemPrompt,
} from './assistant';

const history = [
  { id: '1', role: 'user' as const, text: 'Hi', at: '' },
  { id: '2', role: 'assistant' as const, text: 'Oops', at: '', error: true },
  { id: '3', role: 'assistant' as const, text: 'Hello!', at: '' },
];

describe('assistant requests', () => {
  it('needs a key for cloud providers, but not for your own server', () => {
    expect(isReady(DEFAULT_ASSISTANT_SETTINGS)).toBe(false);
    expect(isReady({ ...DEFAULT_ASSISTANT_SETTINGS, keys: { groq: 'gsk_1' } })).toBe(true);
    expect(isReady({ ...DEFAULT_ASSISTANT_SETTINGS, provider: 'custom' })).toBe(true);
    expect(isReady({ ...DEFAULT_ASSISTANT_SETTINGS, provider: 'custom', baseUrl: 'not a url' })).toBe(false);
  });

  it('builds an OpenAI-style streaming request and skips failed answers', () => {
    const { url, init } = buildChatRequest({ ...DEFAULT_ASSISTANT_SETTINGS, keys: { groq: 'gsk_1' } }, 'Be brief', history);
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init.headers['Authorization']).toBe('Bearer gsk_1');
    const body = JSON.parse(init.body!);
    expect(body.stream).toBe(true);
    expect(body.model).toBe('openai/gpt-oss-120b');
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user', 'assistant']);
  });

  it('builds a Gemini request with the key in a header', () => {
    const settings = { ...DEFAULT_ASSISTANT_SETTINGS, provider: 'gemini' as const, keys: { gemini: 'AIza1' }, models: { gemini: 'models/gemini-3.8-flash' } };
    const { url, init } = buildChatRequest(settings, 'Be brief', history);
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse');
    expect(init.headers['x-goog-api-key']).toBe('AIza1');
    const body = JSON.parse(init.body!);
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(['user', 'model']);
    expect(body.systemInstruction.parts[0].text).toBe('Be brief');
    expect(buildModelsRequest(settings).url).toContain('/v1beta/models');
  });

  it('uses your own server address', () => {
    const { url, init } = buildChatRequest({ ...DEFAULT_ASSISTANT_SETTINGS, provider: 'custom', baseUrl: 'http://localhost:1234/v1/' }, 'x', history);
    expect(url).toBe('http://localhost:1234/v1/chat/completions');
    expect(init.headers['Authorization']).toBeUndefined();
  });

  it('reads saved settings safely', () => {
    const s = readSettings({ provider: 'nope', keys: { groq: 'k', evil: 'x', gemini: 5 }, includePlanner: 'yes' });
    expect(s.provider).toBe('groq');
    expect(s.keys).toEqual({ groq: 'k' });
    expect(s.includePlanner).toBe(false);
  });
});

describe('assistant answers', () => {
  it('reads server-sent events split across chunks', () => {
    const parser = new SseParser();
    expect(parser.push('data: {"a":1}\n\ndata: {"b"')).toEqual(['{"a":1}']);
    expect(parser.push(':2}\r\ndata: [DONE]\n')).toEqual(['{"b":2}']);
    expect(parser.end()).toEqual([]);
  });

  it('takes the text out of each provider format', () => {
    expect(deltaText('openai', { choices: [{ delta: { content: 'Hi' } }] })).toBe('Hi');
    expect(deltaText('openai', { choices: [{ delta: { reasoning: 'hmm' } }] })).toBe('');
    expect(deltaText('gemini', { candidates: [{ content: { parts: [{ text: 'think', thought: true }, { text: 'Hello' }] } }] })).toBe('Hello');
  });

  it('explains errors in plain words', () => {
    const groq = providerDef('groq');
    expect(errorText(401, '', groq)).toContain('key was not accepted');
    expect(errorText(429, '', groq)).toContain('free limit');
    expect(errorText(429, '{"error":{"message":"Rate limit reached on tokens per minute (TPM): Limit 8000, Used 6100, Requested 3200."}}', groq, '17'))
      .toBe('Too much was sent in one minute for the free plan. Your planner data counts too. Wait about a minute, or turn off "Read my planner" to make questions smaller. Try again in about 17 seconds.');
    expect(errorText(429, '{"error":{"message":"Rate limit reached on requests per day (RPD): Limit 100, Used 100."}}', groq))
      .toContain("today's free allowance for this model");
    expect(errorText(0, '', groq)).toContain('Could not reach Groq');
    expect(errorText(400, '{"error":{"message":"bad thing"}}', groq)).toContain('bad thing');
  });

  it('lists models with free ones first', () => {
    expect(parseModels('openai', { data: [{ id: 'b-model' }, { id: 'a:free' }, { id: 'whisper-large' }, { id: 'openrouter/free' }] })).toEqual(['a:free', 'openrouter/free', 'b-model']);
    expect(parseModels('gemini', { models: [{ name: 'models/gemini-x', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] }] })).toEqual(['gemini-x']);
  });
});

describe('planner context', () => {
  it('shares lists and rows only when asked, within the size limit', () => {
    const data = starterPlanner({ name: 'Jangili', currency: 'INR', theme: 'light' }, true, '2027-03-10');
    const context = plannerContext(data, '2027-03-10');
    expect(context).toContain('## Tasks');
    expect(context).toContain('Call mom');
    expect(context.length).toBeLessThanOrEqual(12000);
    expect(plannerContext(data, '2027-03-10', 400).length).toBeLessThan(600);
    expect(systemPrompt('Jangili', '2027-03-10', context)).toContain('<planner>');
    expect(systemPrompt('', '2027-03-10', '')).not.toContain('<planner>');
  });
});

describe('markdown', () => {
  it('reads headings, lists, code and tables', () => {
    const blocks = parseMarkdown('# Plan\n\nDo **this** first.\n\n- one\n- two\n\n1. a\n2. b\n\n```\ncode\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |');
    expect(blocks.map((b) => b.kind)).toEqual(['h', 'p', 'ul', 'ol', 'code', 'table']);
  });

  it('never makes italic text and only keeps safe links', () => {
    expect(parseInline('a *soft* word and _this_ one')).toEqual([{ kind: 'text', text: 'a soft word and this one' }]);
    expect(parseInline('keep snake_case_names')).toEqual([{ kind: 'text', text: 'keep snake_case_names' }]);
    expect(parseInline('[x](javascript:alert(1))').some((part) => part.kind === 'link')).toBe(false);
    expect(parseInline('see [site](https://example.com)')[1]).toEqual({ kind: 'link', text: 'site', href: 'https://example.com' });
  });
});
