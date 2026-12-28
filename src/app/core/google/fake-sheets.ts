/* An in-memory stand-in for the Google Sheets API, used by tests only. */
type Value = string | number | boolean;
interface FakeTab { sheetId: number; title: string; rows: number; columns: number; cells: Value[][]; }

export class FakeSheets {
  readonly calls: string[] = [];
  tabs: FakeTab[] = [{ sheetId: 0, title: 'Sheet1', rows: 1000, columns: 26, cells: [] }];
  /** Set to an HTTP status to make the next call fail. */
  failNext = 0;

  constructor(readonly title = 'Life Planner') {}

  tab(title: string): FakeTab | undefined {
    return this.tabs.find((t) => t.title === title);
  }

  /** Edits a cell, like typing in Google Sheets. */
  set(title: string, row: number, column: number, value: Value): void {
    const tab = this.tab(title)!;
    (tab.cells[row] ??= [])[column] = value;
  }

  readonly fetch = async (url: string, init: RequestInit): Promise<Response> => {
    this.calls.push(`${init.method} ${url.split('?')[0].split('/').pop()}`);
    if (this.failNext) {
      const status = this.failNext;
      this.failNext = 0;
      return new Response(JSON.stringify({ error: { message: `Failed with ${status}` } }), { status });
    }
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (init.method === 'GET' && url.includes('values:batchGet')) {
      const ranges = new URL(url).searchParams.getAll('ranges').map((r) => r.slice(1, -1).replace(/''/g, "'"));
      return json({ valueRanges: ranges.map((title) => ({ range: title, values: this.values(this.tab(title)!) })) });
    }
    if (init.method === 'GET') {
      return json({ properties: { title: this.title }, sheets: this.tabs.map((t) => ({ properties: { sheetId: t.sheetId, title: t.title, gridProperties: { rowCount: t.rows, columnCount: t.columns } } })) });
    }
    const { requests } = JSON.parse(String(init.body)) as { requests: Record<string, any>[] };
    const before = structuredClone(this.tabs);
    try {
      for (const request of requests) this.apply(request);
    } catch (error) {
      this.tabs = before;
      return new Response(JSON.stringify({ error: { message: (error as Error).message } }), { status: 400 });
    }
    return json({ replies: [] });
  };

  private values(tab: FakeTab): Value[][] {
    const rows = tab.cells.map((row) => {
      const copy = [...(row ?? [])].map((v) => (v === undefined ? '' : v));
      while (copy.length && copy[copy.length - 1] === '') copy.pop();
      return copy;
    });
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    return rows;
  }

  private apply(request: Record<string, any>): void {
    if (request['addSheet']) {
      const p = request['addSheet'].properties;
      if (this.tabs.some((t) => t.title.toLowerCase() === p.title.toLowerCase())) throw new Error(`A sheet named ${p.title} exists.`);
      this.tabs.push({ sheetId: p.sheetId, title: p.title, rows: p.gridProperties.rowCount, columns: p.gridProperties.columnCount, cells: [] });
    } else if (request['updateSheetProperties']) {
      const p = request['updateSheetProperties'].properties;
      const tab = this.tabs.find((t) => t.sheetId === p.sheetId)!;
      tab.rows = p.gridProperties.rowCount;
      tab.columns = p.gridProperties.columnCount;
    } else if (request['updateCells']) {
      const { range, rows } = request['updateCells'];
      const tab = this.tabs.find((t) => t.sheetId === range.sheetId);
      if (!tab) throw new Error('No such sheet.');
      if (rows.length > tab.rows || rows.some((r: { values: unknown[] }) => r.values.length > tab.columns)) throw new Error('Range exceeds grid limits.');
      tab.cells = rows.map((r: { values: { userEnteredValue?: Record<string, Value> }[] }) => r.values.map((c) => {
        const v = c.userEnteredValue;
        return v ? (v['stringValue'] ?? v['numberValue'] ?? v['boolValue'] ?? '') : '';
      }));
    } else if (request['deleteSheet']) {
      if (this.tabs.length === 1) throw new Error('You cannot remove all the sheets in a document.');
      this.tabs = this.tabs.filter((t) => t.sheetId !== request['deleteSheet'].sheetId);
    }
  }
}
