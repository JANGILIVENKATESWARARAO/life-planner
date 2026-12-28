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
  });

  it('asks for a key first', () => {
    assistant.updateSettings({ provider: 'groq', keys: {} });
    const fixture = TestBed.createComponent(AssistantBlockComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Ask anything');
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

  it('shows suggestions once a key is set', () => {
    assistant.updateSettings({ provider: 'groq', keys: { groq: 'gsk_1' } });
    const fixture = TestBed.createComponent(AssistantBlockComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('What can I help with?');
    expect(fixture.nativeElement.querySelector('textarea')).toBeTruthy();
  });
});
