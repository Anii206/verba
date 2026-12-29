# Verba

**Turn ambiguous client messages into quote-verified, tamper-evident project briefs without AI scope hallucinations.**

[![CI](https://github.com/Anii206/verba/actions/workflows/ci.yml/badge.svg)](https://github.com/Anii206/verba/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-5B1A24.svg)](./LICENSE)

**Live Demo:** [https://YOUR-VERCEL-URL.vercel.app](https://YOUR-VERCEL-URL.vercel.app)

---

## Visual Tour

| Landing & Instant Rust Pre-Scan | Quote-Verified Workspace & Highlights |
| :---: | :---: |
| ![Landing composer with live pre-flight scanner](docs/landing.png) | ![Split-screen verified workspace and contradiction scanner](docs/workspace.png) |
| *Empty landing framing with instant `<1 ms` local pre-scan on pasted/sample text.* | *Verbatim quote spans, wavy vague-term links, and conflict detection.* |

| Guardrail Audit Drawer & Synthetic Self-Test | Multi-Round Convergence Diff (`Rev 1 → Rev 2`) |
| :---: | :---: |
| ![Rust/WASM Audit Drawer and synthetic $18k claim self-test](docs/audit-drawer.png) | ![Revision diff showing readiness delta and scope additions](docs/diff-view.png) |
| *Per-requirement audit diff plus live synthetic `$18,000` claim catch in WASM.* | *Tracks readiness delta, resolved timeline conflict, and new scope additions.* |

| Cryptographic `.verba.json` Tamper Detection | Editorial Print / PDF Brief Sheet |
| :---: | :---: |
| ![Maroon integrity seal mismatch banner with expected vs computed SHA-256](docs/tamper-alert.png) | ![White-paper print stylesheet with brief table and SHA-256 seal](docs/print-preview.png) |
| *1-character edit triggers Rust/WASM SHA-256 mismatch banner with hash diff.* | *Print-ready project brief hiding app chrome and stamping the VRB seal.* |

| Mobile Workspace (`390×844`) |
| :---: |
| <img src="docs/mobile.png" alt="Mobile tabs Source, Brief, and Questions at 390px width" width="320" /> |
| *Clean `Source / Brief / Questions` tabs with zero drawer overlap or horizontal scroll.* |

---

## The Problem & Solution

- **The Problem:** Freelancers and agencies receive messy WhatsApp chats and rushed emails packed with vague adjectives (*"modern"*, *"ASAP"*, *"around ₹45k"*), missing acceptance criteria, and internal timeline contradictions. Standard LLM summarizers silently fill gaps with plausible-sounding dates, budgets, or unrequested features—leading directly to scope creep and disputes.
- **The Solution:** Verba treats every LLM completion as **untrusted draft data**. Every extracted requirement, figure, date, vague phrase, conflict, revision diff, and portable snapshot seal is deterministically audited **client-side in compiled Rust/WebAssembly (`verba-core/`)**. Claims that cannot be traced verbatim—or introduce ungrounded numbers—are automatically downgraded with exact UTF-16 source spans.

---

## Architecture & Verification Pipeline

```mermaid
flowchart LR
  A["Client Message / Reply"] --> B["Local Rust Pre-Flight (<1 ms)"]
  B --> C["Stateless POST /api/analyze<br/>Zod + <client_message> Delimiters"]
  C --> D["Adaption AI LLM<br/>(gemma-4-26b-a4b-it / fallback deepseek-v4.1-flash-1017)"]
  C -- "No key / timeout" --> E["Offline Deterministic Analyzer"]
  D --> F["Client-Side Rust/WASM Core<br/>(verba-core, 127 KB gzip)"]
  E --> F
  F --> G["Verified Brief · UTF-16 Highlights<br/>Multi-Round Diff · Exports · SHA-256 Seal"]
```

---

## Rust/WASM Verification Core (`verba-core/`)

Compiled to WebAssembly (`303,986` bytes raw / `127,240` bytes gzipped; JS glue `14,324` bytes raw / `2,726` bytes gzipped) and backed by **33 passing Rust unit tests** (`cargo test`), exporting 8 deterministic functions:

1. **`verify_extraction(original_text, draft_json)`** — Normalizes case, whitespace, smart quotes, and dashes to match verbatim quotes with exact UTF-16 `[start, end]` spans; scores token overlap (`>= 0.55` paraphrase -> `Unclear`, `< 0.55` unverified -> `Missing`); enforces currency/number/duration grounding (`45k` <-> `45000`, `₹`/`$`/`%`/durations) flagging `numeric_mismatch: true` on invented figures.
2. **`scan_vague_terms(original_text)`** — Word-boundary scanner detecting subjective/hedging phrases (*modern*, *simple*, *ASAP*, *around ₹45k*, *like X*, *flexible*, etc.) with category tags and clarification prompts.
3. **`scan_contradictions(original_text)`** — Pairwise detector flagging conflicting **timeline**, **budget**, and **scope** statements with dual UTF-16 spans (`span_a`, `span_b`) and ready-to-send questions.
4. **`compute_readiness(verified_json, brief_json)`** — Computes a `0–100` readiness score alongside `tbc_fields` and `blocking_unknowns`.
5. **`preflight_scan(original_text)`** — Instant local composer scan summarizing vague phrases and conflict categories as the user types.
6. **`diff_revisions(...)`** — Compares consecutive rounds (`Rev N -> Rev N+1`) to report `readiness_delta`, `newly_confirmed`, `upgraded_items`, `scope_additions`, and `resolved_conflicts`.
7. **`compute_brief_seal(payload_json)`** — Zero-dependency FIPS 180-4 SHA-256 over `"verba-snapshot-v1\n" + payload_json`, returning a 64-char hex digest and `VRB-XXXX-XXXX-XXXX` seal code.
8. **`verify_snapshot_seal(payload_json, expected_sha256)`** — Constant-time byte comparison returning `valid: true | false` plus expected vs. computed digests.

---

## Key Workflow Features

- **Instant Local Pre-Flight Scanner:** Debounced `<1 ms` WASM scan beneath the composer highlights vague phrases and contradictions before calling any API.
- **Bidirectional Quote Linking & Inline Popover:** Click any requirement card, contradiction quote, or wavy-underlined term in `SourceHighlighter` to focus/pulse its exact UTF-16 span and append targeted questions via `+ Add to Questions`.
- **Guardrail Audit Drawer & Live Self-Test:** Inspect draft-to-verified transitions, token-overlap %, UTF-16 spans, and run `"Run Guardrail Self-Test (Fake Claim)"` to watch compiled Rust/WASM catch and downgrade a synthetic `$18,000` hallucination live in-browser.
- **Multi-Round `+ Client Reply` Convergence:** Append client replies with exact section offsets, switch `Rev 1 ↔ Rev 2` (with read-only historical view), and review resolved conflicts and scope creep in `RevisionDiffPanel`.
- **Editable Brief, Prioritized Questions & Multi-Channel Exports:** Edit fields and deliverables inline (`To be confirmed` badged distinctly), reorder/toggle/resolve questions, preview and copy tailored **WhatsApp / Chat**, **Email**, or **Markdown Spec** formats, or export via `@media print`.
- **Tamper-Evident `.verba.json` Snapshots:** Save full multi-revision briefs client-side with a `VRB-XXXX-XXXX-XXXX` SHA-256 seal and detect 1-character tampering cleanly on re-import.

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
# Run all 33 Rust unit tests (verification, vague terms, contradictions, readiness, diff, SHA-256 seal)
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
