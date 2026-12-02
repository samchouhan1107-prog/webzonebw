# ER Studio Module Map

Keep the existing `js/` URLs stable: the Studio and demo pages load modules directly, and some of the same files are shared by other pages.

## Active `er/index.html` pipeline

| Responsibility | File | Ownership |
| --- | --- | --- |
| Camera, face tracking, filter application, canvas rendering, capture, and overlays | `halloween.js` | Active runtime owner for `#cameraVideo` and `#cameraCanvas`. |
| Local snapshot gallery | `er-gallery.js` | Stores encoded snapshots in IndexedDB and manages gallery previews; does not acquire or own the camera stream. |
| Theme persistence and camera playback recovery | `er-studio.js` | Page shell support only; does not acquire or own the camera stream. |
| Lens catalog, feature-pack metadata, and entitlements | `er-studio-pipeline.js` | Registry and licensing workflows; live filter switching remains in `halloween.js`. |
| Performance and interaction enhancements | `er-studio-enhanced.js`, `er-studio-controls.js` | Legacy optional modules retained for URL compatibility but not loaded by `er/index.html`; their effect-card and tab handlers duplicated the core runtime. |
| Premium license flow | `er-license-premium.js` | Load before `halloween.js`, matching the current page contract. |

The shared navigation, consent, and site behavior scripts are loaded separately in `er/index.html` and are not part of the camera pipeline.

## Maintenance rules

- Preserve the `#cameraVideo` and `#cameraCanvas` IDs while the active `halloween.js` runtime owns rendering.
- Keep the license manager ahead of `halloween.js` in the page's deferred script order.
- Keep the gallery module loaded before `halloween.js`; capture passes it an encoded image Blob for local storage.
- Keep one camera owner: `halloween.js`. Add a replacement renderer only as a deliberate migration with verified camera, detection, and render-loop ownership.
