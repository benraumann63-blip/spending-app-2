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
