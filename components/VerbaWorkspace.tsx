"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  MessageSquarePlus,
  PencilLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  BriefEditor,
  ClientQuestionsPanel,
  PrintBriefSheet,
} from "@/components/BriefEditor";
import { GuardrailAuditDrawer } from "@/components/GuardrailAuditDrawer";
import { GuardrailBar } from "@/components/GuardrailBar";
import { RevisionDiffPanel } from "@/components/RevisionDiffPanel";
import {
  SourceHighlighter,
  type HighlightTarget,
} from "@/components/SourceHighlighter";
import { GENERIC_SAMPLE_REPLY, SAMPLE_REQUESTS } from "@/lib/samples";
import {
  MAX_INPUT_CHARS,
  type AnalyzeApiResponse,
  type ClientQuestion,
  type ContradictionMatch,
  type EditableBrief,
  type EditableQuestion,
  type PreflightScanOutput,
  type ReadinessOutput,
  type RevisionSnapshot,
  type VagueTermMatch,
  type VerifiedRequirement,
  type WasmVerificationResult,
} from "@/lib/schemas";
import {
  computeLiveReadiness,
  runPreflightScan,
  runRevisionDiff,
  runWasmVerification,
  warmUpVerbaWasm,
} from "@/lib/wasm-loader";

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

