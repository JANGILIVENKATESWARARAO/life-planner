import { describe, expect, it } from 'vitest';
import { groqDailyQuota, isOpenRouterFreeModel, openRouterDailyQuota } from './assistant-quota';

describe('provider daily request quotas', () => {
  it('reads Groq daily request headers, including zero remaining', () => {
    const headers = new Headers({ 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '0' });
    expect(groqDailyQuota(headers)).toEqual({ limit: 100, remaining: 0, source: 'groq-response' });
  });

  it('does not invent counts when headers are hidden or malformed', () => {
    expect(groqDailyQuota(new Headers())).toBeNull();
    expect(groqDailyQuota(new Headers({ 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '-1' }))).toBeNull();
    expect(groqDailyQuota(new Headers({ 'x-ratelimit-limit-requests': '3', 'x-ratelimit-remaining-requests': '4' }))).toBeNull();
  });

  it('reads OpenRouter free-model requests, not dollar credit limits', () => {
    expect(openRouterDailyQuota({ data: { limit_remaining: 20, free_model_daily_requests: { limit: 50, remaining: 12 } } }))
      .toEqual({ limit: 50, remaining: 12, source: 'openrouter-free' });
    expect(openRouterDailyQuota({ data: { limit_remaining: 20 } })).toBeNull();
    expect(openRouterDailyQuota({ data: { free_model_daily_requests: { limit: 50, remaining: null } } })).toBeNull();
    expect(isOpenRouterFreeModel('openrouter/free')).toBe(true);
    expect(isOpenRouterFreeModel('vendor/model:free')).toBe(true);
    expect(isOpenRouterFreeModel('vendor/model')).toBe(false);
  });
});
