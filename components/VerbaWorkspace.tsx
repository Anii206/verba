"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  FileCode2,
  FileText,
  HelpCircle,
  Link2,
  Loader2,
  PencilLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { BriefEditor } from "@/components/BriefEditor";
import { GuardrailAuditDrawer } from "@/components/GuardrailAuditDrawer";
import { GuardrailBar } from "@/components/GuardrailBar";
import {
  SourceHighlighter,
  type HighlightTarget,
} from "@/components/SourceHighlighter";
import {
  formatQuestionsMarkdown,
  formatQuestionsPlainText,
} from "@/lib/exporters";
import { SAMPLE_REQUESTS } from "@/lib/samples";
import {
  MAX_INPUT_CHARS,
  type AnalyzeApiResponse,
  type ClientQuestion,
  type EditableBrief,
  type ReadinessOutput,
  type VagueTermMatch,
  type VerifiedRequirement,
  type WasmVerificationResult,
} from "@/lib/schemas";
import { computeLiveReadiness, runWasmVerification } from "@/lib/wasm-loader";

type MobileTab = "source" | "brief" | "questions";
type RequirementFilter =
  | "All"
  | "Confirmed"
  | "Unclear"
  | "Missing"
  | "Downgraded";

function toEditableBrief(draft: AnalyzeApiResponse["draft"]): EditableBrief {
  return {
    goal: draft.brief.goal,
    target_users: draft.brief.target_users,
    scope: draft.brief.scope,
    deliverables: draft.brief.deliverables.map((text, idx) => ({
      id: `del-${idx}-${Date.now()}`,
      text,
      checked: false,
    })),
    timeline: draft.brief.timeline,
    content_ownership: draft.brief.content_ownership,
    acceptance_criteria: draft.brief.acceptance_criteria,
  };
}

function statusPillClasses(status: VerifiedRequirement["status"]): string {
  switch (status) {
    case "Confirmed":
      return "border-[#1F5E3B]/30 bg-[#E7F2EB] text-[#184B2E]";
    case "Unclear":
      return "border-[#D8B480] bg-[#FDF1DC] text-[#8A4B08]";
    case "Missing":
      return "border-[#B95B66]/40 bg-[#F9E6E8] text-[#7E1D2A]";
  }
}

function priorityPillClasses(priority: ClientQuestion["priority"]): string {
  switch (priority) {
    case "High":
      return "border-[#B95B66]/50 bg-[#F9E6E8] text-[#7E1D2A]";
    case "Medium":
      return "border-[#D8B480] bg-[#FDF1DC] text-[#8A4B08]";
    case "Low":
      return "border-[#DFD3C0] bg-[#EFE7DA] text-[#5B4F46]";
  }
}

