# WEBZONEBW – GLOBAL UI, TYPOGRAPHY & UX AUDIT

## Objective
Audit and improve every HTML page across WebZoneBW.in for consistent
headers, section styling, typography, navigation transitions,
responsive behaviour and eye-friendly dark/light themes.

This is an existing website improvement task.
Do not rebuild the website or introduce a replacement design system.

## 1. COMPLETE PAGE AUDIT

- Discover every .html file, including articles/ and er/.
- Audit all pages, shared headers, navigation, footers and sections.
- Identify inconsistent layouts, duplicated components and broken links.
- Check desktop, tablet and mobile presentation.
- Identify horizontal overflow, spacing problems and visual jumps.
- Check all page-specific styles against the shared design system.

## 2. HEADER & NAVIGATION STANDARD

Inspect and standardise:
- Header height, alignment and content spacing.
- Logo size, proportions and positioning.
- Navigation font, weight and active states.
- Dropdown positioning and interaction.
- Mobile navigation and menu accessibility.
- Theme switch placement and appearance.
- Sticky header behaviour where applicable.

Navigation between tabs and pages must feel smooth,
predictable and visually consistent.

Avoid sudden layout shifts, flashing, unwanted reload effects
and inconsistent active-tab indicators.

Use subtle transitions for hover, focus, active states and menus.
Do not delay normal page navigation unnecessarily.

## 3. TYPOGRAPHY BALANCE

Audit the complete typography hierarchy:

- H1: clear page-level heading.
- H2: consistent major section headings.
- H3: consistent subsection headings.
- Body: readable and comfortable.
- Small text: remain legible on mobile.
- Buttons, navigation and labels: consistent font weight.

Standardise:
- Font families and fallbacks.
- Font sizes and responsive scaling.
- Font weights and line heights.
- Letter spacing and paragraph widths.
- Heading margins and section spacing.

Avoid oversized headings, excessively bold text,
unbalanced font combinations and inconsistent text density.

Use the existing Manrope/Inter typography system where appropriate.
Do not introduce unnecessary font dependencies.

## 4. SECTION DESIGN STANDARD

Inspect every section and apply consistent rules for:

- Maximum content width.
- Section padding and vertical rhythm.
- Card dimensions and alignment.
- Border radius and border treatment.
- Background contrast and visual separation.
- Button dimensions and spacing.
- Image proportions and responsive behaviour.
- Consistent section-heading placement.

Ensure that different pages feel like parts of one website,
not unrelated templates.

## 5. EYE-CARE DARK MODE

Preserve the existing volcanic/lava dark identity.

Recommendations:
- Use deep charcoal and obsidian backgrounds.
- Avoid pure white text on every surface.
- Use warm off-white text for comfortable reading.
- Reserve volcanic orange for meaningful highlights.
- Avoid excessive neon, glowing borders and bright gradients.
- Maintain clear contrast for small text and controls.
- Avoid large bright surfaces against dark backgrounds.
- Ensure focus indicators remain clearly visible.

## 6. EYE-CARE LIGHT MODE

Preserve the existing light theme.

Recommendations:
- Use warm porcelain/off-white backgrounds.
- Use dark charcoal text for readability.
- Use restrained burnt-orange accents.
- Avoid pure white glare across large page areas.
- Maintain subtle card and section separation.
- Avoid pale grey text that becomes difficult to read.
- Keep borders, icons and controls visible.

Both themes must maintain accessible contrast.
Target WCAG 2.2 AA contrast:
- Normal text: 4.5:1.
- Large text: 3:1.
- UI components and meaningful graphical indicators: 3:1.

Do not use colour alone to communicate active or error states.

## 7. SMOOTH PAGE & TAB EXPERIENCE

Audit:
- Header navigation.
- Dropdown menus.
- Internal section links.
- Tab switching.
- Theme switching.
- Mobile menu transitions.
- Buttons and interactive components.

Use restrained transitions, consistent active states,
reduced-motion support and appropriate focus management.

Respect prefers-reduced-motion.
Avoid unnecessary animation, scroll hijacking and transition delays.

Do not introduce smooth scrolling where it interferes
with accessibility or normal navigation.

## 8. RESPONSIVE VALIDATION

Test viewport widths:
- 360px mobile.
- 390px mobile.
- 430px mobile.
- 768px tablet.
- 1024px tablet/small desktop.
- 1440px desktop.

Check:
- Header and navigation wrapping.
- Heading overflow.
- Section spacing.
- Card grids.
- Buttons and touch targets.
- Image scaling.
- Footer alignment.
- Theme switch usability.

## 9. TECHNICAL CONSTRAINTS

- Preserve all existing URLs and page content.
- Preserve existing JavaScript functionality.
- Preserve ER Studio and Sound Box functionality.
- Preserve chatbox and cookie-consent behaviour.
- Preserve PWA functionality.
- Do not alter PayPal or access-control logic.
- Do not remove existing sections without approval.
- Avoid duplicate CSS rules and conflicting overrides.
- Reuse existing shared CSS and design tokens.
- Do not add dependencies without justification.
- Avoid inline styling when a shared rule is appropriate.

## 10. AUDIT REPORT STORAGE

Create:

reports/WEBZONEBW_GLOBAL_UI_UX_AUDIT.md

The report must contain:

1. Total HTML pages discovered.
2. Pages successfully inspected.
3. Shared CSS and JavaScript files inspected.
4. Header consistency findings.
5. Section consistency findings.
6. Typography inconsistencies.
7. Dark-mode findings.
8. Light-mode findings.
9. Navigation and transition findings.
10. Mobile/tablet/desktop findings.
11. Accessibility issues.
12. Files changed and reasons.
13. Before/after comparison where available.
14. Remaining issues and recommendations.
15. Test execution status.

Use a per-page checklist and severity:
CRITICAL / HIGH / MEDIUM / LOW.

Do not claim a page or feature was tested unless
the test was actually executed.

## 11. ACCEPTANCE CRITERIA

The task is complete only when:

- Every HTML page has been audited.
- Headers follow a consistent visual standard.
- Section layouts have consistent spacing and hierarchy.
- Fonts look balanced across pages.
- Dark and light modes are comfortable and readable.
- Tab and navigation interactions feel smooth.
- Mobile and tablet layouts remain usable.
- Existing website functionality is preserved.
- Audit report is saved in the reports directory.

## FINAL DELIVERY

Provide:
- Audit report path.
- List of changed files.
- Summary of major inconsistencies corrected.
- Remaining issues.
- Actual test results.
- Any tests not executed marked NOT RUN.

Inspect first, document findings, then implement approved
improvements using the existing website architecture.
