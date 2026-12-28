import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { EmbedKeeperComponent } from './embed-keeper.component';
import { EmbedKeeperService } from './embed-keeper.service';

describe('EmbedKeeperComponent', () => {
  it('keeps one frame per site and never trusts unsafe addresses', () => {
    const keeper = TestBed.inject(EmbedKeeperService);
    keeper.keep('https://jangilihydraa.netlify.app/');
    keeper.keep('javascript:alert(1)');
    const fixture = TestBed.createComponent(EmbedKeeperComponent);
    fixture.detectChanges();
    const frames: HTMLIFrameElement[] = Array.from(fixture.nativeElement.querySelectorAll('iframe'));
    expect(frames.length).toBe(1);
    expect(frames[0].getAttribute('aria-hidden')).toBe('true');
  });
});
