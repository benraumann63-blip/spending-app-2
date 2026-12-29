# Spending (step 1)

A dark Home Screen web app. Step 1 only checks that it installs on an iPhone, opens a CSV, remembers it and works offline.

## Put it on your iPhone

**Never upload a bank CSV to GitHub.** The site is public.

1. Sign in or create a free account at github.com.
2. Create a new **public** repository called `spending-app`.
3. On the new repository page, choose **uploading an existing file**.
4. In File Explorer, right-click `spending-app.zip`, choose **Extract All**, open the extracted folder, select everything **inside** it and drag it onto the page. The `css`, `js` and `icons` folders must keep their names. Then select **Commit changes**.
5. Open **Settings → Pages**. Under "Build and deployment", choose **Deploy from a branch**, then branch **main** and folder **/ (root)**. Save.
6. Wait a few minutes. The same page then shows your web address.
7. Open that address in **Safari** on your iPhone.
8. Tap **Share → Add to Home Screen → Add**. If you see an "Open as Web App" switch, leave it on.

## Check it works

Do these from the **Home Screen icon**, not Safari.

1. "Phone check" shows Yes for Home Screen and offline. Note what "Storage protected" says.
2. Choose a CSV. The bank name and row count appear.
3. Swipe the app closed and open it again. The file is still listed.
4. Restart the phone. Still listed.
5. Turn on Aeroplane Mode and open the app. It opens and still lists the file.

## What is stored

Only the file name, bank, column names, row count and time added. Transactions are not saved yet.

## Updating an app that is already on GitHub (version 0.2.0)

1. Extract the new zip. Open your `spending-app` repository on github.com.
2. Choose **Add file → Upload files**. Drag in everything inside the extracted folder (the `css`, `js` and `icons` folders too, so the new `js/diag.js` is included). Choose **Commit changes**.
3. Wait two minutes. On your iPhone, open the app from the Home Screen icon, close it completely (swipe it away), then open it again. The bottom of the page should say **version 0.2.0** and show a **Storage check** card.
4. Do not delete the old Home Screen icon. A new icon would start with empty storage.

## What the Storage check card tells you

- **Times opened / First opened:** if "Times opened" drops back to 1 after you have used the app, the phone wiped all of the app's storage.
- **Database read:** OK, or "No answer in time", or an error name. Tap **Try again** if it shows a problem.
- **The sentence under the rows** says in plain words what it found: saved data found, a second copy restored, or data that has gone.
- Every file you choose is also kept as a second copy in a different place, and read back to confirm it saved.
