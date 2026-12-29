"use client";

import { useEffect, useMemo, useRef } from "react";
import { AlertTriangle, FileText, Quote } from "lucide-react";
import type { VagueTermMatch, VerifiedRequirement } from "@/lib/schemas";

export interface HighlightTarget {
  span: [number, number];
  kind: "confirmed" | "unclear" | "vague";
  label: string;
}

interface SourceHighlighterProps {
  originalText: string;
  requirements: VerifiedRequirement[];
  vagueTerms: VagueTermMatch[];
  activeHighlight: HighlightTarget | null;
  onSelectVagueTerm: (term: VagueTermMatch) => void;
}

interface TextSegment {
  text: string;
  start: number;
  end: number;
  kind: "plain" | "confirmed" | "unclear" | "vague" | "active";
  tooltip?: string;
}

function buildSegments(
  text: string,
  requirements: VerifiedRequirement[],
  vagueTerms: VagueTermMatch[],
  activeHighlight: HighlightTarget | null
): TextSegment[] {
  if (!text) return [];

  const boundaries = new Set<number>([0, text.length]);

  const quoteSpans: Array<{
    start: number;
    end: number;
    kind: "confirmed" | "unclear";
    label: string;
  }> = [];

  for (const req of requirements) {
    if (req.span && (req.status === "Confirmed" || req.status === "Unclear")) {
      const [s, e] = req.span;
      if (s >= 0 && e <= text.length && s < e) {
        boundaries.add(s);
        boundaries.add(e);
        quoteSpans.push({
          start: s,
          end: e,
          kind: req.status === "Confirmed" ? "confirmed" : "unclear",
          label: req.title,
        });
      }
    }
  }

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

  const sorted = Array.from(boundaries).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (start >= end) continue;

    const isActive =
      activeHighlight !== null &&
      start >= activeHighlight.span[0] &&
      end <= activeHighlight.span[1];

    const matchingVague = vagueTerms.find(
      (v) => start >= v.span[0] && end <= v.span[1]
    );
    const matchingQuote = quoteSpans.find(
      (q) => start >= q.start && end <= q.end
    );

    let kind: TextSegment["kind"] = "plain";
    let tooltip: string | undefined;

    if (isActive) {
      kind = "active";
      tooltip = activeHighlight?.label;
    } else if (matchingVague) {
      kind = "vague";
      tooltip = `Vague term: ${matchingVague.prompt}`;
    } else if (matchingQuote) {
      kind = matchingQuote.kind;
      tooltip = matchingQuote.label;
    }

    segments.push({
      text: text.slice(start, end),
      start,
      end,
      kind,
      tooltip,
    });
  }

  return segments;
}

export function SourceHighlighter({
  originalText,
  requirements,
  vagueTerms,
  activeHighlight,
  onSelectVagueTerm,
}: SourceHighlighterProps) {
  const activeMarkRef = useRef<HTMLElement | null>(null);

  const segments = useMemo(
    () => buildSegments(originalText, requirements, vagueTerms, activeHighlight),
    [originalText, requirements, vagueTerms, activeHighlight]
  );

  useEffect(() => {
    if (activeHighlight && activeMarkRef.current) {
      activeMarkRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [activeHighlight]);

  const firstActiveIdx = segments.findIndex((s) => s.kind === "active");

  return (
    <section
      aria-label="Pinned Original Client Message"
      className="flex flex-col rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] shadow-xs"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7DEC9] bg-[#EFE7DA]/70 px-4 py-3 rounded-t-xl">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#5B1A24]" />
          <h2 className="font-editorial text-lg font-semibold tracking-tight text-[#3E1018]">
            Original Message
          </h2>
        </div>
        {activeHighlight ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#5B1A24]/30 bg-[#F7EAEC] px-2.5 py-0.5 text-xs font-medium text-[#5B1A24]">
            <Quote className="h-3 w-3" />
            Focused [{activeHighlight.span[0]}..{activeHighlight.span[1]}]
          </span>
        ) : (
          <span className="text-xs text-[#62564E]">
            Click any quote or vague term to locate
          </span>
        )}
      </header>

      <div className="max-h-[420px] overflow-y-auto px-4 py-4 text-[15px] leading-7 text-[#1F1B18] whitespace-pre-wrap break-words lg:max-h-[520px]">
        {segments.map((seg, idx) => {
          if (seg.kind === "active") {
            return (
              <mark
                key={`${seg.start}-${seg.end}-${idx}`}
                ref={idx === firstActiveIdx ? activeMarkRef : undefined}
                title={seg.tooltip}
                className="highlight-active rounded-[3px] bg-[#5B1A24] py-[1px] text-[#FFFDF9] font-medium"
              >
                {seg.text}
              </mark>
            );
          }

          if (seg.kind === "vague") {
            return (
              <mark
                key={`${seg.start}-${seg.end}-${idx}`}
                title={seg.tooltip}
                className="rounded-[2px] bg-[#FDF1DC] text-[#7A4106] underline decoration-[#C9832B] decoration-wavy underline-offset-[5px]"
              >
                {seg.text}
              </mark>
            );
          }

          if (seg.kind === "confirmed") {
            return (
              <mark
                key={`${seg.start}-${seg.end}-${idx}`}
                title={seg.tooltip}
                className="rounded-[2px] bg-[#E7F2EB] text-[#184B2E]"
              >
                {seg.text}
              </mark>
            );
          }

          if (seg.kind === "unclear") {
            return (
              <mark
                key={`${seg.start}-${seg.end}-${idx}`}
                title={seg.tooltip}
                className="rounded-[2px] bg-[#F7ECE0] text-[#6D3B09]"
              >
                {seg.text}
              </mark>
            );
          }

          return <span key={`${seg.start}-${seg.end}-${idx}`}>{seg.text}</span>;
        })}
      </div>

      <footer className="flex flex-wrap items-center gap-3 border-t border-[#E7DEC9] bg-[#F6F1E9]/70 px-4 py-2.5 text-xs text-[#62564E]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#E7F2EB] border border-[#1F5E3B]/40" />
          Verified quote
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#FDF1DC] border border-[#C9832B]" />
          Vague phrase
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#5B1A24]" />
          Selected span
        </span>
      </footer>

      {vagueTerms.length > 0 && (
        <div className="border-t border-[#E7DEC9] px-4 py-3 bg-[#EFE7DA]/40 rounded-b-xl">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B1A24]">
            <AlertTriangle className="h-3.5 w-3.5" />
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
                  onClick={() => onSelectVagueTerm(item)}
                  title={item.prompt}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "border-[#5B1A24] bg-[#5B1A24] text-[#FFFDF9]"
                      : "border-[#D8B480] bg-[#FDF1DC] text-[#7A4106] hover:border-[#5B1A24] hover:bg-[#F7EAEC] hover:text-[#3E1018]"
                  }`}
                >
                  &ldquo;{item.term}&rdquo;
                  <span className="ml-1 opacity-70 font-mono-telemetry text-[10px]">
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
