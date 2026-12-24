import { Injectable, signal } from '@angular/core';

/** The parts of the browser speech API this app uses (Chrome, Edge and Safari have it). */
interface SpeechResultLike { readonly isFinal: boolean; readonly 0: { readonly transcript: string } }
interface SpeechEventLike { readonly resultIndex: number; readonly results: { readonly length: number; readonly [i: number]: SpeechResultLike } }
interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
}
type RecognizerClass = new () => Recognizer;

export const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'Allow the microphone for this site to use voice typing.',
  'service-not-allowed': 'Voice typing is turned off in this browser.',
  'no-speech': 'No speech heard. Try again.',
  'audio-capture': 'No microphone found.',
  network: 'Voice typing needs an internet connection in this browser.',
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
  private active?: Recognizer;

  start(id: string, onText: (text: string) => void, lang = typeof navigator === 'undefined' ? 'en-IN' : navigator.language || 'en-IN'): void {
    if (!this.Recognition) return;
    this.stop();
    const recognizer = new this.Recognition();
    recognizer.lang = lang;
    recognizer.continuous = true;
    recognizer.interimResults = false;
    recognizer.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result.isFinal ? result[0].transcript.trim() : '';
        if (text) onText(text);
      }
    };
    recognizer.onerror = (event) => this.error.set(SPEECH_ERRORS[event.error] ?? 'Voice typing stopped.');
    recognizer.onend = () => {
      if (this.active === recognizer) {
        this.active = undefined;
        this.listeningId.set('');
      }
    };
    this.error.set('');
    this.active = recognizer;
    this.listeningId.set(id);
    try {
      recognizer.start();
    } catch {
      this.active = undefined;
      this.listeningId.set('');
      this.error.set('Voice typing could not start.');
    }
  }

  stop(): void {
    const recognizer = this.active;
    this.active = undefined;
    this.listeningId.set('');
    recognizer?.stop();
  }
}
