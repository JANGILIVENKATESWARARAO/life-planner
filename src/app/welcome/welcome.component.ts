import { Component, inject, signal } from '@angular/core';
import { PlannerAuthService } from '../core/auth/planner-auth.service';
import { PlannerStore } from '../core/storage/planner-store.service';
import { ButtonComponent } from '../ui/button/button.component';
import { InputComponent } from '../ui/input/input.component';

export const CURRENCIES = [
  { value: 'INR', label: 'Indian rupee (₹)' }, { value: 'USD', label: 'US dollar ($)' },
  { value: 'EUR', label: 'Euro (€)' }, { value: 'GBP', label: 'British pound (£)' },
];

@Component({
  selector: 'app-welcome', imports: [ButtonComponent, InputComponent],
  templateUrl: './welcome.component.html', styleUrl: './welcome.component.scss', host: { class: 'block' },
})
export class WelcomeComponent {
  private readonly store = inject(PlannerStore);
  readonly auth = inject(PlannerAuthService);
  readonly choice = signal<'choose' | 'user'>('choose');
  readonly username = signal('');
  readonly password = signal('');

  chooseUser(): void {
    this.auth.error.set('');
    this.choice.set('user');
  }
  async signIn(event: Event): Promise<void> {
    event.preventDefault();
    if (this.auth.busy() || !this.username().trim() || !this.password()) return;
    const password = this.password();
    this.password.set('');
    await this.auth.login(this.username().trim(), password);
  }
  guest(): void { this.store.beginSession('guest'); }
}
