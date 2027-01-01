import { addDays } from '../domain/dates';
import { formatCell } from '../domain/fields';
import { PlannerData, byOrder, firstField } from '../domain/model';
import type { ActionResult } from './assistant-actions';

/* ----------------------------------------------------------------------------
 * The Assistant talks to an AI model with your own free key. Nothing here
 * touches the network: it only builds requests and reads answers, so it is
 * easy to test. AssistantService does the sending.
 * ------------------------------------------------------------------------- */

export type ProviderId = 'groq' | 'gemini' | 'openrouter' | 'custom';
export type ProviderKind = 'openai' | 'gemini';

export interface ProviderDef {
  id: ProviderId;
  label: string;
  kind: ProviderKind;
  baseUrl: string;
  defaultModel: string;
  /** Where to get a free key. Empty when no key is needed. */
  keyUrl: string;
  needsKey: boolean;
  /** What is free, in plain words. */
  freeNote: string;
}

export const PROVIDERS: ProviderDef[] = [
  {
    id: 'groq', label: 'Groq (recommended)', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', defaultModel: 'openai/gpt-oss-120b',
    keyUrl: 'https://console.groq.com/keys', needsKey: true,
    freeNote: 'Free key, no card needed. Limits vary by model and account. Check Groq for your current limits.',
  },
  {
    id: 'gemini', label: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', defaultModel: 'gemini-3.8-flash',
    keyUrl: 'https://aistudio.google.com/apikey', needsKey: true,
    freeNote: 'Free key from Google AI Studio. Limits vary by model and project; check Google AI Studio for your quota.',
  },
  {
    id: 'openrouter', label: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openrouter/free',
    keyUrl: 'https://openrouter.ai/keys', needsKey: true,
    freeNote: 'One key for many models. Free models end in ":free". The daily allowance depends on your account.',
  },
  {
    id: 'custom', label: 'My own computer (Ollama or LM Studio)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', defaultModel: 'llama3.2',
    keyUrl: '', needsKey: false,
    freeNote: 'Runs on your own computer, fully private. No key needed. The server must allow this site (for Ollama, set OLLAMA_ORIGINS).',
  },
];

export interface AssistantSettings {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** Only used by "custom". */
  baseUrl: string;
  /** Off by default: your planner is only shared when you say so. */
  includePlanner: boolean;
}

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = { provider: 'groq', keys: {}, models: {}, baseUrl: '', includePlanner: false };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  error?: boolean;
  /** Changes the planner made for this answer. */
  actions?: ActionResult[];
}

export const SUGGESTED_PROMPTS = [
  'What tasks are still pending today?',
  'Create a note with a packing checklist for a weekend trip.',
  'Add a task to call the bank tomorrow at 11 am.',
  'Plan my week around my tasks and events.',
];

/** What the model sees of an earlier answer: its words plus what the planner did, so it does not repeat a change. */
export function turnText(message: ChatMessage): string {
  const done = (message.actions ?? []).map((a) => `- ${a.ok ? (a.undone ? `${a.label} (then undone by the user)` : a.label) : `Could not do it: ${a.label}`}`);
  return done.length ? `${message.text}\n\n[Planner result]\n${done.join('\n')}`.trim() : message.text;
}

export function providerDef(id: ProviderId | string): ProviderDef {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];
}

export function modelFor(settings: AssistantSettings): string {
  return (settings.models[settings.provider] ?? '').trim() || providerDef(settings.provider).defaultModel;
}

export function baseUrlFor(settings: AssistantSettings): string {
  const def = providerDef(settings.provider);
  const url = settings.provider === 'custom' ? settings.baseUrl.trim() || def.baseUrl : def.baseUrl;
  return url.replace(/\/+$/, '');
}

export function keyFor(settings: AssistantSettings): string {
  return (settings.keys[settings.provider] ?? '').trim();
}

/** Ready when the provider has what it needs: a key, or a valid server address. */
export function isReady(settings: AssistantSettings): boolean {
  const def = providerDef(settings.provider);
  if (def.needsKey && !keyFor(settings)) return false;
  return /^https?:\/\/[^\s/]+/i.test(baseUrlFor(settings)) && Boolean(modelFor(settings));
}

