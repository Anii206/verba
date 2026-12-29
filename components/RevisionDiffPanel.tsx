"use client";

import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Link2,
  PlusCircle,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { RevisionSnapshot } from "@/lib/schemas";

interface RevisionDiffPanelProps {
  revisions: RevisionSnapshot[];
  activeIndex: number;
  onSelectRevision: (index: number) => void;
  onHighlightQuote: (span: [number, number], label: string) => void;
}

export function RevisionDiffPanel({
  revisions,
  activeIndex,
  onSelectRevision,
  onHighlightQuote,
}: RevisionDiffPanelProps) {
  const [expanded, setExpanded] = useState(false);

  if (revisions.length < 2) {
    return null;
  }

  const latestIndex = revisions.length - 1;
  const activeRev = revisions[activeIndex] ?? revisions[latestIndex];
  const latestDiff = activeRev.diffFromPrev ?? revisions[latestIndex].diffFromPrev;
  const isViewingOlder = activeIndex < latestIndex;

  return (
    <section
      aria-label="Revision Convergence Summary"
      className="verba-sheet verba-fade-in rounded-xl px-4 py-3 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold text-[#101B2D]">
            <GitBranch className="h-3.5 w-3.5 text-[#2563EB]" />
            Revision History
          </span>

          <div
            role="group"
            aria-label="Switch revision snapshot"
            className="flex flex-wrap items-center gap-1"
          >
            {revisions.map((rev, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={rev.id}
                  type="button"
                  onClick={() => onSelectRevision(idx)}
                  className={`verba-interactive cursor-pointer rounded-full border px-2.5 py-0.5 font-mono-telemetry text-xs font-semibold ${
                    active
                      ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                      : "border-[#E2E8F0] bg-[#F8FAFC] text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F1F5F9]"
                  }`}
                >
                  Rev {rev.roundNumber}
                </button>
              );
            })}
          </div>

          {isViewingOlder && (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-medium text-[#B45309]">
              Read-only snapshot
              <button
                type="button"
                onClick={() => onSelectRevision(latestIndex)}
                className="cursor-pointer font-semibold underline underline-offset-2 hover:text-[#101B2D]"
              >
                Back to latest
              </button>
            </span>
          )}
        </div>

        {latestDiff && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1 font-mono-telemetry font-semibold text-[#0B6E5B]">
              Readiness {latestDiff.readiness_before}%
              <ArrowRight className="h-3 w-3" />
              {latestDiff.readiness_after}% (
              {latestDiff.readiness_delta >= 0 ? "+" : ""}
              {latestDiff.readiness_delta} pts)
            </span>

            <span className="rounded-full border border-[#99E9D5] bg-[#ECFDF8] px-2.5 py-0.5 font-medium text-[#0B6E5B]">
              {latestDiff.newly_confirmed.length} newly confirmed
            </span>

            {latestDiff.resolved_conflicts.length > 0 && (
              <span className="rounded-full border border-[#99E9D5] bg-[#ECFDF8] px-2.5 py-0.5 font-medium text-[#0B6E5B]">
                {latestDiff.resolved_conflicts.length}{" "}
                {latestDiff.resolved_conflicts.length === 1
                  ? "conflict"
                  : "conflicts"}{" "}
                resolved
              </span>
            )}

            {latestDiff.scope_additions.length > 0 && (
              <span className="rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-0.5 font-medium text-[#B45309]">
                +{latestDiff.scope_additions.length} scope{" "}
                {latestDiff.scope_additions.length === 1
                  ? "addition"
                  : "additions"}
              </span>
            )}

            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1 text-xs font-semibold text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F5F7FB]"
            >
              {expanded ? (
                <>
                  Hide Diff <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  View Diff <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {expanded && latestDiff && (
        <div className="verba-fade-in mt-3 space-y-3 border-t border-[#E2E8F0] pt-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Newly Confirmed / Upgraded */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#0B6E5B]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#22C7A5]" />
                Upgraded &amp; Confirmed ({latestDiff.upgraded_items.length})
              </div>
              {latestDiff.upgraded_items.length === 0 ? (
                <p className="text-[#475569]">No status changes in this round.</p>
              ) : (
                <ul className="space-y-1.5">
                  {latestDiff.upgraded_items.map((item, idx) => (
                    <li
                      key={`${item.title}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#101B2D]">
                          {item.title}
                        </span>
                        <div className="mt-0.5 text-[11px] text-[#64748B]">
                          {item.from_status} →{" "}
                          <strong
                            className={
                              item.kind === "regressed"
                                ? "text-[#BE123C]"
                                : "text-[#0B6E5B]"
                            }
                          >
                            {item.to_status}
                          </strong>
                        </div>
                      </div>
                      {item.span && (
                        <button
                          type="button"
                          onClick={() =>
                            onHighlightQuote(item.span!, item.title)
                          }
                          className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#101B2D] hover:border-[#2563EB] hover:text-[#2563EB]"
                        >
                          <Link2 className="h-3 w-3" />
                          Locate
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Scope Additions & Resolved Conflicts */}
            <div className="space-y-3">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#B45309]">
                  <PlusCircle className="h-3.5 w-3.5" />
                  Scope Additions ({latestDiff.scope_additions.length})
                </div>
                {latestDiff.scope_additions.length === 0 ? (
                  <p className="text-[#475569]">
                    No new scope additions introduced.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {latestDiff.scope_additions.map((add, idx) => (
                      <li
                        key={`${add.title}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[#101B2D]">
                            {add.title}
                          </span>
                          <span className="ml-1.5 text-[10px] font-semibold uppercase text-[#B45309]">
                            ({add.status})
                          </span>
                        </div>
                        {add.span && (
                          <button
                            type="button"
                            onClick={() =>
                              onHighlightQuote(add.span!, add.title)
                            }
                            className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded border border-[#FCD34D] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#B45309] hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <Link2 className="h-3 w-3" />
                            Locate
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {(latestDiff.resolved_conflicts.length > 0 ||
                latestDiff.new_conflicts.length > 0) && (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#101B2D]">
                    <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                    Conflict Convergence
                  </div>
                  {latestDiff.resolved_conflicts.map((c, idx) => (
                    <p key={`res-${idx}`} className="text-[#0B6E5B]">
                      ✓ Resolved {c.category} conflict (&ldquo;{c.quote_a}&rdquo;
                      vs. &ldquo;{c.quote_b}&rdquo;)
                    </p>
                  ))}
                  {latestDiff.new_conflicts.map((c, idx) => (
                    <p
                      key={`new-${idx}`}
                      className="mt-1 flex items-center gap-1 text-[#BE123C]"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      New {c.category} conflict: &ldquo;{c.quote_a}&rdquo; vs.
                      &ldquo;{c.quote_b}&rdquo;
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
