# Spending

A dark iPhone Home Screen app that reads Monzo and NatWest CSV files and shows takeaway, delivery and subscription spending. Everything stays on the phone.

**Never upload a bank CSV or a backup file to GitHub.** The site is public.

## Update the app on GitHub (to version 1.0.0)

1. Right-click `spending-app.zip`, choose **Extract All**.
2. On github.com open your `spending-app` repository, then **Add file → Upload files**.
3. Drag in **everything inside** the extracted folder, keeping the folders (`css`, `icons`, `js`, `tests`). Choose **Commit changes**.
4. Wait two minutes. On your iPhone open the app from the Home Screen icon, close it completely, and open it again. **Settings** (bottom right) should end with **Version 1.0.0**.

Keep your existing Home Screen icon. A new one would start empty.

## First use

The test version only kept a summary of your file, so import your files again.

1. **Monzo:** in the Monzo app, export a CSV of as much history as you can.
2. **NatWest:** on the NatWest website (not the app), download your transactions as CSV.
3. In Spending, open **Settings → Choose CSV**. Check the counts and dates, then **Import**. Set "From" to the 1st if you exported from the start of a month.
4. **Save a backup** when asked, and choose **Save to Files**.
5. Open **Payments** and answer any transfer questions, then tidy the "Other" category.
6. Open **Subs** and mark each one Keep, I cancelled it, or Not one.

## Every month (about 5 minutes)

1. Export both CSVs. Overlapping dates are fine; nothing is counted twice.
2. Import both, then save a new backup.
3. Read **Home**.

A month counts as complete only when both banks cover all of it. Savings are measured from the 1st of the month after your first import (change this in Settings).

## If data goes missing

- The app keeps a second copy and puts it back if the database is emptied. A yellow message tells you when this happens.
- If both are gone, use **Settings → Restore from a backup**.
- **Settings → Storage check** shows whether the phone is keeping your data.

## Known limits

- NatWest shop and Direct Debit names are cleaned by guesswork, because no real examples of those rows have been seen yet.
- Delivery fees are not shown separately; bank files give one total per order.
- Subscriptions need about three payments to be found (two for yearly ones).
- Marking something cancelled does not cancel it with the company.
- No notifications. Set a monthly reminder in the Reminders app.

## For later changes

`tests/tests.html` runs the logic tests when opened from the web address (add `tests/tests.html` to the end). Test data there is made up.
