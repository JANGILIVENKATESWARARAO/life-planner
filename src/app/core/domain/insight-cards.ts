import { Block, byOrder } from './model';

/** Each card uses the regular page grid, so its width and position can be saved separately. */
export const INSIGHT_CARDS = [
  { value: 'overview', label: 'Daily overview', width: 12 },
  { value: 'category', label: 'Where your money went', width: 6 },
  { value: 'spending', label: 'Spending, last 14 days', width: 6 },
  { value: 'tasks', label: 'To-dos this week', width: 6 },
  { value: 'check-in', label: 'Mood and energy, last 14 days', width: 6 },
  { value: 'sleep', label: 'Sleep, last 14 days', width: 12 },
  { value: 'expenses', label: 'Top 3 expenses', width: 6 },
  { value: 'monthly', label: 'Spent this month', width: 6 },
  { value: 'overdue', label: 'Overdue', width: 6 },
  { value: 'today', label: 'Due today', width: 6 },
  { value: 'bills', label: 'Bills to pay (next 7 days)', width: 6 },
  { value: 'next', label: 'Coming up (next 7 days)', width: 6 },
  { value: 'diary', label: 'Diary', width: 12 },
] as const;

export function insightCard(value: unknown): typeof INSIGHT_CARDS[number] {
  return INSIGHT_CARDS.find((card) => card.value === value) ?? INSIGHT_CARDS[0];
}

/** Replace a legacy dashboard in place. Keep unrelated blocks and later edits intact. */
export function splitLegacyInsights(blocks: Block[]): Block[] {
  const isLegacy = (block: Block) => block.type === 'insights' && !block.settings['card'];
  const pages = new Set(blocks.filter(isLegacy).map((block) => block.pageId));
  if (!pages.size) return blocks;
  const taken = new Set(blocks.map((block) => block.id));
  const newId = (base: string) => {
    let id = base;
    let suffix = 1;
    while (taken.has(id)) id = `${base}-${suffix++}`;
    taken.add(id);
    return id;
  };
  const expanded = [...pages].flatMap((page) => byOrder(blocks.filter((block) => block.pageId === page))
    .flatMap((block) => isLegacy(block) ? INSIGHT_CARDS.map((card, index) => ({
      ...block,
      id: index ? newId(`${block.id}-${card.value}`) : block.id,
      title: index ? '' : block.title,
      w: card.width,
      h: index ? 'auto' as const : block.h,
      settings: { ...block.settings, card: card.value },
    })) : [block]).map((block, order) => ({ ...block, order })));
  return [...blocks.filter((block) => !pages.has(block.pageId)), ...expanded];
}