function toEditableQuestions(
  raw: ClientQuestion[]
): EditableQuestion[] {
  const stamp = Date.now();
  return raw.map((q, idx) => ({
    id: `q-${idx}-${stamp}`,
    tier: q.priority === "High" ? "Blocking" : "Clarifying",
    question: q.question,
    reason: q.reason,
    answered: false,
  }));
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

export function VerbaWorkspace() {
  const [inputText, setInputText] = useState("");
  const [analyzedText, setAnalyzedText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<1 | 2 | 3>(1);
  const [preflightState, setPreflightState] = useState<{
    scan: PreflightScanOutput;
    executionMs: number;
  } | null>(null);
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
  const [questions, setQuestions] = useState<EditableQuestion[]>([]);
  const [hasUserEdits, setHasUserEdits] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [activeHighlight, setActiveHighlight] =
    useState<HighlightTarget | null>(null);
  const [hoveredSpan, setHoveredSpan] = useState<[number, number] | null>(null);
  const [reqFilter, setReqFilter] = useState<RequirementFilter>("All");
  const [isAuditDrawerOpen, setIsAuditDrawerOpen] = useState(false);
  const [addedVagueKeys, setAddedVagueKeys] = useState<string[]>([]);
  const [questionNotice, setQuestionNotice] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("brief");
  const [isComposerExpanded, setIsComposerExpanded] = useState(true);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<RevisionSnapshot[]>([]);
  const [activeRevisionIndex, setActiveRevisionIndex] = useState(0);
  const [isReplyComposerOpen, setIsReplyComposerOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyPreflight, setReplyPreflight] = useState<{
    scan: PreflightScanOutput;
    executionMs: number;
  } | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const reqCardRefs = useRef<Record<number, HTMLLIElement | null>>({});

  const hasResult = Boolean(
    wasmResult && editableBrief && apiMeta && analyzedText
  );
  const unansweredQuestionCount = questions.filter((q) => !q.answered).length;
  const activeRevision = revisions[activeRevisionIndex] ?? null;
  const isViewingOlderRevision =
    revisions.length >= 2 && activeRevisionIndex < revisions.length - 1;
  const revisionLabel =
    revisions.length >= 2 && activeRevision
      ? `Rev ${activeRevision.roundNumber}`
      : undefined;

  // Warm-load Rust/WASM module on mount without blocking first paint
  useEffect(() => {
    warmUpVerbaWasm();
  }, []);

  // Debounced instant local pre-flight scan when composer has >= 15 characters
  useEffect(() => {
    const trimmed = inputText.trim();
    if (trimmed.length < 15) {
      setPreflightState(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      runPreflightScan(inputText)
        .then((res) => {
          if (!cancelled) {
            setPreflightState(res);
          }
        })
        .catch(() => {
          // Ignore pre-flight errors silently
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inputText]);

  // Debounced instant local pre-flight scan on client reply textarea
  useEffect(() => {
    const trimmed = replyText.trim();
    if (!isReplyComposerOpen || trimmed.length < 15) {
      setReplyPreflight(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      runPreflightScan(replyText)
        .then((res) => {
          if (!cancelled) {
            setReplyPreflight(res);
          }
        })
        .catch(() => {});
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [replyText, isReplyComposerOpen]);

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

  const handleAnalyze = async (overrideText?: string, sampleId?: string) => {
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
      setActiveSampleId(sampleId ?? null);
    } else {
      const matched = SAMPLE_REQUESTS.find((s) => s.text.trim() === raw);
      setActiveSampleId(matched?.id ?? null);
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAnalyzing(true);
    setPipelineStage(1);
    setErrorMsg(null);
    setReplyError(null);
    setActiveHighlight(null);

    const stageTimer = window.setTimeout(() => {
      if (!controller.signal.aborted) {
        setPipelineStage((prev) => (prev < 2 ? 2 : prev));
      }
    }, 550);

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

      setPipelineStage(2);
      setPipelineStage(3);
      const verified = await runWasmVerification(raw, payload.draft);
      if (controller.signal.aborted) return;

      const initialBrief = toEditableBrief(payload.draft);
      const initialQuestions = toEditableQuestions(
        payload.draft.client_questions
      );
      const resolvedModel = payload.model_used ?? payload.model;

      const rev1: RevisionSnapshot = {
        id: `rev-1-${Date.now()}`,
        roundNumber: 1,
        label: "Round 1 · Initial Message",
        canonicalText: raw,
        sections: [
          {
            label: "Round 1 · Initial Message",
            start: 0,
            end: raw.length,
          },
        ],
        mode: payload.mode,
        model: resolvedModel,
        fallback_reason: payload.fallback_reason,
        wasmResult: verified,
        brief: initialBrief,
        questions: initialQuestions,
        diffFromPrev: null,
      };

      setRevisions([rev1]);
      setActiveRevisionIndex(0);
      setAnalyzedText(raw);
      setApiMeta({
        mode: payload.mode,
        model: resolvedModel,
        fallback_reason: payload.fallback_reason,
      });
      setWasmResult(verified);
      setLiveReadiness(verified.readiness);
      setEditableBrief(initialBrief);
      setQuestions(initialQuestions);
      setHasUserEdits(false);
      setConfirmDiscard(false);
      setIsReplyComposerOpen(false);
      setReplyText("");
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
      window.clearTimeout(stageTimer);
      if (abortControllerRef.current === controller) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleAnalyzeReply = async () => {
    const latestRev = revisions[revisions.length - 1];
    if (!latestRev) return;

    const trimmedReply = replyText.trim();
    if (trimmedReply.length < 5) {
      setReplyError("Please enter a client reply of at least 5 characters.");
      return;
    }

    const separator = "\n\n";
    const nextStart = latestRev.canonicalText.length + separator.length;
    const nextCanonicalText = `${latestRev.canonicalText}${separator}${trimmedReply}`;

    if (nextCanonicalText.length > MAX_INPUT_CHARS) {
      setReplyError(
        `Combined thread (${nextCanonicalText.length.toLocaleString()} chars) exceeds the ${MAX_INPUT_CHARS.toLocaleString()}-character limit. Shorten the reply or start a new message.`
      );
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAnalyzing(true);
    setPipelineStage(1);
    setReplyError(null);
    setActiveHighlight(null);

    const stageTimer = window.setTimeout(() => {
      if (!controller.signal.aborted) {
        setPipelineStage((prev) => (prev < 2 ? 2 : prev));
      }
    }, 550);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: nextCanonicalText }),
        signal: controller.signal,
      });

      const payload = (await response.json()) as AnalyzeApiResponse & {
        error?: string;
      };
      if (controller.signal.aborted) return;

      if (!response.ok || payload.error) {
        throw new Error(payload.error || "Failed to analyze client reply.");
      }

      setPipelineStage(2);
      setPipelineStage(3);
      const verified = await runWasmVerification(
        nextCanonicalText,
        payload.draft,
        { text: trimmedReply, utf16Offset: nextStart }
      );
      if (controller.signal.aborted) return;

      const diff = await runRevisionDiff({
        prevVerification: latestRev.wasmResult.verification,
        nextVerification: verified.verification,
        prevReadiness: latestRev.wasmResult.readiness,
        nextReadiness: verified.readiness,
        prevConflicts: latestRev.wasmResult.contradictions,
        nextConflicts: verified.contradictions,
      });
      if (controller.signal.aborted) return;

      const nextRound = latestRev.roundNumber + 1;
      const nextBrief = toEditableBrief(payload.draft);
      const nextQuestions = toEditableQuestions(payload.draft.client_questions);
      const resolvedModel = payload.model_used ?? payload.model;

      const nextSnapshot: RevisionSnapshot = {
        id: `rev-${nextRound}-${Date.now()}`,
        roundNumber: nextRound,
        label: `Round ${nextRound} · Client Reply`,
        canonicalText: nextCanonicalText,
        sections: [
          ...latestRev.sections,
          {
            label: `Round ${nextRound} · Client Reply`,
            start: nextStart,
            end: nextCanonicalText.length,
          },
        ],
        mode: payload.mode,
        model: resolvedModel,
        fallback_reason: payload.fallback_reason,
        wasmResult: verified,
        brief: nextBrief,
        questions: nextQuestions,
        diffFromPrev: diff,
      };

      const nextRevisions = [...revisions, nextSnapshot];
      setRevisions(nextRevisions);
      setActiveRevisionIndex(nextRevisions.length - 1);
      setAnalyzedText(nextCanonicalText);
      setApiMeta({
        mode: payload.mode,
        model: resolvedModel,
        fallback_reason: payload.fallback_reason,
      });
      setWasmResult(verified);
      setLiveReadiness(verified.readiness);
      setEditableBrief(nextBrief);
      setQuestions(nextQuestions);
      setHasUserEdits(false);
      setConfirmDiscard(false);
      setIsReplyComposerOpen(false);
      setReplyText("");
      setReplyPreflight(null);
      setReqFilter("All");
      setAddedVagueKeys([]);
      setQuestionNotice(null);
      setIsAuditDrawerOpen(false);
      setHoveredSpan(null);
      setMobileTab("brief");
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setReplyError(
        err instanceof Error
          ? err.message
          : "Unexpected error analyzing client reply."
      );
    } finally {
      window.clearTimeout(stageTimer);
      if (abortControllerRef.current === controller) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleSelectRevision = (idx: number) => {
    const target = revisions[idx];
    if (!target) return;
    setActiveRevisionIndex(idx);
    setAnalyzedText(target.canonicalText);
    setApiMeta({
      mode: target.mode,
      model: target.model,
      fallback_reason: target.fallback_reason,
    });
    setWasmResult(target.wasmResult);
    setLiveReadiness(target.wasmResult.readiness);
    setEditableBrief(target.brief);
    setQuestions(target.questions);
    setActiveHighlight(null);
    setHoveredSpan(null);
    setReqFilter("All");
  };

  const handleLoadSampleReply = () => {
    const matched = SAMPLE_REQUESTS.find((s) => s.id === activeSampleId);
    setReplyText(matched?.sampleReply ?? GENERIC_SAMPLE_REPLY);
    setReplyError(null);
  };

  const handleClear = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsAnalyzing(false);
    setInputText("");
    setAnalyzedText("");
    setActiveSampleId(null);
    setRevisions([]);
    setActiveRevisionIndex(0);
    setIsReplyComposerOpen(false);
    setReplyText("");
    setReplyPreflight(null);
    setReplyError(null);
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
    setHasUserEdits(false);
    setConfirmDiscard(false);
    setErrorMsg(null);
    setIsComposerExpanded(true);
  };

  const handleRequestNewMessage = () => {
    if (hasUserEdits) {
      setConfirmDiscard(true);
    } else {
      handleClear();
    }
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

    const tier =
      term.category === "timeline" || term.category === "budget"
        ? "Blocking"
        : "Clarifying";

    const newQuestion: EditableQuestion = {
      id: `q-vague-${term.span[0]}-${term.span[1]}-${Date.now()}`,
      tier,
      question: `Regarding "${term.term}": ${term.prompt}`,
      reason: `Flagged by Rust vague-term scanner (${term.category}) at [${term.span[0]}:${term.span[1]}].`,
      answered: false,
    };

    setQuestions((prev) => [newQuestion, ...prev]);
    setHasUserEdits(true);
    setAddedVagueKeys((prev) => [...prev, vagueKey(term)]);
    setQuestionNotice(`Added clarification for "${term.term}" to Questions.`);
    window.setTimeout(() => {
      setQuestionNotice((cur) =>
        cur?.includes(`"${term.term}"`) ? null : cur
      );
    }, 2600);
  };

  const isContradictionAdded = (item: ContradictionMatch): boolean => {
    const key = `conflict:${item.category}:${item.span_a[0]}:${item.span_b[0]}`;
    if (addedVagueKeys.includes(key)) return true;
    const needle = item.quote_a.toLowerCase();
    return questions.some(
      (q) =>
        q.question.toLowerCase().includes(needle) &&
        q.question.toLowerCase().includes(item.quote_b.toLowerCase())
    );
  };

  const handleAddQuestionFromContradiction = (item: ContradictionMatch) => {
    if (isContradictionAdded(item)) return;
    const key = `conflict:${item.category}:${item.span_a[0]}:${item.span_b[0]}`;

    const newQuestion: EditableQuestion = {
      id: `q-conflict-${item.category}-${Date.now()}`,
      tier: "Blocking",
      question: item.suggested_question,
      reason: `Internal ${item.category} contradiction flagged by Rust at [${item.span_a[0]}:${item.span_a[1]}] vs [${item.span_b[0]}:${item.span_b[1]}].`,
      answered: false,
    };

    setQuestions((prev) => [newQuestion, ...prev]);
    setHasUserEdits(true);
    setAddedVagueKeys((prev) => [...prev, key]);
    setQuestionNotice(`Added ${item.category} conflict question to Questions.`);
    window.setTimeout(() => {
      setQuestionNotice((cur) =>
        cur?.includes(`${item.category} conflict`) ? null : cur
      );
    }, 2600);
  };

  return (
    <div className="min-h-screen bg-[#F6F1E9] text-[#1F1B18]">
      <div className="no-print">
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
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsReplyComposerOpen((o) => !o)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    isReplyComposerOpen
                      ? "border-[#5B1A24] bg-[#5B1A24] text-[#FFFDF9]"
                      : "border-[#5B1A24]/40 bg-[#F7EAEC] text-[#5B1A24] hover:border-[#5B1A24] hover:bg-[#5B1A24] hover:text-[#FFFDF9]"
                  }`}
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  + Client Reply
                </button>
                {confirmDiscard ? (
                  <div className="verba-fade-in flex items-center gap-2 rounded-lg border border-[#B95B66]/45 bg-[#F9E6E8] px-3 py-1.5 text-xs">
                    <span className="font-semibold text-[#7E1D2A]">
                      Discard edits?
                    </span>
                    <button
                      type="button"
                      onClick={handleClear}
                      className="cursor-pointer rounded bg-[#5B1A24] px-2 py-0.5 font-semibold text-[#FFFDF9] hover:bg-[#3E1018]"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(false)}
                      className="cursor-pointer rounded border border-[#DFD3C0] bg-[#FFFDF9] px-2 py-0.5 font-medium text-[#3E1018] hover:bg-[#EFE7DA]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestNewMessage}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD3C0] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    New Message
                  </button>
                )}
              </div>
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
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !isAnalyzing) {
                  e.preventDefault();
                  handleAnalyze();
                }
              }}
              placeholder="Paste a WhatsApp message, email, or messy project note here..."
              className="w-full rounded-lg border border-[#DFD3C0] bg-[#F6F1E9]/50 p-3 text-[15px] leading-relaxed text-[#1F1B18] placeholder:text-[#8D7D70] focus:border-[#5B1A24] focus:bg-[#FFFDF9] focus:outline-none"
            />

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#62564E]">
              <span>Tip: Press Ctrl/Cmd + Enter to verify</span>
              <span className="font-mono-telemetry">
                {inputText.length.toLocaleString()} /{" "}
                {MAX_INPUT_CHARS.toLocaleString()} chars
              </span>
            </div>

            {preflightState && (
              <div
                aria-live="polite"
                className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/70 px-3 py-1.5 text-[11px] text-[#4B413B]"
              >
                <span className="font-semibold text-[#5B1A24]">
                  Local Rust pre-scan
                </span>
                <span aria-hidden="true">·</span>
                {preflightState.scan.vague_count === 0 &&
                preflightState.scan.contradiction_count === 0 ? (
                  <span>No vague phrases or conflicts detected</span>
                ) : (
                  <>
                    <span>
                      {preflightState.scan.vague_count} vague{" "}
                      {preflightState.scan.vague_count === 1
                        ? "phrase"
                        : "phrases"}
                    </span>
                    {preflightState.scan.contradiction_count > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#7E1D2A]">
                          {preflightState.scan.contradiction_count}{" "}
                          {preflightState.scan.conflict_categories.join(" & ")}{" "}
                          {preflightState.scan.contradiction_count === 1
                            ? "conflict"
                            : "conflicts"}
                        </span>
                      </>
                    )}
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-telemetry text-[#62564E]">
                  {preflightState.executionMs.toFixed(2)} ms
                </span>
              </div>
            )}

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
                    onClick={() => handleAnalyze(sample.text, sample.id)}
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

            {isAnalyzing && (
              <div
                aria-live="polite"
                className="verba-fade-in mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#DFD3C0] bg-[#EFE7DA]/70 px-3 py-2 text-xs"
              >
                {(
                  [
                    { step: 1, label: "1. Extracting structured draft" },
                    { step: 2, label: "2. Validating JSON schema" },
                    {
                      step: 3,
                      label:
                        "3. Auditing quotes, numbers & conflicts in Rust/WASM",
                    },
                  ] as const
                ).map(({ step, label }, idx) => {
                  const active = pipelineStage === step;
                  const done = pipelineStage > step;
                  return (
                    <div key={step} className="flex items-center gap-2">
                      {idx > 0 && (
                        <span className="text-[#8D7D70]" aria-hidden="true">
                          →
                        </span>
                      )}
                      <span
                        className={
                          active
                            ? "font-semibold text-[#5B1A24]"
                            : done
                            ? "font-medium text-[#184B2E]"
                            : "text-[#62564E]"
                        }
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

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

        {/* Empty Landing Framing Strip */}
        {!hasResult && (
          <section
            aria-label="How Verba works"
            className="grid gap-3 rounded-xl border border-[#DFD3C0] bg-[#EFE7DA]/55 p-4 sm:grid-cols-3"
          >
            <div className="flex items-start gap-3">
              <span className="font-mono-telemetry text-xs font-bold text-[#5B1A24]">
                01
              </span>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#3E1018]">
                  Paste raw request
                </h2>
                <p className="mt-0.5 text-xs text-[#62564E]">
                  Drop in any messy WhatsApp chat, email, or project note—or pick
                  a sample above.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono-telemetry text-xs font-bold text-[#5B1A24]">
                02
              </span>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#3E1018]">
                  Extract structured draft
                </h2>
                <p className="mt-0.5 text-xs text-[#62564E]">
                  Separates confirmed requirements, unstated fields, and open
                  client questions.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono-telemetry text-xs font-bold text-[#5B1A24]">
                03
              </span>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#3E1018]">
                  Rust/WASM verifies quotes
                </h2>
                <p className="mt-0.5 text-xs text-[#62564E]">
                  Downgrades ungrounded claims and highlights vague phrases with
                  exact UTF-16 spans.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Results Workspace */}
        {hasResult && wasmResult && editableBrief && apiMeta && (
          <>
            <span className="sr-only" aria-live="polite">
              Analysis complete.{" "}
              {activeRevision?.diffFromPrev
                ? `Revision ${activeRevision.roundNumber}: readiness ${activeRevision.diffFromPrev.readiness_before}% to ${activeRevision.diffFromPrev.readiness_after}% (${activeRevision.diffFromPrev.readiness_delta >= 0 ? "+" : ""}${activeRevision.diffFromPrev.readiness_delta} pts). `
                : ""}
              {wasmResult.verification.summary.verified_quote_count} of{" "}
              {wasmResult.verification.summary.total_requirements} quotes verified,{" "}
              {wasmResult.vagueScan.count} vague terms,{" "}
              {wasmResult.contradictions.count} internal contradictions.
            </span>

            {/* Toggleable Client Reply Composer (closed by default) */}
            {isReplyComposerOpen && (
              <section
                aria-label="Add Client Reply"
                className="verba-fade-in rounded-xl border border-[#5B1A24]/35 bg-[#FFFDF9] p-4 shadow-xs"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquarePlus className="h-4 w-4 text-[#5B1A24]" />
                    <h2 className="font-editorial text-base font-semibold text-[#3E1018]">
                      Add Client Reply (Round{" "}
                      {(revisions[revisions.length - 1]?.roundNumber ?? 1) + 1})
                    </h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleLoadSampleReply}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#DFD3C0] bg-[#EFE7DA] px-3 py-1 text-xs font-medium text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
                    >
                      <Sparkles className="h-3 w-3 text-[#5B1A24]" />
                      Load Sample Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsReplyComposerOpen(false)}
                      className="cursor-pointer text-xs font-medium text-[#62564E] underline underline-offset-2 hover:text-[#3E1018]"
                    >
                      Close
                    </button>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => {
                    setReplyText(e.target.value);
                    if (replyError) setReplyError(null);
                  }}
                  onKeyDown={(e) => {
                    if (
                      (e.ctrlKey || e.metaKey) &&
                      e.key === "Enter" &&
                      !isAnalyzing
                    ) {
                      e.preventDefault();
                      handleAnalyzeReply();
                    }
                  }}
                  placeholder="Paste the client's follow-up answers or scope changes..."
                  className="w-full rounded-lg border border-[#DFD3C0] bg-[#F6F1E9]/50 p-3 text-sm leading-relaxed text-[#1F1B18] placeholder:text-[#8D7D70] focus:border-[#5B1A24] focus:bg-[#FFFDF9] focus:outline-none"
                />

                {(() => {
                  const baseLen =
                    revisions[revisions.length - 1]?.canonicalText.length ?? 0;
                  const remaining = Math.max(
                    0,
                    MAX_INPUT_CHARS - baseLen - 2 - replyText.trim().length
                  );
                  const overLimit =
                    baseLen + 2 + replyText.trim().length > MAX_INPUT_CHARS;
                  return (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#62564E]">
                      <span>Tip: Ctrl/Cmd + Enter to analyze revision</span>
                      <span
                        className={`font-mono-telemetry ${
                          overLimit ? "font-semibold text-[#7E1D2A]" : ""
                        }`}
                      >
                        {overLimit
                          ? "Exceeds 12,000-char thread limit"
                          : `${remaining.toLocaleString()} chars remaining in thread`}
                      </span>
                    </div>
                  );
                })()}

                {replyPreflight && (
                  <div
                    aria-live="polite"
                    className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/70 px-3 py-1.5 text-[11px] text-[#4B413B]"
                  >
                    <span className="font-semibold text-[#5B1A24]">
                      Reply pre-scan
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {replyPreflight.scan.vague_count} vague{" "}
                      {replyPreflight.scan.vague_count === 1
                        ? "phrase"
                        : "phrases"}
                    </span>
                    {replyPreflight.scan.contradiction_count > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#7E1D2A]">
                          {replyPreflight.scan.contradiction_count} conflict
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-telemetry text-[#62564E]">
                      {replyPreflight.executionMs.toFixed(2)} ms
                    </span>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={handleAnalyzeReply}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#5B1A24] px-4 py-2 text-xs font-semibold text-[#FFFDF9] shadow-xs transition hover:bg-[#3E1018] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Comparing Revision...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Analyze &amp; Compare Revision
                      </>
                    )}
                  </button>
                </div>

                {isAnalyzing && (
                  <div
                    aria-live="polite"
                    className="verba-fade-in mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#DFD3C0] bg-[#EFE7DA]/70 px-3 py-2 text-xs"
                  >
                    {(
                      [
                        { step: 1, label: "1. Extracting structured draft" },
                        { step: 2, label: "2. Validating JSON schema" },
                        {
                          step: 3,
                          label:
                            "3. Auditing quotes, numbers & diff in Rust/WASM",
                        },
                      ] as const
                    ).map(({ step, label }, idx) => {
                      const active = pipelineStage === step;
                      const done = pipelineStage > step;
                      return (
                        <div key={step} className="flex items-center gap-2">
                          {idx > 0 && (
                            <span className="text-[#8D7D70]" aria-hidden="true">
                              →
                            </span>
                          )}
                          <span
                            className={
                              active
                                ? "font-semibold text-[#5B1A24]"
                                : done
                                ? "font-medium text-[#184B2E]"
                                : "text-[#62564E]"
                            }
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {replyError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-center gap-2 rounded-lg border border-[#B95B66]/40 bg-[#F9E6E8] px-3 py-2 text-xs text-[#7E1D2A]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{replyError}</span>
                  </div>
                )}
              </section>
            )}

            <GuardrailBar
              mode={apiMeta.mode}
              model={apiMeta.model}
              fallbackReason={apiMeta.fallback_reason}
              wasmResult={wasmResult}
              readiness={liveReadiness ?? wasmResult.readiness}
              onOpenAuditDrawer={() => setIsAuditDrawerOpen(true)}
            />

            <RevisionDiffPanel
              revisions={revisions}
              activeIndex={activeRevisionIndex}
              onSelectRevision={handleSelectRevision}
              onHighlightQuote={(span, label) =>
                focusSpanInSource({ span, kind: "confirmed", label })
              }
            />

            {questionNotice && (
              <div
                role="status"
                aria-live="polite"
                className="verba-fade-in flex items-center justify-between gap-2 rounded-lg border border-[#1F5E3B]/35 bg-[#E7F2EB] px-3 py-2 text-xs font-medium text-[#184B2E]"
              >
                <span>{questionNotice}</span>
                <button
                  type="button"
                  onClick={() => setMobileTab("questions")}
                  className="cursor-pointer font-semibold underline underline-offset-2 lg:hidden"
                >
                  View Questions ({unansweredQuestionCount})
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
                Questions ({unansweredQuestionCount})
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
                  sections={activeRevision?.sections}
                  requirements={wasmResult.verification.requirements}
                  vagueTerms={wasmResult.vagueScan.terms}
                  contradictions={wasmResult.contradictions.contradictions}
                  activeHighlight={activeHighlight}
                  hoveredSpan={hoveredSpan}
                  onHoverSpan={setHoveredSpan}
                  onSelectQuoteSpan={focusRequirementFromSource}
                  onSelectContradictionSpan={(span, label) =>
                    focusSpanInSource({ span, kind: "unclear", label })
                  }
                  onSelectVagueTerm={(term: VagueTermMatch) =>
                    focusSpanInSource({
                      span: term.span,
                      kind: "vague",
                      label: `Vague term: "${term.term}" — ${term.prompt}`,
                    })
                  }
                  onAddQuestionFromVagueTerm={handleAddQuestionFromVagueTerm}
                  isVagueTermAdded={isVagueTermAdded}
                  onAddQuestionFromContradiction={
                    handleAddQuestionFromContradiction
                  }
                  isContradictionAdded={isContradictionAdded}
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
                                    {req.numeric_mismatch && (
                                      <span className="inline-flex items-center rounded-full border border-[#B95B66]/50 bg-[#F9E6E8] px-2.5 py-0.5 text-[11px] font-semibold text-[#7E1D2A]">
                                        Ungrounded number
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
                    questions={questions}
                    readiness={liveReadiness ?? wasmResult.readiness}
                    verificationSummary={wasmResult.verification.summary}
                    revisionLabel={revisionLabel}
                    readOnly={isViewingOlderRevision}
                    onChange={(nextBrief) => {
                      if (isViewingOlderRevision) return;
                      setEditableBrief(nextBrief);
                      setHasUserEdits(true);
                    }}
                  />
                </div>

                {/* Editable, Checkable & Reorderable Client Questions */}
                <div
                  className={
                    mobileTab === "questions" ? "block" : "hidden lg:block"
                  }
                >
                  <ClientQuestionsPanel
                    questions={questions}
                    brief={editableBrief}
                    readiness={liveReadiness ?? wasmResult.readiness}
                    verificationSummary={wasmResult.verification.summary}
                    revisionLabel={revisionLabel}
                    readOnly={isViewingOlderRevision}
                    onChange={(nextQuestions) => {
                      if (isViewingOlderRevision) return;
                      setQuestions(nextQuestions);
                      setHasUserEdits(true);
                    }}
                  />
                </div>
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

      {/* White-Paper Print / PDF Brief Sheet */}
      {hasResult && wasmResult && editableBrief && (
        <PrintBriefSheet
          originalText={analyzedText}
          brief={editableBrief}
          questions={questions}
          readiness={liveReadiness ?? wasmResult.readiness}
          verificationSummary={wasmResult.verification.summary}
          revisionLabel={revisionLabel}
        />
      )}
    </div>
  );
}
