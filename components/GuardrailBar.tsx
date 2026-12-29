"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { WasmVerificationResult } from "@/lib/schemas";

interface GuardrailBarProps {
  mode: "ai" | "fallback";
  model: string;
  fallbackReason?: string;
  wasmResult: WasmVerificationResult;
}

export function GuardrailBar({
  mode,
  model,
  fallbackReason,
  wasmResult,
}: GuardrailBarProps) {
  const { verification, vagueScan, executionMs } = wasmResult;
  const { summary } = verification;

  return (
    <section
      aria-label="Rust/WASM Guardrail Readout"
      className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] px-4 py-3 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5B1A24] px-3 py-1 text-xs font-semibold text-[#FFFDF9]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Rust/WASM Guardrail
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#DFD3C0] bg-[#EFE7DA] px-2.5 py-1 font-mono-telemetry text-xs font-medium text-[#3E1018]">
            <Cpu className="h-3 w-3 text-[#5B1A24]" />
            {executionMs.toFixed(2)} ms
          </span>
          <span
            title={fallbackReason}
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

        <div className="flex flex-wrap items-center gap-4 text-xs sm:text-[13px]">
          <div className="flex items-center gap-1.5 text-[#184B2E]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">
                {summary.verified_quote_count}/{summary.total_requirements}
              </strong>{" "}
              quotes verified
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[#8A4B08]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">{vagueScan.count}</strong> vague{" "}
              {vagueScan.count === 1 ? "term" : "terms"} flagged
            </span>
          </div>

          <div
            className={`flex items-center gap-1.5 ${
              summary.downgraded_count > 0
                ? "text-[#7E1D2A] font-semibold"
                : "text-[#62564E]"
            }`}
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              <strong>{summary.downgraded_count}</strong> AI-assumed{" "}
              {summary.downgraded_count === 1 ? "item" : "items"} downgraded
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
