import { addDays, addMonths, monthKey, pad, startOfWeek } from './dates';
import { fieldKey } from './chart-adapter';
import { BLOCK_DEFS } from './blocks';
import { DAILY_MOODS } from './check-in';
import { INSIGHT_CARDS, splitLegacyInsights } from './insight-cards';
import { FOCUS_RESULTS, KAIZEN_AREAS, KAIZEN_STATUS, TECHNIQUES } from './productivity';
import { unifyStarterCalendar } from './calendar-view';
import { ensureSavingsInstallmentFields, savingsCollection, savingsHistoryCollection } from './savings';
import { SLEEP_ID } from './sleep';
import { ensureReminders, remindersCollection } from './reminders';
import { TASK_PERIOD_CHOICES, TASK_PERIOD_ID } from './task-period';
import {
  Block, BlockType, BlockWidth, CellValue, Collection, Field, FieldType, Page, PlannerData, PlannerRecord, Profile, Tone, blankValues, byOrder, createId,
} from './model';

/* ----------------------------------------------------------------------------
 * Starter planner and page templates. Every page is made of the same blocks,
 * and every list is a collection, so templates are just data.
 * ------------------------------------------------------------------------- */

export interface Bundle { collections: Collection[]; pages: Page[]; blocks: Block[]; records: PlannerRecord[]; }

const f = (id: string, name: string, type: FieldType, options: string[] = []): Field => ({ id, name, type, options });
const col = (id: string, name: string, icon: string, tone: Tone, quickWords: string[], fields: Field[]): Collection =>
  ({ id, name, icon, tone, quickWords, fields, order: 0 });

interface BlockSpec { type: BlockType; title: string; collection?: Collection; w: BlockWidth; h?: Block['h']; settings?: Record<string, CellValue>; }

function blocksFor(pageId: string, specs: BlockSpec[]): Block[] {
  return specs.map((s, order) => ({
    id: createId('b'), pageId, type: s.type, title: s.title, collectionId: s.collection?.id ?? '', w: s.w, h: s.h ?? 'auto', order,
    settings: { ...BLOCK_DEFS[s.type].defaults(s.collection), ...(s.settings ?? {}) },
  }));
}

function rows(collection: Collection, list: Record<string, CellValue>[], today: string): PlannerRecord[] {
  return list.map((values, i) => ({
    id: createId('r'), collectionId: collection.id, created: `${today}T09:${pad(i % 60)}:00`, values: { ...blankValues(collection), ...values },
  }));
}

const taskPeriod = (): Field => f(TASK_PERIOD_ID, 'Time of day', 'select', [...TASK_PERIOD_CHOICES]);

/* ---------------- Core collections (Today, Calendar, Vision Board) ---------------- */

export function coreCollections(): Collection[] {
  return [
    col('c-tasks', 'Tasks', 'check', 'amber', ['task', 'todo', 'remind', 'call', '*'], [
      f('title', 'Task', 'text'), f('date', 'Date', 'date'), f('time', 'Time', 'time'),
      f('category', 'Category', 'select', ['Personal', 'Work', 'Home', 'Health']), f('done', 'Done', 'checkbox'), taskPeriod(),
    ]),
    col('c-schedule', 'Schedule', 'clock', 'sage', ['plan', 'block', 'schedule'], [
      f('title', 'Block', 'text'), f('date', 'Date', 'date'), f('time', 'Time', 'time'), f('done', 'Done', 'checkbox'),
    ]),
    col('c-events', 'Events', 'calendar', 'blue', ['event', 'meeting', 'appointment', 'birthday'], [
      f('title', 'Event', 'text'), f('date', 'Date', 'date'), f('time', 'Time', 'time'), f('place', 'Place', 'text'),
    ]),
    col('c-habits', 'Habit log', 'grid', 'rose', ['habit', 'did'], [
      f('habit', 'Habit', 'select', ['Read 20 pages', 'Morning walk', 'Journal', 'No phone after 10 pm']), f('date', 'Date', 'date'),
    ]),
    col('c-daily', 'Daily log', 'drop', 'teal', ['water', 'mood'], [
      f('date', 'Date', 'date'), f('water', 'Water', 'number'), f('mood', 'Mood', 'select', [...DAILY_MOODS]), f('energy', 'Energy', 'rating'),
    ]),
    col('c-goals', 'Goals', 'star', 'plum', ['goal', 'dream'], [
      f('title', 'Goal', 'text'), f('area', 'Area', 'select', ['Health', 'Career', 'Money', 'Travel', 'Learning', 'Home']),
      f('picture', 'Picture', 'url'), f('note', 'Why it matters', 'text'), f('done', 'Achieved', 'checkbox'),
    ]),
    notesCollection(),
    diaryCollection(),
    focusCollection(),
    kaizenCollection(),
    remindersCollection(),
  ];
}

/** The Notebook list. Each note is one row; the rich text is kept as HTML in the "Note" column. */
export function notesCollection(): Collection {
  return col('c-notes', 'Notebook', 'notebook', 'sand', ['idea', 'jot', 'notebook'], [
    f('title', 'Title', 'text'), f('content', 'Note', 'richtext'), f('updated', 'Updated', 'date'), f('pinned', 'Pinned', 'checkbox'),
  ]);
}

