import { addDays, formatDate } from '../domain/dates';
import { newRecordError } from '../domain/record-validation';
import { readValue } from '../domain/fields';
import { CellValue, Collection, PlannerData, PlannerRecord, byOrder, firstField } from '../domain/model';
import { MdBlock, MdInline, parseMarkdown } from './assistant';

/* ----------------------------------------------------------------------------
 * Actions let the Assistant change the planner: create a note, add an item to
 * any list, or update an item (for example, mark a task done). The model writes
 * a small JSON block; the planner checks it and does the work. The chat only
 * says "done" after the planner has saved it.
 * ------------------------------------------------------------------------- */

export type PlannerAction =
  | { type: 'create_note'; title: string; content: string; pinned?: boolean }
  | { type: 'add_item'; list: string; values: Record<string, unknown> }
  | { type: 'update_item'; id: string; values: Record<string, unknown> };

export interface ActionResult {
  ok: boolean;
  kind: 'note' | 'item' | 'update';
  /** Plain words for the chat, e.g. Created the note "Trip ideas". */
  label: string;
  collectionId: string;
  recordId: string;
  /** Values before an update, so it can be undone. */
  before?: Record<string, CellValue>;
  undone?: boolean;
}

export const ACTION_FENCE = 'planner-action';
const FENCE = /```(?:planner-action|planner_action|action)[^\n]*\n([\s\S]*?)```/gi;

