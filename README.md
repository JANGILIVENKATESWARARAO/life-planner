# Life Planner (v2)

Pages made of blocks. Your data in lists you shape yourself. Your private planner opens from Google Sheets.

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
- **Savings.** The Money page has a My savings card: bank accounts, FDs, RDs, stocks, SIPs, PPF and more. It shows your total, the split by type and by bank, gain against what you invested, and FDs or RDs maturing in the next 90 days. Each row is one account; update its current value when it changes. Older planners get the card and a Savings sheet once.
- **Sleep.** Fitness has a Sleep & wake log. Use the date you woke up, enter one or both times, and see sleep duration, a seven-day average and late flags. Defaults are 23:00 for bedtime and 07:30 for wake-up, adjustable in card settings. The log uses the same storage and connected Sheet sync as other planner lists.
- **Sleep insights.** The Insights page has a Sleep card for the last 14 wake-up dates: average sleep (and the change from the 14 days before), usual bedtime and wake-up, late bedtimes, late wake-ups, nights under 7 hours, and a bar chart of hours slept. It uses the targets set on the Fitness sleep card. Older planners get the card once; if you remove it, it stays removed.
- **Savings over time.** Each month keeps one row in the Savings history list with your total. The Savings card shows the change since last month and an "Over time" line chart. The row updates in the same step as your edit, so Undo removes both.
- **Quick sleep logging.** On the Fitness sleep card, tap "Going to bed now" or "Just woke up", or type the times in the boxes for last night. In Quick add, lines like "slept 23:40 woke 7:10" or "bed 11:30pm up 6:45 yesterday" fill one night in the sleep log.
- **Sleep and your day.** The Insights sleep card compares energy and mood after nights of 7 hours or more with shorter nights, over the last 30 days.
- **Checks.** Every push to test, test-v2 or master runs the build and all tests on GitHub (Actions tab). See docs/signed-in-checklist.md for the manual checks after a release.
- **Blocks.** A page is a grid of blocks. Press **Edit page** to drag blocks, pull the right edge to resize (quarter, third, half, two thirds, full), and open a block's settings on the side.
- **Lists.** All data lives in lists (collections). You choose the fields: text, number, money, date, time, checkbox, choice, rating, link. One list can feed many blocks.
- **Block types.** Day overview, checklist, table (sort, search, totals, pages), chart (bar, stacked bar, horizontal bar, line, doughnut, progress bars, spinning ring), big number, daily counter, habit grid, board (drag cards between columns), calendar, gallery (vision board) and note.
- **Quick add.** Press Ctrl+K (⌘K on Mac) and type "spent 450 food" or "call mom tomorrow 5pm". The app shows what it understood before you press Enter.
- **Undo.** Ctrl+Z, or the Undo button after any delete.

## Sign-in and storage

- **User:** Choose **User** and enter your Life Planner username and password. After login, **Settings → Google Sheets** opens. Enter the Web application client ID and choose **Connect Google Sheets** to grant access through Google. The planner opens only after it reads the private sheet. It never seeds owner records from guest or browser data.
- **Guest:** Choose **Continue as guest**. Sample data lives only in that tab. Guest mode does not connect to the planner sheet, connected calendars, or the Assistant. Leave guest mode from **Settings → You**.
- **Saving:** Google Sheets is the only durable store for planner records, lists, pages, blocks and profile. Keep the tab open until it says **Saved to Google Sheets**. If edits exist in both places, choose which version to keep. Changes not yet confirmed in Sheets can be lost if you close or reload the tab.
- **One-time setup:** Enable the Sheets API in Google Cloud. Use a web OAuth client with the deployed site and local development origins in **Authorized JavaScript origins**. If your OAuth app is in testing, add your Google account as a test user. Keep the spreadsheet private with editing access limited to trusted accounts. Never put a Google client secret in this web app.
- **Older data:** The app no longer reads or writes the legacy Excel link or browser planner. It does not delete either. Verify your records are in the Google Sheet before relying on the new version.
- Credentials, external calendar events, and browser integration settings are not planner records and are not written to the sheet.

### Test-only app login

The owner username and password are checked by the server-side Netlify Function. The Google Sheet is protected separately by Google, and connecting it still requires a client ID and Google authorization. Guest data remains separate.

The previous Netlify Identity function and dependency remain in the project but are no longer used by the login screen.

### Google Sheets layout

| Tabs | What they hold |
| --- | --- |
| One tab per list | Field headers, then ID and Created |
| `_Collections`, `_Fields` | Lists, their fields and choices |
| `_Pages`, `_Blocks` | Pages and blocks |
| `_Profile` | Name, currency and theme |

## Project layout

```
src/app/
  core/domain/    Pure TypeScript: model, fields, dates, queries, chart engine, quick add, templates, block registry
  core/storage/   Planner store (signals + undo), workbook codec, theme
  ui/             Shared controls: button, input, select, toggle, segmented, textarea, side panel, dialog, pager, …
  blocks/         One folder per block type, plus the chart components
  pages/          Page view (grid, edit mode), block frame (drag + resize), block settings, add block
  shell/          Side nav, quick add, sync status, toast
  settings/       Settings page and the list (collection) editor
  shared/         Record dialog: edits any record, built from its list's fields
```

Every component has its own `.ts`, `.html`, `.scss` and `.spec.ts`. Inter is the only font.

## Calendar views

The Calendar tab puts dated planner events and tasks in one calendar, alongside connected Google items. Use the Calendar view menu to switch between Day, Work week (Monday to Friday), Week (Monday to Sunday), and Month. Day can show one to seven days. The hourly views show timed items in their starting hour and put due-date-only and all-day items in the No time row. The original Events and Tasks by day blocks merge when the old default layout opens; their underlying lists stay separate.