/** Focus sessions, saved by the focus timer. One row per session. */
export function focusCollection(): Collection {
  return col('c-focus', 'Focus sessions', 'timer', 'blue', [], [
    f('date', 'Date', 'date'), f('time', 'Start', 'time'), f('task', 'Focus on', 'text'), f('minutes', 'Minutes', 'number'),
    f('technique', 'Technique', 'select', TECHNIQUES.map((t) => t.label)), f('result', 'Result', 'select', [...FOCUS_RESULTS]), f('rating', 'Focus', 'rating'),
  ]);
}

/** Kaizen: one small improvement a day. */
export function kaizenCollection(): Collection {
  return col('c-kaizen', 'Kaizen', 'target', 'plum', ['kaizen', 'improve'], [
    f('date', 'Date', 'date'), f('improvement', 'Improvement', 'text'), f('area', 'Area', 'select', [...KAIZEN_AREAS]),
    f('status', 'Status', 'select', [...KAIZEN_STATUS]), f('learned', 'What I learned', 'text'),
  ]);
}

/** The Diary list: one entry per day. The rich text is kept as HTML in the "Entry" column. */
export function diaryCollection(): Collection {
  return col('c-diary', 'Diary', 'book', 'plum', ['diary', 'journal', 'dear diary'], [
    f('date', 'Date', 'date'), f('title', 'Title', 'text'), f('entry', 'Entry', 'richtext'),
  ]);
}

/** Your own Hydra site, shown inside the planner. Change the address in the block settings. */
export const HYDRA_URL = 'https://jangilihydraa.netlify.app/';

const NOTEBOOK_PAGE: Page = { id: 'p-notebook', title: 'Notebook', icon: 'notebook', locked: true, hidden: false, order: 3 };
const ASSISTANT_PAGE: Page = { id: 'p-assistant', title: 'Groot', icon: 'bot', locked: true, hidden: false, order: 4 };
const DIARY_PAGE: Page = { id: 'p-diary', title: 'Diary', icon: 'book', locked: true, hidden: false, order: 5 };
const HYDRA_PAGE: Page = { id: 'p-hydra', title: 'Hydraa', icon: 'drop', locked: true, hidden: false, order: 6 };
const PRODUCTIVITY_PAGE: Page = { id: 'p-productivity', title: 'Productivity', icon: 'timer', locked: true, hidden: false, order: 2 };
const INSIGHTS_PAGE: Page = { id: 'p-insights', title: 'Insights', icon: 'sparkle', locked: true, hidden: false, order: 1 };

function corePages(c: Collection[]): { pages: Page[]; blocks: Block[] } {
  const [tasks, schedule, events, habits, daily, goals, notes, diary, focus, kaizen] = c;
  const pages: Page[] = [
    { id: 'p-today', title: 'Today', icon: 'sun', locked: true, hidden: false, order: 0 },
    INSIGHTS_PAGE,
    PRODUCTIVITY_PAGE,
    { id: 'p-calendar', title: 'Calendar', icon: 'calendar', locked: true, hidden: false, order: 1 },
    { id: 'p-vision', title: 'Vision Board', icon: 'star', locked: true, hidden: false, order: 2 },
    NOTEBOOK_PAGE,
    ASSISTANT_PAGE,
    DIARY_PAGE,
    HYDRA_PAGE,
  ];
  const blocks = [
    ...blocksFor('p-today', [
      { type: 'today', title: 'Today', w: 12 },
      { type: 'checklist', title: 'Schedule', collection: schedule, w: 6, settings: { range: 'today', pageSize: '12' } },
      { type: 'checklist', title: 'Tasks', collection: tasks, w: 6, settings: { range: 'today' } },
      { type: 'counter', title: 'Water', collection: daily, w: 4, settings: { goal: 8 } },
      { type: 'habits', title: 'Habits this week', collection: habits, w: 8 },
      { type: 'checklist', title: 'Coming up', collection: events, w: 6, settings: { range: 'upcoming', showAdd: false, pageSize: '5' } },
      { type: 'checklist', title: 'Overdue', collection: tasks, w: 6, settings: { range: 'overdue', hideDone: true, showAdd: false, pageSize: '5' } },
    ]),
    ...blocksFor('p-calendar', [
      { type: 'calendar', title: 'Calendar', collection: events, w: 12, settings: { includePlannerTasks: true } },
      { type: 'checklist', title: 'Next up', collection: events, w: 4, settings: { range: 'upcoming', showAdd: true, pageSize: '8' } },
    ]),
    ...blocksFor('p-vision', [
      { type: 'note', title: 'This year', w: 12, settings: { text: 'Small steps, every day. Pick one goal and move it forward this week.', size: 'large' } },
      { type: 'gallery', title: 'My vision', collection: goals, w: 12 },
      { type: 'chart', title: 'Goals by area', collection: goals, w: 6, settings: { chartType: 'doughnut', groupBy: 'field:area', valueFieldId: '', palette: 'vivid' } },
      { type: 'chart', title: 'Achieved so far', collection: goals, w: 6, settings: { chartType: 'ring', goalProgress: true, valueFieldId: '', range: 'all', palette: 'cool' } },
    ]),
    ...notebookBlocks(notes),
    ...assistantBlocks(),
    ...diaryBlocks(diary),
    ...hydraBlocks(),
    ...insightsBlocks(),
    ...productivityBlocks(focus, kaizen, tasks),
  ];
  // Insights sits right after Today; the rest keep their order.
  return { pages: pages.map((p, order) => ({ ...p, order })), blocks };
}

