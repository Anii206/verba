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
      return "border-[#99E9D5] bg-[#ECFDF8] text-[#0B6E5B]";
    case "Unclear":
      return "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]";
    case "Missing":
      return "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]";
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

  useEffect(() => {
    setSelfTestResult(null);
    setTestError(null);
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
      className="fixed inset-0 z-50 flex justify-end bg-[#101B2D]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Rust/WASM Guardrail Audit Log"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="verba-fade-in flex h-full w-full max-w-2xl flex-col border-l border-[#E2E8F0] bg-[#F5F7FB] shadow-2xl">
        {/* Drawer Header */}
        <header className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB]" />
              <h2 className="font-editorial truncate text-xl font-semibold tracking-[-0.015em] text-[#101B2D]">
                Rust/WASM Guardrail Audit Log
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Deterministic client-side quote &amp; readiness verification trace
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close audit log"
            className="verba-interactive inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F5F7FB]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="verba-scroll flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Telemetry Header */}
          <section className="verba-sheet rounded-xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#101B2D]">
                <Cpu className="h-3.5 w-3.5 text-[#2563EB]" />
                WASM Telemetry &amp; Readiness Breakdown
              </span>
              <span className="font-mono-telemetry text-[11px] text-[#64748B]">
                verba_core_bg.wasm · {wasmResult.executionMs.toFixed(2)} ms
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <div className="text-[11px] text-[#64748B]">Readiness</div>
                <div className="font-mono-telemetry text-base font-bold text-[#101B2D]">
                  {readiness.score}%
                </div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <div className="text-[11px] text-[#64748B]">Vague Spans</div>
                <div className="font-mono-telemetry text-base font-bold text-[#B45309]">
                  {wasmResult.vagueScan.count}
                </div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <div className="text-[11px] text-[#64748B]">Conflicts</div>
                <div className="font-mono-telemetry text-base font-bold text-[#BE123C]">
                  {wasmResult.contradictions.count}
                </div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <div className="text-[11px] text-[#64748B]">TBC Fields</div>
                <div className="font-mono-telemetry text-base font-bold text-[#101B2D]">
                  {readiness.tbc_fields} / 7
                </div>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <div className="text-[11px] text-[#64748B]">Blocking</div>
                <div className="font-mono-telemetry text-base font-bold text-[#BE123C]">
                  {readiness.blocking_unknowns}
                </div>
              </div>
            </div>
          </section>

          {wasmResult.contradictions.count > 0 && (
            <section className="rounded-xl border border-[#FECDD3] bg-[#FFFFFF] p-4 shadow-xs">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#BE123C]">
                <GitCompareArrows className="h-3.5 w-3.5" />
                Internal Contradictions ({wasmResult.contradictions.count})
              </div>
              <ul className="space-y-2 text-xs">
                {wasmResult.contradictions.contradictions.map((c, idx) => (
                  <li
                    key={`${c.category}-${idx}`}
                    className="rounded-lg border border-[#FECDD3] bg-[#FFF1F2]/70 p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#BE123C] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                        {c.category}
                      </span>
                      <span className="font-mono-telemetry text-[11px] text-[#64748B]">
                        [{c.span_a[0]}:{c.span_a[1]}] vs [{c.span_b[0]}:
                        {c.span_b[1]}]
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#101B2D]">{c.explanation}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Requirement Audit Table */}
          <section className="verba-sheet rounded-xl">
            <header className="rounded-t-xl border-b border-[#E2E8F0] bg-[#F1F5F9] px-4 py-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#101B2D]">
                Per-Requirement Verification Diff (
                {wasmResult.verification.requirements.length})
              </h3>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-[#64748B]">
                    <th className="px-3 py-2.5 font-semibold">Requirement</th>
                    <th className="px-3 py-2.5 font-semibold">Draft</th>
                    <th className="px-3 py-2.5 font-semibold">Verified</th>
                    <th className="px-3 py-2.5 font-semibold">Overlap</th>
                    <th className="px-3 py-2.5 font-semibold">UTF-16 Span</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {wasmResult.verification.requirements.map((req, idx) => (
                    <tr key={`${req.title}-${idx}`} className="align-top">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-[#101B2D]">
                          {req.title}
                        </div>
                        {req.guardrail_reason && (
                          <div className="mt-1 text-[11px] leading-snug text-[#BE123C]">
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
                              className="h-3.5 w-3.5 text-[#BE123C]"
                            />
                          )}
                          {req.numeric_mismatch && (
                            <span className="rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#BE123C]">
                              Ungrounded number
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-telemetry whitespace-nowrap text-[#101B2D]">
                        {Math.round(req.match_score * 100)}%
                      </td>
                      <td className="px-3 py-2.5 font-mono-telemetry whitespace-nowrap text-[#64748B]">
                        {req.span ? `[${req.span[0]}:${req.span[1]}]` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Interactive Guardrail Self-Test */}
          <section className="verba-sheet rounded-xl p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#101B2D]">
                  <FlaskConical className="h-3.5 w-3.5 text-[#2563EB]" />
                  Live Guardrail Self-Test
                </div>
                <p className="mt-1 text-xs text-[#475569]">
                  Passes your real message plus a synthetic draft (1 verbatim, 1
                  paraphrased, 1 invented claim) directly through compiled{" "}
                  <code className="font-mono-telemetry text-[11px] text-[#101B2D]">
                    verify_extraction()
                  </code>{" "}
                  without modifying your brief.
                </p>
              </div>

              <button
                type="button"
                disabled={isTesting}
                onClick={handleRunSelfTest}
                className="verba-interactive inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1D4ED8] active:scale-[0.985] disabled:opacity-60"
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
              <p className="mt-3 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs text-[#BE123C]">
                {testError}
              </p>
            )}

            {selfTestResult && (
              <div className="mt-4 space-y-2.5 border-t border-[#E2E8F0] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
                    Synthetic guardrail test — ran locally in Rust/WASM
                  </span>
                  <span className="font-mono-telemetry text-[11px] text-[#64748B]">
                    {selfTestResult.executionMs.toFixed(2)} ms ·{" "}
                    {selfTestResult.verification.summary.downgraded_count}{" "}
                    downgraded
                  </span>
                </div>

                <ul className="space-y-2">
                  {selfTestResult.verification.requirements.map((item, idx) => (
                    <li
                      key={`${item.title}-${idx}`}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#101B2D]">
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
                          <ArrowRight className="h-3 w-3 text-[#64748B]" />
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPillClasses(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                          {item.numeric_mismatch && (
                            <span className="rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-2 py-0.5 text-[10px] font-semibold text-[#BE123C]">
                              Ungrounded number
                            </span>
                          )}
                          <span className="font-mono-telemetry text-[11px] text-[#64748B]">
                            ({Math.round(item.match_score * 100)}%)
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 italic text-[#475569]">
                        Quote: &ldquo;{item.quote}&rdquo;
                      </p>
                      {item.guardrail_reason && (
                        <p className="mt-1 text-[#BE123C]">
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
