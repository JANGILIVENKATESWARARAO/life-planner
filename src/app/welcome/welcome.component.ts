import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { PlannerAuthService } from '../core/auth/planner-auth.service';
import { PlannerStore } from '../core/storage/planner-store.service';
import { ButtonComponent } from '../ui/button/button.component';
import { InputComponent } from '../ui/input/input.component';

export const CURRENCIES = [
  { value: 'INR', label: 'Indian rupee (₹)' }, { value: 'USD', label: 'US dollar ($)' },
  { value: 'EUR', label: 'Euro (€)' }, { value: 'GBP', label: 'British pound (£)' },
];

/** choose: user or guest · user: sign in · forgot: ask for a code · reset: enter the code and a new password */
export type WelcomeStep = 'choose' | 'user' | 'forgot' | 'reset';

@Component({
  selector: 'app-welcome', imports: [ButtonComponent, InputComponent],
  templateUrl: './welcome.component.html', styleUrl: './welcome.component.scss', host: { class: 'block' },
})
export class WelcomeComponent {
  private readonly store = inject(PlannerStore);
  private resendUntil = 0;
  private resendInterval?: ReturnType<typeof setInterval>;
  readonly resendSeconds = signal(0);
  readonly auth = inject(PlannerAuthService);
  readonly step = signal<WelcomeStep>('choose');
  readonly username = signal('');
  readonly password = signal('');
  readonly email = signal('');
  readonly code = signal('');
  readonly newPassword = signal('');
  readonly repeatPassword = signal('');
  readonly mismatch = computed(() => Boolean(this.repeatPassword()) && this.newPassword() !== this.repeatPassword());
  readonly canReset = computed(() => /^\d{6}$/.test(this.code().replace(/\s+/g, '')) && this.newPassword().length >= 8 && this.newPassword() === this.repeatPassword());

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.resendInterval));
  }

  private startResendTimer(): void {
    clearInterval(this.resendInterval);
    this.resendUntil = Date.now() + 60_000;
    this.resendSeconds.set(60);
    this.resendInterval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((this.resendUntil - Date.now()) / 1000));
      this.resendSeconds.set(remaining);
      if (!remaining) clearInterval(this.resendInterval);
    }, 1000);
  }

  go(step: WelcomeStep): void {
    this.auth.clearMessages();
    this.password.set('');
    this.newPassword.set('');
    this.repeatPassword.set('');
    if (step !== 'reset') this.code.set('');
    this.step.set(step);
  }

  async signIn(event: Event): Promise<void> {
    event.preventDefault();
    if (this.auth.busy() || !this.username().trim() || !this.password()) return;
    const password = this.password();
    this.password.set('');
    await this.auth.login(this.username().trim(), password);
  }

  async sendCode(event: Event): Promise<void> {
    event.preventDefault();
    const email = this.email().trim();
    if (this.auth.busy() || !email || Date.now() < this.resendUntil) return;
    if (await this.auth.forgot(email)) {
      const notice = this.auth.notice();
      this.startResendTimer();
      this.code.set('');
      this.go('reset');
      this.auth.notice.set(notice);
    }
  }

  async resetPassword(event: Event): Promise<void> {
    event.preventDefault();
    if (this.auth.busy() || !this.canReset()) return;
    const password = this.newPassword();
    this.newPassword.set('');
    this.repeatPassword.set('');
    await this.auth.reset(this.email().trim(), this.code().replace(/\s+/g, ''), password);
  }

  guest(): void { this.store.beginSession('guest'); }
}
