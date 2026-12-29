"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Cpu,
  GitCompareArrows,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  FallbackReason,
  ReadinessOutput,
  WasmVerificationResult,
} from "@/lib/schemas";

interface GuardrailBarProps {
  mode: "ai" | "fallback";
  model: string;
  fallbackReason?: FallbackReason;
  wasmResult: WasmVerificationResult;
  readiness: ReadinessOutput;
  onOpenAuditDrawer: () => void;
}

function describeFallbackReason(reason?: FallbackReason): string {
  switch (reason) {
    case "no_api_key":
      return "Offline Mode (no_api_key): LLM_API_KEY is not configured in environment.";
    case "upstream_error":
      return "Offline Mode (upstream_error): Upstream LLM endpoint request failed or timed out.";
    case "invalid_response":
      return "Offline Mode (invalid_response): Upstream LLM returned malformed JSON or failed schema validation.";
    default:
      return "Offline Deterministic Mode active.";
  }
}

function readinessRingColor(score: number): string {
  if (score >= 80) return "#22C7A5";
  if (score >= 50) return "#FBBF24";
  return "#FB7185";
}

function readinessChipStyle(score: number): string {
  if (score >= 80) {
    return "border-[#22C7A5]/35 bg-[#22C7A5]/15 text-[#ECFDF8]";
  }
  if (score >= 50) {
    return "border-[#FBBF24]/35 bg-[#FBBF24]/15 text-[#FFFBEB]";
  }
  return "border-[#FB7185]/40 bg-[#FB7185]/15 text-[#FFF1F2]";
}

export function GuardrailBar({
  mode,
  model,
  fallbackReason,
  wasmResult,
  readiness,
  onOpenAuditDrawer,
}: GuardrailBarProps) {
  const { verification, vagueScan, contradictions, executionMs } = wasmResult;
  const { summary } = verification;
  const clampedScore = Math.max(0, Math.min(100, readiness.score));
  const circumference = 2 * Math.PI * 6;
  const strokeOffset = circumference * (1 - clampedScore / 100);

  return (
    <section
      aria-label="Rust/WASM Guardrail Readout"
      className="verba-fade-in rounded-xl border border-[#1E293B] bg-[#101B2D] px-4 py-3 text-[#FFFFFF] shadow-[0_1px_2px_rgba(16,27,45,0.12),0_10px_24px_-12px_rgba(16,27,45,0.28)] sm:px-5"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left Group: Midnight Navy Integrity & Readiness Summary */}
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.14] bg-white/[0.08] px-2.5 py-1 text-xs font-semibold text-[#FFFFFF]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#22C7A5]" />
            Rust/WASM Guardrail
          </span>

          <span
            title={`${readiness.tbc_fields} TBC brief fields · ${readiness.blocking_unknowns} blocking unknowns`}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono-telemetry text-xs font-semibold ${readinessChipStyle(
              readiness.score
            )}`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="h-3.5 w-3.5 -rotate-90"
            >
              <circle
                cx="8"
                cy="8"
                r="6"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.2"
                strokeWidth="2.2"
              />
              <circle
                cx="8"
                cy="8"
                r="6"
                fill="none"
                stroke={readinessRingColor(readiness.score)}
                strokeWidth="2.2"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                strokeLinecap="round"
                className="verba-ring-progress"
              />
            </svg>
            Readiness {readiness.score}%
          </span>

          <span
            title={
              mode === "fallback"
                ? describeFallbackReason(fallbackReason)
                : `Live AI model: ${model}`
            }
            className={`inline-flex max-w-[205px] items-center gap-1.5 truncate rounded-full border px-2.5 py-1 text-xs font-medium ${
              mode === "fallback"
                ? "border-[#FBBF24]/35 bg-[#FBBF24]/15 text-[#FFFBEB]"
                : "border-[#22C7A5]/35 bg-[#22C7A5]/15 text-[#ECFDF8]"
            }`}
          >
            <span className="truncate">
              {mode === "fallback"
                ? "Offline Mode"
                : `Live AI · ${model}`}
            </span>
          </span>

          {contradictions.count > 0 && (
            <span
              title={`${contradictions.count} internal ${
                contradictions.count === 1 ? "contradiction" : "contradictions"
              } flagged`}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#FB7185]/40 bg-[#FB7185]/15 px-2.5 py-1 text-xs font-semibold text-[#FFF1F2]"
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-[#FB7185]" />
              {contradictions.count}{" "}
              {contradictions.count === 1 ? "conflict" : "conflicts"}
            </span>
          )}
        </div>

        {/* Hairline Separator */}
        <div
          aria-hidden="true"
          className="hidden h-5 w-px shrink-0 bg-white/15 lg:block"
        />

        {/* Right Group: Crisp Telemetry + High-Contrast Audit Log CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/15 pt-2 text-xs lg:flex-nowrap lg:justify-end lg:border-t-0 lg:pt-0 lg:gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:flex-nowrap">
            <span
              title={`Rust/WASM verification ran in ${executionMs.toFixed(2)} ms`}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-white/[0.14] bg-white/[0.08] px-2 py-0.5 font-mono-telemetry text-[11px] font-medium text-[#CBD5E1]"
            >
              <Cpu className="h-3 w-3 text-[#22C7A5]" />
              {executionMs.toFixed(2)} ms
            </span>

            <span
              title={`${summary.verified_quote_count} of ${summary.total_requirements} quotes verified`}
              className="inline-flex items-center gap-1 whitespace-nowrap text-[#FFFFFF]"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C7A5]" />
              <strong className="font-mono-telemetry font-semibold">
                {summary.verified_quote_count}/{summary.total_requirements}
              </strong>{" "}
              <span className="text-[#CBD5E1]">verified</span>
            </span>

            <span
              title={`${vagueScan.count} vague ${
                vagueScan.count === 1 ? "term" : "terms"
              } flagged`}
              className="inline-flex items-center gap-1 whitespace-nowrap text-[#FFFFFF]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" />
              <strong className="font-mono-telemetry font-semibold">
                {vagueScan.count}
              </strong>{" "}
              <span className="text-[#CBD5E1]">vague</span>
            </span>

            <span
              title={`${summary.downgraded_count} AI-assumed ${
                summary.downgraded_count === 1 ? "item" : "items"
              } downgraded`}
              className={`inline-flex items-center gap-1 whitespace-nowrap ${
                summary.downgraded_count > 0
                  ? "font-semibold text-[#FFF1F2]"
                  : "text-[#CBD5E1]"
              }`}
            >
              <ShieldAlert
                className={`h-3.5 w-3.5 shrink-0 ${
                  summary.downgraded_count > 0
                    ? "text-[#FB7185]"
                    : "text-[#CBD5E1]"
                }`}
              />
              <strong className="font-mono-telemetry font-semibold text-[#FFFFFF]">
                {summary.downgraded_count}
              </strong>{" "}
              downgraded
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAuditDrawer}
            className="verba-interactive inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#101B2D] hover:bg-[#F1F5F9] active:scale-[0.985]"
          >
            <ClipboardList className="h-3.5 w-3.5 text-[#2563EB]" />
            Audit Log
          </button>
        </div>
      </div>
    </section>
  );
}
