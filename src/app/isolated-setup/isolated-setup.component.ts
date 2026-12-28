import { Component, inject, signal } from '@angular/core';
import { ThemeService } from '../core/storage/theme.service';
import { ButtonComponent } from '../ui/button/button.component';
import { InputComponent } from '../ui/input/input.component';
import { handleAuthCallback, logout as browserLogout } from '@netlify/identity';

interface SetupStatus { googleConnected: boolean; sheetLinked: boolean }
const callbackMessages: Readonly<Record<string, string>> = {
  expired: 'That Google request expired. Start again.',
  'sign-in-required': 'Sign in again before connecting Google.',
  cancelled: 'Google setup was cancelled.',
  failed: 'Google could not connect. Try again.',
  'missing-permission': 'Allow access to the selected files and try again.',
  'different-google-account': 'Use the Google account that owns your linked sheet.',
};

@Component({
  selector: 'app-root',
  imports: [ButtonComponent, InputComponent],
  templateUrl: './isolated-setup.component.html',
  styleUrl: './isolated-setup.component.scss',
})
export class IsolatedSetupComponent {
  readonly phase = signal<'loading' | 'unavailable' | 'sign-in' | 'sign-up' | 'signed-in' | 'setup'>('loading');
  readonly status = signal<SetupStatus | null>(null);
  readonly email = signal('');
  readonly password = signal('');
  readonly repeatPassword = signal('');
  readonly busy = signal(false);
  readonly leaving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  private active?: Promise<void>;

  constructor() {
    inject(ThemeService);
    const url = new URL(window.location.href);
    const fragment = new URLSearchParams(url.hash.slice(1));
    const confirmations = fragment.getAll('confirmation_token');
    let fragmentFields = 0;
    fragment.forEach(() => { fragmentFields += 1; });
    const confirmation = confirmations.length === 1 && fragmentFields === 1 &&
      /^[A-Za-z0-9._~-]{8,2048}$/.test(confirmations[0]);
    if (confirmations.length && !confirmation) {
      url.hash = '';
      window.history.replaceState(null, '', url);
      this.phase.set('sign-in');
      this.error.set('Could not verify your email. Request a new link and try again.');
      return;
    }
    const result = url.searchParams.get('google');
    if (result !== null) {
      if (Object.hasOwn(callbackMessages, result)) this.error.set(callbackMessages[result]);
      url.searchParams.delete('google');
      window.history.replaceState(null, '', url);
    }
    void this.run(async () => {
      if (confirmation) {
        try {
          const callback = await handleAuthCallback();
          if (callback?.type !== 'confirmation' || !callback.user?.id) throw new Error('Verification failed.');
          // Identity signs in automatically on verification. Clear that session
          // and ask for a normal sign-in rather than trusting a followed link.
          await this.clearAccount();
          this.phase.set('sign-in');
          this.notice.set('Your email is verified. Sign in to continue.');
        } catch {
          this.phase.set('sign-in');
          throw new Error('Email verification could not finish. Try signing in or request a new link.');
        } finally {
          // Do not leave the one-time token in browser history after processing.
          const cleaned = new URL(window.location.href);
          cleaned.hash = '';
          window.history.replaceState(null, '', cleaned);
        }
        return;
      }
      await this.load();
    });
  }

