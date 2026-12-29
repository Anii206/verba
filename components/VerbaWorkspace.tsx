"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Link2,
  Loader2,
  Lock,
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
import { VerbaMark } from "@/components/VerbaMark";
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
  type SnapshotIntegrityState,
  type VagueTermMatch,
  type VerifiedRequirement,
  type WasmVerificationResult,
} from "@/lib/schemas";
import {
  buildCanonicalPayloadJson,
  createSealedSnapshotEnvelope,
  parseAndVerifySnapshotFile,
} from "@/lib/snapshot";
import {
  computeBriefSeal,
  computeLiveReadiness,
  runPreflightScan,
  runRevisionDiff,
  runWasmVerification,
  scanVagueAndContradictions,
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
      return "border-[#99E9D5] bg-[#ECFDF8] text-[#0B6E5B]";
    case "Unclear":
      return "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]";
    case "Missing":
      return "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]";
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
  const [snapshotIntegrity, setSnapshotIntegrity] =
    useState<SnapshotIntegrityState | null>(null);
  const [showTamperHashes, setShowTamperHashes] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>("");
  const [isWasmReady, setIsWasmReady] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    let active = true;
    warmUpVerbaWasm().then((ready) => {
      if (active && ready) {
        setIsWasmReady(true);
      }
    });
    return () => {
      active = false;
    };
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
      setSnapshotIntegrity(null);
      setShowTamperHashes(false);
      setImportError(null);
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
      setSnapshotIntegrity(null);
      setShowTamperHashes(false);
      setImportError(null);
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
    setSnapshotIntegrity(null);
    setShowTamperHashes(false);
    setImportError(null);
    setStatusAnnouncement("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setErrorMsg(null);
    setIsComposerExpanded(true);
  };

  const markWorkspaceEdited = () => {
    setHasUserEdits(true);
    setSnapshotIntegrity((prev) =>
      prev && prev.status !== "tampered" ? null : prev
    );
  };

  const handleSaveSnapshot = async () => {
    if (
      isSavingSnapshot ||
      !editableBrief ||
      revisions.length === 0 ||
      isViewingOlderRevision
    ) {
      return;
    }

    setIsSavingSnapshot(true);
    setImportError(null);
    try {
      const { envelope, filename, seal } = await createSealedSnapshotEnvelope({
        revisions,
        activeRevisionIndex,
        brief: editableBrief,
        questions,
      });

      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      setSnapshotIntegrity({
        status: "sealed",
        sealCode: seal.seal_code,
        expectedSha256: seal.sha256,
        computedSha256: seal.sha256,
        sealedAt: envelope.sealed_at,
      });
      setShowTamperHashes(false);
      setStatusAnnouncement(
        `Saved sealed snapshot ${filename} with seal ${seal.seal_code}.`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Failed to save snapshot."
      );
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  const handleComputeSealForPrint =
    async (): Promise<SnapshotIntegrityState | null> => {
      if (!editableBrief || revisions.length === 0) return null;
      try {
        const payloadJson = buildCanonicalPayloadJson({
          revisions,
          activeRevisionIndex,
          brief: editableBrief,
          questions,
        });
        const seal = await computeBriefSeal(payloadJson);
        const state: SnapshotIntegrityState = {
          status: "sealed",
          sealCode: seal.seal_code,
          expectedSha256: seal.sha256,
          computedSha256: seal.sha256,
        };
        setSnapshotIntegrity(state);
        return state;
      } catch {
        return null;
      }
    };

  const handleImportSnapshotChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    abortControllerRef.current?.abort();
    setIsAnalyzing(false);
    setImportError(null);
    setErrorMsg(null);

    try {
      const parsed = await parseAndVerifySnapshotFile(file);
      const targetIdx = parsed.payload.activeRevisionIndex;
      const targetRev = parsed.payload.revisions[targetIdx];
      const latestSection =
        targetRev.sections[targetRev.sections.length - 1] ?? {
          label: "Round 1",
          start: 0,
          end: targetRev.canonicalText.length,
        };
      const conflictText =
        targetRev.sections.length >= 2
          ? targetRev.canonicalText.slice(
              latestSection.start,
              latestSection.end
            )
          : targetRev.canonicalText;
      const conflictOffset =
        targetRev.sections.length >= 2 ? latestSection.start : 0;

      const [{ vagueScan, contradictions }, liveReadinessRes] =
        await Promise.all([
          scanVagueAndContradictions({
            fullText: targetRev.canonicalText,
            conflictText,
            conflictOffset,
          }),
          computeLiveReadiness(
            targetRev.wasmResult.verification,
            parsed.payload.brief
          ),
        ]);

      const refreshedWasm: WasmVerificationResult = {
        ...targetRev.wasmResult,
        vagueScan,
        contradictions,
        readiness: liveReadinessRes,
      };

      const refreshedRevisions = parsed.payload.revisions.map((r, idx) =>
        idx === targetIdx ? { ...r, wasmResult: refreshedWasm } : r
      );

      setRevisions(refreshedRevisions);
      setActiveRevisionIndex(targetIdx);
      setAnalyzedText(targetRev.canonicalText);
      setApiMeta({
        mode: targetRev.mode,
        model: targetRev.model,
        fallback_reason: targetRev.fallback_reason,
      });
      setWasmResult(refreshedWasm);
      setLiveReadiness(liveReadinessRes);
      setEditableBrief(parsed.payload.brief);
      setQuestions(parsed.payload.questions);
      setHasUserEdits(false);
      setConfirmDiscard(false);
      setIsComposerExpanded(false);
      setIsReplyComposerOpen(false);
      setActiveHighlight(null);
      setHoveredSpan(null);
      setReqFilter("All");
      setMobileTab("brief");

      const nextIntegrity: SnapshotIntegrityState = {
        status: parsed.status,
        sealCode: parsed.envelope.seal_code,
        expectedSha256: parsed.sealResult.expected_sha256,
        computedSha256: parsed.sealResult.computed_sha256,
        sealedAt: parsed.envelope.sealed_at,
      };
      setSnapshotIntegrity(nextIntegrity);
      setShowTamperHashes(parsed.status === "tampered");
      setStatusAnnouncement(
        parsed.status === "verified"
          ? `Verified snapshot loaded with seal ${parsed.envelope.seal_code}.`
          : "Warning: Integrity seal mismatch detected in loaded snapshot."
      );
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : "Failed to open .verba.json snapshot."
      );
    }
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
    markWorkspaceEdited();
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
    markWorkspaceEdited();
    setAddedVagueKeys((prev) => [...prev, key]);
    setQuestionNotice(`Added ${item.category} conflict question to Questions.`);
    window.setTimeout(() => {
      setQuestionNotice((cur) =>
        cur?.includes(`${item.category} conflict`) ? null : cur
      );
    }, 2600);
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#101B2D]">
      <div className="no-print">
        {/* Hidden file input for portable .verba.json snapshot import */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportSnapshotChange}
          className="sr-only"
          aria-label="Open .verba.json snapshot file"
        />

        {/* Editorial Full-Width White Navbar */}
        <header className="border-b border-[#E2E8F0] bg-[#FFFFFF]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <VerbaMark size={28} />
                <h1 className="font-editorial text-2xl font-semibold leading-none tracking-[-0.025em] text-[#101B2D] sm:text-[1.85rem]">
                  Verba
                </h1>
              </div>
              <span
                aria-hidden="true"
                className="hidden h-5 w-px bg-[#E2E8F0] sm:inline-block"
              />
              <p className="text-xs font-medium text-[#475569] sm:text-[13px]">
                Quote-verified client briefs · Zero invented scope
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                title={
                  isWasmReady
                    ? "Local Rust/WebAssembly verification core is warmed and ready"
                    : "Initializing local Rust/WebAssembly verification core"
                }
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono-telemetry text-[11px] text-[#475569]"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isWasmReady ? "bg-[#22C7A5]" : "bg-[#F59E0B]"
                  }`}
                />
                <span>
                  {isWasmReady
                    ? "verba-core.wasm · local"
                    : "verba-core.wasm · init"}
                </span>
              </span>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F5F7FB]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                Open .verba.json
              </button>

              {hasResult && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsReplyComposerOpen((o) => !o)}
                    className={`verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      isReplyComposerOpen
                        ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                        : "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#2563EB] hover:bg-[#2563EB] hover:text-[#FFFFFF]"
                    }`}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    + Client Reply
                  </button>
                  {confirmDiscard ? (
                    <div className="verba-fade-in flex min-h-[36px] items-center gap-2 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1 text-xs">
                      <span className="font-semibold text-[#BE123C]">
                        Discard edits?
                      </span>
                      <button
                        type="button"
                        onClick={handleClear}
                        className="cursor-pointer rounded bg-[#BE123C] px-2.5 py-0.5 font-semibold text-[#FFFFFF] hover:bg-[#9F1239]"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscard(false)}
                        className="cursor-pointer rounded border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-0.5 font-medium text-[#101B2D] hover:bg-[#F1F5F9]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestNewMessage}
                      className="verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F5F7FB]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      New Message
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6 lg:px-8">
        {/* Editorial Hero (only on landing) */}
        {!hasResult && (
          <section aria-label="Value Proposition" className="max-w-4xl">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">
              Deterministic Brief Verification · Rust / WASM
            </div>
            <h2 className="font-editorial mt-1 text-[1.7rem] font-semibold leading-[1.12] tracking-[-0.02em] text-[#101B2D] sm:text-[2.15rem]">
              Turn messy client messages into{" "}
              <em className="italic text-[#2563EB]">quote-verified</em> project
              briefs.
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              Paste raw chats or emails—Rust/WASM audits every claim against verbatim client quotes and flags vague terms locally.
            </p>
          </section>
        )}

        {/* Composer + Sample Requests (collapses into compact single-row preview bar once results load) */}
        {hasResult && !isComposerExpanded ? (
          <section
            aria-label="Client Request Preview"
            className="verba-sheet flex items-center justify-between gap-3 rounded-xl px-4 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#101B2D]">
                Input
              </span>
              <p className="truncate text-sm text-[#475569]">
                {analyzedText}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsComposerExpanded(true)}
              className="verba-interactive inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F5F7FB]"
            >
              <PencilLine className="h-3.5 w-3.5 text-[#2563EB]" />
              Edit message
            </button>
          </section>
        ) : (
          <section
            aria-label="Client Request Input"
            className="verba-sheet overflow-hidden rounded-2xl"
          >
            {/* Architectural Composer Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 sm:px-5">
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor="client-message-input"
                  className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#101B2D]"
                >
                  Client Message
                </label>
                <span className="hidden items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-0.5 font-mono-telemetry text-[10px] font-medium text-[#475569] sm:inline-flex">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isWasmReady ? "bg-[#22C7A5]" : "bg-[#F59E0B]"
                    }`}
                  />
                  {isWasmReady ? "WASM Local Ready" : "WASM Loading"}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="rounded-full border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-0.5 font-mono-telemetry text-[11px] font-medium text-[#475569]">
                  {inputText.length.toLocaleString()} /{" "}
                  {MAX_INPUT_CHARS.toLocaleString()}
                </span>
                {hasResult && (
                  <button
                    type="button"
                    onClick={() => setIsComposerExpanded(false)}
                    className="cursor-pointer text-xs font-medium text-[#2563EB] underline underline-offset-2 hover:text-[#1D4ED8]"
                  >
                    Collapse
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3 p-4 sm:p-5">
              <textarea
                id="client-message-input"
                rows={3}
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
                className="verba-scroll verba-interactive w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-[15px] leading-relaxed text-[#101B2D] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              />

              {/* Annotated Quick Sample Cards (2x2 Grid) + Primary CTA */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#64748B]">
                    Annotated Samples — click to load &amp; verify
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SAMPLE_REQUESTS.map((sample) => {
                    const isSelected =
                      activeSampleId === sample.id ||
                      (inputText.trim().length > 0 &&
                        inputText.trim() === sample.text.trim());
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        disabled={isAnalyzing}
                        onClick={() => handleAnalyze(sample.text, sample.id)}
                        title={sample.summary}
                        className={`verba-interactive group flex cursor-pointer flex-col justify-between gap-1.5 rounded-xl border px-3.5 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
                          isSelected
                            ? "border-[#2563EB] bg-[#EFF6FF] ring-1 ring-[#2563EB]/20"
                            : "border-[#E2E8F0] bg-[#FFFFFF] hover:-translate-y-[1px] hover:border-[#94A3B8] hover:bg-[#F8FAFC]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold uppercase tracking-wider ${
                              isSelected
                                ? "border-[#BFDBFE] bg-[#FFFFFF] text-[#1D4ED8]"
                                : "border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]"
                            }`}
                          >
                            {sample.badge}
                          </span>
                          <ArrowRight
                            aria-hidden="true"
                            className={`h-3.5 w-3.5 transition-transform duration-150 ${
                              isSelected
                                ? "translate-x-0.5 text-[#2563EB]"
                                : "text-[#94A3B8] group-hover:translate-x-0.5 group-hover:text-[#2563EB]"
                            }`}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#101B2D]">
                            {sample.label}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] italic text-[#475569]">
                            {sample.snippet}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {sample.signals.map((sig) => (
                            <span
                              key={sig.label}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono-telemetry text-[10px] font-medium ${
                                sig.tone === "maroon"
                                  ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                                  : sig.tone === "amber"
                                  ? "border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]"
                                  : "border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]"
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-full ${
                                  sig.tone === "maroon"
                                    ? "bg-[#E11D48]"
                                    : sig.tone === "amber"
                                    ? "bg-[#F59E0B]"
                                    : "bg-[#64748B]"
                                }`}
                              />
                              {sig.label}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 pt-0.5">
                  <span className="hidden items-center gap-1 text-[11px] text-[#64748B] sm:inline-flex">
                    <kbd className="rounded border border-[#E2E8F0] bg-[#F1F5F9] px-1.5 py-0.5 font-mono-telemetry text-[10px] font-semibold text-[#475569]">
                      Ctrl ↵
                    </kbd>
                  </span>

                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => handleAnalyze()}
                    className="verba-cta-primary verba-interactive inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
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
              </div>

              {isAnalyzing && (
                <div
                  aria-live="polite"
                  className="verba-fade-in flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-2 text-xs"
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
                          <span className="text-[#94A3B8]" aria-hidden="true">
                            →
                          </span>
                        )}
                        <span
                          className={
                            active
                              ? "font-semibold text-[#2563EB]"
                              : done
                              ? "font-medium text-[#0B6E5B]"
                              : "text-[#64748B]"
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
                  className="flex items-center gap-2 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-sm text-[#BE123C]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>

            {/* Built-in Bottom Status Bar: Local Rust Pre-Scan */}
            <div
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-[11px] text-[#475569] sm:px-5"
            >
              {preflightState ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#101B2D]">
                      Local Rust Pre-Scan
                    </span>
                    <span aria-hidden="true">·</span>
                    {preflightState.scan.vague_count === 0 &&
                    preflightState.scan.contradiction_count === 0 ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#0B6E5B]">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-[#22C7A5]"
                        />
                        No vague phrases or conflicts detected
                      </span>
                    ) : (
                      <>
                        {preflightState.scan.vague_count > 0 && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#B45309]">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full bg-[#F59E0B]"
                            />
                            {preflightState.scan.vague_count} vague{" "}
                            {preflightState.scan.vague_count === 1
                              ? "phrase"
                              : "phrases"}
                          </span>
                        )}
                        {preflightState.scan.contradiction_count > 0 && (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#BE123C]">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full bg-[#E11D48]"
                            />
                            {preflightState.scan.contradiction_count}{" "}
                            {preflightState.scan.conflict_categories.join(
                              " & "
                            )}{" "}
                            {preflightState.scan.contradiction_count === 1
                              ? "conflict"
                              : "conflicts"}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <span className="font-mono-telemetry font-medium text-[#101B2D]">
                    {preflightState.executionMs.toFixed(2)} ms
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#475569]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[#22C7A5]"
                    />
                    <strong className="font-semibold text-[#101B2D]">
                      Local Rust Pre-Scan
                    </strong>{" "}
                    · Instant &lt;1 ms ambiguity &amp; conflict check as you type
                  </span>
                  <span className="font-mono-telemetry text-[#64748B]">
                    Ready
                  </span>
                </>
              )}
            </div>
          </section>
        )}

        {importError && (
          <div
            role="alert"
            className="verba-fade-in flex items-center justify-between gap-2 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm text-[#BE123C]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{importError}</span>
            </div>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="cursor-pointer text-xs font-semibold underline underline-offset-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Calm Staged Skeleton Workspace while /api/analyze is in flight */}
        {isAnalyzing && !hasResult && (
          <section
            aria-label="Preparing Verified Workspace"
            className="verba-fade-in space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1E293B] bg-[#101B2D] px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2">
                <div className="h-6 w-36 rounded-full bg-white/15" />
                <div className="h-6 w-28 rounded-full bg-white/15" />
                <div className="h-6 w-32 rounded-full bg-white/15" />
              </div>
              <div className="h-7 w-24 rounded-lg bg-white/25" />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="verba-sheet rounded-xl p-5 lg:col-span-5">
                <div className="verba-skeleton-line h-5 w-36 rounded" />
                <div className="mt-4 space-y-2.5 border-l-2 border-[#E2E8F0] pl-3.5">
                  <div className="verba-skeleton-line h-3.5 w-11/12 rounded" />
                  <div className="verba-skeleton-line h-3.5 w-full rounded" />
                  <div className="verba-skeleton-line h-3.5 w-4/5 rounded" />
                  <div className="verba-skeleton-line h-3.5 w-9/12 rounded" />
                </div>
              </div>
              <div className="space-y-4 lg:col-span-7">
                <div className="verba-sheet rounded-xl p-5">
                  <div className="verba-skeleton-line h-5 w-48 rounded" />
                  <div className="mt-4 space-y-3">
                    <div className="verba-skeleton-line h-14 w-full rounded-lg" />
                    <div className="verba-skeleton-line h-14 w-full rounded-lg" />
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Executive 3-Step Trust Strip */}
        {!hasResult && !isAnalyzing && (
          <section
            aria-label="How Verba works"
            className="verba-sheet grid grid-cols-1 divide-y divide-[#E2E8F0] rounded-2xl sm:grid-cols-3 sm:divide-x sm:divide-y-0"
          >
            <div className="flex items-start gap-3.5 p-4 sm:p-5">
              <span className="font-editorial font-mono-telemetry text-xl font-semibold leading-none text-[#2563EB]">
                01
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#101B2D]">
                    Paste raw request
                  </h3>
                  <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 font-mono-telemetry text-[10px] font-medium text-[#475569]">
                    &lt;1 ms local
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Drop in any WhatsApp chat, email, or note—pre-scanned locally
                  before any API call.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 p-4 sm:p-5">
              <span className="font-editorial font-mono-telemetry text-xl font-semibold leading-none text-[#2563EB]">
                02
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#101B2D]">
                    Extract structured draft
                  </h3>
                  <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 font-mono-telemetry text-[10px] font-medium text-[#475569]">
                    Zod + LLM
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Separates confirmed requirements, unstated TBC fields, and
                  blocking client questions.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 p-4 sm:p-5">
              <span className="font-editorial font-mono-telemetry text-xl font-semibold leading-none text-[#2563EB]">
                03
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#101B2D]">
                    Rust/WASM verifies quotes
                  </h3>
                  <span className="rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-2 py-0.5 font-mono-telemetry text-[10px] font-medium text-[#475569]">
                    SHA-256 Seal
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Downgrades ungrounded claims, pins UTF-16 spans, and seals
                  portable snapshots.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Results Workspace */}
        {hasResult && wasmResult && editableBrief && apiMeta && (
          <>
            <span className="sr-only" aria-live="polite">
              {statusAnnouncement ? `${statusAnnouncement} ` : ""}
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
                className="verba-fade-in rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] p-4 shadow-xs"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquarePlus className="h-4 w-4 text-[#2563EB]" />
                    <h2 className="font-editorial text-base font-semibold text-[#101B2D]">
                      Add Client Reply (Round{" "}
                      {(revisions[revisions.length - 1]?.roundNumber ?? 1) + 1})
                    </h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleLoadSampleReply}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-1 text-xs font-medium text-[#101B2D] transition hover:border-[#94A3B8] hover:bg-[#E2E8F0]"
                    >
                      <Sparkles className="h-3 w-3 text-[#2563EB]" />
                      Load Sample Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsReplyComposerOpen(false)}
                      className="cursor-pointer text-xs font-medium text-[#64748B] underline underline-offset-2 hover:text-[#101B2D]"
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
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm leading-relaxed text-[#101B2D] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none"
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
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span>Tip: Ctrl/Cmd + Enter to analyze revision</span>
                      <span
                        className={`font-mono-telemetry ${
                          overLimit ? "font-semibold text-[#BE123C]" : ""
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
                    className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-[#475569]"
                  >
                    <span className="font-semibold text-[#101B2D]">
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
                        <span className="font-medium text-[#BE123C]">
                          {replyPreflight.scan.contradiction_count} conflict
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-telemetry text-[#64748B]">
                      {replyPreflight.executionMs.toFixed(2)} ms
                    </span>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={handleAnalyzeReply}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-[#FFFFFF] transition hover:bg-[#1D4ED8] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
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
                    className="verba-fade-in mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F1F5F9] px-3 py-2 text-xs"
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
                            <span className="text-[#94A3B8]" aria-hidden="true">
                              →
                            </span>
                          )}
                          <span
                            className={
                              active
                                ? "font-semibold text-[#2563EB]"
                                : done
                                ? "font-medium text-[#0B6E5B]"
                                : "text-[#64748B]"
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
                    className="mt-3 flex items-center gap-2 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs text-[#BE123C]"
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

            {/* Snapshot Integrity Strip (only when sealed or imported) */}
            {snapshotIntegrity && (
              <section
                aria-label="Snapshot Integrity Status"
                className={`verba-fade-in rounded-xl border px-4 py-2.5 text-xs ${
                  snapshotIntegrity.status === "tampered"
                    ? "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
                    : "border-[#99E9D5] bg-[#ECFDF8] text-[#0B6E5B]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {snapshotIntegrity.status === "tampered" ? (
                      <>
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span className="font-semibold">
                          Integrity seal mismatch — this snapshot was modified
                          after export
                        </span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>
                            {snapshotIntegrity.status === "verified"
                              ? "Verified snapshot"
                              : "Sealed snapshot"}
                          </strong>{" "}
                          · Seal{" "}
                          <span className="font-mono-telemetry font-semibold">
                            {snapshotIntegrity.sealCode}
                          </span>{" "}
                          · Checked locally in Rust/WASM
                        </span>
                      </>
                    )}
                  </div>

                  {snapshotIntegrity.status === "tampered" && (
                    <button
                      type="button"
                      onClick={() => setShowTamperHashes((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#FECDD3] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-semibold text-[#BE123C] hover:bg-[#FFF1F2]"
                    >
                      {showTamperHashes ? (
                        <>
                          Hide hashes <ChevronUp className="h-3 w-3" />
                        </>
                      ) : (
                        <>
                          Inspect hashes <ChevronDown className="h-3 w-3" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                {snapshotIntegrity.status === "tampered" &&
                  showTamperHashes && (
                    <div className="mt-2.5 space-y-1.5 border-t border-[#FECDD3] pt-2 text-[11px]">
                      <p className="text-[#BE123C]">
                        Caution: Loaded in flagged read-only review state because
                        the cryptographic SHA-256 digest does not match the
                        original seal.
                      </p>
                      <div className="font-mono-telemetry break-all">
                        <strong>Expected:</strong>{" "}
                        {snapshotIntegrity.expectedSha256}
                      </div>
                      <div className="font-mono-telemetry break-all">
                        <strong>Computed:</strong>{" "}
                        {snapshotIntegrity.computedSha256}
                      </div>
                    </div>
                  )}
              </section>
            )}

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
                className="verba-fade-in flex items-center justify-between gap-2 rounded-lg border border-[#99E9D5] bg-[#ECFDF8] px-3 py-2 text-xs font-medium text-[#0B6E5B]"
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

            {/* Mobile-only sticky segmented tabs (zero drawer overlap) */}
            <div
              role="tablist"
              aria-label="Workspace Sections"
              className="sticky top-2 z-20 grid grid-cols-3 gap-1 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9]/95 p-1 shadow-xs backdrop-blur-[2px] lg:hidden"
            >
              {(
                [
                  {
                    id: "source",
                    label: "Source",
                    count: wasmResult.vagueScan.count,
                  },
                  {
                    id: "brief",
                    label: "Brief",
                    count: wasmResult.verification.summary.total_requirements,
                  },
                  {
                    id: "questions",
                    label: "Questions",
                    count: unansweredQuestionCount,
                  },
                ] as const
              ).map((tab) => {
                const active = mobileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMobileTab(tab.id)}
                    className={`verba-interactive flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border-b-2 px-2 py-2 text-xs font-semibold ${
                      active
                        ? "border-[#2563EB] bg-[#FFFFFF] text-[#2563EB] shadow-xs"
                        : "border-transparent text-[#475569] hover:bg-[#FFFFFF]/70"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono-telemetry text-[10px] ${
                        active
                          ? "bg-[#EFF6FF] text-[#1D4ED8]"
                          : "bg-[#E2E8F0] text-[#475569]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
              {/* Left Column: Pinned Original Message */}
              <div
                className={`verba-fade-in verba-stagger-1 lg:col-span-5 lg:sticky lg:top-6 ${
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
                    className="verba-sheet verba-fade-in verba-stagger-2 rounded-xl"
                  >
                    <header className="space-y-2.5 rounded-t-xl border-b border-[#E2E8F0] bg-[#F1F5F9] px-4 py-3.5 sm:px-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-editorial text-lg font-semibold tracking-[-0.015em] text-[#101B2D]">
                          Extracted Requirements
                        </h2>
                        <span className="font-mono-telemetry text-xs text-[#64748B]">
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
                                  ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                                  : isDimmed
                                  ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] hover:border-[#94A3B8] hover:text-[#101B2D]"
                                  : "border-[#E2E8F0] bg-[#FFFFFF] text-[#101B2D] hover:border-[#94A3B8] hover:bg-[#F5F7FB]"
                              }`}
                            >
                              <span>{pill.label}</span>
                              <span
                                className={`font-mono-telemetry text-[11px] ${
                                  active ? "text-[#FFFFFF]/85" : "opacity-75"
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
                          <div className="px-4 py-8 text-center text-sm text-[#64748B]">
                            No requirements match the{" "}
                            <span className="font-semibold text-[#101B2D]">
                              {reqFilter}
                            </span>{" "}
                            filter.
                          </div>
                        );
                      }

                      return (
                        <ul className="divide-y divide-[#E2E8F0]">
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

                            const borderAccent =
                              req.status === "Confirmed"
                                ? "border-l-[#22C7A5]"
                                : req.status === "Unclear"
                                ? "border-l-[#F59E0B]"
                                : "border-l-[#E11D48]";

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
                                className={`verba-interactive border-l-[3px] ${borderAccent} p-4 sm:px-5 ${
                                  isSelected
                                    ? "bg-[#EFF6FF]/70 ring-1 ring-inset ring-[#2563EB]/30"
                                    : isHovered
                                    ? "bg-[#F8FAFC]"
                                    : ""
                                }`}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                                      {req.category}
                                    </span>
                                    <h3 className="mt-0.5 text-[15.5px] font-semibold tracking-[-0.01em] text-[#101B2D]">
                                      {req.title}
                                    </h3>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {req.downgraded_by_guardrail && (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-[#FECDD3] bg-[#BE123C] px-2.5 py-0.5 text-[11px] font-semibold text-[#FFFFFF]">
                                        <ShieldAlert className="h-3 w-3" />
                                        Downgraded from {req.original_status}
                                      </span>
                                    )}
                                    {req.numeric_mismatch && (
                                      <span className="inline-flex items-center rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#BE123C]">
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
                                  <p className="mt-1.5 text-sm text-[#475569]">
                                    {req.note}
                                  </p>
                                )}

                                {req.guardrail_reason && (
                                  <p className="mt-1.5 rounded-md border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-1.5 text-xs text-[#BE123C]">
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
                                            ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                                            : "border-[#E2E8F0] bg-[#F8FAFC] text-[#101B2D] hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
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
                                      <span className="inline-block rounded-md border border-dashed border-[#FECDD3] bg-[#FFF1F2]/70 px-2.5 py-1 text-xs italic text-[#BE123C]">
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
                    readOnly={
                      isViewingOlderRevision ||
                      snapshotIntegrity?.status === "tampered"
                    }
                    sealInfo={snapshotIntegrity}
                    isSavingSnapshot={isSavingSnapshot}
                    onSaveSnapshot={handleSaveSnapshot}
                    onComputeSealForPrint={handleComputeSealForPrint}
                    onChange={(nextBrief) => {
                      if (
                        isViewingOlderRevision ||
                        snapshotIntegrity?.status === "tampered"
                      ) {
                        return;
                      }
                      setEditableBrief(nextBrief);
                      markWorkspaceEdited();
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
                    sealCode={
                      snapshotIntegrity && snapshotIntegrity.status !== "tampered"
                        ? snapshotIntegrity.sealCode
                        : undefined
                    }
                    readOnly={
                      isViewingOlderRevision ||
                      snapshotIntegrity?.status === "tampered"
                    }
                    onChange={(nextQuestions) => {
                      if (
                        isViewingOlderRevision ||
                        snapshotIntegrity?.status === "tampered"
                      ) {
                        return;
                      }
                      setQuestions(nextQuestions);
                      markWorkspaceEdited();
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
          sealInfo={snapshotIntegrity}
        />
      )}
    </div>
  );
}
