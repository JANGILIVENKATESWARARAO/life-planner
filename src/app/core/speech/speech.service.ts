import { Injectable, signal } from '@angular/core';

/** The parts of the browser speech API this app uses (Chrome, Edge and Safari have it). */
interface SpeechResultLike { readonly isFinal: boolean; readonly 0: { readonly transcript: string } }
interface SpeechEventLike { readonly resultIndex: number; readonly results: { readonly length: number; readonly [i: number]: SpeechResultLike } }
interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
}
type RecognizerClass = new () => Recognizer;

export const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'Allow the microphone for this site to use voice typing.',
  'service-not-allowed': 'Voice typing is turned off in this browser.',
  'no-speech': 'No speech heard. Try again.',
  'audio-capture': 'No microphone found.',
  network: 'The browser could not reach its speech service. Check your connection or use system dictation.',
};

/**
 * Voice to text with the browser's own speech recognition. Only one box listens at a time.
 * Chrome and Edge send the audio to their speech service to turn it into text.
 */
@Injectable({ providedIn: 'root' })
export class SpeechService {
  private readonly Recognition: RecognizerClass | undefined = typeof window === 'undefined' ? undefined
    : ((window as unknown as Record<string, RecognizerClass | undefined>)['SpeechRecognition']
      ?? (window as unknown as Record<string, RecognizerClass | undefined>)['webkitSpeechRecognition']);
  readonly supported = Boolean(this.Recognition);
  /** Which voice button is listening, or '' when none. */
  readonly listeningId = signal('');
  readonly error = signal('');
  readonly statusId = signal('');
  readonly preview = signal('');
  readonly state = signal<'idle' | 'starting' | 'listening' | 'finishing'>('idle');
  private active?: Recognizer;
  private timeout?: ReturnType<typeof setTimeout>;

  start(id: string, onText: (text: string) => void, lang = typeof navigator === 'undefined' ? 'en-IN' : navigator.language || 'en-IN'): void {
    this.cancel(this.statusId());
    this.statusId.set(id);
    if (!this.Recognition) {
      this.error.set('This browser does not support in-app dictation. Use your system dictation instead.');
      return;
    }
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      this.error.set('Open the planner over HTTPS or localhost to use the microphone.');
      return;
    }
    let recognizer: Recognizer;
    try { recognizer = new this.Recognition(); }
    catch { this.error.set('The browser could not open voice typing.'); return; }
    let heard = false;
    recognizer.lang = lang;
    // Single-phrase sessions also work on browsers that do not support continuous speech.
    recognizer.continuous = false;
    recognizer.interimResults = true;
    recognizer.onstart = () => {
      if (this.active !== recognizer || this.state() !== 'starting') return;
      this.clearTimeout();
      this.state.set('listening');
    };
    recognizer.onresult = (event) => {
      if (this.active !== recognizer) return;
      const preview: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript.trim();
        if (!text) continue;
        if (result.isFinal) { heard = true; onText(text); }
        else preview.push(text);
      }
      this.preview.set(preview.join(' '));
    };
    recognizer.onerror = (event) => {
      if (this.active !== recognizer) return;
      this.error.set(SPEECH_ERRORS[event.error] ?? 'Voice typing stopped. Try again or use system dictation.');
      this.finish();
    };
    recognizer.onend = () => {
      if (this.active !== recognizer) return;
      if (!heard) this.error.set(SPEECH_ERRORS['no-speech']);
      this.finish();
    };
    this.active = recognizer;
    this.listeningId.set(id);
    this.state.set('starting');
    this.timeout = setTimeout(() => this.expire('The microphone did not start. Check this site’s microphone permission.'), 15000);
    try { recognizer.start(); }
    catch { this.expire('Voice typing could not start. Check microphone permissions and try again.'); }
  }

  stop(): void {
    const recognizer = this.active;
    if (!recognizer || this.state() === 'finishing') return;
    // Keep receiving results until onend: some browsers deliver the final words only after stop().
    this.clearTimeout();
    this.state.set('finishing');
    this.timeout = setTimeout(() => this.expire('Voice typing did not finish. Try a shorter phrase.'), 5000);
    try { recognizer.stop(); } catch { this.expire('Voice typing could not finish. Try again.'); }
  }

  cancel(id: string): void {
    if (this.statusId() !== id) return;
    const recognizer = this.active;
    this.finish();
    this.statusId.set('');
    this.error.set('');
    try { recognizer?.stop(); } catch { /* Already stopped. */ }
  }

  private expire(message: string): void {
    const recognizer = this.active;
    this.error.set(message);
    this.finish();
    try { recognizer?.stop(); } catch { /* Already stopped. */ }
  }
  private clearTimeout(): void {
    clearTimeout(this.timeout);
    this.timeout = undefined;
  }
  private finish(): void {
    this.clearTimeout();
    this.active = undefined;
    this.listeningId.set('');
    this.preview.set('');
    this.state.set('idle');
  }
}
