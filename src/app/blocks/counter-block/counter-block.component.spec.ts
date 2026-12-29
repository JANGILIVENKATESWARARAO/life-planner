import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { CounterBlockComponent } from './counter-block.component';

describe('CounterBlockComponent', () => {
  let store: PlannerStore;
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  it('fills glasses up to the tapped one, and a second tap on the last one empties it', () => {
    const block = store.blocks('p-today').find((b) => b.type === 'counter')!;
    const fixture = TestBed.createComponent(CounterBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    expect(fixture.componentInstance.count()).toBe(4);
    fixture.componentInstance.tap(6);
    expect(fixture.componentInstance.count()).toBe(6);
    fixture.componentInstance.tap(6);
    expect(fixture.componentInstance.count()).toBe(5);
  });

  it('logs a selected drink to Hydraa and retries with the same ID, without changing the planner count', async () => {
    const day = { date: '2026-12-29', glassMl: 250, totalMl: 250, goalMl: 2500,
      drinks: [{ value: 'water', label: 'Water' }, { value: 'juice', label: 'Juice' }] };
    let posts = 0;
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json(day);
      if (++posts === 1) return new Response(null, { status: 502 });
      return Response.json({ ...day, totalMl: 400 });
    });
    vi.stubGlobal('fetch', fetcher);
    const fixture = TestBed.createComponent(CounterBlockComponent);
    const instance = fixture.componentInstance;
    vi.spyOn(instance, 'hydraa').mockReturnValue(true);
    fixture.componentRef.setInput('block', store.blocks('p-today').find((b) => b.type === 'counter')!);
    fixture.detectChanges();
    await vi.waitFor(() => expect(instance.intake()?.totalMl).toBe(250));
    await instance.logDrink('juice', '150');
    expect(instance.pendingDrink()?.drinkType).toBe('juice');
    await instance.retryDrink();
    const first = fetcher.mock.calls[1]?.[1]?.body;
    const second = fetcher.mock.calls[2]?.[1]?.body;
    expect(first).toBe(second);
    expect(JSON.parse(String(second))).toMatchObject({ drinkType: 'juice', amount: 150 });
    expect(instance.intake()?.totalMl).toBe(400);
    expect(instance.count()).toBe(4);
    expect(instance.pendingDrink()).toBeNull();
  });

  it('opens the Hydraa page from the Today water card', () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CounterBlockComponent);
    fixture.componentRef.setInput('block', store.blocks('p-today').find((b) => b.type === 'counter')!);
    fixture.detectChanges();
    const button = [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('Open Hydraa')) as HTMLButtonElement;
    expect(button).toBeTruthy();
    button.click();
    expect(navigate).toHaveBeenCalledWith(['/p', 'p-hydra']);
  });
});
