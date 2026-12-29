"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  FileText,
  GitCompareArrows,
  Plus,
  Quote,
  X,
} from "lucide-react";
import type {
  ContradictionMatch,
  RevisionSection,
  VagueTermMatch,
  VerifiedRequirement,
} from "@/lib/schemas";

export interface HighlightTarget {
  span: [number, number];
  kind: "confirmed" | "unclear" | "vague";
  label: string;
  reqIndex?: number;
  pulseKey?: number;
}

interface SourceHighlighterProps {
  originalText: string;
  sections?: RevisionSection[];
  requirements: VerifiedRequirement[];
  vagueTerms: VagueTermMatch[];
  contradictions: ContradictionMatch[];
  activeHighlight: HighlightTarget | null;
  hoveredSpan: [number, number] | null;
  onHoverSpan: (span: [number, number] | null) => void;
  onSelectQuoteSpan: (reqIndex: number, req: VerifiedRequirement) => void;
  onSelectContradictionSpan: (
    span: [number, number],
    label: string
  ) => void;
  onSelectVagueTerm: (term: VagueTermMatch) => void;
  onAddQuestionFromVagueTerm: (term: VagueTermMatch) => void;
  isVagueTermAdded: (term: VagueTermMatch) => boolean;
  onAddQuestionFromContradiction: (item: ContradictionMatch) => void;
  isContradictionAdded: (item: ContradictionMatch) => boolean;
}

interface TextSegment {
  text: string;
  start: number;
  end: number;
  quoteKind: "confirmed" | "unclear" | null;
  reqIndex: number | null;
  quoteLabel?: string;
  vagueTerm: VagueTermMatch | null;
  isSelected: boolean;
  isHovered: boolean;
}

interface PopoverState {
  term: VagueTermMatch;
  top: number;
  left: number;
  caretLeft: number;
  placement: "below" | "above";
}

function buildLayeredSegments(
  text: string,
  requirements: VerifiedRequirement[],
  vagueTerms: VagueTermMatch[],
  activeHighlight: HighlightTarget | null,
  hoveredSpan: [number, number] | null,
  sections?: RevisionSection[]
): TextSegment[] {
  if (!text) return [];

  const boundaries = new Set<number>([0, text.length]);

  if (sections && sections.length >= 2) {
    for (const sec of sections) {
      if (sec.start >= 0 && sec.start <= text.length) boundaries.add(sec.start);
      if (sec.end >= 0 && sec.end <= text.length) boundaries.add(sec.end);
    }
  }

  const quoteSpans: Array<{
    start: number;
    end: number;
    kind: "confirmed" | "unclear";
    reqIndex: number;
    label: string;
  }> = [];

  requirements.forEach((req, idx) => {
    if (req.span && (req.status === "Confirmed" || req.status === "Unclear")) {
      const [s, e] = req.span;
      if (s >= 0 && e <= text.length && s < e) {
        boundaries.add(s);
        boundaries.add(e);
        quoteSpans.push({
          start: s,
          end: e,
          kind: req.status === "Confirmed" ? "confirmed" : "unclear",
          reqIndex: idx,
          label: req.title,
        });
      }
    }
  });

  for (const term of vagueTerms) {
    const [s, e] = term.span;
    if (s >= 0 && e <= text.length && s < e) {
      boundaries.add(s);
      boundaries.add(e);
    }
  }

  if (activeHighlight) {
    const [s, e] = activeHighlight.span;
    if (s >= 0 && e <= text.length && s < e) {
      boundaries.add(s);
      boundaries.add(e);
    }
  }

  if (hoveredSpan) {
    const [s, e] = hoveredSpan;
    if (s >= 0 && e <= text.length && s < e) {
      boundaries.add(s);
      boundaries.add(e);
    }
  }

  const sorted = Array.from(boundaries).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (start >= end) continue;

    const isSelected =
      activeHighlight !== null &&
      start >= activeHighlight.span[0] &&
      end <= activeHighlight.span[1];

    const isHovered =
      hoveredSpan !== null &&
      start >= hoveredSpan[0] &&
      end <= hoveredSpan[1];

    const matchingVague =
      vagueTerms.find((v) => start >= v.span[0] && end <= v.span[1]) ?? null;
    const matchingQuote =
      quoteSpans.find((q) => start >= q.start && end <= q.end) ?? null;

    segments.push({
      text: text.slice(start, end),
      start,
      end,
      quoteKind: matchingQuote ? matchingQuote.kind : null,
      reqIndex: matchingQuote ? matchingQuote.reqIndex : null,
      quoteLabel: matchingQuote?.label,
      vagueTerm: matchingVague,
      isSelected,
      isHovered,
    });
  }

  return segments;
}

