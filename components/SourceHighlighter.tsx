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
      className="verba-sheet relative flex flex-col overflow-hidden rounded-[24px]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-[#FFFFFF] px-6 py-4 dark:border-white/[0.08] dark:bg-[#131317] sm:px-7">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-[#11131D] dark:text-[#F8F8FA]" />
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#11131D] dark:text-[#F8F8FA]">
              Client&apos;s Original Message
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
            Click any highlighted quote or item on the right to jump straight to the client&apos;s exact words.
          </p>
        </div>
        {activeHighlight && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#11131D] px-3 py-0.5 font-mono-telemetry text-xs font-medium text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
            <Quote className="h-3 w-3 text-[#F5A623]" />
            Exact Quote [{activeHighlight.span[0]}:{activeHighlight.span[1]}]
          </span>
        )}
      </header>

      <div className="verba-scroll max-h-[420px] overflow-y-auto px-6 py-5 text-[15px] leading-[1.9] text-[#11131D] whitespace-pre-wrap break-words [overflow-wrap:anywhere] dark:text-[#F8F8FA] sm:px-7 lg:max-h-[calc(100vh-18rem)]">
        <div className="border-l-[2px] border-[#11131D]/15 pl-4 dark:border-white/15">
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
            let className = "rounded-[3px] transition-colors ";
            if (seg.isSelected) {
              const flashClass =
                (activeHighlight?.pulseKey ?? 0) % 2 === 0
                  ? "verba-quote-flash"
                  : "verba-quote-flash-alt";
              className +=
                `${flashClass} bg-[#11131D] py-[1px] text-[#FFFFFF] font-medium dark:bg-[#FFFFFF] dark:text-[#09090B] `;
              if (hasVague) {
                className +=
                  "underline decoration-[#F5A623] decoration-wavy underline-offset-[5px] cursor-pointer ";
              }
            } else if (hasVague && hasQuote) {
              className +=
                "bg-[#FEF9EC] text-[#9A6300] underline decoration-[#F5A623] decoration-wavy underline-offset-[5px] cursor-pointer hover:bg-[#FDE68A]/45 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25 ";
            } else if (hasVague) {
              className +=
                "bg-[#FEF9EC] text-[#9A6300] underline decoration-[#F5A623] decoration-wavy underline-offset-[5px] cursor-pointer hover:bg-[#FDE68A]/45 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25 ";
            } else if (seg.quoteKind === "confirmed") {
              className +=
                "bg-[#ECFDF5] text-[#065F46] underline decoration-[#16A34A]/65 decoration-1 underline-offset-[4px] cursor-pointer hover:bg-[#D1FAE5] dark:bg-emerald-500/15 dark:text-emerald-200 dark:decoration-emerald-400 dark:hover:bg-emerald-500/25 ";
            } else if (seg.quoteKind === "unclear") {
              className +=
                "bg-[#FEF9EC] text-[#9A6300] underline decoration-[#F5A623] decoration-1 underline-offset-[4px] cursor-pointer hover:bg-[#FDE68A]/45 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25 ";
            }

            if (!seg.isSelected && seg.isHovered) {
              className += "ring-1 ring-[#11131D]/35 dark:ring-white/45 ";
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
                <div className="my-3 first:mt-0 flex items-center gap-2 border-b border-black/[0.06] pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7280] select-none dark:border-white/[0.08] dark:text-[#A1A1AA]">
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
          className="verba-pop-in verba-glass-light absolute z-30 w-[min(316px,calc(100%-24px))] rounded-[18px] p-4 shadow-[0_14px_34px_-8px_rgba(17,19,29,0.22),0_2px_6px_-1px_rgba(17,19,29,0.06)] dark:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.75)]"
        >
          <span
            aria-hidden="true"
            style={{ left: `${popover.caretLeft}px` }}
            className={`absolute h-2.5 w-2.5 rotate-45 border-black/[0.08] bg-white/85 dark:border-white/[0.1] dark:bg-[#141418]/90 ${
              popover.placement === "below"
                ? "-top-[6px] border-t border-l"
                : "-bottom-[6px] border-r border-b"
            }`}
          />
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF9EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A6300] dark:bg-amber-500/15 dark:text-amber-200">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623]" aria-hidden="true" />
                &ldquo;{popover.term.term}&rdquo;
              </span>
              <span className="rounded-full bg-[#F2F3F6] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#11131D] dark:bg-[#1A1A20] dark:text-[#F8F8FA]">
                {popover.term.category}
              </span>
              <span className="font-mono-telemetry text-[10px] text-[#9CA3AF] dark:text-[#71717A]">
                [{popover.term.span[0]}:{popover.term.span[1]}]
              </span>
            </div>

            <button
              type="button"
              onClick={() => setPopover(null)}
              aria-label="Close vague term popover"
              className="verba-interactive cursor-pointer rounded-full bg-[#F2F3F6] p-1.5 text-[#6B7280] hover:bg-[#E5E7EB] hover:text-[#11131D] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:hover:bg-[#27272F] dark:hover:text-[#F8F8FA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
            {popover.term.prompt}
          </p>

          <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
            {isVagueTermAdded(popover.term) ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#065F46] dark:bg-emerald-500/15 dark:text-emerald-200">
                <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-emerald-400" />
                Added
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onAddQuestionFromVagueTerm(popover.term)}
                className="verba-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#11131D] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E2233] active:scale-[0.985] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add to Questions
              </button>
            )}
          </div>
        </div>
      )}

      <footer className="flex flex-wrap items-center gap-4 border-t border-black/[0.06] bg-[#F6F6F8] px-6 py-3 text-xs text-[#6B7280] dark:border-white/[0.08] dark:bg-[#0E0E12] dark:text-[#A1A1AA] sm:px-7">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
          Exact Quote
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#F5A623]" />
          Unclear / Vague
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#E11D48]" />
          Conflict
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#11131D] dark:bg-[#FFFFFF]" />
          Selected
        </span>
      </footer>

      {contradictions.length > 0 && (
        <div className="border-t border-black/[0.06] bg-[#FFF1F2]/75 px-6 py-4 dark:border-white/[0.08] dark:bg-rose-500/[0.08] sm:px-7">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9F1239] dark:text-rose-200">
            <GitCompareArrows className="h-3.5 w-3.5 text-[#E11D48] dark:text-rose-400" />
            Internal Contradictions ({contradictions.length})
          </div>
          <ul className="space-y-2.5">
            {contradictions.map((c, idx) => {
              const added = isContradictionAdded(c);
              return (
                <li
                  key={`${c.category}-${c.span_a[0]}-${c.span_b[0]}-${idx}`}
                  className="rounded-[20px] border border-[#FECDD3] bg-[#FFFFFF] p-3.5 text-xs shadow-2xs dark:border-rose-500/30 dark:bg-[#131317]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#E11D48] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FFFFFF]">
                      {c.category} conflict
                    </span>
                    {added ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46] dark:bg-emerald-500/15 dark:text-emerald-200">
                        <Check className="h-3 w-3 text-[#16A34A] dark:text-emerald-400" />
                        Added
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddQuestionFromContradiction(c)}
                        className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#11131D] px-3 py-1 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                      >
                        <Plus className="h-3 w-3" />
                        Add to Questions
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-[#6B7280] dark:text-[#A1A1AA]">{c.explanation}</p>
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
                      className="verba-interactive flex cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2]/75 px-3 py-2 text-left text-[11px] text-[#9F1239] hover:border-[#E11D48] hover:bg-[#FFF1F2] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:border-rose-400 dark:hover:bg-rose-500/25"
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span className="font-mono-telemetry text-[9px] font-bold uppercase tracking-wider text-[#9F1239] dark:text-rose-200">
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
                        className="inline-flex items-center justify-center rounded-full bg-[#F2F3F6] p-1.5 text-[#11131D] dark:bg-[#1A1A20] dark:text-[#F8F8FA]"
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
                      className="verba-interactive flex cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2]/75 px-3 py-2 text-left text-[11px] text-[#9F1239] hover:border-[#E11D48] hover:bg-[#FFF1F2] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:border-rose-400 dark:hover:bg-rose-500/25"
                    >
                      <div className="flex w-full items-center justify-between gap-1.5">
                        <span className="font-mono-telemetry text-[9px] font-bold uppercase tracking-wider text-[#9F1239] dark:text-rose-200">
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
        <div className="border-t border-black/[0.06] bg-[#FFFFFF] px-6 py-4 dark:border-white/[0.08] dark:bg-[#131317] sm:px-7">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#11131D] dark:text-[#F8F8FA]">
            <AlertTriangle className="h-3.5 w-3.5 text-[#F5A623]" />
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
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]"
                      : "bg-[#F2F3F6] text-[#11131D] hover:bg-[#FEF9EC] hover:text-[#9A6300] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-amber-500/15 dark:hover:text-amber-200"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isSelected ? "bg-[#F5A623]" : "bg-[#F5A623]"
                    }`}
                  />
                  &ldquo;{item.term}&rdquo;
                  <span className="opacity-70 font-mono-telemetry text-[10px]">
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
