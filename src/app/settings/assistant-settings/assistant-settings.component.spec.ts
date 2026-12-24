import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { AssistantService } from '../../core/assistant/assistant.service';
import { AssistantSettingsComponent } from './assistant-settings.component';

describe('AssistantSettingsComponent', () => {
  beforeEach(async () => {
    const assistant = TestBed.inject(AssistantService);
    await assistant.whenLoaded();
    assistant.updateSettings({ provider: 'groq', keys: {}, models: {} });
  });

  it('asks for a key and links to a free one', () => {
    const fixture = TestBed.createComponent(AssistantSettingsComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('input[type="password"]')).toBeTruthy();
    expect(el.querySelector('a[href="https://console.groq.com/keys"]')).toBeTruthy();
  });

  it('saves the key for the chosen service only', () => {
    const fixture = TestBed.createComponent(AssistantSettingsComponent);
    fixture.detectChanges();
    const box: HTMLInputElement = fixture.nativeElement.querySelector('input[type="password"]');
    box.value = ' gsk_123 ';
    box.dispatchEvent(new Event('change'));
    const assistant = TestBed.inject(AssistantService);
    expect(assistant.settings().keys).toEqual({ groq: 'gsk_123' });
    expect(assistant.ready()).toBe(true);
  });
});