export function VerbaWorkspace() {
  const [inputText, setInputText] = useState("");
  const [analyzedText, setAnalyzedText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [apiMeta, setApiMeta] = useState<Pick<
    AnalyzeApiResponse,
    "mode" | "model" | "fallback_reason"
  > | null>(null);
  const [wasmResult, setWasmResult] = useState<WasmVerificationResult | null>(
    null
  );
  const [liveReadiness, setLiveReadiness] = useState<ReadinessOutput | null>(
    null
  );
  const [editableBrief, setEditableBrief] = useState<EditableBrief | null>(
    null
  );
  const [questions, setQuestions] = useState<ClientQuestion[]>([]);
  const [activeHighlight, setActiveHighlight] =
    useState<HighlightTarget | null>(null);
  const [hoveredSpan, setHoveredSpan] = useState<[number, number] | null>(null);
  const [reqFilter, setReqFilter] = useState<RequirementFilter>("All");
  const [isAuditDrawerOpen, setIsAuditDrawerOpen] = useState(false);
  const [addedVagueKeys, setAddedVagueKeys] = useState<string[]>([]);
  const [questionNotice, setQuestionNotice] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("brief");
  const [isComposerExpanded, setIsComposerExpanded] = useState(true);
  const [copiedQuestions, setCopiedQuestions] = useState<
    "plain" | "markdown" | null
  >(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const reqCardRefs = useRef<Record<number, HTMLLIElement | null>>({});

  const hasResult = Boolean(
    wasmResult && editableBrief && apiMeta && analyzedText
  );

  useEffect(() => {
    if (!wasmResult || !editableBrief) return;
    let cancelled = false;
    computeLiveReadiness(wasmResult.verification, editableBrief)
      .then((next) => {
        if (!cancelled) {
          setLiveReadiness(next);
        }
      })
      .catch(() => {
        // Keep last computed readiness if WASM call fails unexpectedly
      });
    return () => {
      cancelled = true;
    };
  }, [wasmResult, editableBrief]);

  const handleAnalyze = async (overrideText?: string) => {
    const raw = (overrideText ?? inputText).trim();
    if (raw.length < 5) {
      setErrorMsg("Please paste a client message of at least 5 characters.");
      return;
    }
    if (raw.length > MAX_INPUT_CHARS) {
      setErrorMsg(
        `Client message exceeds the ${MAX_INPUT_CHARS.toLocaleString()}-character limit.`
      );
      return;
    }

    if (overrideText !== undefined) {
      setInputText(overrideText);
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAnalyzing(true);
    setErrorMsg(null);
    setActiveHighlight(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: raw }),
        signal: controller.signal,
      });

      const payload = (await response.json()) as AnalyzeApiResponse & {
        error?: string;
      };
      if (controller.signal.aborted) return;

      if (!response.ok || payload.error) {
        throw new Error(payload.error || "Failed to analyze client request.");
      }

      const verified = await runWasmVerification(raw, payload.draft);
      if (controller.signal.aborted) return;

      setAnalyzedText(raw);
      setApiMeta({
        mode: payload.mode,
        model: payload.model,
        fallback_reason: payload.fallback_reason,
      });
      setWasmResult(verified);
      setLiveReadiness(verified.readiness);
      setEditableBrief(toEditableBrief(payload.draft));
      setQuestions(payload.draft.client_questions);
      setReqFilter("All");
      setAddedVagueKeys([]);
      setQuestionNotice(null);
      setIsAuditDrawerOpen(false);
      setHoveredSpan(null);
      setMobileTab("brief");
      setIsComposerExpanded(false);
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unexpected error during analysis."
      );
    } finally {
      if (abortControllerRef.current === controller) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleClear = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsAnalyzing(false);
    setInputText("");
    setAnalyzedText("");
    setApiMeta(null);
    setWasmResult(null);
    setLiveReadiness(null);
    setEditableBrief(null);
    setQuestions([]);
    setActiveHighlight(null);
    setHoveredSpan(null);
    setReqFilter("All");
    setAddedVagueKeys([]);
    setQuestionNotice(null);
    setIsAuditDrawerOpen(false);
    setErrorMsg(null);
    setIsComposerExpanded(true);
  };

  const focusSpanInSource = (target: HighlightTarget) => {
    setActiveHighlight({ ...target, pulseKey: Date.now() });
    setMobileTab("source");
  };

  const focusRequirementFromSource = (
    reqIndex: number,
    req: VerifiedRequirement
  ) => {
    if (!req.span) return;
    setActiveHighlight({
      span: req.span,
      kind: req.status === "Confirmed" ? "confirmed" : "unclear",
      label: req.title,
      reqIndex,
      pulseKey: Date.now(),
    });
    setReqFilter("All");

    window.requestAnimationFrame(() => {
      const card = reqCardRefs.current[reqIndex];
      if (card) {
        const reduced = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        card.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "center",
        });
      }
    });
  };

  const vagueKey = (term: VagueTermMatch) =>
    `${term.span[0]}:${term.span[1]}:${term.term.toLowerCase()}`;

  const isVagueTermAdded = (term: VagueTermMatch): boolean => {
    const key = vagueKey(term);
    if (addedVagueKeys.includes(key)) return true;
    const targetPhrase = `"${term.term.toLowerCase()}"`;
    return questions.some((q) =>
      q.question.toLowerCase().includes(targetPhrase)
    );
  };

  const handleAddQuestionFromVagueTerm = (term: VagueTermMatch) => {
    if (isVagueTermAdded(term)) return;

    const priority: ClientQuestion["priority"] =
      term.category === "timeline" || term.category === "budget"
        ? "High"
        : "Medium";

    const newQuestion: ClientQuestion = {
      priority,
      question: `Regarding "${term.term}": ${term.prompt}`,
      reason: `Flagged by Rust vague-term scanner (${term.category}) at [${term.span[0]}:${term.span[1]}].`,
    };

    setQuestions((prev) => [newQuestion, ...prev]);
    setAddedVagueKeys((prev) => [...prev, vagueKey(term)]);
    setQuestionNotice(`Added clarification for "${term.term}" to Questions.`);
    window.setTimeout(() => {
      setQuestionNotice((cur) =>
        cur?.includes(`"${term.term}"`) ? null : cur
      );
    }, 2600);
  };

  const handleCopyQuestions = async (format: "plain" | "markdown") => {
    const text =
      format === "plain"
        ? formatQuestionsPlainText(questions)
        : formatQuestionsMarkdown(questions);
    await navigator.clipboard.writeText(text);
    setCopiedQuestions(format);
    window.setTimeout(() => {
      setCopiedQuestions((prev) => (prev === format ? null : prev));
    }, 1800);
  };

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#1F1B18]">
      {/* Editorial Masthead */}
      <header className="border-b border-[#DFD3C0] bg-[#EFE7DA]/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div>
            <div className="flex items-baseline gap-3">
              <h1 className="font-editorial text-3xl font-bold tracking-tight text-[#3E1018]">
                Verba
              </h1>
              <span className="rounded-full border border-[#5B1A24]/25 bg-[#F7EAEC] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B1A24]">
                Rust/WASM Verified
              </span>
            </div>
            <p className="mt-0.5 text-sm text-[#62564E]">
              Turn ambiguous client messages into quote-verified project briefs
              without AI scope hallucinations.
            </p>
          </div>

          {hasResult && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD3C0] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Message
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        {/* Composer + Sample Requests (collapses into compact single-row preview bar once results load) */}
        {hasResult && !isComposerExpanded ? (
          <section
            aria-label="Client Request Preview"
            className="flex items-center justify-between gap-3 rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] px-4 py-2.5 shadow-xs"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-full border border-[#DFD3C0] bg-[#EFE7DA] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B1A24]">
                Input
              </span>
              <p className="truncate text-sm text-[#4B413B]">
                {analyzedText}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsComposerExpanded(true)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD3C0] bg-[#EFE7DA] px-3 py-1.5 text-xs font-semibold text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
            >
              <PencilLine className="h-3.5 w-3.5 text-[#5B1A24]" />
              Edit message
            </button>
          </section>
        ) : (
          <section
            aria-label="Client Request Input"
            className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] p-4 shadow-xs sm:p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="client-message-input"
                className="font-editorial text-lg font-semibold text-[#3E1018]"
              >
                Paste Client Message
              </label>
              <div className="flex items-center gap-3">
                <span className="text-xs text-[#62564E]">
                  Stateless · Zero server storage · Local Rust/WASM check
                </span>
                {hasResult && (
                  <button
                    type="button"
                    onClick={() => setIsComposerExpanded(false)}
                    className="cursor-pointer text-xs font-medium text-[#5B1A24] underline underline-offset-2 hover:text-[#3E1018]"
                  >
                    Collapse
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="client-message-input"
              rows={4}
              maxLength={MAX_INPUT_CHARS}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Paste a WhatsApp message, email, or messy project note here..."
              className="w-full rounded-lg border border-[#DFD3C0] bg-[#F6F1E9]/50 p-3 text-[15px] leading-relaxed text-[#1F1B18] placeholder:text-[#8D7D70] focus:border-[#5B1A24] focus:bg-[#FFFDF9] focus:outline-none"
            />

            <div className="mt-1 flex justify-end font-mono-telemetry text-[11px] text-[#62564E]">
              {inputText.length.toLocaleString()} /{" "}
              {MAX_INPUT_CHARS.toLocaleString()} chars
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#62564E]">
                  Quick samples:
                </span>
                {SAMPLE_REQUESTS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => handleAnalyze(sample.text)}
                    title={sample.summary}
                    className="cursor-pointer rounded-full border border-[#DFD3C0] bg-[#EFE7DA] px-3 py-1 text-xs font-medium text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC] disabled:opacity-50"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => handleAnalyze()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#5B1A24] px-4 py-2 text-sm font-semibold text-[#FFFDF9] shadow-xs transition hover:bg-[#3E1018] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Verify &amp; Extract Brief
                  </>
                )}
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-lg border border-[#B95B66]/40 bg-[#F9E6E8] px-3 py-2 text-sm text-[#7E1D2A]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </section>
        )}

        {/* Results Workspace */}
        {hasResult && wasmResult && editableBrief && apiMeta && (
          <>
            <GuardrailBar
              mode={apiMeta.mode}
              model={apiMeta.model}
              fallbackReason={apiMeta.fallback_reason}
              wasmResult={wasmResult}
              readiness={liveReadiness ?? wasmResult.readiness}
              onOpenAuditDrawer={() => setIsAuditDrawerOpen(true)}
            />

            {questionNotice && (
              <div
                role="status"
                className="verba-fade-in flex items-center justify-between gap-2 rounded-lg border border-[#1F5E3B]/35 bg-[#E7F2EB] px-3 py-2 text-xs font-medium text-[#184B2E]"
              >
                <span>{questionNotice}</span>
                <button
                  type="button"
                  onClick={() => setMobileTab("questions")}
                  className="cursor-pointer font-semibold underline underline-offset-2 lg:hidden"
                >
                  View Questions ({questions.length})
                </button>
              </div>
            )}

            {/* Mobile-only clean tabs (no overlapping congested panels) */}
            <div
              role="tablist"
              aria-label="Workspace Sections"
              className="grid grid-cols-3 gap-1 rounded-xl border border-[#DFD3C0] bg-[#EFE7DA] p-1 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === "source"}
                onClick={() => setMobileTab("source")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  mobileTab === "source"
                    ? "bg-[#5B1A24] text-[#FFFDF9] shadow-xs"
                    : "text-[#3E1018] hover:bg-[#FFFDF9]/60"
                }`}
              >
                Source ({wasmResult.vagueScan.count})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === "brief"}
                onClick={() => setMobileTab("brief")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  mobileTab === "brief"
                    ? "bg-[#5B1A24] text-[#FFFDF9] shadow-xs"
                    : "text-[#3E1018] hover:bg-[#FFFDF9]/60"
                }`}
              >
                Brief ({wasmResult.verification.summary.total_requirements})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === "questions"}
                onClick={() => setMobileTab("questions")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  mobileTab === "questions"
                    ? "bg-[#5B1A24] text-[#FFFDF9] shadow-xs"
                    : "text-[#3E1018] hover:bg-[#FFFDF9]/60"
                }`}
              >
                Questions ({questions.length})
              </button>
            </div>

            <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
              {/* Left Column: Pinned Original Message */}
              <div
                className={`lg:col-span-5 lg:sticky lg:top-6 ${
                  mobileTab === "source" ? "block" : "hidden lg:block"
                }`}
              >
                <SourceHighlighter
                  originalText={analyzedText}
                  requirements={wasmResult.verification.requirements}
                  vagueTerms={wasmResult.vagueScan.terms}
                  activeHighlight={activeHighlight}
                  hoveredSpan={hoveredSpan}
                  onHoverSpan={setHoveredSpan}
                  onSelectQuoteSpan={focusRequirementFromSource}
                  onSelectVagueTerm={(term: VagueTermMatch) =>
                    focusSpanInSource({
                      span: term.span,
                      kind: "vague",
                      label: `Vague term: "${term.term}" — ${term.prompt}`,
                    })
                  }
                  onAddQuestionFromVagueTerm={handleAddQuestionFromVagueTerm}
                  isVagueTermAdded={isVagueTermAdded}
                />
              </div>

              {/* Right Column: Verified Requirements, Editable Brief, Client Questions */}
              <div className="space-y-6 lg:col-span-7">
                {/* Brief + Requirements Section */}
                <div
                  className={`space-y-6 ${
                    mobileTab === "brief" ? "block" : "hidden lg:block"
                  }`}
                >
                  {/* Verified Requirements Breakdown */}
                  <section
                    aria-label="Verified Requirements Breakdown"
                    className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] shadow-xs"
                  >
                    <header className="space-y-2.5 border-b border-[#E7DEC9] bg-[#EFE7DA]/70 px-4 py-3 rounded-t-xl">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-editorial text-lg font-semibold text-[#3E1018]">
                          Extracted Requirements
                        </h2>
                        <span className="text-xs text-[#62564E]">
                          {wasmResult.verification.summary.verified_quote_count}{" "}
                          verified quotes
                        </span>
                      </div>

                      {/* Filter Pills */}
                      <div
                        role="group"
                        aria-label="Filter requirements by status"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        {(
                          [
                            {
                              key: "All",
                              label: "All",
                              count:
                                wasmResult.verification.summary
                                  .total_requirements,
                            },
                            {
                              key: "Confirmed",
                              label: "Confirmed",
                              count:
                                wasmResult.verification.summary.confirmed_count,
                            },
                            {
                              key: "Unclear",
                              label: "Unclear",
                              count:
                                wasmResult.verification.summary.unclear_count,
                            },
                            {
                              key: "Missing",
                              label: "Missing",
                              count:
                                wasmResult.verification.summary.missing_count,
                            },
                            {
                              key: "Downgraded",
                              label: "Downgraded",
                              count:
                                wasmResult.verification.summary
                                  .downgraded_count,
                            },
                          ] as const
                        ).map((pill) => {
                          const active = reqFilter === pill.key;
                          const isDimmed =
                            pill.key === "Downgraded" &&
                            pill.count === 0 &&
                            !active;

                          return (
                            <button
                              key={pill.key}
                              type="button"
                              onClick={() => setReqFilter(pill.key)}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                                active
                                  ? "border-[#5B1A24] bg-[#5B1A24] text-[#FFFDF9]"
                                  : isDimmed
                                  ? "border-[#DFD3C0]/70 bg-[#F6F1E9]/60 text-[#8D7D70] hover:border-[#5B1A24]/40 hover:text-[#3E1018]"
                                  : "border-[#DFD3C0] bg-[#FFFDF9] text-[#3E1018] hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
                              }`}
                            >
                              <span>{pill.label}</span>
                              <span
                                className={`font-mono-telemetry text-[11px] ${
                                  active ? "text-[#FFFDF9]/85" : "opacity-75"
                                }`}
                              >
                                {pill.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </header>

                    {(() => {
                      const indexedReqs =
                        wasmResult.verification.requirements.map(
                          (req, idx) => ({ req, idx })
                        );
                      const filteredReqs = indexedReqs.filter(({ req }) => {
                        if (reqFilter === "All") return true;
                        if (reqFilter === "Downgraded") {
                          return req.downgraded_by_guardrail;
                        }
                        return req.status === reqFilter;
                      });

                      if (filteredReqs.length === 0) {
                        return (
                          <div className="px-4 py-8 text-center text-sm text-[#62564E]">
                            No requirements match the{" "}
                            <span className="font-semibold text-[#3E1018]">
                              {reqFilter}
                            </span>{" "}
                            filter.
                          </div>
                        );
                      }

                      return (
                        <ul className="divide-y divide-[#E7DEC9]">
                          {filteredReqs.map(({ req, idx }) => {
                            const clickable = Boolean(req.span);
                            const isSelected =
                              (activeHighlight?.reqIndex !== undefined &&
                                activeHighlight.reqIndex === idx) ||
                              (clickable &&
                                activeHighlight?.span[0] === req.span?.[0] &&
                                activeHighlight?.span[1] === req.span?.[1]);
                            const isHovered =
                              clickable &&
                              hoveredSpan !== null &&
                              req.span !== null &&
                              hoveredSpan[0] === req.span[0] &&
                              hoveredSpan[1] === req.span[1];

                            return (
                              <li
                                key={`${req.title}-${idx}`}
                                ref={(el) => {
                                  reqCardRefs.current[idx] = el;
                                }}
                                onMouseEnter={() => {
                                  if (req.span) setHoveredSpan(req.span);
                                }}
                                onMouseLeave={() => {
                                  if (req.span) setHoveredSpan(null);
                                }}
                                className={`p-4 transition ${
                                  isSelected
                                    ? "bg-[#F7EAEC]/65 ring-1 ring-inset ring-[#5B1A24]/35"
                                    : isHovered
                                    ? "bg-[#EFE7DA]/55"
                                    : ""
                                }`}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#62564E]">
                                      {req.category}
                                    </span>
                                    <h3 className="text-[15px] font-semibold text-[#1F1B18]">
                                      {req.title}
                                    </h3>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {req.downgraded_by_guardrail && (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-[#7E1D2A]/40 bg-[#5B1A24] px-2.5 py-0.5 text-[11px] font-semibold text-[#FFFDF9]">
                                        <ShieldAlert className="h-3 w-3" />
                                        Downgraded from {req.original_status}
                                      </span>
                                    )}
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusPillClasses(
                                        req.status
                                      )}`}
                                    >
                                      {req.status === "Confirmed" && (
                                        <CheckCircle2 className="h-3 w-3" />
                                      )}
                                      {req.status}
                                    </span>
                                  </div>
                                </div>

                                {req.note && (
                                  <p className="mt-1.5 text-sm text-[#4B413B]">
                                    {req.note}
                                  </p>
                                )}

                                {req.guardrail_reason && (
                                  <p className="mt-1.5 rounded-md border border-[#B95B66]/35 bg-[#F9E6E8]/70 px-2.5 py-1.5 text-xs text-[#7E1D2A]">
                                    <strong>Guardrail:</strong>{" "}
                                    {req.guardrail_reason}
                                  </p>
                                )}

                                {req.quote && (
                                  <div className="mt-2">
                                    {clickable && req.span ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          focusSpanInSource({
                                            span: req.span!,
                                            kind:
                                              req.status === "Confirmed"
                                                ? "confirmed"
                                                : "unclear",
                                            label: req.title,
                                            reqIndex: idx,
                                          })
                                        }
                                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-left text-xs transition ${
                                          isSelected
                                            ? "border-[#5B1A24] bg-[#5B1A24] text-[#FFFDF9]"
                                            : "border-[#DFD3C0] bg-[#F6F1E9] text-[#3E1018] hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
                                        }`}
                                      >
                                        <Link2 className="h-3.5 w-3.5 shrink-0" />
                                        <span className="italic">
                                          &ldquo;{req.quote}&rdquo;
                                        </span>
                                        <span className="ml-1 font-mono-telemetry text-[10px] opacity-75">
                                          [{req.span[0]}:{req.span[1]}]
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="inline-block rounded-md border border-dashed border-[#B95B66]/45 bg-[#F9E6E8]/40 px-2.5 py-1 text-xs italic text-[#7E1D2A]">
                                        Unverified quote: &ldquo;{req.quote}
                                        &rdquo;
                                      </span>
                                    )}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      );
                    })()}
                  </section>

                  <BriefEditor
                    brief={editableBrief}
                    onChange={setEditableBrief}
                  />
                </div>

                {/* Prioritized Client Questions */}
                <section
                  aria-label="Prioritized Client Questions"
                  className={`rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] shadow-xs ${
                    mobileTab === "questions" ? "block" : "hidden lg:block"
                  }`}
                >
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7DEC9] bg-[#EFE7DA]/70 px-4 py-3 rounded-t-xl">
                    <div className="flex items-center gap-2">
                      <HelpCircle className="h-4 w-4 text-[#5B1A24]" />
                      <h2 className="font-editorial text-lg font-semibold text-[#3E1018]">
                        Prioritized Client Questions ({questions.length})
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyQuestions("plain")}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD3C0] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-medium text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
                      >
                        {copiedQuestions === "plain" ? (
                          <Check className="h-3.5 w-3.5 text-[#1F5E3B]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-[#5B1A24]" />
                        )}
                        {copiedQuestions === "plain"
                          ? "Copied!"
                          : "Copy Plain Text"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyQuestions("markdown")}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#5B1A24] bg-[#5B1A24] px-2.5 py-1.5 text-xs font-medium text-[#FFFDF9] transition hover:bg-[#3E1018]"
                      >
                        {copiedQuestions === "markdown" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <FileCode2 className="h-3.5 w-3.5" />
                        )}
                        {copiedQuestions === "markdown"
                          ? "Copied!"
                          : "Copy Markdown"}
                      </button>
                    </div>
                  </header>

                  {questions.length === 0 ? (
                    <p className="p-4 text-sm text-[#62564E]">
                      No open clarification questions detected.
                    </p>
                  ) : (
                    <ol className="divide-y divide-[#E7DEC9]">
                      {questions.map((q, idx) => (
                        <li key={`${q.question}-${idx}`} className="p-4">
                          <div className="flex items-start gap-3">
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EFE7DA] font-mono-telemetry text-xs font-semibold text-[#3E1018]">
                              {idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityPillClasses(
                                    q.priority
                                  )}`}
                                >
                                  {q.priority} Priority
                                </span>
                              </div>
                              <p className="mt-1.5 text-[15px] font-medium text-[#1F1B18]">
                                {q.question}
                              </p>
                              {q.reason && (
                                <p className="mt-1 text-xs text-[#62564E]">
                                  Why it matters: {q.reason}
                                </p>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </div>
            <GuardrailAuditDrawer
              open={isAuditDrawerOpen}
              onClose={() => setIsAuditDrawerOpen(false)}
              originalText={analyzedText}
              wasmResult={wasmResult}
              readiness={liveReadiness ?? wasmResult.readiness}
            />
          </>
        )}
      </main>
    </div>
  );
}