export function SourceHighlighter({
  originalText,
  sections,
  requirements,
  vagueTerms,
  contradictions,
  activeHighlight,
  hoveredSpan,
  onHoverSpan,
  onSelectQuoteSpan,
  onSelectContradictionSpan,
  onSelectVagueTerm,
  onAddQuestionFromVagueTerm,
  isVagueTermAdded,
  onAddQuestionFromContradiction,
  isContradictionAdded,
}: SourceHighlighterProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const activeMarkRef = useRef<HTMLElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const popoverTriggerRef = useRef<HTMLElement | null>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);

  const segments = useMemo(
    () =>
      buildLayeredSegments(
        originalText,
        requirements,
        vagueTerms,
        activeHighlight,
        hoveredSpan,
        sections
      ),
    [originalText, requirements, vagueTerms, activeHighlight, hoveredSpan, sections]
  );

  // Close popover when source text changes
  useEffect(() => {
    setPopover(null);
  }, [originalText]);

  // Scroll active highlight into view (respecting prefers-reduced-motion)
  useEffect(() => {
    if (activeHighlight && activeMarkRef.current) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      activeMarkRef.current.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "center",
      });
    }
  }, [activeHighlight]);

  // Escape & click-outside dismiss for vague-term popover
  useEffect(() => {
    if (!popover) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const focusInside =
          document.activeElement instanceof Node &&
          popoverRef.current?.contains(document.activeElement);
        setPopover(null);
        if (focusInside && popoverTriggerRef.current?.isConnected) {
          const trigger = popoverTriggerRef.current;
          window.requestAnimationFrame(() => trigger.focus());
        }
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest("[data-vague-trigger='true']")) return;
      setPopover(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [popover]);

  const openPopoverForTerm = (
    term: VagueTermMatch,
    anchorRect?: DOMRect
  ) => {
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const cardRect = cardEl.getBoundingClientRect();
    const popWidth = Math.min(316, Math.max(220, cardRect.width - 24));

    let top = 58;
    let left = 12;
    let caretLeft = 24;
    let placement: "below" | "above" = "below";

    if (anchorRect) {
      const relTop = anchorRect.bottom - cardRect.top + 10;
      const relAbove = anchorRect.top - cardRect.top - 172;
      const maxTop = Math.max(56, cardRect.height - 178);
      if (relTop <= maxTop) {
        top = relTop;
        placement = "below";
      } else {
        top = Math.max(52, relAbove);
        placement = "above";
      }

      const relLeft = anchorRect.left - cardRect.left;
      left = Math.max(12, Math.min(relLeft, cardRect.width - popWidth - 12));
      const anchorCenter = anchorRect.left + anchorRect.width / 2 - cardRect.left;
      caretLeft = Math.max(16, Math.min(anchorCenter - left - 6, popWidth - 26));
    }

    setPopover({ term, top, left, caretLeft, placement });
  };

  const firstActiveIdx = segments.findIndex((s) => s.isSelected);

  return (
    <section
      ref={cardRef}
      aria-label="Pinned Original Client Message"
      className="verba-sheet relative flex flex-col rounded-xl"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-[#E2E8F0] bg-[#F1F5F9] px-4 py-3">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#2563EB]" />
          <h2 className="font-editorial text-lg font-semibold tracking-[-0.015em] text-[#101B2D]">
            Original Message
          </h2>
        </div>
        {activeHighlight ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2563EB]/30 bg-[#EFF6FF] px-2.5 py-0.5 font-mono-telemetry text-xs font-medium text-[#1D4ED8]">
            <Quote className="h-3 w-3" />
            Focused [{activeHighlight.span[0]}:{activeHighlight.span[1]}]
          </span>
        ) : (
          <span className="text-xs text-[#64748B]">
            Click any highlight or vague phrase
          </span>
        )}
      </header>

      <div className="verba-scroll max-h-[420px] overflow-y-auto px-4 py-4 text-[15px] leading-[1.85] text-[#101B2D] whitespace-pre-wrap break-words [overflow-wrap:anywhere] lg:max-h-[calc(100vh-14.5rem)]">
        <div className="border-l-[3px] border-[#22C7A5]/60 pl-4">
        {segments.map((seg, idx) => {
          const sectionStart =
            sections && sections.length >= 2
              ? sections.find((s) => s.start === seg.start)
              : undefined;
          const isInterSectionGap =
            sections &&
            sections.length >= 2 &&
            seg.text.trim().length === 0 &&
            sections.some((s) => s.end === seg.start);

          const hasVague = Boolean(seg.vagueTerm);
          const hasQuote = seg.quoteKind !== null && seg.reqIndex !== null;

          let node: React.ReactNode;

          if (isInterSectionGap) {
            node = null;
          } else if (!seg.isSelected && !hasVague && !hasQuote && !seg.isHovered) {
            node = <span>{seg.text}</span>;
          } else {
            let className = "rounded-[2px] transition-colors ";
            if (seg.isSelected) {
              className +=
                "highlight-active bg-[#2563EB] py-[1px] text-[#FFFFFF] font-medium ";
              if (hasVague) {
                className +=
                  "underline decoration-[#FCD34D] decoration-wavy underline-offset-[5px] cursor-pointer ";
              }
            } else if (hasVague && hasQuote) {
              className +=
                "bg-[#FFFBEB] text-[#B45309] underline decoration-[#F59E0B] decoration-wavy underline-offset-[5px] cursor-pointer hover:bg-[#FEF3C7] ";
            } else if (hasVague) {
              className +=
                "bg-[#FFFBEB] text-[#B45309] underline decoration-[#F59E0B] decoration-wavy underline-offset-[5px] cursor-pointer hover:bg-[#FEF3C7] ";
            } else if (seg.quoteKind === "confirmed") {
              className +=
                "bg-[#E9FBF5] text-[#0B6E5B] underline decoration-[#22C7A5] decoration-1 underline-offset-[4px] cursor-pointer hover:bg-[#D1F7EA] ";
            } else if (seg.quoteKind === "unclear") {
              className +=
                "bg-[#FFFBEB] text-[#B45309] underline decoration-[#F59E0B] decoration-1 underline-offset-[4px] cursor-pointer hover:bg-[#FEF3C7] ";
            }

            if (!seg.isSelected && seg.isHovered) {
              className += "ring-1 ring-[#2563EB]/50 ";
            }

            const tooltip = hasVague
              ? `Click to inspect vague term: "${seg.vagueTerm!.term}"`
              : seg.quoteLabel;

            node = (
              <mark
                key={`${seg.start}-${seg.end}-${idx}`}
                ref={idx === firstActiveIdx ? activeMarkRef : undefined}
                data-vague-trigger={hasVague ? "true" : undefined}
                role={hasVague || hasQuote ? "button" : undefined}
                tabIndex={hasVague || hasQuote ? 0 : undefined}
                title={tooltip}
                onMouseEnter={() => {
                  if (hasVague && seg.vagueTerm) {
                    onHoverSpan(seg.vagueTerm.span);
                  } else if (hasQuote && seg.reqIndex !== null) {
                    const reqSpan = requirements[seg.reqIndex]?.span;
                    if (reqSpan) onHoverSpan(reqSpan);
                  }
                }}
                onMouseLeave={() => {
                  if (hasVague || hasQuote) onHoverSpan(null);
                }}
                onClick={(e) => {
                  if (hasVague && seg.vagueTerm) {
                    popoverTriggerRef.current = e.currentTarget;
                    onSelectVagueTerm(seg.vagueTerm);
                    openPopoverForTerm(
                      seg.vagueTerm,
                      e.currentTarget.getBoundingClientRect()
                    );
                  } else if (hasQuote && seg.reqIndex !== null) {
                    const req = requirements[seg.reqIndex];
                    if (req) onSelectQuoteSpan(seg.reqIndex, req);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (hasVague && seg.vagueTerm) {
                      popoverTriggerRef.current = e.currentTarget;
                      onSelectVagueTerm(seg.vagueTerm);
                      openPopoverForTerm(
                        seg.vagueTerm,
                        e.currentTarget.getBoundingClientRect()
                      );
                    } else if (hasQuote && seg.reqIndex !== null) {
                      const req = requirements[seg.reqIndex];
                      if (req) onSelectQuoteSpan(seg.reqIndex, req);
                    }
                  }
                }}
                className={className.trim()}
              >
                {seg.text}
              </mark>
            );
          }

          return (
            <Fragment key={`${seg.start}-${seg.end}-${idx}`}>
              {sectionStart && (
                <div className="my-3 first:mt-0 flex items-center gap-2 border-b border-[#E2E8F0] pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2563EB] select-none">
                  <span>{sectionStart.label}</span>
                </div>
              )}
              {node}
            </Fragment>
          );
        })}
        </div>
      </div>

      {/* Inline Vague-Term Editorial Popover */}
      {popover && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={`Clarification prompt for ${popover.term.term}`}
          style={{ top: `${popover.top}px`, left: `${popover.left}px` }}
          className="verba-fade-in absolute z-30 w-[min(316px,calc(100%-24px))] rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] p-3.5 shadow-[0_12px_32px_-8px_rgba(16,27,45,0.2),0_2px_6px_-1px_rgba(16,27,45,0.06)]"
        >
          <span
            aria-hidden="true"
            style={{ left: `${popover.caretLeft}px` }}
            className={`absolute h-2.5 w-2.5 rotate-45 border-[#CBD5E1] bg-[#FFFFFF] ${
              popover.placement === "below"
                ? "-top-[6px] border-t border-l"
                : "-bottom-[6px] border-r border-b"
            }`}
          />
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
                &ldquo;{popover.term.term}&rdquo;
              </span>
              <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#101B2D]">
                {popover.term.category}
              </span>
              <span className="font-mono-telemetry text-[10px] text-[#64748B]">
                [{popover.term.span[0]}:{popover.term.span[1]}]
              </span>
            </div>

            <button
              type="button"
              onClick={() => setPopover(null)}
              aria-label="Close vague term popover"
              className="verba-interactive cursor-pointer rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#101B2D]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-[#475569]">
            {popover.term.prompt}
          </p>

          <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-2.5">
            {isVagueTermAdded(popover.term) ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[#99E9D5] bg-[#ECFDF8] px-2.5 py-1 text-xs font-semibold text-[#0B6E5B]">
                <Check className="h-3.5 w-3.5" />
                Added
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onAddQuestionFromVagueTerm(popover.term)}
                className="verba-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1D4ED8] active:scale-[0.985]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add to Questions
              </button>
            )}
          </div>
        </div>
      )}

      <footer className="flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-xs text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-[#22C7A5] bg-[#E9FBF5]" />
          Verified quote
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs border border-[#F59E0B] bg-[#FFFBEB]" />
          Vague phrase (click to clarify)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#2563EB]" />
          Selected span
        </span>
      </footer>

      {contradictions.length > 0 && (
        <div className="border-t border-[#E2E8F0] bg-[#FFF1F2]/65 px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#BE123C]">
            <GitCompareArrows className="h-3.5 w-3.5" />
            Internal Contradictions ({contradictions.length})
          </div>
          <ul className="space-y-2.5">
            {contradictions.map((c, idx) => {
              const added = isContradictionAdded(c);
              return (
                <li
                  key={`${c.category}-${c.span_a[0]}-${c.span_b[0]}-${idx}`}
                  className="rounded-lg border border-[#FECDD3] bg-[#FFFFFF] p-3 text-xs shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#BE123C] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                      {c.category} conflict
                    </span>
                    {added ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#99E9D5] bg-[#ECFDF8] px-2 py-0.5 text-[11px] font-semibold text-[#0B6E5B]">
                        <Check className="h-3 w-3" />
                        Added
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddQuestionFromContradiction(c)}
                        className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#2563EB] px-2 py-0.5 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#1D4ED8]"
                      >
                        <Plus className="h-3 w-3" />
                        Add to Questions
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-[#475569]">{c.explanation}</p>
                  <div className="mt-2.5 grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
                    <button
                      type="button"
                      onMouseEnter={() => onHoverSpan(c.span_a)}
                      onMouseLeave={() => onHoverSpan(null)}
                      onClick={() =>
                        onSelectContradictionSpan(
                          c.span_a,
                          `Conflict (${c.category}): "${c.quote_a}"`
                        )
                      }
                      className="verba-interactive flex cursor-pointer flex-col items-start justify-between gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2]/65 px-2.5 py-2 text-left text-[11px] text-[#BE123C] hover:border-[#E11D48] hover:bg-[#FFF1F2]"
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span className="font-mono-telemetry text-[9px] font-bold uppercase tracking-wider text-[#BE123C]">
                          Statement A
                        </span>
                        <span className="font-mono-telemetry text-[10px] opacity-75">
                          [{c.span_a[0]}:{c.span_a[1]}]
                        </span>
                      </div>
                      <span className="font-medium leading-snug">
                        &ldquo;{c.quote_a}&rdquo;
                      </span>
                    </button>

                    <div className="flex items-center justify-center">
                      <span
                        aria-label="conflicts with"
                        className="inline-flex items-center justify-center rounded-full border border-[#E2E8F0] bg-[#F1F5F9] p-1.5 text-[#101B2D]"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    <button
                      type="button"
                      onMouseEnter={() => onHoverSpan(c.span_b)}
                      onMouseLeave={() => onHoverSpan(null)}
                      onClick={() =>
                        onSelectContradictionSpan(
                          c.span_b,
                          `Conflict (${c.category}): "${c.quote_b}"`
                        )
                      }
                      className="verba-interactive flex cursor-pointer flex-col items-start justify-between gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2]/65 px-2.5 py-2 text-left text-[11px] text-[#BE123C] hover:border-[#E11D48] hover:bg-[#FFF1F2]"
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span className="font-mono-telemetry text-[9px] font-bold uppercase tracking-wider text-[#BE123C]">
                          Statement B
                        </span>
                        <span className="font-mono-telemetry text-[10px] opacity-75">
                          [{c.span_b[0]}:{c.span_b[1]}]
                        </span>
                      </div>
                      <span className="font-medium leading-snug">
                        &ldquo;{c.quote_b}&rdquo;
                      </span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {vagueTerms.length > 0 && (
        <div className="rounded-b-xl border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#101B2D]">
            <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
            Rust Vague-Term Scanner ({vagueTerms.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {vagueTerms.map((item, idx) => {
              const isSelected =
                activeHighlight?.span[0] === item.span[0] &&
                activeHighlight?.span[1] === item.span[1];
              return (
                <button
                  key={`${item.span[0]}-${item.span[1]}-${idx}`}
                  type="button"
                  data-vague-trigger="true"
                  onMouseEnter={() => onHoverSpan(item.span)}
                  onMouseLeave={() => onHoverSpan(null)}
                  onClick={() => {
                    onSelectVagueTerm(item);
                    openPopoverForTerm(item);
                  }}
                  title={item.prompt}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                      : "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309] hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                  }`}
                >
                  &ldquo;{item.term}&rdquo;
                  <span className="ml-1 opacity-75 font-mono-telemetry text-[10px]">
                    [{item.span[0]}:{item.span[1]}]
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
