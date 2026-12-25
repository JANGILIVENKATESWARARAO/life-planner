import { percent } from './dates';
import { Block, Collection, PlannerRecord, Tone, fieldOf, firstField } from './model';

export interface Stone { label: string; tone: Tone; done: number; total: number; percent: number; }

/**
 * Today's progress, one stone per list:
 * - lists with a date and a checkbox count today's ticked items,
 * - habit logs (a choice and a date, no checkbox) count today's habits,
 * - daily counters count toward their goal.
 */
export function dayStones(collections: readonly Collection[], recordsOf: (id: string) => PlannerRecord[], blocks: readonly Block[], today: string): Stone[] {
  const stones: Stone[] = [];
  for (const c of collections) {
    const date = firstField(c, 'date');
    if (!date) continue;
    const todays = recordsOf(c.id).filter((r) => r.values[date.id] === today);
    const done = firstField(c, 'checkbox');
    const choice = firstField(c, 'select');
    if (done) {
      if (!todays.length) continue;
      const finished = todays.filter((r) => r.values[done.id]).length;
      stones.push({ label: c.name, tone: c.tone, done: finished, total: todays.length, percent: percent(finished, todays.length) });
    } else if (choice && choice.options.length && c.fields.length <= 3) {
      const logged = new Set(todays.map((r) => String(r.values[choice.id] ?? '')).filter((value) => choice.options.includes(value))).size;
      stones.push({ label: c.name, tone: c.tone, done: logged, total: choice.options.length, percent: percent(logged, choice.options.length) });
    }
  }
  for (const b of blocks) {
    if (b.type !== 'counter') continue;
    const c = collections.find((x) => x.id === b.collectionId);
    const value = fieldOf(c, String(b.settings['valueFieldId'] ?? '')) ?? firstField(c, 'number');
    const date = fieldOf(c, String(b.settings['dateFieldId'] ?? '')) ?? firstField(c, 'date');
    if (!c || !value || !date) continue;
    const goal = Math.max(1, Number(b.settings['goal']) || 8);
    const count = Math.min(goal, Number(recordsOf(c.id).find((r) => r.values[date.id] === today)?.values[value.id]) || 0);
    stones.push({ label: b.title || value.name, tone: c.tone, done: count, total: goal, percent: percent(count, goal) });
  }
  return stones;
}

/** The day's overall progress: the average of the stones, so one long list does not outweigh the rest. */
export function dayPercent(stones: readonly Stone[]): number {
  return stones.length ? Math.round(stones.reduce((sum, s) => sum + s.percent, 0) / stones.length) : 0;
}
