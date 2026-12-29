/* A short-lived Google access token for this browser tab only. */
export interface OwnerSheetTabToken {
  owner: string;
  clientId: string;
  sheetId: string;
  token: string;
  expires: number;
}

const KEY = 'planner-owner-sheet-tab-v1';
const normalizedOwner = (value: string): string => value.trim().toLowerCase();

/** All storage access can fail in private or restricted browsers. */
export function clearOwnerSheetTab(storage: Storage): void {
  try { storage.removeItem(KEY); } catch { /* continue without tab storage */ }
}

export function saveOwnerSheetTab(storage: Storage, value: OwnerSheetTabToken): boolean {
  if (!normalizedOwner(value.owner) || !value.clientId || !value.sheetId || !value.token || !Number.isFinite(value.expires)) return false;
  try {
    storage.setItem(KEY, JSON.stringify({ ...value, owner: normalizedOwner(value.owner) }));
    return true;
  } catch {
    return false;
  }
}

/** Only use a token for the verified owner, OAuth client and Sheet that saved it. */
export function loadOwnerSheetTab(storage: Storage, owner: string, clientId: string, sheetId: string, now = Date.now()): OwnerSheetTabToken | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid saved session');
    const session = value as Partial<OwnerSheetTabToken>;
    if (!normalizedOwner(owner) || !clientId || !sheetId || session.owner !== normalizedOwner(owner) ||
        session.clientId !== clientId || session.sheetId !== sheetId || typeof session.token !== 'string' || !session.token ||
        typeof session.expires !== 'number' || !Number.isFinite(session.expires) || session.expires <= now) {
      clearOwnerSheetTab(storage);
      return null;
    }
    return session as OwnerSheetTabToken;
  } catch {
    clearOwnerSheetTab(storage);
    return null;
  }
}
