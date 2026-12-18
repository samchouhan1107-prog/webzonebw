# 🌐 WebZoneBW

**WebZoneBW** is a professional portfolio and technology workspace showcasing technical skills, projects, certifications, resume, development work, and continuous learning.

---

# 👨‍💻 About

**Sameer Chouhan** — IT Support • Systems Integration • Networking • Web Development

---

# 🚀 Website

**Live:** <https://www.webzonebw.in/>

* Professional portfolio, resume, blog, and contact
* **WEBZONEBW-ER Studio** — browser-based AR camera effects at `/er/`
* Dark/Light themes, fully responsive, WCAG-compliant

---

# 🎃 WEBZONEBW-ER Studio

The unified camera-effects experience at `er/index.html`.

* **12 lenses** (4 Face, 5 Scene, 3 Pose) + 5 Feature Packs, including the free Cartoon Pop pack
* Live camera, demo mode (no camera needed), and photo upload
* Premium license: one-time $5.99 via PayPal with server-side verification
* Adaptive quality, real-time performance monitoring, offline support (PWA)
* Standard lens catalog drives all lens names and ids — see below

---

# 📂 Project Structure (key paths)

```text
WebZoneBW/
├── index.html, about.html, projects.html, resume.html, blog.html,
│   contact.html, soundbox.html, privacy*.html, terms.html, ...
├── er/index.html            ← ER Studio
├── lens-standard/           ← Standard Lens Package (canonical names/ids)
│   ├── package.json
│   ├── lens-schema.json     (JSON Schema draft 2020-12)
│   ├── lens-catalog.js      (standard call API)
│   └── validate-lenses.js   (node validator)
├── js/
│   ├── halloween.js         (active camera/renderer runtime)
│   ├── er-studio-pipeline.js (lens registry, entitlements, standard call)
│   ├── er-license-premium.js (premium licensing)
│   └── er-gallery.js, er-pwa.js, script.js, ...
├── css/ (style, responsive, er-studio*, er-premium-checkout)
├── articles/ (11 technical guides + code-snippets/)
├── server.js (Express, port 3000), Dockerfile, docker-compose.yml
└── robots.txt, sitemap.xml, feed.xml, .env.example
```

---

# ⚙️ Standard Calls (required)

All lens lookups in ER Studio go through the **standard lens package**. Modules must not hardcode lens names or ids.

```js
// Browser — canonical source: lens-standard/lens-catalog.js
window.WebZoneBW.StandardLens.get("cartoon-pop-lens");   // lens by standard id
window.WebZoneBW.StandardLens.getByFilter("cartoon");    // lens by runtime filter id
window.WebZoneBW.StandardLens.list("face");              // lenses by category
window.WebZoneBW.StandardLens.validate();                // schema conformance
window.WebZoneBW.StandardLens.register(filterManager);   // register all lenses

// Server-side pipeline equivalent (js/er-studio-pipeline.js)
window.WEBZONEBW_STUDIO_UI.getStandardLens(lensId);
window.WEBZONEBW_STUDIO_UI.getStandardLensByFilter(filterId);

// Node — validation
node lens-standard/validate-lenses.js
```

**Naming rules (enforced by the schema):**

| Field | Rule | Example |
|---|---|---|
| `id` | kebab-case, must end with `-lens` | `volcanic-lava-lens` |
| `filterId` | runtime id in `halloween.js`, no `-lens` suffix | `volcanic-lava` |
| `category` | `face` \| `scene` \| `pose` \| `magazine` | `scene` |

---

# 🛠️ Local Development

```bash
npm install
npm start          # http://localhost:3000  (ER Studio: /er/)
```

**URLs:** `/index.html/admin103.html` is the only admin dashboard route. `/admin`, `/admin.html`, `/admin103`, `/admin103.html`, and all other admin variants 301-redirect to it. Legacy studio URLs (`/halloween`, `/er-enhanced-demo`) redirect to `/er/`.

Authentication: Session-based admin login. Admin accounts are created through a secure, controlled process (no public signup). Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` to configure the admin account.

---

# 🐳 Docker Deployment

```bash
cp .env.example .env     # fill in all values (see below)
docker-compose up -d     # http://localhost:3000, health: /api/health
```

Key environment variables (full list in `.env.example`): `NODE_ENV`, `PORT`, `HOST`, `HTTPS_PORT`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_KEY`, `ALLOWED_ORIGINS`, `ADMIN_API_BASE`, `PAYPAL_*`.
Volumes: `./data` (SQLite), `./logs`, `./certs` (read-only).

## 🔐 Admin Portal Authentication

The admin portal at `/admin103.html` is served by the Express server. Protected API routes require a valid server-side session.

### Required endpoints
- `POST /api/admin/login` — validates `ADMIN_EMAIL`/`ADMIN_PASSWORD`, creates server-side session, returns `HttpOnly; Secure; SameSite=Lax` session cookie
- `GET /api/admin/session` — verifies session on every request
- `POST /api/admin/logout` — destroys session and clears cookie

### Security controls
- Admin credentials are **server-side environment variables only** — never exposed in HTML, JS, API responses, or browser storage
- CSRF protection via synchronizer token (issued via `GET /api/admin/csrf-token`, sent as `X-CSRF-Token` header)
- Per-account brute-force lockout (5 failures → 15-minute lockout)
- Session cookies: `HttpOnly`, `Secure` (production), `SameSite=Lax`, 24-hour expiry
- CORS: exact allowed origins only, `Access-Control-Allow-Credentials: true`, no wildcard

## 🌐 Deployment Architecture

The live site `webzonebw.in` is static hosting. The Express API must be deployed separately (Docker/VPS/Railway/Render) at an origin such as `https://api.webzonebw.in`.

1. Deploy the Express API (Dockerfile + docker-compose.yml are provided)
2. Set `ADMIN_API_BASE=https://api.webzonebw.in` in `.env` and in `<meta name="admin-api-base">` on `admin103.html`
3. Set `ALLOWED_ORIGINS=https://webzonebw.in` on the API
4. Rotate `ADMIN_PASSWORD` before first production deploy

## 🏥 Health Checks

- `GET /api/health` — returns `{"status":"healthy"}` (used by deployment platforms)
- `GET /api/status` — server metrics (requires admin session)
- Docker HEALTHCHECK: `node -e "require('http').get('http://localhost:3000/api/health', ...)"`


---

# 📬 Contact

* Website: <https://www.webzonebw.in/>
* GitHub: <https://github.com/samchouhan1107-prog>

---

# 📜 License

© 2026 Sameer Chouhan — WebZoneBW. All rights reserved.
