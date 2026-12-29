---
name: ui-visual-audit
description: Perform thorough real-browser visual QA, layout inspection, accessibility/focus verification, contrast checks, and mobile responsiveness audits. Trigger on visual QA, UI review, screenshot audits, spacing/contrast fixes, and mobile checks.
---

# UI Visual & E2E Audit Checklist

Run this verification workflow whenever shipping UI changes or capturing showcase screenshots.

## 1. Viewport Coverage
Inspect rendered views across:
- **Desktop (`1440×900`):** Empty/landing state, primary workspace, slide-over drawers/modals, multi-step diffs, alert/error states, and `@media print` preview.
- **Mobile (`390×844`):** Landing, every mobile tab/view, drawer open state, and long unbroken strings (SHA-256 digests, URLs, timestamps).

## 2. First-3-Seconds Visual Hierarchy Check
- Is the main value proposition and primary CTA immediately obvious above the fold?
- Are primary, secondary, and destructive actions visually distinct without toolbar crowding?
- Are cards aligned cleanly without ragged widths, clipped badges, or uneven vertical spacing?
- Are inline text highlights (`<mark>`, underlines) flush against adjacent punctuation and hyphens with zero artificial horizontal padding/gaps?

## 3. Contrast, Typography & Overflow
- Verify body text contrast (`>= 4.5:1`) and large/badge text legibility against tinted surfaces.
- Check `tabular-nums` alignment on changing counters, timings, and offset columns.
- Assert `document.documentElement.scrollWidth <= window.innerWidth` across every tested route, tab, and drawer state.

## 4. Keyboard, Focus & Runtime Hygiene
- **Focus restoration:** Opening any modal/drawer/popover moves focus inside cleanly; dismissing with `Escape` returns focus to the triggering element.
- **Zero runtime noise:** Collect browser `console.error`, `pageerror`, React hydration warnings, and `>= 400` failed network requests; resolve every occurrence before sign-off.
- **Screenshot hygiene:** Re-capture documentation screenshots after final visual fixes and remove temporary QA scripts/directories outside the repo before committing.
