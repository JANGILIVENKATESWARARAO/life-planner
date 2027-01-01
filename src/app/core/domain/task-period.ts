import { Collection, Field, fieldOf } from './model';

export const TASK_PERIOD_CHOICES = ['Morning', 'Afternoon', 'Evening', 'Night'] as const;
export const TASK_PERIOD_ID = 'timeOfDay';

export function taskPeriodField(collection?: Collection): Field | undefined {
  const field = fieldOf(collection, TASK_PERIOD_ID);
  return collection?.id === 'c-tasks' && field?.type === 'select' ? field : undefined;
}

export function taskPeriodChoices(field?: Field): { value: string; label: string }[] {
  return [{ value: '', label: 'Any time' }, ...(field?.options ?? []).map((value) => ({ value, label: value }))];
}