/** Merges saved settings with the defaults, ignoring anything unknown. */
export function readSettings(saved: unknown): AssistantSettings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<AssistantSettings>;
  const provider = PROVIDERS.some((p) => p.id === s.provider) ? (s.provider as ProviderId) : DEFAULT_ASSISTANT_SETTINGS.provider;
  const strings = (o: unknown) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => PROVIDERS.some((p) => p.id === k) && typeof v === 'string'));
  return { provider, keys: strings(s.keys), models: strings(s.models), baseUrl: typeof s.baseUrl === 'string' ? s.baseUrl : '', includePlanner: s.includePlanner === true };
}

export interface HttpRequest { url: string; init: { method: string; headers: Record<string, string>; body?: string } }

const HISTORY_SENT = 20;

/** The chat request for any provider. Answers stream back as server-sent events. */
export function buildChatRequest(settings: AssistantSettings, system: string, history: ChatMessage[], origin = ''): HttpRequest {
  const def = providerDef(settings.provider);
  const key = keyFor(settings);
  const model = modelFor(settings);
  const turns = history.filter((m) => !m.error && turnText(m).trim()).slice(-HISTORY_SENT).map((m) => ({ ...m, text: turnText(m) }));
  if (def.kind === 'gemini') {
    return {
      url: `${baseUrlFor(settings)}/models/${encodeURIComponent(model.replace(/^models\//, ''))}:streamGenerateContent?alt=sse`,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })),
        }),
      },
    };
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers['Authorization'] = `Bearer ${key}`;
  if (def.id === 'openrouter') {
    if (origin) headers['HTTP-Referer'] = origin;
    headers['X-Title'] = 'Life Planner';
  }
  return {
    url: `${baseUrlFor(settings)}/chat/completions`,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: system }, ...turns.map((m) => ({ role: m.role, content: m.text }))] }),
    },
  };
}

export function buildModelsRequest(settings: AssistantSettings): HttpRequest {
  const def = providerDef(settings.provider);
  const key = keyFor(settings);
  if (def.kind === 'gemini') {
    return { url: `${baseUrlFor(settings)}/models?pageSize=200`, init: { method: 'GET', headers: { 'x-goog-api-key': key } } };
  }
  return { url: `${baseUrlFor(settings)}/models`, init: { method: 'GET', headers: key ? { Authorization: `Bearer ${key}` } : {} } };
}

/** Model names from a "list models" answer. Free OpenRouter models come first. */
export function parseModels(kind: ProviderKind, json: unknown): string[] {
  const body = (json ?? {}) as { data?: { id?: unknown }[]; models?: { name?: unknown; supportedGenerationMethods?: unknown }[] };
  let ids: string[];
  if (kind === 'gemini') {
    ids = (body.models ?? [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name ?? '').replace(/^models\//, ''))
      .filter((id) => id && !/embedding|aqa|imagen|veo|tts/i.test(id));
  } else {
    ids = (body.data ?? []).map((m) => String(m.id ?? '')).filter((id) => id && !/whisper|embed|tts|guard|moderation/i.test(id));
  }
  const free = (id: string) => (id.endsWith(':free') || id === 'openrouter/free' ? 0 : 1);
  return [...new Set(ids)].sort((a, b) => free(a) - free(b) || a.localeCompare(b));
}

/** Splits a streamed answer into the JSON payloads of its "data:" lines. */
export class SseParser {
  private buffer = '';

  push(chunk: string): string[] {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';
    return lines.flatMap((line) => this.read(line));
  }

  end(): string[] {
    const rest = this.buffer;
    this.buffer = '';
    return this.read(rest);
  }

  private read(line: string): string[] {
    if (!line.startsWith('data:')) return [];
    const payload = line.slice(5).trim();
    return payload && payload !== '[DONE]' ? [payload] : [];
  }
}

/** The new piece of text in one streamed event. Gemini "thought" parts are skipped. */
export function deltaText(kind: ProviderKind, json: unknown): string {
  if (kind === 'gemini') {
    const parts = (json as { candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[] })?.candidates?.[0]?.content?.parts ?? [];
    return parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text as string).join('');
  }
  const content = (json as { choices?: { delta?: { content?: unknown } }[] })?.choices?.[0]?.delta?.content;
  return typeof content === 'string' ? content : '';
}

/** Some providers report errors inside the stream. */
export function streamError(json: unknown): string {
  const error = (json as { error?: { message?: unknown } | string })?.error;
  if (!error) return '';
  return typeof error === 'string' ? error : String(error.message ?? 'The AI service sent an error.');
}

function bodyMessage(body: string): string {
  try {
    const json = JSON.parse(body) as unknown;
    const parsed = Array.isArray(json) ? json[0] : json;
    return streamError(parsed).slice(0, 220);
  } catch {
    return '';
  }
}

/** Plain words for what went wrong, and what to do next. */
export function errorText(status: number, body: string, provider: ProviderDef, retryAfter = ''): string {
  const detail = bodyMessage(body);
  if (status === 0) {
    return provider.id === 'custom'
      ? 'Could not reach your AI server. Check that it is running and that it allows this site.'
      : `Could not reach ${provider.label.replace(/ \(.*\)$/, '')}. Check your internet connection and try again.`;
  }
  if (status === 401 || status === 403) return 'The key was not accepted. Check it in Settings, Groot.';
  if (status === 404 || (status === 400 && /model/i.test(detail))) return 'This model was not found. Pick another one with "Load models" in Settings, Groot.';
  if (status === 429) return limitText(detail, retryAfter);
  if (status >= 500) return 'The AI service is busy right now. Try again in a moment.';
  return detail ? `The request was not accepted: ${detail}` : `The request was not accepted (error ${status}).`;
}

/** Which free limit was hit, in plain words: a per-minute limit passes quickly, a daily one does not. */
function limitText(detail: string, retryAfter: string): string {
  const seconds = /^\d+$/.test(retryAfter.trim()) ? Number(retryAfter.trim()) : NaN;
  const wait = Number.isFinite(seconds) && seconds > 0 ? ` Try again in about ${seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`}.` : '';
  if (/per day|\b(RPD|TPD)\b/i.test(detail)) {
    return `You used today's free allowance for this model. Pick another model at the top of the chat, or try again tomorrow.${wait}`;
  }
  if (/per minute|\b(RPM|TPM)\b/i.test(detail)) {
    return `Too much was sent in one minute for the free plan. Your planner data counts too. Wait about a minute, or turn off "Read my planner" to make questions smaller.${wait}`;
  }
  return `You reached the free limit for now. Wait a minute, or pick another model or provider.${wait}`;
}

