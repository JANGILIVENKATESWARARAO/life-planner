# Add a block type

A block type is one component plus one entry in the registry. The settings panel builds itself.

1. **Name it.** Add the type to `BLOCK_TYPES` in `core/domain/model.ts`, for example `'countdown'`.
2. **Describe it.** Add an entry to `BLOCK_DEFS` in `core/domain/blocks.ts`:
   ```ts
   countdown: {
     type: 'countdown', label: 'Countdown', description: 'Days left until a date.', icon: 'clock',
     needsCollection: false, defaultWidth: 3,
     settings: [
       { key: 'date', label: 'Count down to', kind: 'text', hint: 'A date like 2027-03-01' },
       { key: 'caption', label: 'Caption', kind: 'text' },
     ],
     defaults: () => ({ date: '', caption: 'days to go' }),
   },
   ```
   Setting kinds: `text`, `textarea`, `number`, `toggle`, `select` (fixed choices), `field` (a field of the block's list),
   `group` (time buckets or a field), `fields` (columns, on/off and in order) and `palette`.
   Use `showIf` to show a setting only when it matters.
3. **Draw it.** Create `blocks/countdown-block/` with `countdown-block.component.ts`, `.html`, `.scss` and `.spec.ts`.
   It takes one input, `block`, and reads data with `PlannerStore`.
   Style it with Tailwind classes from the theme (see Styling in the README), for example `text-ink-muted`, `bg-(--tone)` and `rounded-md`.
   Leave the `.scss` file with its one-line comment unless you need something classes can't do.
4. **Plug it in.** Add one `@case ('countdown')` to `blocks/block-host/block-host.component.html` and import the component.
5. **Offer it.** Add the type to `ADDABLE_BLOCKS` in `core/domain/blocks.ts`.

Nothing else changes: the Excel file stores the new block in `_Blocks` with its settings as JSON.
