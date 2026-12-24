# From v1 to v2

| v1 | v2 |
| --- | --- |
| Tabs designed in a separate Setup screen | Pages edited in place: drag, resize, settings panel on the side |
| Fixed tabs coded by hand, custom tabs built from cards | One system: every page is blocks, the fixed pages are just locked |
| Data lists, built-in sheets and trackers | One idea: lists (collections) with fields you choose |
| Excel was the only store; failed when the file was open | Browser first, then Excel; waits and retries when Excel has the file open |
| Excel edits needed a manual reload | Edits made in Excel are read back when you return to the app |
| Assistant tab | Quick add (Ctrl+K) with a live preview of what it understood |
| Angular 19, zone.js, Karma | Angular 22, zoneless, Vitest |

Bring your v1 Excel file over with **Settings → Excel file → Import Excel**. Each v1 sheet comes in as a new list on an "Imported" page, next to your v2 pages. Build blocks from those lists, or copy rows into the v2 lists.
