---
name: editorial-ui-craft
description: Apply disciplined, publication-grade editorial UI design, visual hierarchy, typography, surface layering, spacing rhythm, and accessible motion polish across web apps. Trigger on UI design, visual polish, layout redesign, typography, spacing, and styling tasks.
---

# Editorial UI Craft

Use this skill whenever designing, refining, or polishing user interfaces so every screen feels intentional, legible, and restrained.

## 1. Anti-AI-Slop Rules
- **No generic SaaS clichés:** Never introduce neon blue/purple gradients, decorative floating blur/glassmorphism blobs, or gratuitous sparkle/rocket emoji headings.
- **No toolbar sprawl:** Group related controls cleanly instead of rendering flat 8–10 pill rows. Distinguish primary actions (solid accent fill) from secondary utility buttons (quiet paper/border treatment).
- **No heavy borders or murky shadows:** Replace thick high-contrast outlines and deep grey drop shadows with crisp `1px` warm borders and subtle directional surface shadows.

## 2. Typography & Rhythm
- **Three-voice type pairing:**
  1. **Display Serif** (`--font-serif`, e.g., `Newsreader`, `Iowan Old Style`, Georgia): masthead, page/section headers, pull quotes. Keep tight tracking (`-0.015em`).
  2. **UI Sans** (`--font-sans`, e.g., `Plus Jakarta Sans`, `Inter`, system sans): labels, body copy, form fields, buttons.
  3. **Tabular Monospace** (`--font-mono`, `font-variant-numeric: tabular-nums`): telemetry timings, spans/offsets, SHA-256 fingerprints, counters, readiness percentages.
- **Spacing scale:** Stick to a `4px / 8px` rhythm (`4, 8, 12, 16, 24, 32px`). Give sections `24–32px` breathing room and keep prose line lengths comfortably readable (`60–72ch`, line-height `1.65–1.85`).

## 3. Three-Layer Surface & Depth Hierarchy
Model surfaces as three intentional tonal steps rather than flat white boxes everywhere:
1. **Canvas (`--canvas`):** Warm matte paper base (`#F6F1E9`).
2. **Recessed Well (`--well`):** Slightly darker warm paper (`#EFE7DA`) for grouped headers, filter wells, and inactive tabs.
3. **Elevated Paper Sheet (`--surface`):** Clean bright paper (`#FBF8F3` / `#FFFDF9`) with `1px` warm border (`#DDD0BC`) and subtle directional shadow.
- Reserve the primary accent (`--maroon`: `#5B1A24` / `--maroon-deep`: `#3E1018`) strictly for primary CTAs, active tabs/filters, key focus states, and crisp left accent hairlines (`border-l-[3px]`).

## 4. Restrained Tactile Motion
- Use snappy `150–220ms` `cubic-bezier(0.22, 1, 0.36, 1)` transitions on hover, focus, tabs, and filter pills.
- Use subtle entrance fade (`fadeInUp`, `4–6px` travel) on newly loaded result sections, drawers, and alert strips.
- **Mandatory:** Guard every animation and transition with `@media (prefers-reduced-motion: reduce)`.

## 5. Desktop & Mobile Ergonomics
- **Above-the-fold focus (`1440×900`):** Keep hero/masthead crisp; collapse or compact secondary inputs once results are active so primary workspace evidence sits cleanly above the fold.
- **Uncluttered mobile (`< 900px`):** Keep drawers/popovers closed on initial load, maintain `>= 44px` comfortable touch targets on primary interactive tabs/actions, wrap long hashes/URLs with `[overflow-wrap:anywhere]` or `break-all`, and enforce `document.documentElement.scrollWidth <= window.innerWidth`.
