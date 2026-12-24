import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SpeechService } from '../../core/speech/speech.service';
import { VoiceButtonComponent } from './voice-button.component';

class FakeRecognition {
  static last?: FakeRecognition;
  lang = ''; continuous = false; interimResults = true;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { FakeRecognition.last = this; }
  start(): void { this.onstart?.(); }
  stop(): void { this.onend?.(); }
}

describe('VoiceButtonComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends finished speech as text and stops on a second click', () => {
    vi.stubGlobal('SpeechRecognition', undefined);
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

  it('shows a visible permission error only on the button that started dictation', () => {
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    const fixture = TestBed.createComponent(VoiceButtonComponent);
    const other = TestBed.createComponent(VoiceButtonComponent);
    fixture.detectChanges();
    other.detectChanges();
    fixture.componentInstance.toggle();
    FakeRecognition.last!.onerror!({ error: 'not-allowed' });
    fixture.detectChanges();
    other.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Allow the microphone');
    expect(other.nativeElement.textContent).not.toContain('Allow the microphone');
  });

  it('previews interim speech but inserts final words even after Stop', () => {
    class StopFlushRecognition extends FakeRecognition {
      override stop(): void {
        this.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, 0: { transcript: 'final words' } } } });
        super.stop();
      }
    }
    vi.stubGlobal('SpeechRecognition', StopFlushRecognition);
    const fixture = TestBed.createComponent(VoiceButtonComponent);
    const heard: string[] = [];
    fixture.componentInstance.heard.subscribe((text) => heard.push(text));
    fixture.componentInstance.toggle();
    FakeRecognition.last!.onresult!({ resultIndex: 0, results: { length: 1, 0: { isFinal: false, 0: { transcript: 'partial words' } } } });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('partial words');
    expect(heard).toEqual([]);
    fixture.componentInstance.toggle();
    expect(heard).toEqual(['final words']);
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