  async signIn(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.email().trim() || !this.password()) {
      this.error.set('Enter your email and password.');
      return;
    }
    await this.run(async () => {
      const credentials = { email: this.email(), password: this.password() };
      this.password.set('');
      const response = await this.request('/auth/sign-in', credentials);
      if (!response.ok) throw new Error(response.status === 429 ? 'Too many attempts. Try again later.' :
        response.status === 503 ? 'Sign-in is unavailable. Try again.' : 'Could not sign in. Check your details and invitation.');
      await this.load();
    }, true);
  }

  showAuth(phase: 'sign-in' | 'sign-up'): void {
    if (this.busy() || this.leaving()) return;
    this.password.set('');
    this.repeatPassword.set('');
    this.error.set('');
    this.notice.set('');
    this.phase.set(phase);
  }

  async signUp(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.email().trim() || this.password().length < 8 || this.password() !== this.repeatPassword()) {
      this.error.set('Enter an email, use at least 8 characters, and make sure both passwords match.');
      return;
    }
    await this.run(async () => {
      const body = { email: this.email(), password: this.password() };
      this.password.set('');
      this.repeatPassword.set('');
      const response = await this.request('/auth/sign-up', body);
      if (response.status === 429) throw new Error('Too many attempts. Try again later.');
      if (response.status === 503) throw new Error('Sign-up is not available yet.');
      if (!response.ok) throw new Error('Could not complete sign-up. Check your details and try again.');
      this.phase.set('sign-in');
      this.notice.set('If this address can be registered, check your email for a verification link.');
    }, true);
  }

  async connectGoogle(): Promise<void> {
    await this.run(async () => {
      const response = await this.request('/google/start', {});
      if (!response.ok) throw new Error('Could not start Google setup. Try again.');
      const data = await response.json() as { authorizationUrl?: string };
      const url = new URL(data.authorizationUrl ?? '');
      if (url.origin !== 'https://accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth') {
        throw new Error('Could not start Google setup. Try again.');
      }
      if (!this.leaving()) window.location.assign(url);
    }, true);
  }

  async createSheet(): Promise<void> {
    await this.run(async () => {
      const response = await this.request('/setup/sheet', { mode: 'create' });
      if (!response.ok) throw new Error('Could not create a linked sheet. Refresh setup before trying again.');
      await this.load();
    }, true);
  }

  async continueAsGuest(): Promise<void> {
    if (this.leaving()) return;
    this.leaving.set(true);
    this.error.set('');
    try {
      // Let pending requests settle before cancellation; the backend also
      // checks responses that finish after a cancellation in another tab.
      await this.active;
      if (this.phase() === 'setup') {
        const response = await this.request('/setup/cancel', {});
        if (!response.ok) throw new Error('Could not cancel Google setup. Try again.');
      }
      if (this.phase() === 'setup' || this.phase() === 'signed-in') {
        await this.clearAccount();
      }
      this.password.set('');
      this.repeatPassword.set('');
      window.location.assign('/sample');
    } catch {
      this.error.set('Could not cancel Google setup. Try again.');
      this.leaving.set(false);
    }
  }

  async signOut(): Promise<void> {
    await this.run(async () => {
      await this.clearAccount();
      this.status.set(null);
      this.phase.set('sign-in');
    }, true);
  }

  private async clearAccount(): Promise<void> {
    await browserLogout();
    const response = await this.request('/auth/sign-out', {});
    if (!response.ok) throw new Error('Could not sign out. Try again.');
  }

  private async load(): Promise<void> {
    const response = await this.request('/auth/session');
    if (!response.ok) { this.phase.set('unavailable'); return; }
    const { signedIn } = await response.json() as { signedIn: boolean };
    if (!signedIn) { this.phase.set('sign-in'); return; }
    // Account sign-in is separate from Google linking, which is not enabled yet.
    this.phase.set('signed-in');
  }

  private async run(action: () => Promise<void>, clear = false): Promise<void> {
    if (this.busy() || this.leaving()) return;
    this.busy.set(true);
    if (clear) { this.error.set(''); this.notice.set(''); }
    this.active = Promise.resolve().then(action).catch((error: unknown) => {
      if (this.phase() === 'loading') this.phase.set('unavailable');
      if (!this.leaving()) this.error.set(error instanceof TypeError ? 'Could not reach the test site. Try again.' :
        error instanceof Error ? error.message : 'Something went wrong. Try again.');
    });
    try { await this.active; } finally { this.active = undefined; this.busy.set(false); }
  }

  private request(path: string, body?: object): Promise<Response> {
    return fetch(`/api/v2${path}`, {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      ...(body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }),
    });
  }
}