const notebookBlocks = (notes: Collection) => blocksFor(NOTEBOOK_PAGE.id, [{ type: 'notebook', title: '', collection: notes, w: 12 }]);
const assistantBlocks = () => blocksFor(ASSISTANT_PAGE.id, [{ type: 'assistant', title: '', w: 12 }]);
const diaryBlocks = (diary: Collection) => blocksFor(DIARY_PAGE.id, [{ type: 'diary', title: '', collection: diary, w: 12 }]);
const productivityBlocks = (focus: Collection, kaizen: Collection, tasks?: Collection) => blocksFor(PRODUCTIVITY_PAGE.id, [
  { type: 'focus', title: '', w: 6 },
  { type: 'focusStats', title: '', w: 6, settings: { goal: 120 } },
  { type: 'kaizen', title: '', w: 6 },
  ...(tasks ? [{ type: 'checklist' as const, title: 'Today\'s tasks', collection: tasks, w: 6 as const, settings: { range: 'today', hideDone: false, showAdd: true, pageSize: '8' } }] : []),
  { type: 'chart', title: 'Focus by technique', collection: focus, w: 6, settings: { chartType: 'doughnut', groupBy: 'field:technique', valueFieldId: 'minutes', measure: 'sum', range: 'last30', palette: 'cool' } },
  { type: 'chart', title: 'Kaizen by area', collection: kaizen, w: 6, settings: { chartType: 'doughnut', groupBy: 'field:area', valueFieldId: '', range: 'thisYear', palette: 'vivid' } },
  { type: 'table', title: 'Focus log', collection: focus, w: 12, settings: { columns: 'date,time,task,minutes,technique,result,rating', range: 'last30', pageSize: '5', totalRow: true } },
]);
const insightsBlocks = () => blocksFor(INSIGHTS_PAGE.id, INSIGHT_CARDS.map((card) => ({ type: 'insights', title: '', w: card.width, settings: { card: card.value } })));
const hydraBlocks = () => blocksFor(HYDRA_PAGE.id, [{ type: 'embed', title: '', w: 12, settings: { url: HYDRA_URL } }]);

/**
 * Older planners were made before Notebook, Assistant, Diary and Hydra existed. This adds those pages
 * (and the Notebook list) once, right after the other fixed pages. Nothing else is changed.
 */
export function ensureCorePages(data: PlannerData): PlannerData {
  if (!data.pages.some((p) => p.id === 'p-today')) return data;
  const missing = [NOTEBOOK_PAGE, ASSISTANT_PAGE, DIARY_PAGE, HYDRA_PAGE, INSIGHTS_PAGE, PRODUCTIVITY_PAGE].filter((page) => !data.pages.some((p) => p.id === page.id));
  if (!missing.length) return data;
  const collections = [...data.collections];
  let notes = collections.find((c) => c.id === 'c-notes');
  if (!notes && missing.includes(NOTEBOOK_PAGE)) {
    notes = { ...notesCollection(), order: collections.length };
    collections.push(notes);
  }
  let diary = collections.find((c) => c.id === 'c-diary');
  if (!diary && missing.includes(DIARY_PAGE)) {
    diary = { ...diaryCollection(), order: collections.length };
    collections.push(diary);
  }
  let focus = collections.find((c) => c.id === 'c-focus');
  let kaizen = collections.find((c) => c.id === 'c-kaizen');
  if (missing.includes(PRODUCTIVITY_PAGE)) {
    if (!focus) { focus = { ...focusCollection(), order: collections.length }; collections.push(focus); }
    if (!kaizen) { kaizen = { ...kaizenCollection(), order: collections.length }; collections.push(kaizen); }
  }
  const sorted = [...data.pages].sort((a, b) => a.order - b.order);
  const lastLocked = sorted.reduce((at, p, i) => (p.locked ? i : at), -1);
  sorted.splice(lastLocked + 1, 0, ...missing.filter((p) => p !== INSIGHTS_PAGE && p !== PRODUCTIVITY_PAGE).map((p) => ({ ...p })));
  // Insights goes right after Today.
  if (missing.includes(INSIGHTS_PAGE)) sorted.splice(Math.max(0, sorted.findIndex((p) => p.id === 'p-today')) + 1, 0, { ...INSIGHTS_PAGE });
  // Productivity goes right after Insights (or Today).
  if (missing.includes(PRODUCTIVITY_PAGE)) {
    const after = Math.max(sorted.findIndex((p) => p.id === 'p-insights'), sorted.findIndex((p) => p.id === 'p-today'));
    sorted.splice(after + 1, 0, { ...PRODUCTIVITY_PAGE });
  }
  const blocks = [...data.blocks];
  if (missing.includes(NOTEBOOK_PAGE) && notes) blocks.push(...notebookBlocks(notes));
  if (missing.includes(ASSISTANT_PAGE)) blocks.push(...assistantBlocks());
  if (missing.includes(DIARY_PAGE) && diary) blocks.push(...diaryBlocks(diary));
  if (missing.includes(HYDRA_PAGE)) blocks.push(...hydraBlocks());
  if (missing.includes(INSIGHTS_PAGE)) blocks.push(...insightsBlocks());
  if (missing.includes(PRODUCTIVITY_PAGE) && focus && kaizen) blocks.push(...productivityBlocks(focus, kaizen, collections.find((c) => c.id === 'c-tasks')));
  return { ...data, collections, pages: sorted.map((p, order) => ({ ...p, order })), blocks };
}

