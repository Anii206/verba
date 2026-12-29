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
  if (score >= 80) return "#22C55E";
  if (score >= 50) return "#F5A623";
  return "#FB7185";
}

function readinessChipStyle(score: number): string {
  if (score >= 80) {
    return "border-[#22C55E]/35 bg-[#22C55E]/15 text-[#ECFDF5]";
  }
  if (score >= 50) {
    return "border-[#F5A623]/40 bg-[#F5A623]/15 text-[#FEF9EC]";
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
      className="verba-obsidian-surface verba-fade-in rounded-[24px] border border-white/[0.08] bg-[#11131D] px-5 py-3.5 text-[#FFFFFF] shadow-[0_8px_28px_-10px_rgba(17,19,29,0.32)] sm:px-6"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left Group: Obsidian Integrity & Readiness Summary */}
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-white/[0.08] px-3 py-1 text-xs font-semibold text-[#FFFFFF]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#F5A623]" />
            Rust/WASM Guardrail
          </span>

          <span
            title={`${readiness.tbc_fields} TBC brief fields · ${readiness.blocking_unknowns} blocking unknowns`}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 font-mono-telemetry text-xs font-semibold ${readinessChipStyle(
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
                strokeOpacity="0.18"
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
            className="inline-flex max-w-[205px] items-center gap-1.5 truncate rounded-full border border-white/[0.12] bg-white/[0.07] px-3 py-1 text-xs font-medium text-[#D1D5DB]"
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                mode === "fallback" ? "bg-[#F5A623]" : "bg-[#22C55E]"
              }`}
            />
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

        {/* Right Group: Minimal Telemetry + White Pill Audit Log Button */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/15 pt-2 text-xs lg:flex-nowrap lg:justify-end lg:border-t-0 lg:pt-0 lg:gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:flex-nowrap">
            <span
              title={`Rust/WASM verification ran in ${executionMs.toFixed(2)} ms`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-white/[0.07] px-2.5 py-0.5 font-mono-telemetry text-[11px] font-medium text-[#9CA3AF]"
            >
              <Cpu className="h-3 w-3 text-[#F5A623]" />
              {executionMs.toFixed(2)} ms
            </span>

            <span
              title={`${summary.verified_quote_count} of ${summary.total_requirements} quotes verified`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#FFFFFF]"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
              <strong className="font-mono-telemetry font-semibold">
                {summary.verified_quote_count}/{summary.total_requirements}
              </strong>{" "}
              <span className="text-[#9CA3AF]">verified</span>
            </span>

            <span
              title={`${vagueScan.count} vague ${
                vagueScan.count === 1 ? "term" : "terms"
              } flagged`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#FFFFFF]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F5A623]" />
              <strong className="font-mono-telemetry font-semibold">
                {vagueScan.count}
              </strong>{" "}
              <span className="text-[#9CA3AF]">vague</span>
            </span>

            <span
              title={`${summary.downgraded_count} AI-assumed ${
                summary.downgraded_count === 1 ? "item" : "items"
              } downgraded`}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                summary.downgraded_count > 0
                  ? "font-semibold text-[#FFF1F2]"
                  : "text-[#9CA3AF]"
              }`}
            >
              <ShieldAlert
                className={`h-3.5 w-3.5 shrink-0 ${
                  summary.downgraded_count > 0
                    ? "text-[#FB7185]"
                    : "text-[#9CA3AF]"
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
            className="verba-interactive inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FFFFFF] px-3.5 py-1 text-xs font-semibold text-[#11131D] hover:bg-[#F2F3F6] active:scale-[0.985]"
          >
            <ClipboardList className="h-3.5 w-3.5 text-[#11131D]" />
            Audit Log
          </button>
        </div>
      </div>
    </section>
  );
}
