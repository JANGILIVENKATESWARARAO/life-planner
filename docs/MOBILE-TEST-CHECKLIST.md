# Mobile test checklist

On the Netlify test deploy, check portrait widths of 320, 375, and 430 CSS pixels, plus a tablet around 768 and a desktop around 1280. Test both light and dark modes. If available, use Safari on an iPhone and Chrome on an Android phone, not only desktop device emulation.

1. Scroll the planner page. The page should not scroll sideways. The bottom bar should stay above the phone's home indicator; Quick add and Settings stay visible while the page tabs scroll.
2. Open Quick add. Enter an item, save it using the on-screen button, then close the dialog. Open a record and check its actions with the phone keyboard open.
3. Open Calendar. Tap a date in Month and check its agenda, then check day and week views. Swipe across a week inside the grid; the time labels stay on the left. Use Add event and Add task on a selected date.
4. Open a wide table and the habit grid. Swipe inside each without moving the page sideways. Try table sorting and paging.
5. Open page editing and block settings. Drag a block using its handle, open and close the panel, and save. Width resize via the edge is only shown when the page has room for side-by-side blocks; width settings are unchanged.
6. Open Settings and the welcome screen. Check that long labels and action buttons fit. Use a copy of your Excel file if you test import or export. Browsers without direct file linking can still import and download files.