Planner events use blue and planner tasks use amber in all calendar views. These colours come from `--color-planner-event` and `--color-planner-task` in the theme, independently of list colours. Google items keep the colours selected in Google Calendar settings.

## Microsoft 365 calendars (read-only)

In **Settings → Microsoft Calendar**, add a separate connection for each work account. Each connection displays that account's default Outlook calendar in the planner. Microsoft To Do tasks and non-default calendars are not included.

- Check your organisation's policy before connecting work data. An administrator may need to approve the registration or permission.
- Register an app in Microsoft Entra for a **single-page application (SPA)**. To use one app for two organisations, it must support multiple tenants, and both tenants must allow it. Otherwise each organisation needs its own approved app registration.
- Grant only Microsoft Graph **delegated `Calendars.ReadBasic`**. The app does not request write access, event bodies or attachments.
- In the registration's Authentication page, add the exact SPA redirect URI shown in Settings, ending in `/msal-bridge`. Add a separate redirect URI for localhost and each Netlify branch or production origin. No client secret belongs in the browser or repository.
- Enter the client ID and tenant (use `organizations` for a multitenant registration, or the approved tenant ID for a single-tenant registration). Sign in separately and check the shown email address.
- Account choices and non-secret settings stay in this browser. Microsoft sign-in tokens are managed by MSAL in session storage. Events stay in memory and are not saved to the planner sheet. Disconnect clears that account's session cache when possible; it does not revoke the organisation's grant.
- The `/msal-bridge` route uses a Netlify redirect in `public/_redirects` and dispatches only the MSAL redirect bridge instead of booting the planner. Do not add Cross-Origin-Opener-Policy headers to that route.

## Google Calendar (read-only)

Your Google Calendar events and Google Tasks with a due date show in every calendar block, next to your own items. Click one to open it in Google.

- Turn it on in **Settings → Google Calendar**. The page walks you through a one-time Google Cloud setup (a free OAuth client ID, no secret, no server).
- Sign-in uses Google's own window. The planner only asks to *read* calendars and tasks, and never changes them.
- Pick which calendars show and give each one a colour from the theme. To hide Google in one block, use its setting "Hide Google Calendar events".
- Google events are fetched for the six weeks on screen, kept for 5 minutes, and fetched again when you come back to the tab.
- Google access lasts about an hour and ends when you close the tab. The block then shows "Reconnect Google". Your choices are kept in this browser.
- Google events are not written to the planner sheet.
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

## Notebook and Assistant

- **Notebook**: rich text notes (Tiptap 3, no italic). Each note is one row of the "Notebook" list, so it is stored in Google Sheets.
- **Assistant**: an AI chat using a free key (Groq, Gemini, OpenRouter or Ollama). It answers about your pending tasks and can create notes, add items and mark things done, each with Undo. See `docs/free-ai-assistant.md`.
- **Side menu**: collapse it to icons with the arrow button. It is remembered in this browser.
- **Page icons**: pick an icon when you create a page, or change it in Edit page or Settings, Pages.

## Productivity

- **Focus timer**: Pomodoro (25/5, a 15 minute break after 4 rounds), 52 / 17, Deep work (90/20), Kaizen (starts at 10 minutes and grows 1 minute after each finished session, up to 50) or your own lengths. It keeps running when you switch tabs or reload. Pick one of today's tasks to focus on, rate how focused you were, and mark the task done.
- **Focus stats**: minutes today against a daily goal, sessions, streak, focus quality and the last 7 days.
- **Kaizen**: one small improvement a day, ticked off with what you learned. Shows your streak and 1.01 to the power of your better days.
- Every session is a row in the **Focus sessions** sheet and every improvement a row in the **Kaizen** sheet of your Google Sheet.

## Every year, Diary and Hydraa

- **Every year**: the planner is not tied to 2027. Dates, charts and ranges follow today's date, and the name shows the current year. Keep using the same Google Sheet year after year.
- **Diary**: one page per day with rich text and the same daily mood used by Today. Changing a mood in either place updates the Daily log for that date. Existing Diary mood values stay in the data but are not automatically copied to the Daily log. "On this day" shows what you wrote on the same date in earlier years. A Diary entry is created when you add a title or text, not when you set a mood alone.
- **Hydraa**: shares the Today water counter and shows https://jangilihydraa.netlify.app/ inside the planner. Change the address in the block settings, or add a "Web page" block to any page.

## Sign-in, password reset and saved connections (Netlify)

Sign-in now runs on the server (`netlify/functions/planner-auth.mjs`). The password is kept only as a secure hash in Netlify Blobs.
Add these in Netlify, Site configuration, Environment variables:

- `PLANNER_OWNER_USERNAME`: your username.
- `PLANNER_OWNER_EMAIL`: the only email that can get a reset code.
- `PLANNER_OWNER_PASSWORD`: the starting password. After the first sign-in it is saved as a hash and can be removed.
- `GMAIL_USER` and `GMAIL_APP_PASSWORD`: the Gmail account and its 16-letter app password, used to send reset codes.

Forgot password sends a code only to the recovery email saved in the owner record. After sending, the sign-in screen shows a masked version of that address. Changing `PLANNER_OWNER_EMAIL` does not change an owner record that already exists. Test and production currently share the same owner record and reset codes when deployed to the same Netlify site.

Client IDs for Google and Microsoft are saved to your account (`/api/config`), so you enter them once.
Run `npm install` once after pulling. For local testing of sign-in, use `netlify dev` instead of `ng serve`.
