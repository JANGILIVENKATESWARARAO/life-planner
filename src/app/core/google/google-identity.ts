/* The parts of Google Identity Services used for browser-only sign-in. */
export interface GoogleTokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string; scope?: string; }
export interface GoogleTokenClient { requestAccessToken(options?: { prompt?: string; login_hint?: string }): void; }
export interface GoogleIdentity {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string; scope: string; include_granted_scopes?: boolean;
        callback: (response: GoogleTokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }): GoogleTokenClient;
      hasGrantedAllScopes(response: GoogleTokenResponse, ...scopes: string[]): boolean;
      revoke(token: string, done?: () => void): void;
    };
  };
}

const GIS_URL = 'https://accounts.google.com/gsi/client';
let loading: Promise<GoogleIdentity> | undefined;

/** Loads Google's sign-in script once. Shared by every Google feature in the planner. */
export function loadGoogleIdentity(): Promise<GoogleIdentity> {
  const existing = (globalThis as { google?: GoogleIdentity }).google;
  if (existing?.accounts?.oauth2) return Promise.resolve(existing);
  if (typeof document === 'undefined') return Promise.reject(new Error('Google sign-in needs a browser.'));
  loading ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const ready = () => {
      const google = (globalThis as { google?: GoogleIdentity }).google;
      if (google?.accounts?.oauth2) resolve(google);
      else {
        loading = undefined;
        reject(new Error('Google sign-in did not load.'));
      }
    };
    const present = document.querySelector<HTMLScriptElement>(`script[src="${GIS_URL}"]`);
    if (present) {
      present.addEventListener('load', ready, { once: true });
      present.addEventListener('error', () => { loading = undefined; reject(new Error('Could not reach Google. Check your internet connection.')); }, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    script.onload = ready;
    script.onerror = () => {
      loading = undefined;
      reject(new Error('Could not reach Google. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}
