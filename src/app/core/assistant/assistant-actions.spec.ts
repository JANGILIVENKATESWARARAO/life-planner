import { describe, expect, it } from 'vitest';
import { starterPlanner } from '../domain/templates';
import { ActionResult, markdownToHtml, nextDayPlans, parseActions, plannerSchema, resolveAction, visibleWhileStreaming } from './assistant-actions';

const today = '2027-03-10';
const data = () => starterPlanner({ name: 'Jangili', currency: 'INR', theme: 'light' }, true, today);

describe('assistant actions', () => {
  it('hides the action block while streaming and reads it when done', () => {
    const answer = 'Adding it now.\n\n```planner-action\n[{"type":"create_note","title":"Trip ideas","content":"- [ ] Flights"}]\n```';
    expect(visibleWhileStreaming(answer.slice(0, 30))).toBe('Adding it now.');
    const { visible, actions, problems } = parseActions(answer);
    expect(visible).toBe('Adding it now.');
    expect(actions).toEqual([{ type: 'create_note', title: 'Trip ideas', content: '- [ ] Flights', pinned: false }]);
    expect(problems).toEqual([]);
  });

  it('reports an unreadable block instead of guessing', () => {
    const { actions, problems } = parseActions('Ok\n```planner-action\n{oops\n```');
    expect(actions).toEqual([]);
    expect(problems.length).toBe(1);
  });

  it('creates a note with a real checklist', () => {
    const plan = resolveAction(data(), { type: 'create_note', title: 'Trip ideas', content: '## Flights\n- [ ] Compare prices\n- [x] Pick dates' }, today);
    expect(plan.ok).toBe(true);
    if (!plan.ok || plan.mode !== 'add') return;
    expect(plan.collectionId).toBe('c-notes');
    expect(plan.values['title']).toBe('Trip ideas');
    expect(plan.values['content']).toBe('<h2>Flights</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Compare prices</p></li><li data-type="taskItem" data-checked="true"><p>Pick dates</p></li></ul>');
    expect(plan.values['updated']).toBe(today);
  });

  it('adds a task by list and field names', () => {
    const plan = resolveAction(data(), { type: 'add_item', list: 'task', values: { Task: 'Call the bank', Date: '2027-03-11', Time: '11:00', Category: 'work', Colour: 'red' } }, today);
    expect(plan.ok).toBe(true);
    if (!plan.ok || plan.mode !== 'add') return;
    expect(plan.collectionId).toBe('c-tasks');
    expect(plan.values).toEqual({ title: 'Call the bank', date: '2027-03-11', time: '11:00', category: 'Work' });
    expect(plan.label).toBe('Added "Call the bank" to Tasks (skipped Colour)');
  });

  it('marks a task done and keeps the old value for undo', () => {
    const planner = data();
    const task = planner.records.find((r) => r.collectionId === 'c-tasks' && !r.values['done'])!;
    const plan = resolveAction(planner, { type: 'update_item', id: task.id, values: { Done: true } }, today);
    expect(plan.ok).toBe(true);
    if (!plan.ok || plan.mode !== 'update') return;
    expect(plan.values).toEqual({ done: true });
    expect(plan.before).toEqual({ done: false });
    expect(plan.label).toContain('as done');
  });

  it('says no in plain words', () => {
    expect(resolveAction(data(), { type: 'add_item', list: 'Holidays', values: { Name: 'x' } }, today)).toEqual({ ok: false, label: 'There is no list called "Holidays".' });
    expect(resolveAction(data(), { type: 'update_item', id: 'nope', values: { Done: true } }, today).ok).toBe(false);
  });

  it('escapes text so a note can never carry a script', () => {
    expect(markdownToHtml('<img src=x onerror=alert(1)> **hi**')).toBe('<p>&lt;img src=x onerror=alert(1)&gt; <strong>hi</strong></p>');
  });

  it('describes the lists for the model', () => {
    const schema = plannerSchema(data());
    expect(schema).toMatch(/- Tasks \[shown on the Today[^\]]*\]: Task \(text\), Date \(date\), Time \(time\), Category \(select: Personal \| Work \| Home \| Health\), Done \(checkbox\)/);
    expect(schema).toContain('- Goals [shown on the Vision Board page]:');
    expect(schema).toContain('- Notebook [shown on the Notebook page]:');
  });

  it('adds to the list a page shows when the user names the page', () => {
    const plan = resolveAction(data(), { type: 'add_item', list: 'Vision Board', values: { Goal: 'Read 12 books this year', Area: 'Learning' } }, today);
    expect(plan.ok).toBe(true);
    if (!plan.ok || plan.mode !== 'add') return;
    expect(plan.collectionId).toBe('c-goals');
    expect(plan.label).toBe('Added "Read 12 books this year" to Goals');
    expect(resolveAction(data(), { type: 'add_item', list: 'vision board page', values: { Goal: 'x' } }, today).ok).toBe(true);
  });

  it('repeats added items on the next day, not done, and skips what is already there', () => {
    const planner = data();
    const add = (values: Record<string, string | boolean>) => {
      const record = { id: `r-${planner.records.length}`, collectionId: 'c-tasks', created: `${today}T08:00:00`, values: { title: '', date: '', time: '', category: '', done: false, ...values } };
      planner.records.push(record);
      return { ok: true, kind: 'item', label: '', collectionId: 'c-tasks', recordId: record.id } as ActionResult;
    };
    const walk = add({ title: 'Walk 5,000 steps', date: today, time: '06:30', done: true });
    const pushups = add({ title: 'Do 50 push-ups' });
    const lotion = add({ title: 'Apply body lotion', date: today });
    add({ title: 'apply body lotion', date: '2027-03-11' });
    const undone = { ...add({ title: 'Undone one', date: today }), undone: true };
    const goal = { ok: true, kind: 'item', label: '', collectionId: 'c-goals', recordId: planner.records.find((r) => r.collectionId === 'c-goals')!.id } as ActionResult;
    const plans = nextDayPlans(planner, [walk, pushups, lotion, undone, goal], today, today);
    expect(plans.map((p) => [p.values['title'], p.values['date'], p.values['done'], p.duplicate])).toEqual([
      ['Walk 5,000 steps', '2027-03-11', false, false],
      ['Do 50 push-ups', '2027-03-11', false, false],
      ['Apply body lotion', '2027-03-11', false, true],
    ]);
    expect(plans[0].values['time']).toBe('06:30');
    expect(plans[0].label).toBe('Added "Walk 5,000 steps" to Tasks for Thu, Mar 11');
    // An old routine lands on today, never in the past.
    expect(nextDayPlans(planner, [walk], today, '2027-03-20')[0].values['date']).toBe('2027-03-20');
  });
});
