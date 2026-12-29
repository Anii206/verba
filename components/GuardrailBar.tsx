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
  if (score >= 75) return "#1F5E3B";
  if (score >= 45) return "#B87314";
  return "#7E1D2A";
}

function readinessChipStyle(score: number): string {
  if (score >= 75) {
    return "border-[#1F5E3B]/30 bg-[#E7F2EB] text-[#184B2E]";
  }
  if (score >= 45) {
    return "border-[#D8B480] bg-[#FDF1DC] text-[#8A4B08]";
  }
  return "border-[#B95B66]/45 bg-[#F9E6E8] text-[#7E1D2A]";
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
      className="verba-sheet verba-fade-in rounded-xl px-4 py-3 sm:px-5"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Left Group: Guardrail Identity, Timing, Readiness Meter & Model */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5B1A24] px-3 py-1 text-xs font-semibold text-[#FFFDF9]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Rust/WASM Guardrail
          </span>

          <span className="inline-flex items-center gap-1 rounded-full border border-[#DDD0BC] bg-[#EFE7DA] px-2.5 py-1 font-mono-telemetry text-xs font-medium text-[#3E1018]">
            <Cpu className="h-3 w-3 text-[#5B1A24]" />
            {executionMs.toFixed(2)} ms
          </span>

          <span
            title={`${readiness.tbc_fields} TBC brief fields · ${readiness.blocking_unknowns} blocking unknowns`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono-telemetry text-xs font-semibold ${readinessChipStyle(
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
                stroke="currentColor"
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
              />
            </svg>
            Readiness {readiness.score}%
          </span>

          {contradictions.count > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#B95B66]/45 bg-[#F9E6E8] px-2.5 py-1 text-xs font-semibold text-[#7E1D2A]">
              <GitCompareArrows className="h-3.5 w-3.5" />
              {contradictions.count}{" "}
              {contradictions.count === 1 ? "conflict" : "conflicts"} flagged
            </span>
          )}

          <span
            title={
              mode === "fallback"
                ? describeFallbackReason(fallbackReason)
                : `Live AI model: ${model}`
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              mode === "fallback"
                ? "border-[#D8B480] bg-[#FDF1DC] text-[#7A4106]"
                : "border-[#1F5E3B]/30 bg-[#E7F2EB] text-[#184B2E]"
            }`}
          >
            {mode === "fallback"
              ? "Offline Deterministic Mode"
              : `Live AI · ${model}`}
          </span>
        </div>

        {/* Right Group: Compact Telemetry Stats + Audit Log Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7DEC9] pt-2.5 text-xs lg:justify-end lg:border-t-0 lg:pt-0 sm:gap-4 sm:text-[13px]">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-1.5 text-[#184B2E]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                <strong className="font-mono-telemetry font-semibold">
                  {summary.verified_quote_count}/{summary.total_requirements}
                </strong>{" "}
                quotes verified
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[#8A4B08]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                <strong className="font-mono-telemetry font-semibold">
                  {vagueScan.count}
                </strong>{" "}
                vague {vagueScan.count === 1 ? "term" : "terms"} flagged
              </span>
            </div>

            <div
              className={`flex items-center gap-1.5 ${
                summary.downgraded_count > 0
                  ? "font-semibold text-[#7E1D2A]"
                  : "text-[#62564E]"
              }`}
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                <strong className="font-mono-telemetry">
                  {summary.downgraded_count}
                </strong>{" "}
                AI-assumed{" "}
                {summary.downgraded_count === 1 ? "item" : "items"} downgraded
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAuditDrawer}
            className="verba-interactive inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#DDD0BC] bg-[#EFE7DA] px-3 py-1.5 text-xs font-semibold text-[#3E1018] hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
          >
            <ClipboardList className="h-3.5 w-3.5 text-[#5B1A24]" />
            Audit Log
          </button>
        </div>
      </div>
    </section>
  );
}