/** Every change needed to open a planner saved by an older version. Safe to run more than once. */
export function upgradePlanner(data: PlannerData): PlannerData {
  const upgraded = dropDiaryMood(ensureReminders(ensureSavingsInstallmentFields(ensureSleepInsight(ensureSleepLog(ensureSavingsHistory(ensureSavings(renameYearNote(ensureCorePages(unifyStarterCalendar(data))))))))));
  return {
    ...upgraded,
    blocks: splitLegacyInsights(upgraded.blocks),
    pages: upgraded.pages.map((page) => page.id === 'p-hydra' && page.title === 'Hydra' ? { ...page, title: 'Hydraa' }
      // The assistant is called Groot. A page you renamed yourself keeps your name.
      : page.id === 'p-assistant' && page.title === 'Assistant' ? { ...page, title: 'Groot' } : page),
    collections: upgraded.collections.map((list) => list.id === 'c-tasks' && !list.fields.some((field) => field.id === TASK_PERIOD_ID)
      ? { ...list, fields: [...list.fields, taskPeriod()] } : list.id === 'c-daily' ? {
      ...list,
      // Keep existing choices and values for old entries and imports.
      fields: list.fields.map((field) => field.id === 'mood' && field.type === 'select'
        ? { ...field, options: [...new Set([...DAILY_MOODS, ...field.options])] } : field),
    } : list),
  };
}

/** The Diary no longer has a mood. Its old Mood column and values are removed. The Daily log mood stays. */
function dropDiaryMood(data: PlannerData): PlannerData {
  const diary = data.collections.find((c) => c.id === 'c-diary');
  if (!diary?.fields.some((f) => f.id === 'mood')) return data;
  return {
    ...data,
    collections: data.collections.map((c) => (c === diary ? { ...c, fields: c.fields.filter((f) => f.id !== 'mood') } : c)),
    records: data.records.map((r) => {
      if (r.collectionId !== diary.id || !('mood' in r.values)) return r;
      const { mood: _mood, ...values } = r.values;
      return { ...r, values };
    }),
  };
}

/** The starter Vision Board used to say "2027". The planner works for every year, so it now says "This year". */
function renameYearNote(data: PlannerData): PlannerData {
  const old = data.blocks.find((b) => b.pageId === 'p-vision' && b.type === 'note' && b.title === '2027');
  if (!old) return data;
  return { ...data, blocks: data.blocks.map((b) => (b === old ? { ...b, title: 'This year' } : b)) };
}

/** The Money page gained a Savings card. Older planners get it once, after the row of small cards at the top. */
function ensureSavings(data: PlannerData): PlannerData {
  const page = data.pages.find((p) => p.id === 'p-money');
  const id = savingsCollection().id;
  if (!page || data.collections.some((c) => c.id === id) || data.blocks.some((b) => b.type === 'savings')) return data;
  const savings = { ...savingsCollection(), order: data.collections.length };
  const [block] = blocksFor(page.id, [{ type: 'savings', title: 'My savings', collection: savings, w: 12 }]);
  const onPage = byOrder(data.blocks.filter((b) => b.pageId === page.id));
  const topRow = onPage.findIndex((b) => b.w !== 3);
  onPage.splice(topRow < 0 ? onPage.length : topRow, 0, block);
  const order = new Map(onPage.map((b, i) => [b.id, i]));
  return {
    ...data,
    collections: [...data.collections, savings],
    blocks: [...data.blocks.map((b) => (order.has(b.id) ? { ...b, order: order.get(b.id)! } : b)), { ...block, order: order.get(block.id)! }],
  };
}

/** Savings gained a monthly history list. Added once wherever the Savings list exists. */
function ensureSavingsHistory(data: PlannerData): PlannerData {
  const history = savingsHistoryCollection();
  if (!data.collections.some((c) => c.id === 'c-savings') || data.collections.some((c) => c.id === history.id)) return data;
  return { ...data, collections: [...data.collections, { ...history, order: data.collections.length }] };
}

/* ---------------- Templates you can add from Settings ---------------- */

export interface Template { id: string; name: string; description: string; icon: string; build: (sample: boolean, today: string) => Bundle; }

