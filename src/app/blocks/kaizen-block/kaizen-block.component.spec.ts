import { beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { PlannerStore } from '../../core/storage/planner-store.service';
import { KaizenBlockComponent } from './kaizen-block.component';

describe('KaizenBlockComponent', () => {
  let store: PlannerStore;
  beforeEach(() => {
    store = TestBed.inject(PlannerStore);
    store.start({ name: 'Test', currency: 'INR', theme: 'light' }, false);
  });

  it('adds today\'s improvement, ticks it off and keeps what you learned', () => {
    const fixture = TestBed.createComponent(KaizenBlockComponent);
    fixture.detectChanges();
    const k = fixture.componentInstance;
    k.text.set('   ');
    k.add();
    expect(store.records('c-kaizen')).toHaveLength(0);
    k.text.set('Close email for the first hour');
    k.area.set('Work');
    k.add();
    const item = store.records('c-kaizen')[0];
    expect(item.values).toMatchObject({ improvement: 'Close email for the first hour', area: 'Work', status: 'Planned' });
    k.toggle(item);
    k.learned(store.records('c-kaizen')[0], 'Mornings are quieter.');
    expect(store.records('c-kaizen')[0].values).toMatchObject({ status: 'Done', learned: 'Mornings are quieter.' });
    expect(k.summary()!.streak).toBe(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('1.01×');
  });
});