export function systemPrompt(name: string, today: string, context: string, actions = ''): string {
  const weekday = new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
  const lines = [
    'Your name is Groot. You are the personal assistant inside Life Planner, a personal planner that works for every year. If asked who you are, say you are Groot.',
    `Today is ${weekday}, ${today}.${name ? ` The user's name is ${name}.` : ''}`,
    'Answer in plain English with short sentences and common words. Use bullet points for lists. Use **bold** only for key words. Never use italic text.',
    'Be practical and kind. If you are not sure, say so.',
  ];
  if (actions) lines.push(actions);
  if (context) {
    lines.push(
      'Below is the user\'s planner data. Use it when it helps. Only mention entries that are in it, and never invent entries.',
      'For questions about pending, overdue or today\'s items, use the "Due now" section: it is complete and exact.',
      '<planner>', context, '</planner>',
    );
  } else {
    lines.push('You cannot see the user\'s planner. If a question needs it, say they can turn on "Let Groot read my planner".');
  }
  return lines.join('\n');
}

/**
 * A short text copy of the planner for the model: each list with its fields and the rows that
 * matter most (dated near today first, then the newest). Kept under "limit" characters.
 */
export function plannerContext(data: PlannerData, today: string, limit = 12000, rowsPerList = 25): string {
  const currency = data.profile.currency;
  const from = addDays(today, -31);
  const to = addDays(today, 62);
  const header = `Currency: ${currency}`;
  // Room for the closing note, so the whole context stays within the limit.
  const room = Math.max(0, limit - CUT_NOTE.length - 1);
  const out: string[] = [header, fitLines(dueNow(data, today), room - header.length - 1)];
  let size = out.join('\n').length;
  let cut = false;
  for (const collection of byOrder(data.collections)) {
    const records = data.records.filter((r) => r.collectionId === collection.id);
    const dateField = firstField(collection, 'date');
    const near = dateField
      ? records.filter((r) => { const d = String(r.values[dateField.id] ?? ''); return d >= from && d <= to; })
        .sort((a, b) => String(a.values[dateField.id]).localeCompare(String(b.values[dateField.id])))
      : [];
    const rest = records.filter((r) => !near.includes(r)).sort((a, b) => b.created.localeCompare(a.created));
    const chosen = [...near, ...rest].slice(0, rowsPerList);
    const block = [
      `## ${collection.name} (${records.length} ${records.length === 1 ? 'item' : 'items'}${chosen.length < records.length ? `, showing ${chosen.length}` : ''})`,
      ...chosen.map((r) => `- [id: ${r.id}] ` + collection.fields
        .map((f) => [f.name, formatCell(r.values[f.id], f, currency)] as const)
        .filter(([, v]) => v !== '' && v !== 'No')
        .map(([n, v]) => `${n}: ${v}`)
        .join('; ')),
    ].join('\n');
    if (size + block.length + 1 > room) {
      cut = true;
      continue;
    }
    out.push(block);
    size += block.length + 1;
  }
  if (cut) out.push(CUT_NOTE);
  return out.join('\n');
}