function moneyBundle(sample: boolean, today: string): Bundle {
  const expenses = col('c-expenses', 'Expenses', 'wallet', 'rose', ['spent', 'paid', 'bought', 'expense'], [
    f('title', 'Item', 'text'), f('date', 'Date', 'date'),
    f('category', 'Category', 'select', ['Food', 'Transport', 'Shopping', 'Home', 'Health', 'Fun', 'Other']), f('amount', 'Amount', 'money'),
  ]);
  const income = col('c-income', 'Income', 'coins', 'sage', ['earned', 'income', 'salary'], [
    f('title', 'Source', 'text'), f('date', 'Date', 'date'), f('amount', 'Amount', 'money'),
  ]);
  const bills = col('c-bills', 'Bills', 'receipt', 'amber', ['bill'], [
    f('title', 'Bill', 'text'), f('date', 'Due', 'date'), f('amount', 'Amount', 'money'), f('done', 'Paid', 'checkbox'),
  ]);
  const savings = savingsCollection();
  const history = savingsHistoryCollection();
  const page: Page = { id: 'p-money', title: 'Money', icon: 'wallet', locked: false, hidden: false, order: 3 };
  const blocks = blocksFor(page.id, [
    { type: 'stat', title: 'Spent this month', collection: expenses, w: 3, settings: { range: 'thisMonth' } },
    { type: 'stat', title: 'Earned this month', collection: income, w: 3, settings: { range: 'thisMonth' } },
    { type: 'chart', title: 'Budget used', collection: expenses, w: 3, settings: { chartType: 'ring', range: 'thisMonth', target: 60000, palette: 'warm' } },
    { type: 'stat', title: 'Bills this month', collection: bills, w: 3, settings: { range: 'thisMonth' } },
    { type: 'savings', title: 'My savings', collection: savings, w: 12 },
    { type: 'chart', title: 'Where it went', collection: expenses, w: 4, settings: { chartType: 'doughnut', groupBy: 'field:category', range: 'thisMonth', palette: 'warm', legend: true } },
    { type: 'chart', title: 'Spending by month', collection: expenses, w: 8, settings: { chartType: 'stackedBar', groupBy: 'month', splitBy: 'field:category', range: 'last90', palette: 'warm', legend: true } },
    { type: 'table', title: 'All expenses', collection: expenses, w: 8 },
    { type: 'checklist', title: 'Bills to pay', collection: bills, w: 4, settings: { range: 'thisMonth', pageSize: '8' } },
  ]);
  const records: PlannerRecord[] = [];
  if (sample) {
    const month = monthKey(today);
    const day = Number(today.slice(8, 10));
    const list: [number, string, string, number][] = [
      [3, 'Weekly groceries', 'Food', 2450], [5, 'Metro card', 'Transport', 500], [7, 'Pharmacy', 'Health', 680], [10, 'Linen shirt', 'Shopping', 1899],
      [12, 'Dinner with Sam', 'Food', 1650], [14, 'Movie tickets', 'Fun', 720], [17, 'Desk lamp', 'Home', 1499], [19, 'Cab to client', 'Transport', 410], [21, 'Farmers market', 'Food', 860],
    ];
    const expenseRows: Record<string, CellValue>[] = [];
    for (let back = 3; back >= 0; back--) {
      const key = addMonths(month, -back);
      const scale = [1, 0.9, 1.15, 1][back];
      list.forEach(([d, title, category, amount], i) => {
        if (back === 0 && d > day) return;
        if (back > 0 && (i + back) % 4 === 0) return;
        expenseRows.push({ title, category, date: `${key}-${pad(Math.min(d + back, 28))}`, amount: Math.round((amount * scale) / 10) * 10 });
      });
    }
    records.push(...rows(expenses, expenseRows, today));
    records.push(...rows(income, [{ title: 'Salary', date: `${month}-01`, amount: 85000 }, { title: 'Freelance design', date: `${month}-15`, amount: 12000 }], today));
    records.push(...rows(bills, [
      ['Rent', 3, 22000], ['Electricity', 8, 1840], ['Internet', 12, 999], ['Gym', 25, 1500], ['Phone', 28, 599],
    ].map(([title, d, amount]) => ({ title, date: `${month}-${pad(d as number)}`, amount, done: (d as number) <= day })), today));
    records.push(...rows(savings, [
      { title: 'Salary account', type: 'Bank account', place: 'SBI', amount: 84500, date: today },
      { title: 'Emergency fund', type: 'Bank account', place: 'HDFC Bank', amount: 150000, date: today },
      { title: 'FD, 1 year', type: 'FD', place: 'SBI', amount: 208600, invested: 200000, date: today, maturity: addDays(today, 45) },
      { title: 'Recurring deposit', type: 'RD', place: 'India Post', amount: 36600, invested: 36000, date: today, maturity: addDays(today, 200) },
      { title: 'Index fund SIP', type: 'SIP / Mutual fund', place: 'Groww', amount: 124800, invested: 110000, date: today },
      { title: 'Shares', type: 'Stocks', place: 'Zerodha', amount: 96300, invested: 88000, date: today },
      { title: 'PPF', type: 'PPF', place: 'SBI', amount: 180000, invested: 180000, date: today },
    ], today));
    // Six months of history so the trend has a shape from day one. The last row matches the rows above.
    records.push(...rows(history, [0.82, 0.86, 0.9, 0.93, 0.97, 1].map((share, i) => ({
      date: `${addMonths(month, i - 5)}-01`, total: Math.round((880800 * share) / 100) * 100, invested: Math.round((614000 * share) / 100) * 100,
    })), today));
  }
  return { collections: [expenses, income, bills, savings, history], pages: [page], blocks, records };
}

function sleepCollection(): Collection {
  return col(SLEEP_ID, 'Sleep log', 'clock', 'blue', [], [
    f('date', 'Wake-up date', 'date'), f('sleep', 'Fell asleep at', 'time'), f('wake', 'Woke up at', 'time'), f('note', 'Note', 'text'),
  ]);
}

/** Install once on the existing Fitness page without changing workout data or order. */
function ensureSleepLog(data: PlannerData): PlannerData {
  const page = data.pages.find((p) => p.id === 'p-fitness');
  if (!page || data.collections.some((c) => c.id === SLEEP_ID) || data.blocks.some((b) => b.pageId === page.id && b.type === 'sleep')) return data;
  const sleep = { ...sleepCollection(), order: data.collections.length };
  const [block] = blocksFor(page.id, [{ type: 'sleep', title: 'Sleep & wake log', collection: sleep, w: 12 }]);
  const last = data.blocks.reduce((order, b) => b.pageId === page.id ? Math.max(order, b.order) : order, -1);
  return { ...data, collections: [...data.collections, sleep], blocks: [...data.blocks, { ...block, order: last + 1 }] };
}