/** Cuts an action block (even an unfinished one) off the end of an answer. */
function cutActionFence(text: string): string {
  const at = text.search(/```(?:planner-action|planner_action|action)/i);
  return (at < 0 ? text : text.slice(0, at)).trimEnd();
}

/**
 * Text to show while an answer is still streaming. An action block is hidden from its first
 * characters, so "```planner-act" never flashes on screen.
 */
export function visibleWhileStreaming(text: string): string {
  const cut = cutActionFence(text);
  const partial = /(?:^|\n)`{1,3}([a-z_-]*)$/i.exec(cut);
  if (partial && ['planner-action', 'planner_action', 'action'].some((name) => name.startsWith(partial[1].toLowerCase()))) {
    return cut.slice(0, partial.index).trimEnd();
  }
  return cut;
}

/** Splits a finished answer into what to show and the actions to run. */
export function parseActions(text: string): { visible: string; actions: PlannerAction[]; problems: string[] } {
  const actions: PlannerAction[] = [];
  const problems: string[] = [];
  const visible = text.replace(FENCE, (_all, body: string) => {
    try {
      const json = JSON.parse(body.trim()) as unknown;
      const list = Array.isArray(json) ? json : (json as { actions?: unknown[] })?.actions ?? [json];
      for (const item of list) {
        const action = readAction(item);
        if (action) actions.push(action);
        else problems.push('The assistant asked for a change the planner does not understand.');
      }
    } catch {
      problems.push('The assistant tried to make a change, but its request was not readable. Ask again.');
    }
    return '';
  });
  return { visible: cutActionFence(visible).replace(/\n{3,}/g, '\n\n').trim(), actions, problems };
}

function readAction(raw: unknown): PlannerAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const values = a['values'] && typeof a['values'] === 'object' && !Array.isArray(a['values']) ? (a['values'] as Record<string, unknown>) : {};
  switch (a['type']) {
    case 'create_note':
      return { type: 'create_note', title: String(a['title'] ?? '').trim(), content: String(a['content'] ?? ''), pinned: a['pinned'] === true };
    case 'add_item':
      return typeof a['list'] === 'string' ? { type: 'add_item', list: a['list'], values } : null;
    case 'update_item':
      return typeof a['id'] === 'string' && Object.keys(values).length ? { type: 'update_item', id: a['id'], values } : null;
    default:
      return null;
  }
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function notebookOf(data: PlannerData): Collection | undefined {
  return data.collections.find((c) => c.id === 'c-notes') ?? data.collections.find((c) => c.fields.some((f) => f.type === 'richtext'));
}

function findList(data: PlannerData, name: string): Collection | undefined {
  const wanted = norm(name);
  const lists = byOrder(data.collections);
  return lists.find((c) => c.id === name)
    ?? lists.find((c) => norm(c.name) === wanted)
    ?? lists.find((c) => norm(c.name).replace(/s$/, '') === wanted.replace(/s$/, ''))
    ?? lists.find((c) => c.quickWords.some((w) => norm(w) === wanted))
    ?? pageList(data, wanted.replace(/ page$/, ''));
}

/** Pages that show each list, so "Vision Board" can mean the Goals list it shows. */
function pagesByList(data: PlannerData): Map<string, string[]> {
  const pages = new Map(data.pages.map((p) => [p.id, p]));
  const out = new Map<string, string[]>();
  for (const block of [...data.blocks].sort((a, b) => a.order - b.order)) {
    const page = pages.get(block.pageId);
    if (!block.collectionId || !page || page.hidden) continue;
    const names = out.get(block.collectionId) ?? [];
    if (!names.includes(page.title)) out.set(block.collectionId, [...names, page.title]);
  }
  return out;
}

/** The main list on a page, by page title: the one most of its blocks show, gallery and board first. */
function pageList(data: PlannerData, wanted: string): Collection | undefined {
  const page = data.pages.find((p) => !p.hidden && norm(p.title) === wanted);
  if (!page) return undefined;
  const blocks = data.blocks.filter((b) => b.pageId === page.id && b.collectionId);
  const main = blocks.find((b) => b.type === 'gallery' || b.type === 'board') ?? blocks[0];
  return main ? data.collections.find((c) => c.id === main.collectionId) : undefined;
}

/** Field values by field name or id, checked and converted to the field's type. */
function readValues(collection: Collection, raw: Record<string, unknown>): { values: Record<string, CellValue>; unknown: string[] } {
  const values: Record<string, CellValue> = {};
  const unknown: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const field = collection.fields.find((f) => f.id === key) ?? collection.fields.find((f) => norm(f.name) === norm(key));
    if (!field) { unknown.push(key); continue; }
    values[field.id] = field.type === 'richtext' ? markdownToHtml(String(value ?? '')) : readValue(value, field.type, field.options);
  }
  return { values, unknown };
}

export type ResolvedAction =
  | { ok: true; mode: 'add'; kind: 'note' | 'item'; collectionId: string; values: Record<string, CellValue>; label: string }
  | { ok: true; mode: 'update'; collectionId: string; recordId: string; values: Record<string, CellValue>; before: Record<string, CellValue>; label: string }
  | { ok: false; label: string };

/** Turns an action into exact planner changes, or a plain reason why it cannot be done. Changes nothing. */
export function resolveAction(data: PlannerData, action: PlannerAction, today: string): ResolvedAction {
  if (action.type === 'create_note') {
    const notes = notebookOf(data);
    if (!notes) return { ok: false, label: 'There is no Notebook list to save the note in.' };
    const values: Record<string, CellValue> = {};
    const title = firstField(notes, 'text');
    const content = firstField(notes, 'richtext');
    const updated = notes.fields.find((f) => f.id === 'updated' && f.type === 'date') ?? firstField(notes, 'date');
    const pinned = firstField(notes, 'checkbox');
    const name = action.title.trim();
    if (title) values[title.id] = name;
    if (content) values[content.id] = markdownToHtml(action.content);
    if (updated) values[updated.id] = today;
    if (pinned && action.pinned) values[pinned.id] = true;
    const error = newRecordError(notes, values);
    if (error) return { ok: false, label: error };
    return { ok: true, mode: 'add', kind: 'note', collectionId: notes.id, values, label: `Created the note "${name || 'Untitled note'}"` };
  }
  if (action.type === 'add_item') {
    const list = findList(data, action.list);
    if (!list) return { ok: false, label: `There is no list called "${action.list}".` };
    const { values, unknown } = readValues(list, action.values);
    if (!Object.keys(values).length) return { ok: false, label: `Nothing to add to ${list.name}: no field names matched.` };
    const error = newRecordError(list, values);
    if (error) return { ok: false, label: error };
    const title = firstField(list, 'text');
    const name = title ? String(values[title.id] ?? '').trim() : '';
    const extra = unknown.length ? ` (skipped ${unknown.join(', ')})` : '';
    return { ok: true, mode: 'add', kind: 'item', collectionId: list.id, values, label: `Added ${name ? `"${name}"` : 'an item'} to ${list.name}${extra}` };
  }
  const record = data.records.find((r) => r.id === action.id);
  if (!record) return { ok: false, label: 'That item was not found. It may have been deleted.' };
  const list = data.collections.find((c) => c.id === record.collectionId);
  if (!list) return { ok: false, label: 'That item\'s list was not found.' };
  const { values, unknown } = readValues(list, action.values);
  if (!Object.keys(values).length) return { ok: false, label: `Nothing to change: no field names matched in ${list.name}.` };
  const before = Object.fromEntries(Object.keys(values).map((k) => [k, record.values[k] ?? '']));
  const extra = unknown.length ? ` (skipped ${unknown.join(', ')})` : '';
  return { ok: true, mode: 'update', collectionId: list.id, recordId: record.id, values, before, label: `${describeUpdate(list, record, values)}${extra}` };
}

function describeUpdate(list: Collection, record: PlannerRecord, values: Record<string, CellValue>): string {
  const title = firstField(list, 'text');
  const name = title ? String(record.values[title.id] ?? '').trim() || 'the item' : 'the item';
  const done = firstField(list, 'checkbox');
  if (done && Object.keys(values).length === 1 && done.id in values) return values[done.id] ? `Marked "${name}" as done` : `Marked "${name}" as not done`;
  const changed = list.fields.filter((f) => f.id in values).map((f) => f.name.toLowerCase());
  return `Updated ${changed.join(', ')} of "${name}"`;
}

/** What the planner looks like to the model: list names, their fields and choices. No rows. */
export function plannerSchema(data: PlannerData): string {
  const shownOn = pagesByList(data);
  return byOrder(data.collections).map((c) => {
    const fields = c.fields.map((f) => `${f.name} (${f.type}${f.options.length ? `: ${f.options.join(' | ')}` : ''})`);
    const pages = shownOn.get(c.id);
    return `- ${c.name}${pages?.length ? ` [shown on the ${pages.join(', ')} page${pages.length > 1 ? 's' : ''}]` : ''}: ${fields.join(', ')}`;
  }).join('\n');
}

export function actionInstructions(schema: string, today: string): string {
  return [
    'You can change the planner. When the user asks you to create, add, plan, schedule, save, write down, remind, or mark something done, do it with an action block.',
    `Write one short sentence, then put the block at the very end of your answer, fenced like this:`,
    '```' + ACTION_FENCE,
    '[{"type":"create_note","title":"Trip ideas","content":"## Flights\\n- [ ] Compare prices\\n- [ ] Book seats","pinned":false}]',
    '```',
    'Action types (one block, a JSON array, as many actions as needed):',
    '- create_note: {"type":"create_note","title":"...","content":"markdown: # headings, **bold**, - bullets, 1. numbers, - [ ] checklist items, > quotes, links"}',
    '- add_item: {"type":"add_item","list":"<list name>","values":{"<field name>":"<value>"}} for tasks, events, expenses, goals and any other list below.',
    '- update_item: {"type":"update_item","id":"<id from the planner data>","values":{"<field name>":"<value>"}}. Example: mark a task done with {"Done": true}. Only use ids you were given.',
    `Dates are YYYY-MM-DD (today is ${today}). Times are HH:MM in 24 hours. Checkboxes are true or false. Money and numbers are plain numbers. Choice fields use one of the listed choices.`,
    'Never say a change is already done: the planner does it after your answer and shows the result. Say "Adding it now." or similar.',
    'Do not use an action block when the user only asks a question. You cannot delete anything; tell the user to delete it in the planner.',
    'Put each thing in the list that fits it. When the user names a page (for example "add it to my vision board"), use the list shown on that page, even if its name is different.',
    'Long-term or yearly targets (for example "12 books a year", "launch a project by March") are goals: add them to the list shown on the Vision Board page.',
    'Appointments and things at a set time go in Events. Time blocks for the day go in Schedule. To-dos and daily routine steps go in Tasks, with a date (today unless the user says otherwise).',
    'Only use create_note when the user asks for a note, a list to keep, or longer writing.',
    'When the user asks to be reminded or wants an alarm, add it to the Reminders list with a Date and Time (the planner rings it). Keep the item itself in its own list too when there is one.',
    'The lists in this planner (name: fields):',
    schema,
  ].join('\n');
}

/* ---------------- Markdown to the Notebook's rich text ---------------- */

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inlineHtml(parts: MdInline[]): string {
  return parts.map((p) => {
    switch (p.kind) {
      case 'bold': return `<strong>${escape(p.text)}</strong>`;
      case 'code': return `<code>${escape(p.text)}</code>`;
      case 'link': return `<a href="${escape(p.href ?? '')}" target="_blank" rel="noopener noreferrer nofollow">${escape(p.text)}</a>`;
      default: return escape(p.text);
    }
  }).join('');
}

function blockHtml(block: MdBlock): string {
  switch (block.kind) {
    case 'h': return `<h${block.level}>${inlineHtml(block.inline)}</h${block.level}>`;
    case 'p': return `<p>${inlineHtml(block.inline)}</p>`;
    case 'quote': return `<blockquote><p>${inlineHtml(block.inline)}</p></blockquote>`;
    case 'code': return `<pre><code>${escape(block.text)}</code></pre>`;
    case 'hr': return '<hr>';
    case 'table': return [block.head, ...block.rows].map((row) => `<p>${row.map(inlineHtml).join(' · ')}</p>`).join('');
    case 'ol': return `<ol${block.start !== 1 ? ` start="${block.start}"` : ''}>${block.items.map((i) => `<li><p>${inlineHtml(i)}</p></li>`).join('')}</ol>`;
    case 'ul': {
      if (block.checks?.some((c) => c !== null)) {
        return `<ul data-type="taskList">${block.items.map((i, n) => `<li data-type="taskItem" data-checked="${block.checks?.[n] === true}"><p>${inlineHtml(i)}</p></li>`).join('')}</ul>`;
      }
      return `<ul>${block.items.map((i) => `<li><p>${inlineHtml(i)}</p></li>`).join('')}</ul>`;
    }
  }
}

/** Safe HTML for the Notebook. Every piece of text is escaped; only known tags are written. */
export function markdownToHtml(markdown: string): string {
  return parseMarkdown(markdown).map(blockHtml).join('');
}

/* ---------------- Repeat a routine on the next day ---------------- */

export interface RepeatPlan {
  collectionId: string;
  values: Record<string, CellValue>;
  label: string;
  /** Already in that list on that day, so it is not added again. */
  duplicate: boolean;
}

const isIsoDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Copies of the dated items an answer added, one day later and not done. An item with no date is
 * treated as belonging to the day of the answer. Never earlier than today, so an old routine lands on today.
 */
export function nextDayPlans(data: PlannerData, actions: readonly ActionResult[], answeredOn: string, today: string): RepeatPlan[] {
  const plans: RepeatPlan[] = [];
  const seen = new Set<string>();
  for (const action of actions) {
    if (!action.ok || action.undone || action.kind !== 'item' || !action.recordId) continue;
    const record = data.records.find((r) => r.id === action.recordId);
    const list = record && data.collections.find((c) => c.id === record.collectionId);
    const dateField = firstField(list, 'date');
    if (!record || !list || !dateField) continue;
    const from = isIsoDate(record.values[dateField.id]) ? (record.values[dateField.id] as string) : answeredOn;
    const next = addDays(from, 1) < today ? today : addDays(from, 1);
    const titleField = firstField(list, 'text', 'select');
    const name = titleField ? String(record.values[titleField.id] ?? '').trim() : '';
    const values: Record<string, CellValue> = { ...record.values, [dateField.id]: next };
    for (const field of list.fields) if (field.type === 'checkbox') values[field.id] = false;
    const key = `${list.id}|${next}|${norm(name)}`;
    const duplicate = seen.has(key) || (Boolean(name) && data.records.some((r) => r.collectionId === list.id && r.values[dateField.id] === next
      && norm(String(r.values[titleField!.id] ?? '')) === norm(name)));
    seen.add(key);
    const day = formatDate(next, { weekday: 'short', day: 'numeric', month: 'short' });
    plans.push({ collectionId: list.id, values, duplicate, label: `Added ${name ? `"${name}"` : 'an item'} to ${list.name} for ${day}` });
  }
  return plans;
}
