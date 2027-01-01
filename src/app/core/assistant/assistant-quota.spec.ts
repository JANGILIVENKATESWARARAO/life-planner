import { describe, expect, it } from 'vitest';
import { countUse, groqDailyQuota, isOpenRouterFreeModel, knownDailyLimit, openRouterDailyQuota, readUsage, usageKey, usageView, usedToday } from './assistant-quota';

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

  it('counts requests per model for today only, and knows the published free allowance', () => {
    const key = usageKey('groq', 'openai/gpt-oss-120b');
    let usage = countUse(null, key, '2027-01-01');
    usage = countUse(usage, key, '2027-01-01');
    usage = countUse(usage, usageKey('groq', 'openai/gpt-oss-20b'), '2027-01-01');
    expect(usedToday(usage, key, '2027-01-01')).toBe(2);
    expect(usedToday(usage, key, '2027-01-02')).toBe(0);
    expect(countUse(usage, key, '2027-01-02')).toEqual({ date: '2027-01-02', counts: { [key]: 1 } });
    expect(knownDailyLimit('groq', 'qwen/qwen3.8-27b')).toBe(100);
    expect(knownDailyLimit('gemini', 'gemini-3.8-flash')).toBeNull();
    expect(usageView(2, 100)).toEqual({ used: 2, limit: 100, left: 98 });
    expect(usageView(130, 100).left).toBe(0);
    expect(usageView(5, null)).toEqual({ used: 5, limit: null, left: null });
    expect(readUsage({ date: '2027-01-01', counts: { [key]: 3, bad: -1 } })).toEqual({ date: '2027-01-01', counts: { [key]: 3 } });
    expect(readUsage('nonsense')).toBeNull();
  });
});
