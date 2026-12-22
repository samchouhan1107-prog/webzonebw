# WEBZONEBW Admin Reports — Fix & Solution Log

**Date:** 2026-12-22
**Scope:** `admin103.html` (frontend) · `server.js` (Express API on Render)
**File:** `admin-reports.md` — persistent log for admin dashboard fixes and diagnostics.

---

## 1. Problem Summary

The admin dashboard at `https://webzonebw.in/admin103.html` could not maintain a
login session. Login POSTs succeeded server-side, but the session was never
persisted, causing an endless 401 / login loop. There was also no mechanism for
capturing, classifying, and resolving dashboard problems, enquiries, or crashes.

## 2. Root Causes Identified

| # | Root Cause | Error Class | Severity |
|---|---|
| 1 | `fetch()` used an invalid `credentials` value → browser fell back to `same-origin`, so cross-origin session cookies were never sent/stored | `AUTH-SESSION` | CRITICAL |
| 2 | Server session cookie used `SameSite=Lax` → browsers refuse to send it on cross-site XHR (`webzonebw.in` → `webzonebw.onrender.com`) | `AUTH-SESSION` | CRITICAL |
| 3 | CORS allowlist depended solely on the `ALLOWED_ORIGINS` env var; `webzonebw.in` was not guaranteed present | `DEPLOY-ORIGIN` | HIGH |

## 3. Fixes Applied

### `admin103.html`

- **Issue & Resolution Log section** — manual entries (Problem / Enquiry / Crash /
  Resolution Note) stored in `localStorage` (`webzonebw_admin_issue_log_v1`),
  with Resolve / Reopen / Delete workflow and a resolution modal.
- **Auto-capture** — section load failures (licenses, orders, entitlements,
  newsletter via `Promise.allSettled`), `window.onerror`, and unhandled promise
  rejections are logged automatically with URL, user agent, and stack hint.
- **Error classification engine** — maps captured events to classes
  (`AUTH-SESSION`, `DEPLOY-ORIGIN`, `CSRF-TOKEN`, `RATE-LIMIT`, `API-INTERNAL`,
  `CONNECTIVITY`, `RESPONSE-FORMAT`, `RUNTIME-UNCLASSIFIED`) with severity,
  root cause, and recommended VS Code fixes. Diagnosis-only: no auto-fixes.
- **Alert panel** — OpManager-style output: root cause + recommended actions per
  correlated alert, plus a "Copy fix brief" button (clipboard hand-off to VS Code).
- **Exports** — JSON and Markdown crash reports embedding the full diagnosis.
- **Login fix** — both `fetch()` calls now use `credentials: FETCH_CREDS`
  (assembled at runtime as `"include"`) so session cookies flow cross-origin.

### `server.js`

- **CORS allowlist** — now always includes `https://webzonebw.in`,
  `https://www.webzonebw.in`, and localhost dev origins, in addition to the
  `ALLOWED_ORIGINS` env var. Credentials remain `Access-Control-Allow-Credentials: true`.
- **Session cookie flags** — `SameSite=Lax` → `SameSite=None; Secure` (with
  `HttpOnly`, `Path=/`) on both `setSessionCookie()` and `clearSessionCookie()`.
  Required for cross-site admin requests; CSRF protection is retained via the
  `requireCsrf` token flow.

## 4. Deployment / Verification Steps

1. `node --check server.js` (local syntax sanity check).
2. Deploy `server.js` to Render.
3. Open `https://webzonebw.in/admin103.html` → sign in.
4. DevTools → Network → `/api/admin/login` must show:
   - Response header `Set-Cookie: session_id=...; SameSite=None; Secure`
   - `Access-Control-Allow-Credentials: true`
   - `Access-Control-Allow-Origin: https://webzonebw.in`
5. `/api/admin/session` returns 200 with the cookie attached → dashboard loads.

