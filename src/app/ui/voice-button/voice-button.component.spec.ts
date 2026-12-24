import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SpeechService } from '../../core/speech/speech.service';
import { VoiceButtonComponent } from './voice-button.component';

class FakeRecognition {
  static last?: FakeRecognition;
  lang = ''; continuous = false; interimResults = true;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { FakeRecognition.last = this; }
  start(): void {}
  stop(): void { this.onend?.(); }
}

describe('VoiceButtonComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends finished speech as text and stops on a second click', () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    const fixture = TestBed.createComponent(VoiceButtonComponent);
    expect(TestBed.inject(SpeechService).supported).toBe(true);
    const heard: string[] = [];
    fixture.componentInstance.heard.subscribe((t) => heard.push(t));
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    FakeRecognition.last!.onresult!({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: ' buy milk ' } } } });
    expect(heard).toEqual(['buy milk']);
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('joinSpoken', () => {
  it('adds one space between typed and spoken words', async () => {
    const { joinSpoken } = await import('./voice-button.component');
    expect(joinSpoken('', 'hello')).toBe('hello');
    expect(joinSpoken('call', 'mom')).toBe('call mom');
    expect(joinSpoken('call ', 'mom')).toBe('call mom');
  });
});
