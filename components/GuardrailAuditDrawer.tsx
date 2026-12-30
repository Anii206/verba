"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  PiiShieldReceipt,
  ReadinessOutput,
  SnapshotIntegrityState,
  VerifiedRequirement,
  WasmVerificationResult,
} from "@/lib/schemas";
import {
  runAdversarialBenchmark,
  type AdversarialBenchmarkResult,
} from "@/lib/wasm-loader";

interface GuardrailAuditDrawerProps {
  open: boolean;
  onClose: () => void;
  originalText: string;
  wasmResult: WasmVerificationResult;
  readiness: ReadinessOutput;
  sealInfo?: SnapshotIntegrityState | null;
  piiReceipt?: PiiShieldReceipt | null;
  onSimulateTamper?: () => void;
}

function statusPillClasses(status: VerifiedRequirement["status"]): string {
  switch (status) {
    case "Confirmed":
      return "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200";
    case "Unclear":
      return "border-[#FDE68A] bg-[#FEF9EC] text-[#9A6300] dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200";
    case "Missing":
      return "border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200";
  }
}

export function GuardrailAuditDrawer({
  open,
  onClose,
  originalText,
  wasmResult,
  readiness,
  sealInfo = null,
  piiReceipt = null,
  onSimulateTamper,
}: GuardrailAuditDrawerProps) {
  const [benchmarkResult, setBenchmarkResult] =
    useState<AdversarialBenchmarkResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isTestingRef = useRef(false);

  useEffect(() => {
    setBenchmarkResult(null);
    setTestError(null);
    isTestingRef.current = false;
  }, [originalText]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const rafId = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => prev.focus());
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleRunBenchmark = async () => {
    if (isTestingRef.current) return;
    isTestingRef.current = true;
    setIsTesting(true);
    setTestError(null);
    try {
      const res = await runAdversarialBenchmark(
        originalText,
        wasmResult.verification.requirements
      );
      setBenchmarkResult(res);
    } catch (err) {
      setTestError(
        err instanceof Error
          ? err.message
          : "Adversarial hallucination benchmark failed."
      );
    } finally {
      isTestingRef.current = false;
      setIsTesting(false);
    }
  };

  return (
    <div
      className="verba-scrim-in fixed inset-0 z-50 flex items-end justify-end bg-[#11131D]/65 backdrop-blur-[10px] dark:bg-[#000000]/75 sm:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-label="Proof and Integrity Checks"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="verba-drawer-in-up sm:verba-drawer-in-right verba-scroll flex max-h-[92vh] w-full max-w-2xl flex-col overflow-y-auto rounded-t-[32px] bg-[#F6F6F8] shadow-2xl dark:border-l dark:border-white/[0.1] dark:bg-[#111115] sm:h-full sm:max-h-none sm:rounded-t-none sm:rounded-l-[32px]">
        {/* Frosted Sticky Sheet Header with centered dark status pill and 40px circular close button */}
        <header className="sticky top-0 z-10 border-b border-black/[0.06] bg-white/85 px-5 pt-4 pb-4 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#111115]/90 sm:px-7">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="h-10 w-10 shrink-0" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#11131D] px-3.5 py-1 font-mono-telemetry text-[11px] font-semibold tracking-wider text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[#F5A623]"
              />
              RUST/WASM · VERIFIED
            </span>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close proof and checks"
              className="group verba-interactive inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#F2F3F6] text-[#11131D] hover:scale-105 hover:bg-[#E5E7EB] active:scale-95 dark:bg-[#1A1A20] dark:text-[#F8F8FA] dark:hover:bg-[#27272F]"
            >
              <X className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" />
            </button>
          </div>

          <div className="text-center">
            <div className="inline-flex items-center justify-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#11131D] dark:text-[#F8F8FA]" />
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#11131D] dark:text-[#F8F8FA]">
                Proof &amp; Integrity Checks
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              Every claim is checked locally in your browser against the client&apos;s exact words so AI can&apos;t invent prices, dates, or features.
            </p>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 p-4 sm:p-6">
          {/* Telemetry Header */}
          <section className="verba-sheet rounded-[20px] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#11131D] dark:text-[#F8F8FA]">
                <Cpu className="h-3.5 w-3.5 text-[#F5A623]" />
                WASM Telemetry &amp; Readiness Breakdown
              </span>
              <span className="font-mono-telemetry text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                verba_core_bg.wasm · {wasmResult.executionMs.toFixed(2)} ms
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-[14px] bg-[#F2F3F6] px-3 py-2.5 dark:bg-[#1A1A20]">
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Readiness</div>
                <div className="font-mono-telemetry text-base font-bold text-[#11131D] dark:text-[#F8F8FA]">
                  {readiness.score}%
                </div>
              </div>
              <div className="rounded-[14px] bg-[#F2F3F6] px-3 py-2.5 dark:bg-[#1A1A20]">
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Vague Spans</div>
                <div className="font-mono-telemetry text-base font-bold text-[#9A6300] dark:text-amber-200">
                  {wasmResult.vagueScan.count}
                </div>
              </div>
              <div className="rounded-[14px] bg-[#F2F3F6] px-3 py-2.5 dark:bg-[#1A1A20]">
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Conflicts</div>
                <div className="font-mono-telemetry text-base font-bold text-[#9F1239] dark:text-rose-200">
                  {wasmResult.contradictions.count}
                </div>
              </div>
              <div className="rounded-[14px] bg-[#F2F3F6] px-3 py-2.5 dark:bg-[#1A1A20]">
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">TBC Fields</div>
                <div className="font-mono-telemetry text-base font-bold text-[#11131D] dark:text-[#F8F8FA]">
                  {readiness.tbc_fields} / 7
                </div>
              </div>
              <div className="rounded-[14px] bg-[#F2F3F6] px-3 py-2.5 dark:bg-[#1A1A20]">
                <div className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Blocking</div>
                <div className="font-mono-telemetry text-base font-bold text-[#9F1239] dark:text-rose-200">
                  {readiness.blocking_unknowns}
                </div>
              </div>
            </div>

            {piiReceipt && (
              <div
                data-testid="verba-privacy-receipt"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-black/[0.06] bg-[#F6F6F8] px-3.5 py-2 text-xs dark:border-white/[0.08] dark:bg-[#16161B]"
              >
                <div className="flex items-center gap-2">
                  <Lock
                    className={`h-3.5 w-3.5 shrink-0 ${
                      piiReceipt.enabled && piiReceipt.maskedCount > 0
                        ? "text-[#16A34A] dark:text-emerald-400"
                        : "text-[#6B7280] dark:text-[#A1A1AA]"
                    }`}
                  />
                  <span className="font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                    Privacy Shield Receipt:
                  </span>
                  <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                    {!piiReceipt.enabled
                      ? "PII Shield paused by user for this run"
                      : piiReceipt.maskedCount > 0
                      ? `${piiReceipt.maskedCount} ${
                          piiReceipt.maskedCount === 1 ? "token" : "tokens"
                        } (${piiReceipt.kinds.join(
                          ", "
                        )}) masked before API call & re-hydrated locally`
                      : "0 sensitive tokens detected — outbound payload verified clean"}
                  </span>
                </div>
                {piiReceipt.enabled && (
                  <span className="font-mono-telemetry text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    {piiReceipt.executionMs.toFixed(2)} ms
                  </span>
                )}
              </div>
            )}
          </section>

          {wasmResult.contradictions.count > 0 && (
            <section className="verba-sheet rounded-[20px] p-4">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9F1239] dark:text-rose-200">
                <GitCompareArrows className="h-3.5 w-3.5 text-[#E11D48] dark:text-rose-400" />
                Internal Contradictions ({wasmResult.contradictions.count})
              </div>
              <ul className="space-y-2 text-xs">
                {wasmResult.contradictions.contradictions.map((c, idx) => (
                  <li
                    key={`${c.category}-${idx}`}
                    className="rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2] p-3 dark:border-rose-500/30 dark:bg-rose-500/15"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#E11D48] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                        {c.category}
                      </span>
                      <span className="font-mono-telemetry text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                        [{c.span_a[0]}:{c.span_a[1]}] vs [{c.span_b[0]}:
                        {c.span_b[1]}]
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#11131D] dark:text-[#F8F8FA]">{c.explanation}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Requirement Audit Table */}
          <section className="verba-sheet overflow-hidden rounded-[20px]">
            <header className="border-b border-black/[0.06] bg-[#F2F3F6] px-4 py-3 dark:border-white/[0.08] dark:bg-[#1A1A20]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#11131D] dark:text-[#F8F8FA]">
                Per-Requirement Verification Diff (
                {wasmResult.verification.requirements.length})
              </h3>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-[#F6F6F8] text-[11px] uppercase tracking-wider text-[#6B7280] dark:border-white/[0.08] dark:bg-[#15151B] dark:text-[#A1A1AA]">
                    <th className="px-3.5 py-2.5 font-semibold">Requirement</th>
                    <th className="px-3.5 py-2.5 font-semibold">Draft</th>
                    <th className="px-3.5 py-2.5 font-semibold">Verified</th>
                    <th className="px-3.5 py-2.5 font-semibold">Overlap</th>
                    <th className="px-3.5 py-2.5 font-semibold">UTF-16 Span</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {wasmResult.verification.requirements.map((req, idx) => (
                    <tr key={`${req.title}-${idx}`} className="align-top">
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#11131D] dark:text-[#F8F8FA]">
                          {req.title}
                        </div>
                        {req.guardrail_reason && (
                          <div className="mt-1 text-[11px] leading-snug text-[#9F1239] dark:text-rose-200">
                            {req.guardrail_reason}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(
                            req.original_status
                          )}`}
                        >
                          {req.original_status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(
                              req.status
                            )}`}
                          >
                            {req.status}
                          </span>
                          {req.downgraded_by_guardrail && (
                            <ShieldAlert
                              aria-label="Downgraded by Rust"
                              className="h-3.5 w-3.5 text-[#E11D48] dark:text-rose-400"
                            />
                          )}
                          {req.numeric_mismatch && (
                            <span className="rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#9F1239] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                              Ungrounded number
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-telemetry whitespace-nowrap text-[#11131D] dark:text-[#F8F8FA]">
                        {Math.round(req.match_score * 100)}%
                      </td>
                      <td className="px-3.5 py-2.5 font-mono-telemetry whitespace-nowrap text-[#6B7280] dark:text-[#A1A1AA]">
                        {req.span ? `[${req.span[0]}:${req.span[1]}]` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3-Attack Adversarial Hallucination Benchmark */}
          <section className="verba-sheet rounded-[20px] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#11131D] dark:text-[#F8F8FA]">
                  <FlaskConical className="h-3.5 w-3.5 text-[#F5A623]" />
                  Live Hallucination Test (3 Fake Claims)
                </div>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Injects a fake price to prove Verba catches &amp; blocks it automatically — alongside a fabricated deadline and unrequested mobile apps in{" "}
                  <code className="font-mono-telemetry text-[11px] text-[#11131D] dark:text-[#F8F8FA]">
                    verba-core.wasm
                  </code>
                  .
                </p>
              </div>

              <button
                type="button"
                disabled={isTesting}
                onClick={handleRunBenchmark}
                className="verba-interactive inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#11131D] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E2233] active:scale-[0.985] disabled:opacity-60 dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Testing...
                  </>
                ) : (
                  <>
                    <FlaskConical className="h-3.5 w-3.5 text-[#F5A623]" />
                    Test Fake AI Claim ($18,000)
                  </>
                )}
              </button>
            </div>

            {testError && (
              <p className="mt-3 rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                {testError}
              </p>
            )}

            {benchmarkResult && (
              <div
                data-testid="verba-benchmark-result"
                className="mt-4 space-y-2.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-[#11131D] px-3.5 py-2 text-xs text-[#FFFFFF] dark:border dark:border-white/[0.12] dark:bg-[#16161C]">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[#22C55E]"
                    />
                    {benchmarkResult.blockedCount}/
                    {benchmarkResult.totalAttacks} Fabrications Blocked
                  </span>
                  <span className="font-mono-telemetry text-[11px] text-[#D1D5DB]">
                    {benchmarkResult.executionMs.toFixed(2)} ms · Rust/WASM
                  </span>
                </div>

                <ul className="space-y-2">
                  {benchmarkResult.attacks.map((item, idx) => (
                    <li
                      key={`${item.title}-${idx}`}
                      className="rounded-[14px] bg-[#F2F3F6] p-3 text-xs dark:bg-[#1A1A20]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                          Attack {idx + 1}: {item.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(
                              item.original_status
                            )}`}
                          >
                            {item.original_status}
                          </span>
                          <ArrowRight className="h-3 w-3 text-[#6B7280] dark:text-[#A1A1AA]" />
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                          {item.numeric_mismatch && (
                            <span className="rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-2 py-0.5 text-[10px] font-semibold text-[#9F1239] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200">
                              Ungrounded number
                            </span>
                          )}
                          <span className="font-mono-telemetry text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                            ({Math.round(item.match_score * 100)}%)
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 italic text-[#6B7280] dark:text-[#A1A1AA]">
                        Injected claim: &ldquo;{item.quote}&rdquo;
                      </p>
                      {item.guardrail_reason && (
                        <p className="mt-1 text-[#9F1239] dark:text-rose-200">
                          <strong>Rust:</strong> {item.guardrail_reason}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {sealInfo && onSimulateTamper && (
            <section className="verba-sheet rounded-[20px] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#11131D] dark:text-[#F8F8FA]">
                    <Lock className="h-3.5 w-3.5 text-[#F5A623]" />
                    SHA-256 Integrity Verification
                  </div>
                  <p className="mt-1 font-mono-telemetry text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    {sealInfo.sealCode} · {sealInfo.computedSha256.slice(0, 16)}…
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSimulateTamper();
                  }}
                  className="verba-interactive inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2 text-xs font-semibold text-[#9F1239] hover:bg-[#FFE4E6] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-[#E11D48] dark:text-rose-400" />
                  Test Tamper Alert
                </button>
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