/**
 * Insights gained a sleep card. Older planners get it once, after "Mood and energy".
 * The sleep card remembers this, so removing the Insights card keeps it removed.
 */
function ensureSleepInsight(data: PlannerData): PlannerData {
  const page = data.pages.find((p) => p.id === INSIGHTS_PAGE.id);
  const sleepCards = data.blocks.filter((b) => b.type === 'sleep');
  if (!page || !sleepCards.length || sleepCards.some((b) => b.settings['insightAdded'])) return data;
  const mark = (b: Block): Block => (b.type === 'sleep' ? { ...b, settings: { ...b.settings, insightAdded: true } } : b);
  const isSleepInsight = (b: Block) => b.pageId === page.id && b.type === 'insights' && b.settings['card'] === 'sleep';
  if (data.blocks.some(isSleepInsight)) return { ...data, blocks: data.blocks.map(mark) };
  const [card] = blocksFor(page.id, [{ type: 'insights', title: '', w: 12, settings: { card: 'sleep' } }]);
  const onPage = byOrder(data.blocks.filter((b) => b.pageId === page.id));
  const after = onPage.findIndex((b) => b.type === 'insights' && b.settings['card'] === 'check-in');
  onPage.splice(after < 0 ? onPage.length : after + 1, 0, card);
  const order = new Map(onPage.map((b, i) => [b.id, i]));
  return {
    ...data,
    blocks: [...data.blocks.map((b) => mark(order.has(b.id) ? { ...b, order: order.get(b.id)! } : b)), { ...card, order: order.get(card.id)! }],
  };
}

function fitnessBundle(sample: boolean, today: string): Bundle {
  const workouts = col('c-workouts', 'Workouts', 'run', 'teal', ['workout', 'ran', 'run', 'yoga', 'gym', 'walk', 'cycling', 'swim'], [
    f('title', 'Session', 'text'), f('type', 'Type', 'select', ['Strength', 'Run', 'Yoga', 'Walk', 'Cycling', 'Pilates']),
    f('date', 'Date', 'date'), f('minutes', 'Minutes', 'number'), f('done', 'Done', 'checkbox'),
  ]);
  const sleep = sleepCollection();
  const page: Page = { id: 'p-fitness', title: 'Fitness', icon: 'run', locked: false, hidden: false, order: 4 };
  const blocks = blocksFor(page.id, [
    { type: 'stat', title: 'Minutes this week', collection: workouts, w: 4, settings: { valueFieldId: 'minutes', range: 'thisWeek', target: 150 } },
    { type: 'chart', title: 'Weekly goal', collection: workouts, w: 4, settings: { chartType: 'ring', valueFieldId: 'minutes', range: 'thisWeek', target: 150, palette: 'cool' } },
    { type: 'stat', title: 'Sessions this month', collection: workouts, w: 4, settings: { valueFieldId: '', range: 'thisMonth' } },
    { type: 'chart', title: 'Minutes per week', collection: workouts, w: 8, settings: { chartType: 'line', groupBy: 'week', valueFieldId: 'minutes', range: 'last90', palette: 'cool' } },
    { type: 'chart', title: 'By type', collection: workouts, w: 4, settings: { chartType: 'horizontalBar', groupBy: 'field:type', valueFieldId: 'minutes', range: 'last90', palette: 'cool' } },
    { type: 'checklist', title: 'This week', collection: workouts, w: 6, settings: { range: 'thisWeek' } },
    { type: 'table', title: 'Workout log', collection: workouts, w: 6, settings: { columns: 'date,type,title,minutes', pageSize: '5' } },
    { type: 'sleep', title: 'Sleep & wake log', collection: sleep, w: 12, settings: { insightAdded: true } },
  ]);
  const records: PlannerRecord[] = [];
  if (sample) {
    const plan: [string, string, number][] = [['Strength', 'Upper body', 45], ['Run', 'Easy 5k', 30], ['Yoga', 'Flow', 30], ['Pilates', 'Core', 35], ['Walk', 'Long walk', 60], ['Cycling', 'Hills', 40]];
    const week = startOfWeek(today);
    const list: Record<string, CellValue>[] = [];
    for (let w = 11; w >= 0; w--) {
      const start = addDays(week, -7 * w);
      const count = [3, 4, 3, 5, 4, 2, 4, 5, 3, 4, 5, 4][11 - w];
      for (let i = 0; i < count; i++) {
        const date = addDays(start, [0, 1, 3, 4, 5, 6][i % 6]);
        const [type, title, minutes] = plan[(i + w) % plan.length];
        list.push({ type, title, date, minutes: minutes + ((w * 7 + i * 3) % 4) * 5, done: date < today });
      }
    }
    list.push({ type: 'Yoga', title: 'Morning flow', date: today, minutes: 30, done: true });
    records.push(...rows(workouts, list, today));
  }
  return { collections: [workouts, sleep], pages: [page], blocks, records };
}

