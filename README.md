# Meesho Creator Club · Barter Collab

A small site for the manual barter experiment: creators open the barter product list in the Meesho app, add their order details (ID + screenshot), add their reel link, and track order → reel → refund. Your team runs everything from one Google Sheet.

```
Creator's phone ──► Netlify site (index.html, app.js, styles.css)
                        │
                        ▼
                   /api/sheet  (Netlify function, holds the secret key)
                        │
                        ▼
              Apps Script web app (bound to your Google Sheet)
                  ├─ Creators / Guidelines / Settings  ← you edit
                  ├─ Orders       ← creators write, you update statuses
                  ├─ Content_Log  ← every reel link ever submitted
                  └─ Drive folder ← order screenshots
```

Until the sheet is connected, the site runs in **demo mode** with sample data, so you can deploy first and see it working.

This folder is the Netlify version. The only differences from the Vercel version are `netlify.toml` and `netlify/functions/sheet.mjs` in place of `vercel.json` and `api/sheet.js`.

---

## 1. Set up the Google Sheet (10 min)

1. Create a blank Google Sheet, e.g. "Creator Club Barter Collab – Tracker".
2. **Extensions → Apps Script**. Delete the sample code, paste everything from `apps-script/Code.gs`, and save.
3. In the function dropdown pick **setup** → **Run** → allow the permissions it asks for.
   It creates the tabs, status dropdowns and colours, a Drive folder for screenshots, and a secret key.
4. Open **Execution log** and copy the line `APPS_SCRIPT_KEY for Vercel: …`.
5. **Deploy → New deployment** → type **Web app** → Execute as **Me** → Who has access **Anyone** → Deploy. Copy the URL that ends in `/exec`.

> If "Anyone" isn't offered, your Workspace admin has blocked public web apps. Either ask IT to allow it for this script, or create the sheet in a team Gmail account instead. Creators never see the sheet or the script — only the Netlify site.

Check it works: open the `/exec` URL in a browser. You should see `{"ok":true,"service":"mall-creator-collab",…}`.

## 2. Deploy to Netlify (5 min)

Netlify needs a Git repo or the CLI to deploy the backend function. Plain drag-and-drop (Netlify Drop) only publishes static files, so the site would stay in demo mode.

**Option A: GitHub (recommended)**
1. Create a private GitHub repo and upload everything in this folder, with `index.html` and `netlify.toml` at the top level.
2. app.netlify.com → **Add new site → Import an existing project → GitHub** → pick the repo.
3. Leave the build command empty. Publish directory `.` and functions directory `netlify/functions` are read from `netlify.toml`.
4. Click **Add environment variables** and add `APPS_SCRIPT_URL` (the `/exec` URL) and `APPS_SCRIPT_KEY` (the key from the execution log).
5. **Deploy**. Every push to the repo redeploys.

**Option B: Netlify CLI**
```bash
npm i -g netlify-cli
cd mall-collab-netlify
netlify login
netlify init                     # create a new site
netlify env:set APPS_SCRIPT_URL "https://script.google.com/macros/s/.../exec"
netlify env:set APPS_SCRIPT_KEY "your-key"
netlify deploy --prod
```

Changed an environment variable later? **Deploys → Trigger deploy → Deploy site**, so the function picks it up.

## 3. Add brand files

Drop the official files into `assets/` (see `assets/PUT_BRAND_FILES_HERE.txt`): `meesho-logo.svg`, `mall-logo.svg`, and optionally `mall-banner.jpg` for the top of the product page. Missing files fall back to a text wordmark, so nothing breaks.

Colours live at the top of `styles.css` (`--plum`, `--magenta`, `--pink`) if the brand team wants them tuned.

## 4. Load the experiment

| Tab | What to fill |
|---|---|
| **Creators** | Whitelist. Only numbers here can log in. `pin` is optional — leave blank for phone-only login. `segment` (e.g. NMV bucket) is copied onto every order so you can read results by segment. Set `active` to No to block someone. |
| **Guidelines** | One rule per row: `section`, `sort`, `text`. The first section is the short list shown on Home. Sections starting with "Don’t" show with a red cross. |
| **Settings** | `barter_products_link` = the Meesho app link to the barter product list (the main button on Home). Also: `max_refund_per_creator` (₹800 by default, the most refunded per creator across all orders), posting deadline, refund timeline, WhatsApp/email support, and a switch to pause new orders. |

Delete the `9999999999` test creator once you've tested.
Guideline and settings edits show on the site within about a minute.

## 5. Daily operations

Work in the **Orders** tab. Filter by status column.

| Step | Filter | What you do |
|---|---|---|
| Verify orders | `order_status` = Pending verification | Open `screenshot_url`, check the order in internal tools. Fill `product_id`, `product_name`, `brand` (the name shows on the creator's tracker). Check the product is on the barter list and this creator hasn't already ordered it (1 per product). Set **Verified** or **Rejected** and write `order_remarks` (shown to the creator). |
| Review reels | `content_status` = Pending review | Open `content_link`, check against guidelines. Set **Approved**, **Changes needed** (creator can resubmit a new link) or **Rejected**. `content_remarks` is shown to the creator. |
| Refunds | `content_status` = Approved | The site states the ₹ refund limit but doesn't block orders past it, so cap `refund_amount` yourself when a creator's refunds would go over. Set `refund_status` **Approved** when queued, then **Paid** with `refund_amount`, `refund_paid_on`, `refund_reference` once money is sent. |

Creators see every change the next time they open or refresh **My collabs**.

What the site enforces on its own: whitelist login, no duplicate order IDs, no reel link reused across orders, Instagram-only links, no reel changes after approval. The 1-order-per-product rule is checked by your team during verification, since creators don't pick the product on the site.

## 6. Updating the backend code

After editing `Code.gs`: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. This keeps the same URL. (A *new deployment* creates a new URL and you'd have to update Netlify.)

## Limits worth knowing

- Apps Script handles a few hundred submissions a day comfortably; each call takes 1–3 s.
- Screenshots are compressed in the browser to ~200–500 KB before upload.
- The Drive folder is private to the sheet owner. Share it with your ops teammates so the `screenshot_url` links open for them.
- Login is a whitelist plus optional PIN, which suits a closed experiment. Don't put anything more sensitive than order IDs and statuses in creator-visible columns.
