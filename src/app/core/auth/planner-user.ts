/**
 * Test-only UI gate. This file and its values are public in the deployed web app.
 * It does not secure private data. Google still controls access to the sheet.
 */
export const PLANNER_USER = {
  username: 'JangiliBuilds',
  password: 'Jangili@5749',
} as const;

export function isPlannerUser(username: string, password: string): boolean {
  return username === PLANNER_USER.username && password === PLANNER_USER.password;
}
