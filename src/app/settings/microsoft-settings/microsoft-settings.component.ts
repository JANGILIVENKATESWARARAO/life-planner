import { Component, inject } from '@angular/core';
import { TONES, Tone } from '../../core/domain/model';
import { MicrosoftCalendarService } from '../../core/microsoft/microsoft-calendar.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

@Component({
  selector: 'app-microsoft-settings',
  imports: [ButtonComponent, IconComponent, InputComponent, ToggleComponent],
  templateUrl: './microsoft-settings.component.html',
  styleUrl: './microsoft-settings.component.scss',
  host: { class: 'grid content-start gap-4' },
})
export class MicrosoftSettingsComponent {
  readonly microsoft = inject(MicrosoftCalendarService);
  private readonly deletion = inject(DeleteConfirmService);
  removeAccount(id: string, label: string): void {
    this.deletion.ask('Remove Microsoft account?', `Remove "${label || 'this account'}" from the planner? Your calendar is not deleted.`, () => this.microsoft.remove(id));
  }
  readonly tones = TONES;
  toneOf(tone: Tone): string { return `var(--color-${tone})`; }
}
