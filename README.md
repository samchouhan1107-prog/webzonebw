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
cp .env.example .env     # fill in values
docker-compose up -d     # http://localhost:3000, health: /api/health
```

Key environment variables (full list in `.env.example`): `NODE_ENV`, `PORT`, `HOST`, `HTTPS_PORT`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PAYPAL_*`.
Volumes: `./data` (SQLite), `./logs`, `./certs` (read-only).

---

# 📬 Contact

* Website: <https://www.webzonebw.in/>
* GitHub: <https://github.com/samchouhan1107-prog>

---

# 📜 License

© 2026 Sameer Chouhan — WebZoneBW. All rights reserved.
