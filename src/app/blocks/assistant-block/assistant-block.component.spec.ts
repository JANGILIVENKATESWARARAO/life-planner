import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AssistantService } from '../../core/assistant/assistant.service';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { AssistantBlockComponent } from './assistant-block.component';

describe('AssistantBlockComponent', () => {
  let assistant: AssistantService;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(PlannerStore).start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
    assistant = TestBed.inject(AssistantService);
    await assistant.whenLoaded();
    assistant.clear();
    // No real network: the model switcher asks for the model list.
    assistant.fetcher = async () => new Response('{"data":[]}', { status: 200 });
  });

  it('asks for a key first', () => {
    assistant.updateSettings({ provider: 'groq', keys: {} });
    const fixture = TestBed.createComponent(AssistantBlockComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Meet Groot');
    expect(fixture.nativeElement.querySelector('input[type="password"]')).toBeTruthy();
  });

  it('shows a provider-reported daily request count', () => {
    assistant.updateSettings({ provider: 'groq', keys: { groq: 'gsk_1' } });
    assistant.dailyQuota.set({ limit: 100, remaining: 23, source: 'groq-response' });
    const fixture = TestBed.createComponent(AssistantBlockComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('23 / 100 daily requests left');
    expect(fixture.nativeElement.textContent).toContain('last response');
  });

  it('shows requests used today, what is left, and a model switcher', () => {
    assistant.updateSettings({ provider: 'groq', keys: { groq: 'gsk_1' }, models: { groq: 'openai/gpt-oss-120b' } });
    assistant.dailyQuota.set(null);
    assistant.usage.set({ date: new Date().toLocaleDateString('en-CA'), counts: { 'groq|openai/gpt-oss-120b': 7 } });
    const fixture = TestBed.createComponent(AssistantBlockComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('7 used today');
    expect(fixture.nativeElement.textContent).toContain('93 of 100 left');
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select');
    expect([...select.options].map((o) => o.value)).toContain('groq|qwen/qwen3.8-27b');
    select.value = 'groq|qwen/qwen3.8-27b';
    select.dispatchEvent(new Event('change'));
    expect(assistant.model()).toBe('qwen/qwen3.8-27b');
  });

  it('shows suggestions once a key is set', () => {
    assistant.updateSettings({ provider: 'groq', keys: { groq: 'gsk_1' } });
    const fixture = TestBed.createComponent(AssistantBlockComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('What can I help with?');
    expect(fixture.nativeElement.querySelector('textarea')).toBeTruthy();
  });
});