const CUT_NOTE = '(Some lists were left out to keep this short.)';
const MORE_DUE = '(More due items were left out.)';

/** Whole lines that fit in the space left, with a note when some were dropped. */
function fitLines(text: string, space: number): string {
  if (text.length <= space) return text;
  const kept: string[] = [];
  let used = 0;
  for (const line of text.split('\n')) {
    if (used + line.length + 1 + MORE_DUE.length > space) break;
    kept.push(line);
    used += line.length + 1;
  }
  return [...kept, MORE_DUE].join('\n');
}

/**
 * Exact lists worked out by the planner, not by the model: unfinished items due today and
 * overdue ones, for every list that has a date and a done checkbox. Events today too.
 */
export function dueNow(data: PlannerData, today: string, max = 60): string {
  const currency = data.profile.currency;
  const lines: string[] = ['## Due now (exact, worked out by the planner)'];
  for (const collection of byOrder(data.collections)) {
    const date = firstField(collection, 'date');
    const title = firstField(collection, 'text');
    // Notes and logs without a name (like water or habits) are not to-dos.
    if (!date || !title || collection.fields.some((f) => f.type === 'richtext')) continue;
    const checks = collection.fields.filter((f) => f.type === 'checkbox');
    const done = checks.find((f) => /done|complete|finish|paid|achiev/i.test(`${f.id} ${f.name}`)) ?? checks[0];
    const time = firstField(collection, 'time');
    const records = data.records.filter((r) => r.collectionId === collection.id);
    const describe = (r: (typeof records)[number]) => {
      const name = String(r.values[title.id] ?? '').trim() || '(no name)';
      const when = time && r.values[time.id] ? ` at ${formatCell(r.values[time.id], time, currency)}` : '';
      return `${name}${when} [id: ${r.id}]`;
    };
    const byTime = (a: (typeof records)[number], b: (typeof records)[number]) =>
      String(a.values[date.id]).localeCompare(String(b.values[date.id])) || (time ? String(a.values[time.id] ?? '').localeCompare(String(b.values[time.id] ?? '')) : 0);
    if (done) {
      const open = records.filter((r) => !r.values[done.id]);
      const todays = open.filter((r) => r.values[date.id] === today).sort(byTime);
      const late = open.filter((r) => { const d = String(r.values[date.id] ?? ''); return d !== '' && d < today; }).sort(byTime);
      const finished = records.filter((r) => r.values[done.id] && r.values[date.id] === today).length;
      if (!todays.length && !late.length && !finished) continue;
      lines.push(`${collection.name}: ${todays.length} pending today, ${finished} done today, ${late.length} overdue.`);
      todays.slice(0, max).forEach((r) => lines.push(`  - Today: ${describe(r)}`));
      late.slice(0, max).forEach((r) => lines.push(`  - Overdue since ${r.values[date.id]}: ${describe(r)}`));
    } else {
      const todays = records.filter((r) => r.values[date.id] === today).sort(byTime);
      if (!todays.length) continue;
      lines.push(`${collection.name}: ${todays.length} today.`);
      todays.slice(0, max).forEach((r) => lines.push(`  - ${describe(r)}`));
    }
  }
  if (lines.length === 1) lines.push('Nothing is due today and nothing is overdue.');
  return lines.join('\n');
}

/* ---------------- A small, safe markdown reader for answers ---------------- */

