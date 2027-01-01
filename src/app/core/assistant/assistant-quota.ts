/** A provider-reported snapshot, not a guarantee against other rate limits. */
export interface DailyQuota {
  remaining: number;
  limit: number;
  source: 'groq-response' | 'openrouter-free';
}

function validCount(value: unknown): number | null {
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

/** Groq documents these specific request headers as its requests-per-day bucket. */
export function groqDailyQuota(headers: Headers): DailyQuota | null {
  const limit = validCount(headers.get('x-ratelimit-limit-requests'));
  const remaining = validCount(headers.get('x-ratelimit-remaining-requests'));
  return limit !== null && remaining !== null && remaining <= limit
    ? { limit, remaining, source: 'groq-response' }
    : null;
}

/** OpenRouter's documented free-model daily quota, not its dollar credit limit. */
export function openRouterDailyQuota(raw: unknown): DailyQuota | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = (raw as { data?: unknown }).data;
  if (!data || typeof data !== 'object') return null;
  const quota = (data as { free_model_daily_requests?: unknown }).free_model_daily_requests;
  if (!quota || typeof quota !== 'object') return null;
  const { limit: rawLimit, remaining: rawRemaining } = quota as { limit?: unknown; remaining?: unknown };
  const limit = validCount(rawLimit);
  const remaining = validCount(rawRemaining);
  return limit !== null && remaining !== null && remaining <= limit
    ? { limit, remaining, source: 'openrouter-free' }
    : null;
}

export function isOpenRouterFreeModel(model: string): boolean {
  const id = model.trim().toLowerCase();
  return id === 'openrouter/free' || id.endsWith(':free');
}

/* ---------------- Requests counted in this browser ---------------- */

/**
 * Free-plan requests per day, from Groq's rate-limits page (checked 29 December 2026).
 * Groq may change these. Your Groq console shows the exact numbers for your account.
 */
export const FREE_DAILY_REQUESTS: Partial<Record<string, Record<string, number>>> = {
  groq: { 'openai/gpt-oss-120b': 100, 'openai/gpt-oss-20b': 100, 'qwen/qwen3.8-27b': 100 },
};

/** Free chat models worth offering in the model switcher, even before "Load models". */
export const FREE_CHAT_MODELS: Partial<Record<string, string[]>> = {
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'],
  openrouter: ['openrouter/free'],
};

export function knownDailyLimit(provider: string, model: string): number | null {
  return FREE_DAILY_REQUESTS[provider]?.[model.trim()] ?? null;
}

/** Requests sent from this browser today, per provider and model. Older days are dropped. */
export interface UsageDay {
  date: string;
  counts: Record<string, number>;
}

export const usageKey = (provider: string, model: string) => `${provider}|${model.trim()}`;

export function readUsage(saved: unknown): UsageDay | null {
  if (!saved || typeof saved !== 'object') return null;
  const { date, counts } = saved as { date?: unknown; counts?: unknown };
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !counts || typeof counts !== 'object') return null;
  const clean = Object.fromEntries(Object.entries(counts).filter(([, v]) => validCount(v) !== null).map(([k, v]) => [k, Number(v)]));
  return { date, counts: clean };
}

export function countUse(usage: UsageDay | null, key: string, today: string): UsageDay {
  const counts = usage?.date === today ? usage.counts : {};
  return { date: today, counts: { ...counts, [key]: (counts[key] ?? 0) + 1 } };
}

export function usedToday(usage: UsageDay | null, key: string, today: string): number {
  return usage?.date === today ? usage.counts[key] ?? 0 : 0;
}

export interface UsageView {
  used: number;
  /** Null when the daily allowance for this model is not known. */
  limit: number | null;
  left: number | null;
}

export function usageView(used: number, limit: number | null): UsageView {
  return { used, limit, left: limit === null ? null : Math.max(0, limit - used) };
}
