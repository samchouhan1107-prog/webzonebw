# WebZoneBW ER Studio — Professional Lens Package System

## Objective
Create a professional, structured Lens Package System for the existing ER Studio.
Build standardized filter collections with consistent visual quality, reliable face
tracking, camera compatibility, previews, package descriptions and entitlement rules.

This is an extension of the existing ER Studio — NOT a replacement application.

## 1. Mandatory Architecture Protection
Before changing code, inspect the existing project and document:
- Existing lens catalog and package definitions.
- Existing free and premium lens entitlements.
- PayPal purchase and verification flow.
- Existing PostgreSQL schema and user purchase records.
- Lens rendering and camera pipeline.
- Existing My Lenses and checkout pages.

Preserve:
- er/index.html and all existing public URLs.
- halloween.js as the sole camera and rendering owner.
- #cameraVideo and #cameraCanvas.
- Existing script loading order and dependencies.
- er-license-premium.js loading before halloween.js.
- Existing PayPal checkout and verified purchase records.
- Existing lens IDs, unless a safe migration is necessary.
- Existing user purchases and saved lenses.

Do not create a second camera engine or duplicate face-tracking system.

## 2. Standard Lens Package Categories

Create a consistent catalog with these package groups:

### A. Essential Collection
Purpose: everyday filters and natural enhancement.
- Natural
- Soft Glow
- Golden Hour
- Studio Light
- Clean Portrait
- Classic Black & White

### B. Professional Portrait Collection
Purpose: polished portrait and creator visuals.
- Skin Tone Balance
- Soft Portrait
- Warm Portrait
- Cool Portrait
- Editorial Light
- Premium Studio

### C. Creative & Cinematic Collection
Purpose: artistic and cinematic effects.
- Cinema Warm
- Cinema Cool
- Film Grain
- Vintage Film
- Neon Night
- Cyber Glow

### D. Beauty & Makeup Collection
Purpose: controlled cosmetic enhancement.
- Natural Makeup
- Soft Blush
- Lip Tint
- Eye Definition
- Beauty Glow
- Glam Studio

### E. Seasonal & Special Effects
Purpose: themed and experimental effects.
- Halloween
- Ghost
- Zombie
- Witch
- Monster
- Festive Effects

### F. Experimental Collection
Purpose: advanced visual experiments.
- ER Effects
- Light Effects
- Background Effects
- Distortion
- Experimental Cinema

These are proposed catalog entries. Reuse existing working lenses where possible.
Do not advertise a filter as completed if it is only a placeholder.

## 3. Lens Quality Standards

Every lens must pass these standards before publication:

### Visual quality
- Natural and balanced appearance where appropriate.
- No excessive saturation, clipping or unexpected color shifts.
- No visible flicker during normal camera movement.
- No unintended black frames or rendering artifacts.
- Consistent effect strength across supported resolutions.
- Smooth transitions when switching filters.
- Preview image must represent the actual lens output.

### Face tracking
- Stable face detection during movement.
- Correct facial alignment and scale.
- No misplaced overlays or facial accessories.
- Graceful handling when a face is temporarily lost.
- Avoid unnecessary tracking initialization for each filter switch.

### Camera compatibility
Test:
- 0.1x, 1.0x and 2.0x zoom.
- Front and rear camera where supported.
- Portrait and landscape orientation.
- Low, medium and good lighting.
- Mobile, tablet and desktop layouts.
- Supported browsers and camera permissions.

Background must remain anchored correctly.
Face tracking must remain stable when changing zoom.
Rendering order must remain:
Environment → Face → Lens → Overlay.

### Performance
- Avoid unnecessary full-frame processing.
- Reuse shared tracking and rendering resources.
- Release unused assets and resources.
- Prevent duplicate animation loops.
- Avoid memory leaks during repeated lens switching.
- Preserve responsive camera performance.

## 4. Lens Package Metadata

Use a consistent metadata structure for each lens:

- Unique lens ID.
- Display name.
- Package/category.
- Description.
- Preview image.
- Thumbnail.
- Free or premium status.
- Price or existing entitlement reference.
- Supported camera modes.
- Supported devices/browsers.
- Effect intensity.
- Face-tracking requirement.
- Background requirement.
- Asset references.
- Version.
- Publication status.
- Quality assurance status.

