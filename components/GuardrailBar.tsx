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
  if (score >= 80) return "#7ED9A4";
  if (score >= 50) return "#F2C478";
  return "#F4A6B0";
}

function readinessChipStyle(score: number): string {
  if (score >= 80) {
    return "border-[#7ED9A4]/35 bg-[#1B432E]/65 text-[#E7F6EC]";
  }
  if (score >= 50) {
    return "border-[#F2C478]/40 bg-[#4E2F0A]/65 text-[#FDF1DC]";
  }
  return "border-[#F4A6B0]/45 bg-[#5E1622]/75 text-[#FFE5E8]";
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
      className="verba-fade-in rounded-xl border border-[#4A121C] bg-[#2B0C12] px-4 py-3 text-[#FBF8F3] shadow-[0_1px_2px_rgba(43,12,18,0.18),0_12px_28px_-12px_rgba(43,12,18,0.3)] sm:px-5"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left Group: Dark-Oxblood Integrity & Readiness Summary */}
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E8D7BE]/25 bg-[#4A121C] px-2.5 py-1 text-xs font-semibold text-[#FBF8F3]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#E8D7BE]" />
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
                stroke="#FBF8F3"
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
                ? "border-[#F2C478]/40 bg-[#4E2F0A]/70 text-[#FDF1DC]"
                : "border-[#7ED9A4]/35 bg-[#1B432E]/70 text-[#E7F6EC]"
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
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#F4A6B0]/45 bg-[#5E1622] px-2.5 py-1 text-xs font-semibold text-[#FFE5E8]"
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-[#F4A6B0]" />
              {contradictions.count}{" "}
              {contradictions.count === 1 ? "conflict" : "conflicts"}
            </span>
          )}
        </div>

        {/* Hairline Separator */}
        <div
          aria-hidden="true"
          className="hidden h-5 w-px shrink-0 bg-[#E8D7BE]/20 lg:block"
        />

        {/* Right Group: Luminous Telemetry + High-Contrast Audit Log CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E8D7BE]/15 pt-2 text-xs lg:flex-nowrap lg:justify-end lg:border-t-0 lg:pt-0 lg:gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:flex-nowrap">
            <span
              title={`Rust/WASM verification ran in ${executionMs.toFixed(2)} ms`}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#E8D7BE]/20 bg-[#3A1119] px-2 py-0.5 font-mono-telemetry text-[11px] font-medium text-[#E8D7BE]"
            >
              <Cpu className="h-3 w-3 text-[#F2C478]" />
              {executionMs.toFixed(2)} ms
            </span>

            <span
              title={`${summary.verified_quote_count} of ${summary.total_requirements} quotes verified`}
              className="inline-flex items-center gap-1 whitespace-nowrap text-[#FBF8F3]"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#7ED9A4]" />
              <strong className="font-mono-telemetry font-semibold">
                {summary.verified_quote_count}/{summary.total_requirements}
              </strong>{" "}
              <span className="text-[#E8D7BE]">verified</span>
            </span>

            <span
              title={`${vagueScan.count} vague ${
                vagueScan.count === 1 ? "term" : "terms"
              } flagged`}
              className="inline-flex items-center gap-1 whitespace-nowrap text-[#FBF8F3]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F2C478]" />
              <strong className="font-mono-telemetry font-semibold">
                {vagueScan.count}
              </strong>{" "}
              <span className="text-[#E8D7BE]">vague</span>
            </span>

            <span
              title={`${summary.downgraded_count} AI-assumed ${
                summary.downgraded_count === 1 ? "item" : "items"
              } downgraded`}
              className={`inline-flex items-center gap-1 whitespace-nowrap ${
                summary.downgraded_count > 0
                  ? "font-semibold text-[#FFE5E8]"
                  : "text-[#D8C7B8]"
              }`}
            >
              <ShieldAlert
                className={`h-3.5 w-3.5 shrink-0 ${
                  summary.downgraded_count > 0
                    ? "text-[#F4A6B0]"
                    : "text-[#D8C7B8]"
                }`}
              />
              <strong className="font-mono-telemetry font-semibold text-[#FBF8F3]">
                {summary.downgraded_count}
              </strong>{" "}
              downgraded
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAuditDrawer}
            className="verba-interactive inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E8D7BE] bg-[#FBF8F3] px-3 py-1 text-xs font-semibold text-[#2B0C12] shadow-xs hover:bg-[#EFE7DA] active:scale-[0.985]"
          >
            <ClipboardList className="h-3.5 w-3.5 text-[#5B1A24]" />
            Audit Log
          </button>
        </div>
      </div>
    </section>
  );
}
