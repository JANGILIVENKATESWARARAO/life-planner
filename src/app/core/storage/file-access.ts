/* The browser's File System Access API (Chrome and Edge). Typed here because TypeScript's DOM types do not include it. */

export interface WritableFile { write(data: BufferSource | Blob): Promise<void>; close(): Promise<void>; }
export interface ExcelFileHandle {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableFile>;
  queryPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
}
interface PickerWindow {
  showOpenFilePicker?(options: unknown): Promise<ExcelFileHandle[]>;
  showSaveFilePicker?(options: unknown): Promise<ExcelFileHandle>;
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TYPES = [{ description: 'Excel workbook', accept: { [XLSX_MIME]: ['.xlsx'] } }];
const picker = () => globalThis as unknown as PickerWindow;

/** True in browsers that can save straight into a file on disk. */
export function canLinkFiles(): boolean {
  return typeof picker().showSaveFilePicker === 'function' && typeof picker().showOpenFilePicker === 'function';
}

export async function pickNewFile(suggestedName = 'life-planner-2027.xlsx'): Promise<ExcelFileHandle> {
  return picker().showSaveFilePicker!({ suggestedName, types: TYPES });
}

export async function pickExistingFile(): Promise<ExcelFileHandle> {
  const [handle] = await picker().showOpenFilePicker!({ types: TYPES, multiple: false });
  return handle;
}

export async function hasPermission(handle: ExcelFileHandle, ask: boolean): Promise<boolean> {
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return ask && handle.requestPermission ? (await handle.requestPermission({ mode: 'readwrite' })) === 'granted' : false;
}

export async function writeFile(handle: ExcelFileHandle, bytes: ArrayBuffer): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(bytes);
  await writable.close();
}

export function download(bytes: ArrayBuffer, fileName: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The user closed the picker: not an error. */
export const isCancel = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/** Windows locks a workbook while Excel has it open. */
export const isLocked = (error: unknown) =>
  error instanceof DOMException && ['NoModificationAllowedError', 'InvalidStateError', 'NotReadableError'].includes(error.name);
