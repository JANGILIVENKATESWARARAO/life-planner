import { Component, OnDestroy, computed, inject, input, output } from '@angular/core';
import { SpeechService } from '../../core/speech/speech.service';
import { IconComponent } from '../icon/icon.component';

/** Adds spoken words to typed text with one space between them. */
export function joinSpoken(text: string, spoken: string): string {
  const words = spoken.trim();
  if (!words) return text;
  return !text || /\s$/.test(text) ? text + words : `${text} ${words}`;
}

let nextId = 0;

/** A microphone button. Speak, and each finished sentence is sent out as text. Shows help when the browser cannot do it. */
@Component({
  selector: 'ui-voice-button',
  imports: [IconComponent],
  templateUrl: './voice-button.component.html',
  styleUrl: './voice-button.component.scss',
  host: { class: 'contents' },
})
export class VoiceButtonComponent implements OnDestroy {
  readonly speech = inject(SpeechService);
  /** What the words go into, for the button label: "note", "question". */
  readonly target = input('text');
  readonly heard = output<string>();
  private readonly id = `voice-${++nextId}`;
  readonly listening = computed(() => this.speech.listeningId() === this.id);

  readonly ownsStatus = computed(() => this.speech.statusId() === this.id);

  toggle(): void {
    if (this.listening()) this.speech.stop();
    else this.speech.start(this.id, (text) => this.heard.emit(text));
  }
  ngOnDestroy(): void {
    this.speech.cancel(this.id);
  }
}