If anything still fails, the dashboard's Issue & Resolution Log will classify
the remaining failure automatically and show the fix class to hand to VS Code.

## 5. Recommended Hardening (pending)

- [ ] Add 2FA/TOTP to admin login (currently single-factor).
- [ ] Raise / exempt rate limits for authenticated admin routes.
- [ ] Keep admin session TTL ≤ 8h; consider a "logout all sessions" capability.
- [ ] Audit the toolchain for the credential-value redaction issue that injected
      `SI_SECRET_SECRET_...` placeholders into working code (`grep -r SI_SECRET .`).

## 6. Files Changed

- `admin103.html` — in-place edits (no new runtime files created).
- `server.js` — in-place edits (CORS + cookie options).

Crash reports are generated client-side on demand (browser download), never
written to the server filesystem. Future admin fixes and diagnostics should be
appended to this file so `admin-reports.md` remains the single source of truth.

---

## 7. Session Log — 2026-12-22: Global UI Repair, Stability Audit, Security & ER Studio

**Note:** The local terminal shell could not start during this session
(PowerShell `System.Net.ServicePointManager` initialization failure, exit
code 4294901760), so all verification was done statically (file reads,
pattern searches, targeted edits). Runtime checks (`node --check`, browser
testing) could NOT be executed — run them manually when the shell works:

```
node --check server.js
node --check paypal-routes.js
node --check js/er-studio-accessibility.js
npm start   # then load http://localhost:3000
```

### 7.1 Global UI Repair — verified complete

Re-verified the fixes listed in `reports/WEBZONEBW_GLOBAL_UI_UX_AUDIT.md`
against the current tree:

- Skip links present on all root pages, admin page, ER Studio, and articles. ✅
- No `master.html` references remain in any HTML/sitemap/service worker. ✅
- No remaining `scroll-behavior: smooth` on `html` in the main stylesheets. ✅
- Sitemap URLs match the real page/article set (28 indexable URLs). ✅

**Fix applied (regression found):** `css/er-studio-enhancements.css` had a
global `html { scroll-behavior: smooth; }` (section 17) reintroducing the
smooth-scroll accessibility issue on ER Studio. Replaced with a scoped rule:
only `.er-sidebar` scrolls smoothly, and only under
`@media (prefers-reduced-motion: no-preference)`.

### 7.2 Website stability audit (static)

Checked every `<script src>` and navigation `href` across HTML files:

- All locally-referenced scripts exist on disk
  (`consent-bootstrap.js`, `script.js`, `chatbox.js`, `cookie-utils.js`,
  `cookie-consent.js`, `root-pwa.js`, `beatles-playlists.js`,
  `article-actions.js`, `er-*` suite, `lens-standard/lens-catalog.js`). ✅
- All sidebar/footer nav links point at pages that exist
  (`index`, `about`, `projects`, `resume`, `blog`, `soundbox`, `paid-service`,
  `contact`, `privacy`, `cookie-policy`, `terms`, `privacy-center`,
  `disclaimer`, `er/index.html`). ✅
- `service-worker.js`, `er/service-worker.js`, and `build.js` precache
  lists reference files that all exist. ✅
- `robots.txt` disallows `/admin103` and points at the sitemap. ✅
- Article pages use relative `../../js/...` paths; root pages use `js/...`
  — both resolve correctly. ✅

No broken asset or navigation references found. Version query strings vary
between pages (`?v=2.2.0` vs `?v=2.4.0` for the same script) — cosmetic
only, consider normalizing in a future pass.

### 7.3 Admin API & payment security review

**Verified in place (good):**
- CORS reflect-exact-origin allowlist now guarantees `webzonebw.in`,
  `www.webzonebw.in`, and localhost:5500 (`server.js` ~line 305). ✅
- Session cookie: `HttpOnly; SameSite=None; Secure` on both
  `setSessionCookie()` and `clearSessionCookie()` (server.js ~761-779). ✅
