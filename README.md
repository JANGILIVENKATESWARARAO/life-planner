# Life Planner 2027 (v2)

Pages made of blocks. Your data in lists you shape yourself. Saved in your browser and in an Excel file you own.

## Run it

You need Node 24 (or 22.22+). Then:

```bash
npm install
npm start          # http://localhost:4200
npm test           # Vitest
npm run build      # dist/life-planner/browser, ready for any static host
```

Versions: Angular 22.3, Angular CDK 22.3, TypeScript 6.0, Vitest 5.1, SheetJS 0.20.3. The app is zoneless and uses signals everywhere.

## The idea in one minute

- **Pages.** Today, Calendar and Vision Board are always there. Money and Fitness come ready-made. Add more pages any time.
- **Blocks.** A page is a grid of blocks. Press **Edit page** to drag blocks, pull the right edge to resize (quarter, third, half, two thirds, full), and open a block's settings on the side.
- **Lists.** All data lives in lists (collections). You choose the fields: text, number, money, date, time, checkbox, choice, rating, link. One list can feed many blocks.
- **Block types.** Day overview, checklist, table (sort, search, totals, pages), chart (bar, stacked bar, horizontal bar, line, doughnut, progress bars, spinning ring), big number, daily counter, habit grid, board (drag cards between columns), calendar, gallery (vision board) and note.
- **Quick add.** Press Ctrl+K (⌘K on Mac) and type "spent 450 food" or "call mom tomorrow 5pm". The app shows what it understood before you press Enter.
- **Undo.** Ctrl+Z, or the Undo button after any delete.

## Where your data is saved

1. **In this browser first** (IndexedDB), so the app is fast and works offline.
2. **In your Excel file**, a moment later, when you link one (Chrome and Edge). If Excel has the file open, the app waits and tries again. Nothing is lost.
3. **Edits in Excel come back.** Change the file in Excel, return to the app, and it reads your changes.
4. **Other browsers** (Firefox, Safari): use Download Excel and Import Excel in Settings.

### Excel layout

| Sheet | What it holds |
| --- | --- |
| One sheet per list (Tasks, Expenses, …) | Your field names as headers, then ID and Created |
| `_Collections`, `_Fields` | Lists, their fields and choices |
| `_Pages`, `_Blocks` | Pages and their blocks (block settings as JSON) |
| `_Profile` | Name, currency, theme |

- Add a row in Excel: it appears in the app.
- Add a column in Excel: it becomes a new text field.
- Sheets you add yourself are kept and never changed.
- Import any normal workbook: each sheet becomes a list, field types are guessed, and an "Imported" page shows them as tables.

## Project layout

```
src/app/
  core/domain/    Pure TypeScript: model, fields, dates, queries, chart engine, quick add, templates, block registry
  core/storage/   Planner store (signals + undo), IndexedDB, Excel codec, Excel file sync, theme
  ui/             Shared controls: button, input, select, toggle, segmented, textarea, side panel, dialog, pager, …
  blocks/         One folder per block type, plus the chart components
  pages/          Page view (grid, edit mode), block frame (drag + resize), block settings, add block
  shell/          Side nav, quick add, sync status, toast
  settings/       Settings page and the list (collection) editor
  shared/         Record dialog: edits any record, built from its list's fields
```

Every component has its own `.ts`, `.html`, `.scss` and `.spec.ts`. Inter is the only font.

## Calendar views

The Calendar tab puts dated planner events and tasks in one calendar, alongside connected Google items. Use the Calendar view menu to switch between Day, Work week (Monday to Friday), Week (Monday to Sunday), and Month. Day can show one to seven days. The hourly views show timed items in their starting hour and put due-date-only and all-day items in the No time row. The original Events and Tasks by day blocks merge when the old default layout opens; their Excel sheets and records stay separate.

## Google Calendar (read-only)

Your Google Calendar events and Google Tasks with a due date show in every calendar block, next to your own items. Click one to open it in Google.

- Turn it on in **Settings → Google Calendar**. The page walks you through a one-time Google Cloud setup (a free OAuth client ID, no secret, no server).
- Sign-in uses Google's own window. The planner only asks to *read* calendars and tasks, and never changes them.
- Pick which calendars show and give each one a colour from the theme. To hide Google in one block, use its setting "Hide Google Calendar events".
- Google events are fetched for the six weeks on screen, kept for 5 minutes, and fetched again when you come back to the tab.
- Google access lasts about an hour and ends when you close the tab. The block then shows "Reconnect Google". Your choices are kept in this browser.
- Google events are not written to the Excel file.
- Code: `core/google/google-calendar.ts` (turns Google answers into day items, tested) and `core/google/google-calendar.service.ts` (sign-in and fetching).

## Styling (Tailwind CSS 4)

- Components are styled with Tailwind classes in their `.html` file. Styles for the component's own tag go in `host: { class: '…' }` in the `.ts` file.
- The `.scss` file stays, but it only holds what classes can't say well: the Today cairn stones, the counter slot shapes and the self-drawing checkmark.
- All colours, radii, shadows, text sizes and animations come from `@theme` in `src/styles/theme-tokens.css`. The default Tailwind palette, fonts, radii and shadows are switched off, so `bg-red-500` or `font-serif` simply produce nothing.
- Dark mode only changes the token values under `[data-theme='dark']`. `dark:` classes follow the app theme too.
- Setup: `.postcssrc.json` loads `@tailwindcss/postcss`, and `src/styles.css` starts with `@import 'tailwindcss'`.

| Job | Classes |
| --- | --- |
| Backgrounds | `bg-canvas`, `bg-surface`, `bg-surface-muted`, `bg-surface-sunken`, `bg-primary`, `bg-drop` |
| Text | `text-ink`, `text-ink-muted`, `text-ink-faint`, `text-on-primary`, `text-danger` |
| Lines | `border-line`, `border-line-strong`, `outline-focus` |
| List colours | `sage`, `amber`, `rose`, `sand`, `teal`, `blue`, `plum` (for example `bg-sage`). Inside a block, `bg-(--tone)` is the block's list colour and `bg-(--tone)/16` a light tint |
| Text sizes | `text-2xs` 11px, `text-xs` 12, `text-sm` 13, `text-base` 14, `text-md` 15, `text-lg` 16, `text-xl` 18, `text-2xl` 20, `text-3xl` 32, `text-4xl` 56 |
| Corners and shadows | `rounded-xs/sm/md/lg/full`, `shadow-card`, `shadow-pop`, `shadow-lift` |
| Motion | `ease-spring`, `ease-glide`, `animate-rise`, `animate-pop`, `animate-fade`, `animate-slide-in`, `animate-bar`, `animate-draw` and more |
| Layout | Pages are a `@container/page` and blocks a `@container/block`, so blocks use `@min-[720px]/block:` and frames `@min-[680px]/page:`. Phone styles use `max-nav:` (below 761px) |

See `docs/ADD-A-BLOCK-TYPE.md` to add a new block type, and `docs/V1-TO-V2.md` for what changed from v1.
