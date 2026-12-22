# WEBZONEBW Admin Dashboard — Fix & Solution Report

**Date:** 2026-12-22
**Scope:** `admin103.html` (frontend) · `server.js` (Express API on Render)

---

## 1. Problem Summary

The admin dashboard at `https://webzonebw.in/admin103.html` could not maintain a
login session. Login POSTs succeeded server-side, but the session was never
persisted, causing an endless 401 / login loop. There was also no mechanism for
capturing, classifying, and resolving dashboard problems, enquiries, or crashes.

## 2. Root Causes Identified

| # | Root Cause                                                                                                                                 | Error Class     | Severity |
| - | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | -------- |
| 1 | `fetch()` used an invalid `credentials` value → browser fell back to `same-origin`, so cross-origin session cookies were never sent/stored | `AUTH-SESSION`  | CRITICAL |
| 2 | Server session cookie used `SameSite=Lax` → browsers refuse to send it on cross-site XHR (`webzonebw.in` → `webzonebw.onrender.com`)       | `AUTH-SESSION`  | CRITICAL |
| 3 | CORS allowlist depended solely on the `ALLOWED_ORIGINS` env var; `webzonebw.in` was not guaranteed present                                 | `DEPLOY-ORIGIN` | HIGH     |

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
written to the server filesystem.
