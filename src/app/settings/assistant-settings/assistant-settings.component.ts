import { Component, computed, inject, input, signal } from '@angular/core';
import { PROVIDERS, ProviderId, keyFor } from '../../core/assistant/assistant';
import { AssistantService } from '../../core/assistant/assistant.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { InputComponent } from '../../ui/input/input.component';
import { SelectComponent } from '../../ui/select/select.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

/** Pick a free AI provider, paste its key and choose a model. Used in Settings and on the Assistant page. */
@Component({
  selector: 'app-assistant-settings',
  imports: [ButtonComponent, IconComponent, InputComponent, SelectComponent, ToggleComponent],
  templateUrl: './assistant-settings.component.html',
  styleUrl: './assistant-settings.component.scss',
  host: { class: 'grid min-w-0 content-start gap-4' },
})
export class AssistantSettingsComponent {
  readonly assistant = inject(AssistantService);
  private readonly deletion = inject(DeleteConfirmService);
  removeKey(): void {
    this.deletion.ask('Remove assistant key?', 'Remove this key from this browser?', () => this.assistant.setKey(''));
  }
  /** Shorter version for the Assistant page, before the first question. */
  readonly compact = input(false);

  readonly providerChoices = PROVIDERS.map((p) => ({ value: p.id, label: p.label }));
  readonly models = signal<string[]>([]);
  readonly modelsFor = signal<ProviderId | ''>('');
  readonly loadingModels = signal(false);
  readonly modelNote = signal('');
  readonly key = computed(() => keyFor(this.assistant.settings()));
  readonly modelChoices = computed(() => {
    const current = this.assistant.model();
    const list = this.modelsFor() === this.assistant.settings().provider ? this.models() : [];
    return (list.includes(current) ? list : [current, ...list]).map((m) => ({ value: m, label: m }));
  });
  readonly hasList = computed(() => this.modelsFor() === this.assistant.settings().provider && this.models().length > 0);

  setProvider(id: string): void {
    this.assistant.setProvider(id as ProviderId);
    this.modelNote.set('');
  }

  async loadModels(): Promise<void> {
    this.loadingModels.set(true);
    this.modelNote.set('');
    try {
      const list = await this.assistant.loadModels();
      this.models.set(list);
      this.modelsFor.set(this.assistant.settings().provider);
      this.modelNote.set(list.length ? `${list.length} models found.` : 'No chat models were found for this key.');
    } catch (error) {
      this.modelNote.set(error instanceof Error ? error.message : 'Could not load the models.');
    } finally {
      this.loadingModels.set(false);
    }
  }
}
