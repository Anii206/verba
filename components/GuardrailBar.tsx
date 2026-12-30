"use client";

import { useEffect, useRef, useState } from "react";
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

function useAnimatedScore(target: number, durationMs = 400): number {
  const clampedTarget = Math.max(0, Math.min(100, Math.round(target)));
  const [displayValue, setDisplayValue] = useState(clampedTarget);
  const currentRef = useRef(clampedTarget);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      currentRef.current = clampedTarget;
      setDisplayValue(clampedTarget);
      hasMountedRef.current = true;
      return;
    }

    const from = hasMountedRef.current ? currentRef.current : 0;
    hasMountedRef.current = true;

    if (from === clampedTarget) {
      setDisplayValue(clampedTarget);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (clampedTarget - from) * eased);
      currentRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [clampedTarget, durationMs]);

  return displayValue;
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
  const animatedScore = useAnimatedScore(clampedScore, 400);
  const circumference = 2 * Math.PI * 6;
  const strokeOffset = circumference * (1 - clampedScore / 100);

  return (
    <section
      aria-label="Rust/WASM Guardrail Readout"
      className="verba-obsidian-surface verba-glass-obsidian verba-enter rounded-[24px] px-5 py-3.5 text-[#FFFFFF] lg:sticky lg:top-[72px] lg:z-20 sm:px-6"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left Group: Obsidian Integrity & Readiness Summary */}
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.13] bg-white/[0.08] px-3 py-1 text-xs font-semibold text-[#FFFFFF]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#F5A623]" />
            Brief Readiness
          </span>

          <span
            title={`${readiness.tbc_fields} fields missing · ${readiness.blocking_unknowns} blocking questions`}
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
            {animatedScore}% Ready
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
              title={`${contradictions.count} ${
                contradictions.count === 1 ? "conflict" : "conflicts"
              } found in message`}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#FB7185]/40 bg-[#FB7185]/15 px-2.5 py-1 text-xs font-semibold text-[#FFF1F2]"
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-[#FB7185]" />
              {contradictions.count}{" "}
              {contradictions.count === 1 ? "Conflict" : "Conflicts"}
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
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-white/[0.07] px-2.5 py-0.5 font-mono-telemetry text-[11px] font-medium text-[#9CA3AF] dark:text-[#A1A1AA]">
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
              <span className="text-[#9CA3AF]">Confirmed</span>
            </span>

            <span
              title={`${vagueScan.count} unclear ${
                vagueScan.count === 1 ? "phrase" : "phrases"
              } flagged`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#FFFFFF]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F5A623]" />
              <strong className="font-mono-telemetry font-semibold">
                {vagueScan.count}
              </strong>{" "}
              <span className="text-[#9CA3AF]">Missing</span>
            </span>

            <span
              title={`${summary.downgraded_count} unverified ${
                summary.downgraded_count === 1 ? "claim" : "claims"
              } held back`}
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
              Blocked
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAuditDrawer}
            aria-label="Open Proof and Integrity Checks"
            className="verba-interactive inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FFFFFF] px-3.5 py-1 text-xs font-semibold text-[#11131D] hover:bg-[#F2F3F6] active:scale-[0.985] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
          >
            <ClipboardList className="h-3.5 w-3.5 text-[#11131D] dark:text-[#09090B]" />
            Proof &amp; Checks
          </button>
        </div>
      </div>
    </section>
  );
}
