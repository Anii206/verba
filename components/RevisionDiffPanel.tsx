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
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFE7DA] px-2.5 py-1 text-xs font-semibold text-[#3E1018]">
            <GitBranch className="h-3.5 w-3.5 text-[#5B1A24]" />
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
                      ? "border-[#5B1A24] bg-[#5B1A24] text-[#FFFDF9]"
                      : "border-[#DDD0BC] bg-[#F6F1E9] text-[#3E1018] hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
                  }`}
                >
                  Rev {rev.roundNumber}
                </button>
              );
            })}
          </div>

          {isViewingOlder && (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#D8B480] bg-[#FDF1DC] px-2.5 py-0.5 text-[11px] font-medium text-[#7A4106]">
              Read-only snapshot
              <button
                type="button"
                onClick={() => onSelectRevision(latestIndex)}
                className="cursor-pointer font-semibold underline underline-offset-2 hover:text-[#3E1018]"
              >
                Back to latest
              </button>
            </span>
          )}
        </div>

        {latestDiff && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1 font-mono-telemetry font-semibold text-[#184B2E]">
              Readiness {latestDiff.readiness_before}%
              <ArrowRight className="h-3 w-3" />
              {latestDiff.readiness_after}% (
              {latestDiff.readiness_delta >= 0 ? "+" : ""}
              {latestDiff.readiness_delta} pts)
            </span>

            <span className="rounded-full bg-[#E7F2EB] px-2 py-0.5 font-medium text-[#184B2E]">
              {latestDiff.newly_confirmed.length} newly confirmed
            </span>

            {latestDiff.resolved_conflicts.length > 0 && (
              <span className="rounded-full bg-[#E7F2EB] px-2 py-0.5 font-medium text-[#184B2E]">
                {latestDiff.resolved_conflicts.length}{" "}
                {latestDiff.resolved_conflicts.length === 1
                  ? "conflict"
                  : "conflicts"}{" "}
                resolved
              </span>
            )}

            {latestDiff.scope_additions.length > 0 && (
              <span className="rounded-full bg-[#FDF1DC] px-2 py-0.5 font-medium text-[#8A4B08]">
                +{latestDiff.scope_additions.length} scope{" "}
                {latestDiff.scope_additions.length === 1
                  ? "addition"
                  : "additions"}
              </span>
            )}

            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#DDD0BC] bg-[#EFE7DA] px-2.5 py-1 text-xs font-semibold text-[#3E1018] hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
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
        <div className="verba-fade-in mt-3 space-y-3 border-t border-[#E7DEC9] pt-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Newly Confirmed / Upgraded */}
            <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/55 p-3">
              <div className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#184B2E]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Upgraded &amp; Confirmed ({latestDiff.upgraded_items.length})
              </div>
              {latestDiff.upgraded_items.length === 0 ? (
                <p className="text-[#62564E]">No status changes in this round.</p>
              ) : (
                <ul className="space-y-1.5">
                  {latestDiff.upgraded_items.map((item, idx) => (
                    <li
                      key={`${item.title}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E7DEC9] bg-[#FFFDF9] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#1F1B18]">
                          {item.title}
                        </span>
                        <div className="mt-0.5 text-[11px] text-[#62564E]">
                          {item.from_status} →{" "}
                          <strong
                            className={
                              item.kind === "regressed"
                                ? "text-[#7E1D2A]"
                                : "text-[#184B2E]"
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
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#DFD3C0] bg-[#EFE7DA] px-2 py-0.5 text-[11px] font-medium text-[#3E1018] hover:border-[#5B1A24]"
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
              <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/55 p-3">
                <div className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#8A4B08]">
                  <PlusCircle className="h-3.5 w-3.5" />
                  Scope Additions ({latestDiff.scope_additions.length})
                </div>
                {latestDiff.scope_additions.length === 0 ? (
                  <p className="text-[#62564E]">
                    No new scope additions introduced.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {latestDiff.scope_additions.map((add, idx) => (
                      <li
                        key={`${add.title}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E6C596] bg-[#FDF8EE] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[#1F1B18]">
                            {add.title}
                          </span>
                          <span className="ml-1.5 text-[10px] font-semibold uppercase text-[#8A4B08]">
                            ({add.status})
                          </span>
                        </div>
                        {add.span && (
                          <button
                            type="button"
                            onClick={() =>
                              onHighlightQuote(add.span!, add.title)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D8B480] bg-[#FFFDF9] px-2 py-0.5 text-[11px] font-medium text-[#7A4106] hover:border-[#5B1A24]"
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
                <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/55 p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[#5B1A24]">
                    <Sparkles className="h-3.5 w-3.5" />
                    Conflict Convergence
                  </div>
                  {latestDiff.resolved_conflicts.map((c, idx) => (
                    <p key={`res-${idx}`} className="text-[#184B2E]">
                      ✓ Resolved {c.category} conflict (&ldquo;{c.quote_a}&rdquo;
                      vs. &ldquo;{c.quote_b}&rdquo;)
                    </p>
                  ))}
                  {latestDiff.new_conflicts.map((c, idx) => (
                    <p
                      key={`new-${idx}`}
                      className="mt-1 flex items-center gap-1 text-[#7E1D2A]"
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
