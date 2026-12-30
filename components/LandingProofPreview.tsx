"use client";

import { Check, Sparkles } from "lucide-react";
import type { PreflightScanOutput } from "@/lib/schemas";
import type { SampleRequest } from "@/lib/samples";
import { SAMPLE_REQUESTS } from "@/lib/samples";

interface PreviewLedgerRow {
  tone: "confirmed" | "vague" | "blocked";
  label: string;
  detail: string;
}

interface SamplePreviewPreset {
  readiness: number;
  sourceLabel: string;
  excerpt: string;
  rows: [PreviewLedgerRow, PreviewLedgerRow, PreviewLedgerRow];
}

const SAMPLE_PREVIEW_PRESETS: Record<string, SamplePreviewPreset> = {
  "messy-whatsapp-inr": {
    readiness: 84,
    sourceLabel: "WhatsApp · ₹45k · Conflict",
    excerpt:
      "“Live next Friday, budget around ₹45k, modern clean look, Razorpay checkout...”",
    rows: [
      {
        tone: "confirmed",
        label: "₹45,000 budget",
        detail: "verbatim span [24:28]",
      },
      {
        tone: "vague",
        label: "“modern clean”",
        detail: "flagged vague term",
      },
      {
        tone: "blocked",
        label: "$18,000",
        detail: "ungrounded claim blocked",
      },
    ],
  },
  whatsapp: {
    readiness: 62,
    sourceLabel: "WhatsApp · Dental clinic",
    excerpt:
      "“Need a modern, clean website for our dental clinic ASAP like Airbnb’s booking feel...”",
    rows: [
      {
        tone: "confirmed",
        label: "Airbnb booking flow",
        detail: "verbatim span [87:107]",
      },
      {
        tone: "vague",
        label: "“modern, clean, ASAP”",
        detail: "10 vague terms flagged",
      },
      {
        tone: "blocked",
        label: "Fixed 2-week launch",
        detail: "ungrounded claim blocked",
      },
    ],
  },
  "startup-email": {
    readiness: 76,
    sourceLabel: "Startup Email · B2B SaaS",
    excerpt:
      "“Stripe checkout for monthly subscriptions, client portal with login, clean & fast...”",
    rows: [
      {
        tone: "confirmed",
        label: "Stripe recurring billing",
        detail: "verbatim span [103:138]",
      },
      {
        tone: "vague",
        label: "“quickly, clean and fast”",
        detail: "5 vague terms flagged",
      },
      {
        tone: "blocked",
        label: "SOC 2 audit included",
        detail: "ungrounded claim blocked",
      },
    ],
  },
  "freelance-brief": {
    readiness: 79,
    sourceLabel: "Agency Brief · Roastery",
    excerpt:
      "“Wholesale inquiry form, catalog with roast filters, Shopify checkout before Oct 15...”",
    rows: [
      {
        tone: "confirmed",
        label: "Shopify checkout",
        detail: "verbatim span [166:193]",
      },
      {
        tone: "vague",
        label: "“affordable, nice, modern”",
        detail: "6 vague terms flagged",
      },
      {
        tone: "blocked",
        label: "Full blog CMS migration",
        detail: "ungrounded claim blocked",
      },
    ],
  },
};

function readinessRingColor(score: number): string {
  if (score >= 80) return "#22C55E";
  if (score >= 50) return "#F5A623";
  return "#FB7185";
}

interface LandingProofPreviewProps {
  hoveredSample: SampleRequest | null;
  inputText: string;
  preflightScan: PreflightScanOutput | null;
}

