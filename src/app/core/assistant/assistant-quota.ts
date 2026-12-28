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
