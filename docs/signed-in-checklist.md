# Signed-in checklist for the test site

Run this once on https://test--jangililifeplanner.netlify.app/ after a release, signed in as the owner.
Each line should take under a minute. Note anything that does not match.

## Sheet connection
- Connect the Google Sheet. Reload the page. It should stay connected in the same tab.
- Close the tab and open the site again. It asks to connect again (expected for now).

## Today
- Water card: log one glass. Check the glass also shows in the Hydraa app.
- Water card: log one other drink (milk, juice, caffeine). Check it in Hydraa.
- "Open Hydraa" opens the Hydraa page. The Hydraa page has no second water card.
- Pick a mood. Open Diary for today. The same mood is selected.

## Money
- "Spent this month": the arrow is red when spending is up, green when it is down.
- Savings card: add one FD and one bank account. The total, By type and By bank update.
- Eye button: all savings amounts hide and show together.
- Savings card, "Over time": shows this month. Next month it shows a line.
- Edit a savings amount, then Undo. Both the amount and this month's total go back.

## Fitness
- Sleep card: tap "Going to bed now" in the evening. It says "saved for tomorrow morning".
- Next morning tap "Just woke up". The night shows hours slept.
- Type a time in "Last night: fell asleep". It saves when you leave the box.
- Quick add: type "slept 23:40 woke 7:10". It fills one night, not two rows.

## Insights
- Sleep card shows average sleep, usual bedtime and wake-up, and late counts.
- After a few nights with mood and energy set on Today, the "How your day goes after sleep" table appears.

## Google Sheet
- New tabs appear: Savings, Savings history, Sleep log.