export function LandingProofPreview({
  hoveredSample,
  inputText,
  preflightScan,
}: LandingProofPreviewProps) {
  const isLiveTyping =
    hoveredSample === null &&
    inputText.trim().length >= 15 &&
    preflightScan !== null;

  const targetSample = hoveredSample ?? SAMPLE_REQUESTS[3];
  const preset =
    SAMPLE_PREVIEW_PRESETS[targetSample.id] ??
    SAMPLE_PREVIEW_PRESETS["messy-whatsapp-inr"];

  const trimmedInput = inputText.trim();
  const liveExcerpt =
    trimmedInput.length > 108
      ? `“${trimmedInput.slice(0, 108).trim()}…”`
      : `“${trimmedInput}”`;

  const liveReadinessScore = preflightScan
    ? Math.max(
        38,
        Math.min(
          92,
          86 -
            preflightScan.vague_count * 4 -
            preflightScan.contradiction_count * 12
        )
      )
    : preset.readiness;

  const activeScore = isLiveTyping ? liveReadinessScore : preset.readiness;
  const activeSourceLabel = isLiveTyping
    ? "Live Local Rust Pre-Scan"
    : preset.sourceLabel;
  const activeExcerpt = isLiveTyping ? liveExcerpt : preset.excerpt;

  const activeRows: [PreviewLedgerRow, PreviewLedgerRow, PreviewLedgerRow] =
    isLiveTyping && preflightScan
      ? [
          {
            tone: "confirmed",
            label: `${trimmedInput.length.toLocaleString()} chars scanned`,
            detail: "local Rust/WASM",
          },
          {
            tone: preflightScan.vague_count > 0 ? "vague" : "confirmed",
            label: `${preflightScan.vague_count} vague ${
              preflightScan.vague_count === 1 ? "phrase" : "phrases"
            }`,
            detail:
              preflightScan.vague_count > 0
                ? "clarifications queued"
                : "zero ambiguity",
          },
          {
            tone: preflightScan.contradiction_count > 0 ? "blocked" : "confirmed",
            label:
              preflightScan.contradiction_count > 0
                ? `${preflightScan.contradiction_count} ${preflightScan.conflict_categories.join(
                    " & "
                  )} conflict`
                : "Ungrounded claims",
            detail:
              preflightScan.contradiction_count > 0
                ? "flagged before API call"
                : "auto-downgraded",
          },
        ]
      : preset.rows;

  const circumference = 2 * Math.PI * 12;
  const strokeOffset =
    circumference * (1 - Math.max(0, Math.min(100, activeScore)) / 100);
  const previewKey = isLiveTyping ? "live-typing" : targetSample.id;

  return (
    <aside
      aria-label="Live Engine Preview"
      className="verba-enter verba-delay-2 relative"
    >
      {/* Primary Smoked Obsidian Card */}
      <div className="verba-obsidian-silk verba-glass-obsidian verba-obsidian-surface rounded-[28px] p-7 pb-10 text-[#FFFFFF]">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.08] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#FFFFFF]">
            <Sparkles className="h-3 w-3 text-[#F5A623]" />
            <span>LIVE ENGINE PREVIEW</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.08] px-3 py-1 font-mono-telemetry text-xs font-semibold text-[#FFFFFF]">
            <svg
              aria-hidden="true"
              viewBox="0 0 32 32"
              className="h-4 w-4 -rotate-90"
            >
              <circle
                cx="16"
                cy="16"
                r="12"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.18"
                strokeWidth="3.2"
              />
              <circle
                cx="16"
                cy="16"
                r="12"
                fill="none"
                stroke={readinessRingColor(activeScore)}
                strokeWidth="3.2"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                strokeLinecap="round"
                className="verba-ring-progress"
              />
            </svg>
            <span>{activeScore}%</span>
          </div>
        </div>

        <div key={previewKey} className="verba-preview-swap">
          <p className="mt-4 text-xs font-medium tracking-wide text-[#9CA3AF] dark:text-[#A1A1AA]">
            {activeSourceLabel}
          </p>

          {/* Client Excerpt Glass Well */}
          <div className="mt-2.5 rounded-[18px] border border-white/[0.1] bg-white/[0.05] p-4">
            <p className="text-[14.5px] leading-relaxed text-[#E5E7EB]">
              {activeExcerpt}
            </p>
          </div>

          {/* Clean 3-Row Proof Ledger */}
          <ul className="mt-5 space-y-3.5 text-xs">
            {activeRows.map((row, idx) => {
              const dotClass =
                row.tone === "confirmed"
                  ? "bg-[#22C55E]"
                  : row.tone === "vague"
                  ? "bg-[#F5A623]"
                  : "bg-[#FB7185]";

              return (
                <li
                  key={`${row.label}-${idx}`}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`}
                    />
                    <span
                      className={`truncate font-medium ${
                        row.tone === "blocked" && !isLiveTyping
                          ? "line-through text-[#FDA4AF]"
                          : "text-[#FFFFFF]"
                      }`}
                    >
                      {row.label}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono-telemetry text-[11px] text-[#9CA3AF] dark:text-[#A1A1AA]">
                    {row.detail}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Overlapping Floating Frosted Glass Seal Card */}
      <div className="verba-glass-light verba-enter verba-delay-3 relative z-10 mx-5 -mt-5 flex items-center justify-between gap-4 rounded-[24px] p-5 transition-transform duration-200 hover:-translate-y-[2px]">
        <div className="min-w-0">
          <div className="text-[15px] font-semibold tracking-[-0.01em] text-[#11131D] dark:text-[#F8F8FA]">
            Quote-Verified Brief
          </div>
          <div className="mt-0.5 truncate font-mono-telemetry text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
            SHA-256 · VRB-9F2A... · Zero server storage
          </div>
        </div>

        <div
          aria-hidden="true"
          className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]"
        >
          <Check className="h-4 w-4" />
          <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-[#F5A623] ring-2 ring-white dark:ring-[#141418]" />
        </div>
      </div>
    </aside>
  );
}