function readingBundle(sample: boolean, today: string): Bundle {
  const books = col('c-books', 'Books', 'book', 'sand', ['book', 'read', 'reading'], [
    f('title', 'Title', 'text'), f('author', 'Author', 'text'), f('status', 'Status', 'select', ['Want to read', 'Reading', 'Finished']),
    f('rating', 'Rating', 'rating'), f('date', 'Finished on', 'date'), f('cover', 'Cover', 'url'),
  ]);
  const page: Page = { id: 'p-reading', title: 'Reading', icon: 'book', locked: false, hidden: false, order: 5 };
  const blocks = blocksFor(page.id, [
    { type: 'board', title: 'My shelf', collection: books, w: 12, settings: { groupFieldId: 'status', columns: 'author,rating' } },
    { type: 'stat', title: 'Finished this year', collection: books, w: 4, settings: { valueFieldId: '', range: 'thisYear' } },
    { type: 'chart', title: 'Ratings', collection: books, w: 8, settings: { chartType: 'bar', groupBy: 'field:rating', valueFieldId: '', palette: 'warm' } },
  ]);
  const records = sample ? rows(books, [
    { title: 'Atomic Habits', author: 'James Clear', status: 'Finished', rating: 5, date: addDays(today, -40) },
    { title: 'Deep Work', author: 'Cal Newport', status: 'Finished', rating: 4, date: addDays(today, -12) },
    { title: 'The Psychology of Money', author: 'Morgan Housel', status: 'Reading', rating: 0, date: '' },
    { title: 'Project Hail Mary', author: 'Andy Weir', status: 'Want to read', rating: 0, date: '' },
    { title: 'Ikigai', author: 'Héctor García', status: 'Want to read', rating: 0, date: '' },
  ], today) : [];
  return { collections: [books], pages: [page], blocks, records };
}

function blankBundle(): Bundle {
  const notes = col(createId('c'), 'My list', 'list', 'sage', ['note'], [f('title', 'Name', 'text'), f('date', 'Date', 'date'), f('done', 'Done', 'checkbox')]);
  const page: Page = { id: createId('p'), title: 'New page', icon: 'list', locked: false, hidden: false, order: 9 };
  return { collections: [notes], pages: [page], blocks: blocksFor(page.id, [{ type: 'checklist', title: 'My list', collection: notes, w: 6 }]), records: [] };
}

export const TEMPLATES: Template[] = [
  { id: 'money', name: 'Money', description: 'Expenses, income, bills and savings, with a budget ring and monthly charts.', icon: 'wallet', build: moneyBundle },
  { id: 'fitness', name: 'Fitness', description: 'Workout and sleep logs, with a weekly workout goal and sleep averages.', icon: 'run', build: fitnessBundle },
  { id: 'reading', name: 'Reading', description: 'A book board from "want to read" to "finished", with ratings.', icon: 'book', build: readingBundle },
  { id: 'blank', name: 'Blank page', description: 'One empty list to shape however you like.', icon: 'list', build: () => blankBundle() },
];

