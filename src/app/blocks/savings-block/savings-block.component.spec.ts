import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SAVINGS_ID } from '../../core/domain/savings';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { MoneyMask } from '../../shared/money-mask.service';
import { RecordDialogService } from '../../shared/record-dialog/record-dialog.service';
import { SavingsBlockComponent } from './savings-block.component';

describe('SavingsBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, true);
  });

  const create = () => {
    const block = store.blocks('p-money').find((b) => b.type === 'savings')!;
    const fixture = TestBed.createComponent(SavingsBlockComponent);
    fixture.componentRef.setInput('block', block);
    fixture.detectChanges();
    return fixture;
  };

  it('shows the total of every savings row, by type and by bank', () => {
    const fixture = create();
    const total = store.records(SAVINGS_ID).reduce((sum, r) => sum + Number(r.values['amount']), 0);
    expect(fixture.componentInstance.summary().total).toBe(total);
    expect(fixture.nativeElement.textContent).toContain('₹');
    expect(fixture.nativeElement.textContent).toContain('FD');
    fixture.componentInstance.setView('place');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('SBI');
  });

  it('opens a bank to show each type and every FD or RD under it', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    component.setView('place');
    fixture.detectChanges();
    const bank = component.summary().byPlace[0];
    const toggle = fixture.nativeElement.querySelector('[aria-controls="savings-bank-0"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const panel = fixture.nativeElement.querySelector('#savings-bank-0') as HTMLElement;
    for (const part of bank.parts ?? []) {
      expect(panel.textContent).toContain(part.label);
      for (const item of part.items) expect(panel.textContent).toContain(item.title);
    }
    toggle.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#savings-bank-0')).toBeNull();
  });

  it('hides amounts with the page eye button', () => {
    const mask = TestBed.inject(MoneyMask);
    mask.active.set(true);
    const fixture = create();
    expect(fixture.nativeElement.textContent).toContain('••••');
    expect(fixture.nativeElement.textContent).not.toContain('₹');
  });

  it('opens the record dialog to add and edit', () => {
    const dialog = TestBed.inject(RecordDialogService);
    const fixture = create();
    fixture.componentInstance.add();
    expect(dialog.state()).toMatchObject({ collectionId: SAVINGS_ID, recordId: '' });
    const first = fixture.componentInstance.summary().items[0];
    fixture.componentInstance.open(first.id);
    expect(dialog.state()).toMatchObject({ collectionId: SAVINGS_ID, recordId: first.id });
  });

  it('shows savings over time from the monthly history', () => {
    const fixture = create();
    expect(fixture.componentInstance.views().map((v) => v.value)).toContain('trend');
    expect(fixture.componentInstance.trend().points).toBe(6);
    fixture.componentInstance.setView('trend');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-line-chart')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('since');
  });
});
