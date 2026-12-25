import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SUGGESTED_PROMPTS } from '../../core/assistant/assistant';
import { ActionResult } from '../../core/assistant/assistant-actions';
import { AssistantService } from '../../core/assistant/assistant.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { DeleteConfirmService } from '../../shared/delete-confirm.service';
import { NotebookFocusService } from '../notebook-block/notebook-focus.service';
import { AssistantSettingsComponent } from '../../settings/assistant-settings/assistant-settings.component';
import { MarkdownViewComponent } from '../../shared/markdown-view/markdown-view.component';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { TextareaComponent } from '../../ui/textarea/textarea.component';
import { ToggleComponent } from '../../ui/toggle/toggle.component';

/**
 * A chat with the AI service you picked. Enter sends, Shift+Enter adds a line.
 * It can also create notes and items and mark things done; each change shows with Open and Undo.
 */
import { VoiceButtonComponent, joinSpoken } from '../../ui/voice-button/voice-button.component';

@Component({
  selector: 'app-assistant-block',
  imports: [AssistantSettingsComponent, ButtonComponent, IconComponent, MarkdownViewComponent, RouterLink, TextareaComponent, ToggleComponent, VoiceButtonComponent],
  templateUrl: './assistant-block.component.html',
  styleUrl: './assistant-block.component.scss',
  host: { class: 'block' },
})
export class AssistantBlockComponent {
  readonly assistant = inject(AssistantService);
  private readonly deletion = inject(DeleteConfirmService);
  clearChat(): void {
    this.deletion.ask('Clear chat?', 'Delete the messages in this chat?', () => this.assistant.clear(), 'Clear chat');
  }
  private readonly store = inject(PlannerStore);
  private readonly router = inject(Router);
  private readonly records = inject(RecordDialogService);
  private readonly notebookFocus = inject(NotebookFocusService);
  readonly suggestions = SUGGESTED_PROMPTS;
  readonly draft = signal('');
  readonly showSetup = signal(false);
  readonly lastIsError = computed(() => this.assistant.messages().at(-1)?.error === true && !this.assistant.busy());
  readonly serviceLabel = computed(() => this.assistant.provider().label.replace(/ \(.*\)$/, ''));
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    // Keep the newest words in view while an answer streams in, unless you scrolled up to read.
    effect(() => {
      this.assistant.messages();
      const el = this.scroller()?.nativeElement;
      if (!el) return;
      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
      if (nearBottom || this.assistant.busy()) queueMicrotask(() => el.scrollTo({ top: el.scrollHeight }));
    });
  }

  dictate(spoken: string): void {
    this.draft.update((text) => joinSpoken(text, spoken));
  }
  send(text = this.draft()): void {
    if (!text.trim() || this.assistant.busy() || !this.assistant.ready()) return;
    this.draft.set('');
    void this.assistant.send(text);
  }

  /** Opens what the assistant made: a note in the Notebook, anything else in the item editor. */
  openResult(result: ActionResult): void {
    if (result.kind === 'note') {
      const block = (this.store.data()?.blocks ?? []).find((b) => b.type === 'notebook' && b.collectionId === result.collectionId);
      this.notebookFocus.open(result.recordId);
      void this.router.navigate(['/p', block?.pageId ?? 'p-notebook']);
    } else {
      this.records.edit(result.collectionId, result.recordId);
    }
  }

  openLabel(result: ActionResult): string {
    return result.kind === 'note' ? 'Open note' : 'Open';
  }

  time(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
}
