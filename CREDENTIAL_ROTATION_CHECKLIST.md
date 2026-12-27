# WEBZONEBW — Credential Rotation Checklist (Phase 2 Security Remediation)

## Status: READY FOR REVIEW — DO NOT ROTATE WITHOUT SEPARATE APPROVAL

## Hardcoded Credentials Found (do not reproduce values)

The following files contained hardcoded credentials in the downloaded project:

| File | Secret | Location | Risk |
|------|--------|----------|------|
| `.env` | `ADMIN_KEY` | Line 17 | Admin recovery key committed in local config |
| `.env` | `ADMIN_EMAIL` | Line 21 | Admin email hardcoded |
| `.env` | `ADMIN_PASSWORD` | Line 22 | Admin password in plaintext |
| `.env` | `PC_CLEANER_AGENT_TOKEN` | Line 38 | Old agent token (no longer used by code) |
| `.env` | `PC_CLEANER_AGENT_URL` | Line 39 | Old agent URL (no longer used by code) |
| `render.yaml` | `ADMIN_PASSWORD` | Line 17 | Admin password in deployment config |
| `render.yaml` | `ADMIN_KEY` | Line 19 | Admin recovery key in deployment config |
| `render.yaml` | `HTTPS_PASSPHRASE` | Line 25 | Weak default passphrase "webzonebw" |

## Required Actions

### 1. Remove from .env (local file)

The `.env` file is covered by `.gitignore` and is not committed to version control.
However, it ships with the downloaded project. Remove or replace:

- `PC_CLEANER_AGENT_TOKEN` — No longer used by the codebase. Remove.
- `PC_CLEANER_AGENT_URL` — No longer used by the codebase. Remove.
- `ADMIN_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — Rotate via secure process. Do not
  commit real values.

### 2. Remove from render.yaml (deployment config)

`render.yaml` may be committed to version control. Remove hardcoded values:

- `ADMIN_PASSWORD` — Set via Render environment variables dashboard, not in yaml.
- `ADMIN_KEY` — Set via Render environment variables dashboard, not in yaml.
- `HTTPS_PASSPHRASE` — Remove weak default. Set via environment or remove if
  not using pfx cert on Render.

### 3. Rotate Admin Credentials

1. Generate new `ADMIN_KEY`:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
2. Set new `ADMIN_PASSWORD` via secure process (not in config files).
3. Update Render environment variables via dashboard.
4. Update local `.env` with new values (do not commit).

### 4. Rotate Device Tokens (if any agents are already paired)

1. Call `POST /api/pc-cleaner/device/token/rotate` with device token.
2. Store the new raw token returned (shown once).
3. Update the agent's `WEBZONEBW_DEVICE_TOKEN` or re-pair via pairing code.
4. Old token is invalid immediately after rotation.

### 5. Verify No Secrets in Responses

- Scan API responses must not include tokens, credentials, or file contents.
- Device registration returns `deviceToken` only once (at registration).
- Token rotation returns new token only once.
- Error messages must not include stack traces or internal paths in production.

### 6. Confirm .env.example is Source of Truth

`.env.example` documents all required variables with placeholder values. Real
values must be set via deployment environment, never committed.

## Rotation Schedule

| Credential | Frequency | Method |
|------------|-----------|--------|
| Admin password | 90 days | Secure vault / Render env vars |
| Admin key | 90 days | Regenerate, update Render env vars |
| Device tokens | 90 days | `/device/token/rotate` endpoint |
| HTTPS passphrase | On cert renewal | Render env vars |

## Verification

After rotation:
- [ ] Agent can still register via pairing code
- [ ] Agent can poll with new token
- [ ] Admin login works with new credentials
- [ ] No secret values appear in API responses
- [ ] `render.yaml` contains no hardcoded passwords/keys
- [ ] `.env` contains no `PC_CLEANER_AGENT_*` variables