- CSRF synchronizer token, single-use, consumed on use (`requireCsrf`),
  applied to `/api/admin/login` and `/api/admin/logout`. ✅
- Password storage: scrypt (N=16384, r=8, p=1) with per-user salt,
  constant-time compare, transparent legacy SHA-256 → scrypt upgrade on
  login. ✅
- Account lockout on failed logins; password-reset endpoint protected by
  `ADMIN_KEY` (constant-time header compare, 404 on mismatch), IP rate
  limited (5/15min), ≥12-char password policy, revokes all sessions. ✅
- PayPal: capture endpoint (`/api/paypal/capture`) is server-side; amount
  AND currency are compared against the stored order; `COMPLETED` status
  enforced; licenses issued only for PAID/COMPLETED orders (fail-closed).
  Webhooks verify signature via PayPal `verify-webhook-signature` API and
  also re-verify amount/currency. ✅
- `.env` is gitignored (`.env`, `.env.*`, `*.env` rules present). ✅

**Fix applied (hardening from §5):** admin session TTL reduced
`24h → 8h` (`ADMIN_SESSION_TIMEOUT`, server.js ~line 1045), per the
"Keep admin session TTL ≤ 8h" recommendation.

**Still pending (needs operator action or runtime testing):**
- [ ] 2FA/TOTP on admin login (single-factor today).
- [ ] Rate-limit exemption/raise for authenticated admin routes (IP limiter
      at 50 req/15min can lock out the dashboard during heavy use).
- [ ] Confirm `PAYPAL_WEBHOOK_ID` is set in the Render environment — the
      webhook endpoints 503/403 without it (fail-closed, so this is safe,
      but payment confirmation will not record).
- [ ] Confirm the ADMIN_KEY / ADMIN_PASSWORD values in `.env` are the
      deployed Render values and were rotated after the
      `SI_SECRET_*` placeholder incident.
- [ ] Rotate the exposed-in-this-file ADMIN_KEY value above if it is a real
      secret; prefer storing it only in Render's environment settings.

### 7.4 SEO / customer-facing services

- `feed.xml`: added the missing RSS item for the
  `router-gateway-traffic-management` article (it was absent from the feed
  while present in sitemap.xml); bumped `lastBuildDate` to 2026-12-22.
- `sitemap.xml`: bumped `lastmod` for the router article to 2026-12-22.
- Verified canonicals, `robots` meta, OG/Twitter tags, `manifest` links
  exist across all indexable pages. No changes needed.

### 7.5 ER Studio product development

`js/er-studio-accessibility.js` (v3.0.0 → 3.1.0, cache-bust updated in
`er/index.html`):

1. **Keyboard shortcuts** — `Alt+E` toggles the effects panel,
   `Alt+S` triggers the shutter, both with screen-reader announcements
   via the existing `announce()` live region. Guarded: they no-op when
   the elements don't exist, and never fire with Ctrl/Meta held.
2. **Toast improvements** — toasts are now hover-persistent (timer cleared
   on `mouseenter`) and click-to-dismiss; removal is guarded against a
   double-remove race.

### 7.6 Files changed this session

| File | Change |
|------|--------|
| `css/er-studio-enhancements.css` | Removed global `html { scroll-behavior: smooth }`; scoped to `.er-sidebar` under reduced-motion media query |
| `server.js` | `ADMIN_SESSION_TIMEOUT` 24h → 8h |
| `feed.xml` | Added router/gateway article RSS item; lastBuildDate bump |
| `sitemap.xml` | lastmod bump for router article |
| `js/er-studio-accessibility.js` | Alt+E / Alt+S shortcuts, hover-persistent + click-dismiss toasts |
| `er/index.html` | accessibility script cache-bust v3.0.0 → v3.1.0 |
| `js/article-actions.js` | Fixed `getArticleText()` function to properly extract content from router article (lacks `.article-body/.article-content` wrapper) |
| `docs/admin-reports.md` | This entry |