function coreSample(c: Collection[], today: string): PlannerRecord[] {
  const [tasks, schedule, events, habits, daily, goals, notes, diary, focus, kaizen] = c;
  const hour = new Date().getHours();
  const blocks: [string, string][] = [['07:30', 'Wake up and stretch'], ['08:30', 'Breakfast'], ['09:30', 'Deep work'], ['12:30', 'Lunch'], ['14:00', 'Meetings'], ['18:00', 'Evening walk'], ['20:00', 'Dinner'], ['22:30', 'Lights out']];
  const week = startOfWeek(today);
  const habitChecks: Record<string, CellValue>[] = [];
  habits.fields[0].options.forEach((habit, h) => {
    for (let d = 0; d < 7; d++) {
      const date = addDays(week, d);
      if (date <= today && (h + d) % 3 !== 0) habitChecks.push({ habit, date });
    }
  });
  return [
    ...rows(schedule, blocks.map(([time, title]) => ({ title, time, date: today, done: Number(time.slice(0, 2)) < hour })), today),
    ...rows(tasks, [
      { title: 'Prep Monday slides', date: today, time: '15:00', category: 'Work', done: false },
      { title: 'Send invoice', date: today, time: '16:00', category: 'Work', done: true },
      { title: 'Water the plants', date: today, time: '09:30', category: 'Home', done: true },
      { title: 'Call mom', date: today, time: '18:00', category: 'Personal', done: false },
      { title: 'Renew passport', date: addDays(today, -3), time: '', category: 'Personal', done: false },
      { title: 'Book dentist', date: addDays(today, 2), time: '11:00', category: 'Health', done: false },
      { title: 'Plan weekend trip', date: addDays(today, 4), time: '', category: 'Personal', done: false },
    ], today),
    ...rows(events, [
      { title: 'Coffee with Riya', date: today, time: '17:30', place: 'Blue Tokai' },
      { title: 'Team check-in', date: addDays(today, 2), time: '11:00', place: 'Online' },
      { title: 'Dentist', date: addDays(today, 5), time: '10:00', place: 'Smile Clinic' },
      { title: 'New Year dinner', date: addDays(today, 8), time: '20:00', place: 'Home' },
      { title: 'Pilates workshop', date: addDays(today, 12), time: '09:00', place: 'Studio 4' },
    ], today),
    ...rows(habits, habitChecks, today),
    ...rows(daily, [{ date: today, water: 4, mood: 'Good', energy: 4 }], today),
    ...rows(goals, [
      { title: 'Run a half marathon', area: 'Health', note: 'Feel strong at 30.', done: false, picture: '' },
      { title: 'Visit Japan in spring', area: 'Travel', note: 'Cherry blossoms in Kyoto.', done: false, picture: '' },
      { title: 'Save six months of expenses', area: 'Money', note: 'Freedom to choose.', done: false, picture: '' },
      { title: 'Learn to cook 10 dishes', area: 'Home', note: 'Friday dinners at home.', done: true, picture: '' },
      { title: 'Lead a project end to end', area: 'Career', note: 'Grow into a lead role.', done: false, picture: '' },
      { title: 'Read 24 books', area: 'Learning', note: 'Two a month.', done: false, picture: '' },
    ], today),
    ...rows(notes, [
      {
        title: 'Welcome to your notebook', updated: today, pinned: true,
        content: '<h2>Write anything here</h2><p>Use the toolbar for <strong>bold</strong>, <u>underline</u>, headings, lists and links.</p>'
          + '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Try a checklist</p></li><li data-type="taskItem" data-checked="false"><p>Pin a note to keep it on top</p></li></ul>'
          + '<blockquote><p>Each note is one row in the Notebook sheet of your Excel file.</p></blockquote>',
      },
      { title: 'Trip ideas', updated: addDays(today, -2), pinned: false, content: '<h2>Japan in spring</h2><ol><li><p>Kyoto for the cherry blossoms</p></li><li><p>Two days in Nara</p></li><li><p>Book the rail pass early</p></li></ol>' },
    ], today),
    ...rows(diary, [
      { date: addDays(today, -1), title: 'A calm day', entry: '<p>Finished the slides early and went for a long walk. <strong>Small win:</strong> no phone after 10 pm.</p>' },
    ], today),
    ...rows(focus, [
      { date: addDays(today, -4), time: '09:30', task: 'Write project plan', minutes: 25, technique: 'Pomodoro', result: 'Completed', rating: 4 },
      { date: addDays(today, -3), time: '10:00', task: 'Study Angular signals', minutes: 52, technique: '52 / 17', result: 'Completed', rating: 5 },
      { date: addDays(today, -2), time: '14:00', task: 'Prep Monday slides', minutes: 90, technique: 'Deep work', result: 'Completed', rating: 4 },
      { date: addDays(today, -1), time: '09:30', task: 'Inbox zero', minutes: 10, technique: 'Kaizen', result: 'Completed', rating: 3 },
      { date: addDays(today, -1), time: '11:00', task: 'Prep Monday slides', minutes: 14, technique: 'Pomodoro', result: 'Stopped early', rating: 2 },
      { date: today, time: '09:30', task: 'Prep Monday slides', minutes: 25, technique: 'Pomodoro', result: 'Completed', rating: 4 },
    ], today),
    ...rows(kaizen, [
      { date: addDays(today, -2), improvement: 'Put the phone in another room while working', area: 'Work', status: 'Done', learned: 'Two extra focus sessions.' },
      { date: addDays(today, -1), improvement: 'Lay out gym clothes the night before', area: 'Health', status: 'Done', learned: '' },
      { date: today, improvement: 'Close email for the first hour', area: 'Work', status: 'Planned', learned: '' },
    ], today),
  ];
}

/** A new planner: the fixed pages (Today, Calendar, Vision Board, Notebook, Assistant) plus Money and Fitness. */
export function starterPlanner(profile: Profile, sample: boolean, today: string): PlannerData {
  const core = coreCollections();
  const { pages, blocks } = corePages(core);
  const money = moneyBundle(sample, today);
  const fitness = fitnessBundle(sample, today);
  const collections = [...core, ...money.collections, ...fitness.collections].map((c, order) => ({ ...c, order }));
  return {
    version: 2,
    profile,
    collections,
    records: [...(sample ? coreSample(core, today) : []), ...money.records, ...fitness.records],
    pages: [...pages, ...money.pages, ...fitness.pages].map((p, order) => ({ ...p, order })),
    blocks: [...blocks, ...money.blocks, ...fitness.blocks],
  };
}

/** Adds a template to an existing planner, renaming ids that already exist. */
export function addTemplate(data: PlannerData, templateId: string, sample: boolean, today: string): PlannerData {
  const template = TEMPLATES.find((t) => t.id === templateId);
  if (!template) return data;
  const bundle = template.build(sample, today);
  const taken = new Set([...data.collections.map((c) => c.id), ...data.pages.map((p) => p.id)]);
  const rename = new Map<string, string>();
  for (const item of [...bundle.collections, ...bundle.pages]) {
    if (taken.has(item.id)) rename.set(item.id, createId(item.id.slice(0, 2)));
  }
  const id = (value: string) => rename.get(value) ?? value;
  const collections = bundle.collections.map((c, i) => ({ ...c, id: id(c.id), order: data.collections.length + i, quickWords: taken.has(c.id) ? [] : c.quickWords }));
  const pages = bundle.pages.map((p, i) => ({ ...p, id: id(p.id), order: data.pages.length + i }));
  const blocks = bundle.blocks.map((b) => ({ ...b, pageId: id(b.pageId), collectionId: id(b.collectionId) }));
  const records = bundle.records.map((r) => ({ ...r, collectionId: id(r.collectionId) }));
  return { ...data, collections: [...data.collections, ...collections], pages: [...data.pages, ...pages], blocks: [...data.blocks, ...blocks], records: [...data.records, ...records] };
}

export { fieldKey };
