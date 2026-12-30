# Verba

**Turn ambiguous client messages into quote-verified, tamper-evident project briefs without AI scope hallucinations.**

[![CI](https://github.com/Anii206/verba/actions/workflows/ci.yml/badge.svg)](https://github.com/Anii206/verba/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-5B1A24.svg)](./LICENSE)

**Live Demo:** [https://verba-beta-eight.vercel.app](https://verba-beta-eight.vercel.app)

---

## Overview & Zero-Server Architecture

Verba treats every LLM completion as **untrusted draft data** and keeps sensitive client tokens out of external LLM calls. All PII redaction, quote verification, conflict scanning, revision diffing, and SHA-256 sealing execute deterministically **client-side in compiled Rust/WebAssembly (`verba-core/`)** with zero database or server storage:

```mermaid
flowchart LR
  A["Raw Client Message"] --> B["Rust/WASM Local Pre-Scan<br/>+ PII Shield (<1 ms)"]
  B --> C["Stateless LLM Extraction<br/>(Redacted Text Only)"]
  C -- "No key / timeout" --> D["Offline Deterministic<br/>Fallback Analyzer"]
  C --> E["Local PII Re-Hydration<br/>+ Verbatim UTF-16 Quote Pinning"]
  D --> E
  E --> F["SHA-256 VRB- Seal<br/>(.verba.json / #s=... Verify Link /<br/>Scope Sign-Off PDF)"]
```

---

## 60-Second Judge Walkthrough

Follow these steps to verify Verba's privacy shield, deterministic Rust/WASM verification, and tamper-evident exports in under a minute:

1. **Test Local PII Shield Masking (`<1 ms`)** → paste any email, phone, UPI ID, or API token (or click **Sample 3**) to see the composer pill show `PII Shield · N masked`; raw PII is replaced with `[EMAIL_1]` / `[PHONE_1]` before `/api/analyze` is called and re-hydrated locally in-browser (verifiable in the **Privacy Shield Receipt** inside `Proof & Checks`).
2. **Hover Examples & Run Sample 4 (`Messy WhatsApp + ₹ Budget`)** → inspect the live **WHAT YOU GET** preview on landing, then run Sample 4 to watch the 3-step pipeline create a quote-backed brief, pin verbatim UTF-16 spans (`[start:end]`), and flag the internal timeline contradiction.
3. **Open `Proof & Checks` → `Test Fake AI Claim ($18,000)`** → watch `verba-core.wasm` block **`3/3` adversarial fabrications** (`$18,000 fixed retainer`, `Launch locked for March 15`, `Native iOS & Android companion apps`) in sub-millisecond Rust time.
4. **Converge `Rev 1 → Rev 2`** → click **`+ Paste Client's Reply` → `Load Sample Reply` → `Update Brief & Show Changes`** to watch readiness jump, the timeline conflict resolve, and the revision diff populate.
5. **1-Click Tamper Proof, `#s=...` Verify Link & Sign-Off PDF** → click **`Tamper-Proof Seal · VRB-`** to run **`Test Tamper Alert (Change 1 Character)`** (triggers real Rust/WASM SHA-256 mismatch + **`Restore Original Seal`**), click **`Copy Verify Link`** to copy a zero-server `#s=...` link, and click **`Print / PDF`** for the formal Scope & Sign-Off Sheet.
6. **Flip Light / True-Black Dark Mode & Revisit History** → toggle the navbar theme switch (`#E6EAF1` studio light ↔ `#09090B` true-black dark mode) and reopen prior sealed briefs from **`Recent (N)`** local history.

---

## Visual Tour

| Landing (Light Studio) | Landing (True-Black Dark Mode) |
| :---: | :---: |
| ![Landing composer with monochrome skylight rays and live pre-scan](docs/landing.png) | ![True-black dark mode landing with smoked frosted glass](docs/landing-dark.png) |
| *Cool-stone studio canvas with diagonal skylight rays and `<1 ms` pre-scan.* | *`#09090B` true-black canvas, smoked glass cards, and inverted CTAs.* |

| Workspace (Light Studio) | Workspace (True-Black Dark Mode) |
| :---: | :---: |
| ![Split-screen verified workspace and contradiction scanner](docs/workspace.png) | ![Dark mode split-screen verified workspace and conflict scanner](docs/workspace-dark.png) |
| *Verbatim quote spans, wavy vague-term links, and conflict detection.* | *High-contrast semantic highlights, GuardrailBar, and dark dossier.* |

| 3-Attack Hallucination Benchmark (`3/3 Blocked`) | Multi-Round Convergence Diff (`Rev 1 → Rev 2`) |
| :---: | :---: |
| ![Rust/WASM Audit Drawer and 3-Attack Hallucination Benchmark](docs/audit-drawer.png) | ![Revision diff showing readiness delta and scope additions](docs/diff-view.png) |
| *Per-requirement audit diff plus `3/3` adversarial fabrication catch in WASM.* | *Tracks readiness delta, resolved timeline conflict, and new scope additions.* |

| 1-Click SHA-256 Tamper Detection | Formal Scope & Sign-Off PDF Sheet |
| :---: | :---: |
| ![Integrity seal mismatch banner with expected vs computed SHA-256](docs/tamper-alert.png) | ![White-paper Scope and Sign-Off PDF sheet with dual signatures](docs/print-preview.png) |
| *1-byte mutation triggers Rust/WASM SHA-256 mismatch banner with 1-click restore.* | *Always prints pure `#FFFFFF` paper with excluded-scope callout and sign-off lines.* |

| Mobile Workspace (`390×844`) |
| :---: |
| <img src="docs/mobile.png" alt="Mobile landing and workspace at 390px width" width="280" /> |
| *Clean responsive layout and `44px` touch targets with zero horizontal scroll.* |

---

## The Problem & Solution

- **The Problem:** Freelancers and agencies receive messy WhatsApp chats and rushed emails packed with vague adjectives (*"modern"*, *"ASAP"*, *"around ₹45k"*), missing acceptance criteria, and internal timeline contradictions. Standard LLM summarizers silently fill gaps with plausible-sounding dates, budgets, or unrequested features—leading directly to scope creep and disputes.
- **The Solution:** Verba treats every LLM completion as **untrusted draft data**. Every extracted requirement, figure, date, vague phrase, conflict, revision diff, and portable snapshot seal is deterministically audited **client-side in compiled Rust/WebAssembly (`verba-core/`)**. Claims that cannot be traced verbatim—or introduce ungrounded numbers—are automatically downgraded with exact UTF-16 source spans.

---

## Rust/WASM Verification Core (`verba-core/`)

Compiled to WebAssembly (`321,694` bytes raw) and backed by **36 passing Rust unit tests** (`cargo test`), exporting 9 deterministic functions:

1. **`redact_pii(text)`** — Zero-dependency `<1 ms` PII & secret redactor replacing emails (`[EMAIL_1]`), Indian/international phones (`[PHONE_1]`), UPI IDs (`[UPI_1]`), and secret keys (`sk_...`, `pt_live_...`, `ghp_...`, `AIza...` → `[SECRET_1]`) before any API call, then re-hydrating locally in-browser.
2. **`verify_extraction(original_text, draft_json)`** — Normalizes case, whitespace, smart quotes, and dashes to match verbatim quotes with exact UTF-16 `[start, end]` spans; scores token overlap (`>= 0.55` paraphrase -> `Unclear`, `< 0.55` unverified -> `Missing`); enforces currency/number/duration grounding (`45k` <-> `45000`, `₹`/`$`/`%`/durations) flagging `numeric_mismatch: true` on invented figures.
3. **`scan_vague_terms(original_text)`** — Word-boundary scanner detecting subjective/hedging phrases (*modern*, *simple*, *ASAP*, *around ₹45k*, *like X*, *flexible*, etc.) with category tags and clarification prompts.
4. **`scan_contradictions(original_text)`** — Pairwise detector flagging conflicting **timeline**, **budget**, and **scope** statements with dual UTF-16 spans (`span_a`, `span_b`) and ready-to-send questions.
5. **`compute_readiness(verified_json, brief_json)`** — Computes a `0–100` readiness score alongside `tbc_fields` and `blocking_unknowns`.
6. **`preflight_scan(original_text)`** — Instant local composer scan summarizing vague phrases and conflict categories as the user types.
7. **`diff_revisions(...)`** — Compares consecutive rounds (`Rev N -> Rev N+1`) to report `readiness_delta`, `newly_confirmed`, `upgraded_items`, `scope_additions`, and `resolved_conflicts`.
8. **`compute_brief_seal(payload_json)`** — Zero-dependency FIPS 180-4 SHA-256 over `"verba-snapshot-v1\n" + payload_json`, returning a 64-char hex digest and `VRB-XXXX-XXXX-XXXX` seal code.
9. **`verify_snapshot_seal(payload_json, expected_sha256)`** — Constant-time byte comparison returning `valid: true | false` plus expected vs. computed digests.

---

## Key Workflow Features

- **Instant Local Pre-Flight Scanner & Drag-and-Drop Intake:** Debounced `<1 ms` WASM scan beneath the composer highlights vague phrases and contradictions before calling any API; drag and drop `.verba.json` snapshots or `.txt` chat exports (`<= 200 KB`) anywhere onto the window.
- **3-Step Verification Progress HUD & Resilience:** Shows real `<1 ms` local Rust/WASM pre-scan completion, `gemma-4-26b-a4b-it` extraction, and quote/SHA-256 verification, with 1-click **Retry Verification** preserving message text on transient errors.
- **Bidirectional Quote Linking & Inline Popover:** Click any requirement card, contradiction quote, or wavy-underlined term in `SourceHighlighter` to focus/pulse its exact UTF-16 span and append targeted questions via `+ Add to Questions`.
- **Guardrail Audit Drawer, Privacy Receipt & 3-Attack Benchmark:** Inspect draft-to-verified transitions, token-overlap %, UTF-16 spans, the **Privacy Shield Receipt**, and click **`Run 3-Attack Hallucination Benchmark`** to watch compiled `verba-core.wasm` block `3/3` adversarial fabrications live in-browser.
- **Multi-Round `+ Client Reply` Convergence:** Append client replies with exact section offsets, switch `Rev 1 ↔ Rev 2` (with read-only historical view), and review resolved conflicts and scope creep in `RevisionDiffPanel`.
- **Editable Brief, Prioritized Questions & Multi-Channel Exports:** Edit fields and deliverables inline (`To be confirmed` badged distinctly), reorder/toggle/resolve questions, preview and copy tailored **WhatsApp / Chat**, **Email**, or **Markdown Spec** formats (with floating toast feedback), or export via `@media print`.
- **1-Click Tamper Simulation & `.verba.json` Snapshots:** Save full multi-revision briefs client-side with a `VRB-XXXX-XXXX-XXXX` SHA-256 seal, trigger **Simulate 1-Byte Tamper** via `verba-core.wasm` to inspect expected vs. computed SHA-256 mismatches, and restore cleanly in one click.
- **True-Black Neutral Dark Mode:** Flash-free `theme-init.js` + `ThemeToggle` (`#09090B` obsidian canvas, smoked frosted glass, and `localStorage` persistence).

---

## Real-World Model Latency Diagnosis (Engineering Trade-Off)

During live testing against the OpenAI-compatible Adaption AI endpoint, default model choices surfaced silent reasoning-token stalls. Benchmarking directly against Sample 1 drove our primary + fallback routing:

| Model Tested | Observed Elapsed | Reasoning vs. Output Behavior | Schema-Valid JSON | Role in Verba |
| :--- | :--- | :--- | :--- | :--- |
| `glm-5.3-flash` | `60s` timeout | Emitted `6,645` reasoning chars / `0` output chars at `max_tokens: 1500` | No (timed out) | Replaced after live diagnosis |
| `deepseek-v4.1-flash-1017` | `~8.8s` | Clean JSON completion | Yes | Optional `LLM_FALLBACK_MODEL` |
| `gemma-4-26b-a4b-it` | `~2.3–4.5s` (`1.6–4.0s` E2E) | Zero reasoning bloat | Yes | **Primary live model** |

Upstream timeout is configurable via `LLM_TIMEOUT_MS` (default `45000`, clamped `5000–55000` ms) with automatic remaining-budget retry on `LLM_FALLBACK_MODEL` and `export const maxDuration = 60` on `/api/analyze`.

---

## AI Disclosure, Fallback & Security Hardening

- **External AI Disclosure:** `POST /api/analyze` calls an OpenAI-compatible Chat Completions endpoint (Adaption AI) when `LLM_API_KEY` is present.
- **Offline Deterministic Mode:** When `LLM_API_KEY` is missing or upstream calls fail/timeout, Verba switches seamlessly to `lib/fallback-analyzer.ts` and displays an `Offline Deterministic Mode` badge with a non-sensitive `fallback_reason` (`no_api_key` | `upstream_error` | `invalid_response`).
- **Stateless & Hardened:** Zero database or server persistence (`Cache-Control: no-store` on `/api/analyze` and `GET /api/health`), `12,000`-char / `48 KB` payload caps, `<client_message>` prompt-injection delimiters (verified live against `$18,000` override bait in `1.6s`), per-instance IP sliding-window rate limiting (`429`), strict HTTP security headers in `next.config.ts`, **0 XSS sinks** (`dangerouslySetInnerHTML` / `innerHTML` / `eval`), and **0 console/hydration/overflow errors** across 13 desktop (`1440×900`) and mobile (`390×844`) Playwright E2E checks.

---

## Local Development & Verification

### Prerequisites
- **Node.js 20+** and **npm** (CI builds on Node 22)
- *Optional (only to recompile Rust/WASM):* **Rust (`cargo`)** and **`wasm-pack`** with `wasm32-unknown-unknown` target (pre-built artifacts are committed in `public/wasm/`).

### Setup

```bash
cp .env.example .env.local
# Optional: set LLM_API_KEY for live extraction (leave blank for Offline Deterministic Mode)
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Build & Test Verification

```bash
# Run all 36 Rust unit tests (verification, PII redaction, vague terms, contradictions, readiness, diff, SHA-256 seal)
cargo test --manifest-path verba-core/Cargo.toml

# Optional: rebuild release WASM into public/wasm/
npm run wasm:build

# Strict TypeScript check and Next.js production build
npx tsc --noEmit
npm run build
```

---

## License

Released under the [MIT License](./LICENSE).