export interface MdInline { kind: 'text' | 'bold' | 'code' | 'link'; text: string; href?: string; }
export type MdBlock =
  | { kind: 'p'; inline: MdInline[] }
  | { kind: 'h'; level: 1 | 2 | 3; inline: MdInline[] }
  | { kind: 'ul' | 'ol'; items: MdInline[][]; start: number; checks?: (boolean | null)[] }
  | { kind: 'quote'; inline: MdInline[] }
  | { kind: 'code'; text: string }
  | { kind: 'table'; head: MdInline[][]; rows: MdInline[][][] }
  | { kind: 'hr' };

/** Single * or _ emphasis is shown as normal text: the planner never uses italic. */
function dropEmphasis(text: string): string {
  return text.replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)\*(?![*\w])/g, '$1$2').replace(/(^|[^_\w])_(?=\S)([^_\n]+?)_(?![_\w])/g, '$1$2');
}

export function parseInline(source: string): MdInline[] {
  const out: MdInline[] = [];
  const pattern = /\*\*([^*]+?)\*\*|__([^_]+?)__|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
  let last = 0;
  const text = (value: string) => {
    if (!value) return;
    const prev = out.at(-1);
    const clean = dropEmphasis(value);
    if (prev?.kind === 'text') prev.text += clean;
    else out.push({ kind: 'text', text: clean });
  };
  for (const m of source.matchAll(pattern)) {
    text(source.slice(last, m.index));
    if (m[1] !== undefined || m[2] !== undefined) out.push({ kind: 'bold', text: dropEmphasis(m[1] ?? m[2]) });
    else if (m[3] !== undefined) out.push({ kind: 'code', text: m[3] });
    else if (m[4] !== undefined) {
      const href = /^(https?:|mailto:)/i.test(m[5]) ? m[5] : '';
      if (href) out.push({ kind: 'link', text: dropEmphasis(m[4]), href });
      else text(m[4]);
    } else if (m[6] !== undefined) out.push({ kind: 'link', text: m[6], href: m[6] });
    last = (m.index ?? 0) + m[0].length;
  }
  text(source.slice(last));
  return out;
}

const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => parseInline(c.trim()));

export function parseMarkdown(source: string): MdBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'p', inline: parseInline(paragraph.join(' ')) });
    paragraph = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { flush(); continue; }
    if (trimmed.startsWith('```')) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i]);
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
    if (heading) {
      flush();
      blocks.push({ kind: 'h', level: Math.min(3, heading[1].length) as 1 | 2 | 3, inline: parseInline(heading[2]) });
      continue;
    }
    if (/^([-*_])(\s*\1){2,}$/.test(trimmed)) { flush(); blocks.push({ kind: 'hr' }); continue; }
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
      flush();
      const head = cells(trimmed);
      const rows: MdInline[][][] = [];
      i++;
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) rows.push(cells(lines[++i]));
      blocks.push({ kind: 'table', head, rows });
      continue;
    }
    const bullet = /^[-*+]\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(trimmed);
    const numbered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
    if (bullet || numbered) {
      flush();
      const kind = bullet ? 'ul' : 'ol';
      const items: MdInline[][] = [];
      const checks: (boolean | null)[] = [];
      const start = numbered ? Number(numbered[1]) : 1;
      i--;
      while (i + 1 < lines.length) {
        const next = lines[i + 1].trim();
        const item = kind === 'ul' ? /^[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(next) : /^\d+[.)]\s+(.*)$/.exec(next);
        if (item) {
          items.push(parseInline(kind === 'ul' ? item[2] : item[1]));
          checks.push(kind === 'ul' && item[1] !== undefined ? item[1].toLowerCase() === 'x' : null);
          i++;
          continue;
        }
        // An indented line continues the item above it.
        if (next && /^\s{2,}/.test(lines[i + 1]) && items.length && !/^[-*+]\s|^\d+[.)]\s/.test(next)) { items.at(-1)!.push({ kind: 'text', text: ' ' }, ...parseInline(next)); i++; continue; }
        break;
      }
      blocks.push(kind === 'ul' && checks.some((c) => c !== null) ? { kind, items, start, checks } : { kind, items, start });
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(trimmed);
    if (quote) {
      flush();
      const parts = [quote[1]];
      while (i + 1 < lines.length && /^>\s?/.test(lines[i + 1].trim())) parts.push(lines[++i].trim().replace(/^>\s?/, ''));
      blocks.push({ kind: 'quote', inline: parseInline(parts.join(' ')) });
      continue;
    }
    paragraph.push(trimmed);
  }
  flush();
  return blocks;
}
