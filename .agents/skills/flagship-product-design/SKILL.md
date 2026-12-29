---
name: flagship-product-design
description: Encode high-conversion flagship product design rules: light editorial paper surfaces anchored by one high-contrast dark oxblood element, custom geometric SVG brand marks, pre-click visual previews, tactile micro-texture, and executive dossier layouts.
---

# Flagship Product Design

Use this skill alongside `editorial-ui-craft` and `ui-visual-audit` when elevating an interface from clean utility to an unmistakable flagship product.

## 1. High-Contrast Focal Anchor
- Pair warm light paper surfaces (`#F5EFE6` / `#FBF8F3` / `#FFFDF9`) with **one** high-contrast dark anchor component—deep oxblood/espresso (`#2B0C12`) with warm ivory text (`#FBF8F3`)—so the layout has immediate focal gravity instead of looking flat or washed out.
- Reserve luminous status accents (soft rose `<50`, warm gold `50–79`, crisp sage-emerald `80+`) for dark-surface telemetry rings and badges where high contrast makes live readiness unmistakable.

## 2. Bespoke Geometric Brand Identity
- Craft a sharp, minimal inline SVG emblem (24×24 or 28×28 geometric mark tied directly to the product's metaphor, e.g., quotation/proof-bracket seal) paired with the display serif wordmark in both app mastheads and print sheets.
- Never rely on generic icon-pack logos or decorative emoji in headings.

## 3. Pre-Click Proof & Tactile Depth
- Demonstrate the product's core value **before** the user clicks:
  - Annotated sample cards showing source badges, authentic 1-line truncated text snippets, and color-coded signal pills (vague terms, conflicts, currency/budget flags).
  - Live local telemetry strips and subtle 2–3% opacity SVG paper noise grain over the canvas.
  - Multi-layered directional paper shadows (`0 1px 2px rgba(43,12,18,0.05), 0 12px 32px -12px rgba(43,12,18,0.09)`) and deep-accent gradient-sheen primary CTAs with crisp inner top highlight and `active:scale-[0.985]` tactile press.

## 4. Executive Dossier Output Structure
- Organize structured outputs as a scannable executive dossier:
  - Responsive 2-column metadata grids on desktop rather than monotonous single-column stacks.
  - Clear typographic hierarchy separating uppercase tracked kickers, display serif headings, verbatim italic/quoted evidence, and `tabular-nums` monospace spans.
  - Translucent highlighter-pen annotation washes (`#DFF2E6` with crisp underline for verified spans, wavy amber/maroon underlines for ambiguity, two-column `Statement A ⇄ Statement B` comparison for conflicts).
  - Guard all motion, lifts, and transitions strictly under `@media (prefers-reduced-motion: reduce)`.

## 5. Discipline & Restraint
- Never introduce neon purple gradients, decorative floating glassmorphism blobs, or unrequested feature bloat.
- Keep mobile (`< 900px`) uncluttered with zero open drawers/panels by default and zero horizontal overflow (`scrollWidth <= innerWidth`).
