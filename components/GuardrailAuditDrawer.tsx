"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Cpu,
  FlaskConical,
  GitCompareArrows,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  ReadinessOutput,
  VerifiedRequirement,
  WasmVerificationResult,
} from "@/lib/schemas";
import {
  runGuardrailSelfTest,
  type GuardrailSelfTestResult,
} from "@/lib/wasm-loader";

interface GuardrailAuditDrawerProps {
  open: boolean;
  onClose: () => void;
  originalText: string;
  wasmResult: WasmVerificationResult;
  readiness: ReadinessOutput;
}

function statusPillClasses(status: VerifiedRequirement["status"]): string {
  switch (status) {
    case "Confirmed":
      return "border-[#1F5E3B]/30 bg-[#E7F2EB] text-[#184B2E]";
    case "Unclear":
      return "border-[#D8B480] bg-[#FDF1DC] text-[#8A4B08]";
    case "Missing":
      return "border-[#B95B66]/40 bg-[#F9E6E8] text-[#7E1D2A]";
  }
}

export function GuardrailAuditDrawer({
  open,
  onClose,
  originalText,
  wasmResult,
  readiness,
}: GuardrailAuditDrawerProps) {
  const [selfTestResult, setSelfTestResult] =
    useState<GuardrailSelfTestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Reset synthetic self-test when original message changes
  useEffect(() => {
    setSelfTestResult(null);
    setTestError(null);
  }, [originalText]);

  // Keyboard Escape, initial focus, focus restoration & body scroll lock cleanup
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

  const handleRunSelfTest = async () => {
    setIsTesting(true);
    setTestError(null);
    try {
      const res = await runGuardrailSelfTest(originalText);
      setSelfTestResult(res);
    } catch (err) {
      setTestError(
        err instanceof Error ? err.message : "Guardrail self-test failed."
      );
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1F1B18]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Rust/WASM Guardrail Audit Log"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="verba-fade-in flex h-full w-full max-w-2xl flex-col border-l border-[#DFD3C0] bg-[#F6F1E9] shadow-2xl">
        {/* Drawer Header */}
        <header className="flex items-center justify-between gap-3 border-b border-[#DFD3C0] bg-[#EFE7DA] px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#5B1A24]" />
              <h2 className="font-editorial truncate text-xl font-semibold text-[#3E1018]">
                Rust/WASM Guardrail Audit Log
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#62564E]">
              Deterministic client-side quote &amp; readiness verification trace
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close audit log"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#DFD3C0] bg-[#FFFDF9] text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Telemetry Header */}
          <section className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] p-4 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B1A24]">
                <Cpu className="h-3.5 w-3.5" />
                WASM Telemetry &amp; Readiness Breakdown
              </span>
              <span className="font-mono-telemetry text-[11px] text-[#62564E]">
                verba_core_bg.wasm · {wasmResult.executionMs.toFixed(2)} ms
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/60 px-3 py-2">
                <div className="text-[11px] text-[#62564E]">Readiness</div>
                <div className="font-mono-telemetry text-base font-bold text-[#3E1018]">
                  {readiness.score}%
                </div>
              </div>
              <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/60 px-3 py-2">
                <div className="text-[11px] text-[#62564E]">Vague Spans</div>
                <div className="font-mono-telemetry text-base font-bold text-[#8A4B08]">
                  {wasmResult.vagueScan.count}
                </div>
              </div>
              <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/60 px-3 py-2">
                <div className="text-[11px] text-[#62564E]">Conflicts</div>
                <div className="font-mono-telemetry text-base font-bold text-[#7E1D2A]">
                  {wasmResult.contradictions.count}
                </div>
              </div>
              <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/60 px-3 py-2">
                <div className="text-[11px] text-[#62564E]">TBC Fields</div>
                <div className="font-mono-telemetry text-base font-bold text-[#3E1018]">
                  {readiness.tbc_fields} / 7
                </div>
              </div>
              <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/60 px-3 py-2">
                <div className="text-[11px] text-[#62564E]">Blocking</div>
                <div className="font-mono-telemetry text-base font-bold text-[#7E1D2A]">
                  {readiness.blocking_unknowns}
                </div>
              </div>
            </div>
          </section>

          {wasmResult.contradictions.count > 0 && (
            <section className="rounded-xl border border-[#B95B66]/45 bg-[#FFFDF9] p-4 shadow-xs">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#7E1D2A]">
                <GitCompareArrows className="h-3.5 w-3.5" />
                Internal Contradictions ({wasmResult.contradictions.count})
              </div>
              <ul className="space-y-2 text-xs">
                {wasmResult.contradictions.contradictions.map((c, idx) => (
                  <li
                    key={`${c.category}-${idx}`}
                    className="rounded-lg border border-[#E7DEC9] bg-[#F9E6E8]/45 p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#5B1A24] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FFFDF9]">
                        {c.category}
                      </span>
                      <span className="font-mono-telemetry text-[11px] text-[#62564E]">
                        [{c.span_a[0]}:{c.span_a[1]}] vs [{c.span_b[0]}:
                        {c.span_b[1]}]
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#1F1B18]">{c.explanation}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Requirement Audit Table */}
          <section className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] shadow-xs">
            <header className="border-b border-[#E7DEC9] bg-[#EFE7DA]/60 px-4 py-2.5 rounded-t-xl">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5B1A24]">
                Per-Requirement Verification Diff (
                {wasmResult.verification.requirements.length})
              </h3>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E7DEC9] bg-[#F6F1E9]/70 text-[11px] uppercase tracking-wider text-[#62564E]">
                    <th className="px-3 py-2.5 font-semibold">Requirement</th>
                    <th className="px-3 py-2.5 font-semibold">Draft</th>
                    <th className="px-3 py-2.5 font-semibold">Verified</th>
                    <th className="px-3 py-2.5 font-semibold">Overlap</th>
                    <th className="px-3 py-2.5 font-semibold">UTF-16 Span</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7DEC9]">
                  {wasmResult.verification.requirements.map((req, idx) => (
                    <tr key={`${req.title}-${idx}`} className="align-top">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#1F1B18]">
                          {req.title}
                        </div>
                        {req.guardrail_reason && (
                          <div className="mt-1 text-[11px] leading-snug text-[#7E1D2A]">
                            {req.guardrail_reason}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(
                            req.original_status
                          )}`}
                        >
                          {req.original_status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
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
                              className="h-3.5 w-3.5 text-[#5B1A24]"
                            />
                          )}
                          {req.numeric_mismatch && (
                            <span className="rounded-full border border-[#B95B66]/50 bg-[#F9E6E8] px-1.5 py-0.5 text-[10px] font-semibold text-[#7E1D2A]">
                              Ungrounded number
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-telemetry whitespace-nowrap text-[#3E1018]">
                        {Math.round(req.match_score * 100)}%
                      </td>
                      <td className="px-3 py-2.5 font-mono-telemetry whitespace-nowrap text-[#62564E]">
                        {req.span ? `[${req.span[0]}:${req.span[1]}]` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Interactive Guardrail Self-Test */}
          <section className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B1A24]">
                  <FlaskConical className="h-3.5 w-3.5" />
                  Live Guardrail Self-Test
                </div>
                <p className="mt-1 text-xs text-[#62564E]">
                  Passes your real message plus a synthetic draft (1 verbatim, 1
                  paraphrased, 1 invented claim) directly through compiled{" "}
                  <code className="font-mono-telemetry text-[11px] text-[#3E1018]">
                    verify_extraction()
                  </code>{" "}
                  without modifying your brief.
                </p>
              </div>

              <button
                type="button"
                disabled={isTesting}
                onClick={handleRunSelfTest}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#5B1A24] px-3 py-1.5 text-xs font-semibold text-[#FFFDF9] transition hover:bg-[#3E1018] disabled:opacity-60"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Running...
                  </>
                ) : (
                  <>
                    <FlaskConical className="h-3.5 w-3.5" />
                    Run Guardrail Self-Test (Fake Claim)
                  </>
                )}
              </button>
            </div>

            {testError && (
              <p className="mt-3 rounded-lg border border-[#B95B66]/40 bg-[#F9E6E8] px-3 py-2 text-xs text-[#7E1D2A]">
                {testError}
              </p>
            )}

            {selfTestResult && (
              <div className="mt-4 space-y-2.5 border-t border-[#E7DEC9] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-[#D8B480] bg-[#FDF1DC] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A4106]">
                    Synthetic guardrail test — ran locally in Rust/WASM
                  </span>
                  <span className="font-mono-telemetry text-[11px] text-[#62564E]">
                    {selfTestResult.executionMs.toFixed(2)} ms ·{" "}
                    {selfTestResult.verification.summary.downgraded_count}{" "}
                    downgraded
                  </span>
                </div>

                <ul className="space-y-2">
                  {selfTestResult.verification.requirements.map((item, idx) => (
                    <li
                      key={`${item.title}-${idx}`}
                      className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/55 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#1F1B18]">
                          {item.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClasses(
                              item.original_status
                            )}`}
                          >
                            {item.original_status}
                          </span>
                          <ArrowRight className="h-3 w-3 text-[#62564E]" />
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                          {item.numeric_mismatch && (
                            <span className="rounded-full border border-[#B95B66]/50 bg-[#F9E6E8] px-2 py-0.5 text-[10px] font-semibold text-[#7E1D2A]">
                              Ungrounded number
                            </span>
                          )}
                          <span className="font-mono-telemetry text-[11px] text-[#62564E]">
                            ({Math.round(item.match_score * 100)}%)
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 italic text-[#62564E]">
                        Quote: &ldquo;{item.quote}&rdquo;
                      </p>
                      {item.guardrail_reason && (
                        <p className="mt-1 text-[#7E1D2A]">
                          <strong>Rust:</strong> {item.guardrail_reason}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