Use the existing catalog format if one already exists.
Do not create a competing catalog or duplicate source of truth.

## 5. Package Presentation

Create a consistent professional package card:
- High-quality preview image.
- Package title and short description.
- Number of available lenses.
- Free or premium access label.
- Preview action.
- View package action.
- Purchase action only where existing payment flow supports it.
- Clear locked/unlocked state.
- Responsive layout and accessible controls.

Maintain WebZoneBW's existing dark volcanic/lava theme and light mode.
Use the existing design system, typography, spacing, buttons and card styles.
Do not introduce an unrelated visual theme.

## 6. Preview Image Standards

Create a dedicated asset plan for every package:
- Consistent aspect ratio and image dimensions.
- Clear face or subject visibility where relevant.
- Accurate representation of the actual filter.
- Consistent lighting and professional composition.
- Optimized WebP or AVIF where supported.
- Descriptive filenames and alt text.
- No broken paths or generic placeholder images.

Suggested asset directory:
public/assets/images/er/lens-packages/

Suggested package preview names:
essential-collection.webp
professional-portrait.webp
cinematic-collection.webp
beauty-makeup.webp
seasonal-effects.webp
experimental-collection.webp

Use image generation or existing project assets only where appropriate.
Do not create fake previews that misrepresent unfinished filters.

## 7. Package Access and Payments

- Free lenses must remain accessible without payment.
- Premium access must be verified server-side.
- Never trust localStorage or frontend flags as proof of purchase.
- Preserve existing PayPal checkout and payment verification.
- Preserve existing user and purchase records.
- Ensure purchased lenses remain accessible after login.
- Keep package pricing configurable through existing backend conventions.
- Do not invent payment success states.
- Do not change prices without explicit approval.

## 8. My Lenses Integration

Connect package access with the existing My Lenses experience:
- Display purchased packages.
- Display individual unlocked lenses.
- Show locked premium lenses clearly.
- Support restore access after login.
- Avoid duplicate purchases and duplicate records.
- Preserve existing saved lens data.
- Prepare the catalog for future cross-browser synchronization.

Do not implement the full Cloud Lens Library in this task.

## 9. Admin and Publishing Workflow

Use existing admin architecture if available.
Provide a controlled workflow for:
- Creating a lens entry.
- Assigning a package.
- Updating descriptions and previews.
- Setting free or premium access.
- Marking QA status.
- Publishing or unpublishing a lens.

Do not expose administrative controls publicly.
Do not create a new admin authentication system.

## 10. Required Testing

Verify:
- All package cards render correctly.
- Every published lens opens and applies correctly.
- Preview matches actual output.
- Free and premium access works.
- PayPal purchase verification remains intact.
- Existing purchases remain valid.
- My Lenses works.
- Camera ownership remains exclusive to halloween.js.
- Zoom and face tracking remain stable.
- Mobile, tablet and desktop layouts work.
- Dark and light themes work.
- No broken images, console errors or missing assets.
- Keyboard navigation and accessible labels work.

Run available project tests and builds.
If a test cannot be executed, report it as NOT RUN.
Do not claim success without evidence.

## 11. Implementation Sequence

Phase 1 — Audit
Map existing lenses, packages, assets, payment logic and dependencies.

Phase 2 — Catalog standardization
Create consistent metadata and category mapping without losing existing lens IDs.

Phase 3 — Lens quality
Test and correct existing filters before adding new effects.

Phase 4 — Package interface
Implement responsive package cards, previews and access labels.

Phase 5 — Entitlements
Connect existing free/premium access and My Lenses.

Phase 6 — QA
Test every published lens and report failures.

## 12. Final Deliverables

Provide:
1. Existing architecture audit.
2. Before/after package catalog.
3. Lens inventory by category.
4. List of reused, improved, new and unavailable filters.
5. Preview image inventory.
6. Changed file list.
7. Database changes, if any.
8. Payment and entitlement verification results.
9. Desktop, tablet and mobile QA results.
10. Remaining issues and recommended next steps.

## Final Instruction
Work incrementally. Preserve existing working features.
Do not replace the camera engine, payment system, database or page architecture.
Do not publish unfinished lenses.
Complete and verify the package foundation before starting Cloud Lens Library.
