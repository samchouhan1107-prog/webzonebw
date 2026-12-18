
cat > WEBZONEBW_MUSIC_VISUAL_POLISH.md <<'PROMPT'
# WebZoneBW — Floating Music Control Visual Upgrade

Improve the styling of the EXISTING floating music control.
This is a visual polish task, not a new player implementation.

## Design Direction
Create a premium, minimal WebZoneBW visual identity:
- Volcanic dark theme with subtle lava-orange accents.
- Clean porcelain light theme with warm orange accents.
- Refined glass effect, subtle depth and soft shadows.
- Smooth hover, focus, expand and collapse transitions.
- Professional appearance consistent with the existing website.

## Component Design
- Keep the floating button approximately 44–48px.
- Use a refined music or waveform icon.
- Add a subtle animated audio indicator only during playback.
- Expand into a slim, elegant control panel.
- Style Play/Pause, Mute and volume slider consistently.
- Avoid oversized cards, unnecessary labels and visual clutter.
- Use restrained orange gradients; avoid excessive glowing effects.

## Dark Mode
- Deep charcoal/obsidian background.
- Warm volcanic orange accent.
- Soft neutral text and clear icon contrast.
- Subtle border and controlled shadow.

## Light Mode
- Warm porcelain/off-white background.
- Rich burnt-orange accent.
- Dark readable icons and text.
- Soft border and subtle shadow.
- No dark-mode colours leaking into light mode.

## Responsive and Interaction
- Keep the control clear of mobile navigation and screen edges.
- Prevent overlap with chat widgets and important page actions.
- Respect existing theme switching.
- Add visible keyboard focus states.
- Respect reduced-motion preferences.
- Preserve all existing playback and volume behavior.

## Technical Protection
- Inspect the current music component and CSS first.
- Reuse existing audio element, assets and event handlers.
- Do not create another audio player.
- Do not change Sound Box functionality.
- Do not introduce new dependencies.
- Avoid global CSS changes that affect unrelated tabs.
- Preserve existing page URLs and navigation.

## Quality Assurance
Test:
- Dark and light themes.
- Hover, focus and expanded states.
- Play/Pause, Mute and volume.
- Mobile, tablet and desktop.
- Chatbox and navigation overlap.
- Playback indicator accuracy.
- Console errors and accessibility.

Report changed files, screenshots if available, and actual test results.
Mark tests NOT RUN when not executed.

Deliver a polished, compact and consistent music control.
PROMPT

echo "SUCCESS: WebZoneBW music visual polish specification created."
