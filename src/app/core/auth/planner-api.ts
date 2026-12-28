/** Small helpers for the planner's own server (Netlify Functions). */

export const AUTH_URL = '/api/auth';
export const CONFIG_URL = '/api/config';

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface ApiAnswer<T> { ok: boolean; status: number; body: T & { error?: string; message?: string }; }

/** Sends JSON to the planner server. Never throws: a network problem comes back as status 0. */
export async function callApi<T = Record<string, never>>(fetcher: Fetcher, url: string, init: RequestInit = {}): Promise<ApiAnswer<T>> {
  try {
    const response = await fetcher(url, {
      ...init,
      credentials: 'same-origin',
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    });
    const body = (await response.json().catch(() => ({}))) as ApiAnswer<T>['body'];
    return { ok: response.ok, status: response.status, body };
  } catch {
    return { ok: false, status: 0, body: {} as ApiAnswer<T>['body'] };
  }
}

/** A plain message for a failed call. */
export function apiProblem(answer: ApiAnswer<unknown>, fallback: string): string {
  if (answer.status === 0) return 'Could not reach the planner server. Check your internet connection.';
  if (answer.status === 404) return 'The planner server is not running here. Use the Netlify site, or run "netlify dev" on your computer.';
  return answer.body.error || fallback;
}
