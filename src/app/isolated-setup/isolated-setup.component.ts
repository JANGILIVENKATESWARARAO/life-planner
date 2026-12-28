import { Component, inject, signal } from '@angular/core';
import { ThemeService } from '../core/storage/theme.service';
import { ButtonComponent } from '../ui/button/button.component';
import { InputComponent } from '../ui/input/input.component';
import { TEST_V2_ORIGIN } from './isolated-site';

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
  readonly phase = signal<'loading' | 'unavailable' | 'sign-in' | 'invite' | 'setup'>('loading');
  readonly status = signal<SetupStatus | null>(null);
  readonly email = signal('');
  readonly password = signal('');
  readonly repeatPassword = signal('');
  readonly busy = signal(false);
  readonly leaving = signal(false);
  readonly error = signal('');
  private inviteToken = '';
  private active?: Promise<void>;

  constructor() {
    inject(ThemeService);
    const url = new URL(window.location.href);
    if (url.origin === TEST_V2_ORIGIN) {
      // The shared Netlify project is for guest preview only. Do not read or
      // send sign-in credentials, an invitation token, or a Google setup request.
      if (url.hash || url.search) {
        url.hash = '';
        url.search = '';
        window.history.replaceState(null, '', url);
      }
      this.phase.set('unavailable');
      return;
    }
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (fragment.has('invite_token')) {
      this.inviteToken = fragment.get('invite_token') ?? '';
      url.hash = '';
      window.history.replaceState(null, '', url);
    }
    const result = url.searchParams.get('google');
    if (result !== null) {
      if (Object.hasOwn(callbackMessages, result)) this.error.set(callbackMessages[result]);
      url.searchParams.delete('google');
      window.history.replaceState(null, '', url);
    }
    void this.run(() => this.load());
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

  async acceptInvite(event: Event): Promise<void> {
    event.preventDefault();
    if (this.password().length < 8 || this.password() !== this.repeatPassword()) {
      this.error.set('Use at least 8 characters and make sure both passwords match.');
      return;
    }
    await this.run(async () => {
      const body = { token: this.inviteToken, password: this.password() };
      this.password.set('');
      this.repeatPassword.set('');
      const response = await this.request('/auth/accept-invite', body);
      if (response.status === 429) throw new Error('Too many attempts. Try again later.');
      if (response.status === 503) throw new Error('Invitation service is unavailable. Try again.');
      if (!response.ok) throw new Error('Could not accept the invitation. Check the link or ask for a new one.');
      this.inviteToken = '';
      await this.load();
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
      window.location.assign('/sample');
    } catch {
      this.error.set('Could not cancel Google setup. Try again.');
      this.leaving.set(false);
    }
  }

  async signOut(): Promise<void> {
    await this.run(async () => {
      const response = await this.request('/auth/sign-out', {});
      if (!response.ok) throw new Error('Could not sign out. Try again.');
      this.status.set(null);
      this.phase.set(this.inviteToken ? 'invite' : 'sign-in');
    }, true);
  }

  private async load(): Promise<void> {
    const response = await this.request('/auth/session');
    if (!response.ok) { this.phase.set('unavailable'); return; }
    const { signedIn } = await response.json() as { signedIn: boolean };
    if (!signedIn) { this.phase.set(this.inviteToken ? 'invite' : 'sign-in'); return; }
    this.phase.set('setup');
    const status = await this.request('/setup/status');
    if (status.status === 401) { this.phase.set('sign-in'); return; }
    if (!status.ok) throw new Error('Could not check your Google setup. Reload to try again.');
    this.status.set(await status.json() as SetupStatus);
  }

  private async run(action: () => Promise<void>, clear = false): Promise<void> {
    if (this.busy() || this.leaving()) return;
    this.busy.set(true);
    if (clear) this.error.set('');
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
