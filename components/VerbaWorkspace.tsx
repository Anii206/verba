"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Loader2,
  Lock,
  MessageSquarePlus,
  PencilLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import {
  BriefEditor,
  ClientQuestionsPanel,
  PrintBriefSheet,
} from "@/components/BriefEditor";
import { GuardrailAuditDrawer } from "@/components/GuardrailAuditDrawer";
import { GuardrailBar } from "@/components/GuardrailBar";
import { LandingProofPreview } from "@/components/LandingProofPreview";
import { RevisionDiffPanel } from "@/components/RevisionDiffPanel";
import {
  SourceHighlighter,
  type HighlightTarget,
} from "@/components/SourceHighlighter";
import { ThemeToggle } from "@/components/ThemeToggle";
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
  const [hoveredSampleId, setHoveredSampleId] = useState<string | null>(null);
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
  const [mobileSwapActive, setMobileSwapActive] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reqCardRefs = useRef<Record<number, HTMLLIElement | null>>({});

  const hasResult = Boolean(
    wasmResult && editableBrief && apiMeta && analyzedText
  );
  const hoveredSample =
    SAMPLE_REQUESTS.find((s) => s.id === hoveredSampleId) ?? null;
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

  const handleSelectMobileTab = (tab: MobileTab) => {
    setMobileTab(tab);
    setMobileSwapActive(false);
    window.requestAnimationFrame(() => setMobileSwapActive(true));
  };

  const focusSpanInSource = (target: HighlightTarget) => {
    setActiveHighlight({ ...target, pulseKey: Date.now() });
    handleSelectMobileTab("source");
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
    <div className="relative z-10 min-h-screen bg-transparent text-[#11131D] dark:text-[#F8F8FA]">
      {!hasResult && <AmbientBackdrop />}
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

        {/* Neo-Minimalist Sticky Frosted Masthead */}
        <header className="sticky top-0 z-30 border-b border-[#11131D]/[0.06] bg-white/65 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#09090B]/75">
          <div
            className={
              hasResult
                ? "mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8"
                : "mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8 lg:px-10"
            }
          >
            <div className="flex items-center gap-3">
              <VerbaMark size={28} />
              <h1 className="flex items-baseline text-2xl leading-none tracking-[-0.03em] sm:text-[1.75rem]">
                <span className="relative font-bold text-[#11131D] dark:text-[#FFFFFF]">
                  Verba
                  <span
                    aria-hidden="true"
                    className="ml-0.5 inline-block h-1.5 w-1.5 -translate-y-3 rounded-full bg-[#F5A623]"
                  />
                </span>
                <span className="ml-1.5 font-normal text-[#C4C9D4] dark:text-[#71717A]">
                  Briefs
                </span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                title={
                  isWasmReady
                    ? "Local Rust/WebAssembly verification core is warmed and ready"
                    : "Initializing local Rust/WebAssembly verification core"
                }
                className="verba-glass-pill inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 font-mono-telemetry text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA]"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isWasmReady ? "bg-[#22C55E] verba-live-dot" : "bg-[#F5A623]"
                  }`}
                />
                <span>verba-core.wasm</span>
              </span>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="verba-glass-pill verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#11131D] hover:bg-white/95 dark:text-[#F8F8FA] dark:hover:bg-[#27272F]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                Open .verba.json
              </button>

              <ThemeToggle />

              {hasResult && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsReplyComposerOpen((o) => !o)}
                    className="verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-[#11131D] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5 text-[#F5A623]" />
                    + Client Reply
                  </button>
                  {confirmDiscard ? (
                    <div className="verba-fade-in flex min-h-[36px] items-center gap-2 rounded-full bg-[#FFF1F2] px-3.5 py-1 text-xs dark:border dark:border-rose-500/30 dark:bg-rose-500/15">
                      <span className="font-semibold text-[#9F1239] dark:text-rose-200">
                        Discard edits?
                      </span>
                      <button
                        type="button"
                        onClick={handleClear}
                        className="cursor-pointer rounded-full bg-[#E11D48] px-2.5 py-0.5 font-semibold text-[#FFFFFF] hover:bg-[#9F1239]"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDiscard(false)}
                        className="cursor-pointer rounded-full bg-[#FFFFFF] px-2.5 py-0.5 font-medium text-[#11131D] hover:bg-[#F2F3F6] dark:bg-[#1A1A20] dark:text-[#F8F8FA] dark:hover:bg-[#27272F]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestNewMessage}
                      className="verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-[#F2F3F6] px-3.5 py-1.5 text-xs font-medium text-[#11131D] hover:bg-[#E7E9EE] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                      New Message
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </header>

        <main
          className={
            hasResult
              ? "mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8"
              : "mx-auto max-w-[1220px] px-5 pt-10 pb-20 sm:px-8 lg:px-10"
          }
        >
        {/* 2-Column Flagship Landing Stage */}
        {!hasResult && !isAnalyzing && (
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-14">
            {/* Left Column (1.08fr) — Pure Action Stage */}
            <div>
              <section
                aria-label="Value Proposition"
                className="verba-enter verba-delay-1 mb-7 max-w-xl"
              >
                <h2 className="text-[1.85rem] font-semibold leading-[1.15] tracking-[-0.03em] sm:text-[2.35rem]">
                  <span className="block text-[#11131D] dark:text-[#FFFFFF]">
                    Turn messy client messages
                  </span>
                  <span className="block font-normal text-[#9CA3AF] dark:text-[#71717A]">
                    into deterministic, quote-verified
                  </span>
                  <span className="block text-[#11131D] dark:text-[#FFFFFF]">project briefs.</span>
                </h2>
              </section>

              <section
                aria-label="Client Request Input"
                className="verba-glass-light verba-enter verba-delay-2 rounded-[28px] p-6 sm:p-7"
              >
                <div className="mb-3.5 flex items-center justify-between gap-3">
                  <label
                    htmlFor="client-message-input"
                    className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]"
                  >
                    Client message
                  </label>

                  <span className="font-mono-telemetry text-xs text-[#9CA3AF] dark:text-[#71717A]">
                    {inputText.length.toLocaleString()} /{" "}
                    {MAX_INPUT_CHARS.toLocaleString()}
                  </span>
                </div>

                <textarea
                  id="client-message-input"
                  rows={5}
                  maxLength={MAX_INPUT_CHARS}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      (e.ctrlKey || e.metaKey) &&
                      e.key === "Enter" &&
                      !isAnalyzing
                    ) {
                      e.preventDefault();
                      handleAnalyze();
                    }
                  }}
                  placeholder="Paste a WhatsApp message, email, or messy project note here..."
                  className="verba-scroll verba-interactive min-h-[148px] w-full rounded-[18px] border border-[#11131D]/[0.08] bg-white/75 p-4 text-[15px] leading-relaxed text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50 dark:focus:bg-[#16161B] sm:p-5"
                />

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Stateless · Local Rust/WASM
                  </span>

                  <div className="flex items-center gap-3">
                    <span className="hidden items-center gap-1 text-[11px] text-[#9CA3AF] dark:text-[#71717A] sm:inline-flex">
                      <kbd className="rounded-full bg-[#F2F3F6] px-2.5 py-0.5 font-mono-telemetry text-[10px] font-semibold text-[#6B7280] dark:bg-[#1A1A20] dark:text-[#A1A1AA]">
                        Ctrl ↵
                      </kbd>
                    </span>

                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => handleAnalyze()}
                      className="group verba-cta-primary verba-interactive inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold hover:-translate-y-[1px] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span>Verify &amp; Extract Brief</span>
                      <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px]" />
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 flex items-center gap-2 rounded-[16px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Dynamic Local Rust Pre-Scan Strip (only rendered when >= 15 chars entered) */}
                {preflightState && (
                  <div
                    aria-live="polite"
                    className="verba-obsidian-surface verba-glass-obsidian verba-reveal-down mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[18px] px-4 py-2.5 text-[11px] text-[#D1D5DB]"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#FFFFFF]">
                        Local Rust Pre-Scan
                      </span>
                      <span className="text-[#6B7280]" aria-hidden="true">
                        ·
                      </span>
                      {preflightState.scan.vague_count === 0 &&
                      preflightState.scan.contradiction_count === 0 ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#ECFDF5]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-[#22C55E]"
                          />
                          No vague phrases or conflicts detected
                        </span>
                      ) : (
                        <>
                          {preflightState.scan.vague_count > 0 && (
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#FEF9EC]">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full bg-[#F5A623]"
                              />
                              {preflightState.scan.vague_count} vague{" "}
                              {preflightState.scan.vague_count === 1
                                ? "phrase"
                                : "phrases"}
                            </span>
                          )}
                          {preflightState.scan.contradiction_count > 0 && (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#FFF1F2]">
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
                    <span className="font-mono-telemetry font-medium text-[#FFFFFF]">
                      {preflightState.executionMs.toFixed(2)} ms
                    </span>
                  </div>
                )}
              </section>

              {/* Airy Try a sample 2x2 Grid */}
              <section
                aria-label="Quick Samples"
                className="verba-enter verba-delay-3 mt-7"
              >
                <h3 className="mb-3.5 text-sm font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                  Try a sample
                </h3>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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
                        onMouseEnter={() => setHoveredSampleId(sample.id)}
                        onMouseLeave={() => setHoveredSampleId(null)}
                        onFocus={() => setHoveredSampleId(sample.id)}
                        onBlur={() => setHoveredSampleId(null)}
                        onClick={() => handleAnalyze(sample.text, sample.id)}
                        title={sample.summary}
                        className={`group flex cursor-pointer items-center justify-between gap-3.5 rounded-[22px] p-4.5 text-left transition-all duration-200 ease-[var(--ease-tactile)] hover:-translate-y-[2px] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${
                          isSelected
                            ? "verba-obsidian-silk text-[#FFFFFF] shadow-[0_10px_28px_-10px_rgba(17,19,29,0.45)]"
                            : "verba-glass-light text-[#11131D] hover:border-black/[0.14] hover:bg-white/85 hover:shadow-[0_12px_32px_-12px_rgba(17,19,29,0.14)] dark:text-[#F8F8FA] dark:hover:border-white/[0.18] dark:hover:bg-[#1B1B22]/90"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`truncate text-[14.5px] font-semibold tracking-[-0.01em] ${
                              isSelected ? "text-[#FFFFFF]" : "text-[#11131D] dark:text-[#F8F8FA]"
                            }`}
                          >
                            {sample.label}
                          </div>
                          <div
                            className={`mt-1 flex items-center gap-1.5 truncate text-[12.5px] ${
                              isSelected ? "text-[#D1D5DB]" : "text-[#6B7280] dark:text-[#A1A1AA]"
                            }`}
                          >
                            <span>{sample.badge}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5A623]"
                            />
                            <span className="truncate">
                              {sample.warningLabel}
                            </span>
                          </div>
                        </div>

                        <span
                          aria-hidden="true"
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-105 ${
                            isSelected
                              ? "bg-[#FFFFFF] text-[#11131D] dark:text-[#09090B]"
                              : "bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]"
                          }`}
                        >
                          {isSelected ? (
                            <Check className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px]" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Right Column (0.92fr) — Signature Obsidian & Frosted Glass Live Preview */}
            <div className="hidden lg:block lg:sticky lg:top-24">
              <LandingProofPreview
                hoveredSample={hoveredSample}
                inputText={inputText}
                preflightScan={preflightState?.scan ?? null}
              />
            </div>
          </div>
        )}

        {/* Expanded/Collapsed Composer inside Workspace or During Initial Analysis */}
        {(hasResult || isAnalyzing) &&
          (hasResult && !isComposerExpanded ? (
            <section
              aria-label="Client Request Preview"
              className="verba-sheet flex items-center justify-between gap-3 rounded-[20px] px-5 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="shrink-0 rounded-full bg-[#F2F3F6] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#11131D] dark:bg-[#1A1A20] dark:text-[#F8F8FA]">
                  Input
                </span>
                <p className="truncate text-sm text-[#6B7280] dark:text-[#A1A1AA]">
                  {analyzedText}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsComposerExpanded(true)}
                className="verba-interactive inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#F2F3F6] px-3.5 py-1.5 text-xs font-semibold text-[#11131D] hover:bg-[#E7E9EE] dark:bg-[#1A1A20] dark:text-[#F8F8FA] dark:hover:bg-[#27272F]"
              >
                <PencilLine className="h-3.5 w-3.5 text-[#11131D] dark:text-[#F8F8FA]" />
                Edit message
              </button>
            </section>
          ) : (
            <section
              aria-label="Client Request Input"
              className="verba-glass-light rounded-[28px] p-6 sm:p-7"
            >
              {/* Minimal Top Row */}
              <div className="mb-3.5 flex items-center justify-between gap-3">
                <label
                  htmlFor="client-message-input"
                  className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]"
                >
                  Client message
                </label>

                <div className="flex items-center gap-3">
                  <span className="font-mono-telemetry text-xs text-[#9CA3AF] dark:text-[#71717A]">
                    {inputText.length.toLocaleString()} /{" "}
                    {MAX_INPUT_CHARS.toLocaleString()}
                  </span>
                  {hasResult && (
                    <button
                      type="button"
                      onClick={() => setIsComposerExpanded(false)}
                      className="cursor-pointer text-xs font-medium text-[#11131D] underline underline-offset-2 hover:text-[#6B7280] dark:text-[#F8F8FA] dark:hover:text-[#A1A1AA]"
                    >
                      Collapse
                    </button>
                  )}
                </div>
              </div>

              <textarea
                id="client-message-input"
                rows={5}
                maxLength={MAX_INPUT_CHARS}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    (e.ctrlKey || e.metaKey) &&
                    e.key === "Enter" &&
                    !isAnalyzing
                  ) {
                    e.preventDefault();
                    handleAnalyze();
                  }
                }}
                placeholder="Paste a WhatsApp message, email, or messy project note here..."
                className="verba-scroll verba-interactive min-h-[148px] w-full rounded-[18px] border border-[#11131D]/[0.08] bg-white/75 p-4 text-[15px] leading-relaxed text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50 dark:focus:bg-[#16161B] sm:p-5"
              />

              {/* Clean Bottom Action Bar */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Stateless · Local Rust/WASM
                </span>

                <div className="flex items-center gap-3">
                  <span className="hidden items-center gap-1 text-[11px] text-[#9CA3AF] dark:text-[#71717A] sm:inline-flex">
                    <kbd className="rounded-full bg-[#F2F3F6] px-2.5 py-0.5 font-mono-telemetry text-[10px] font-semibold text-[#6B7280] dark:bg-[#1A1A20] dark:text-[#A1A1AA]">
                      Ctrl ↵
                    </kbd>
                  </span>

                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => handleAnalyze()}
                    className="verba-cta-primary verba-interactive inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <span>Verify &amp; Extract Brief</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {isAnalyzing && (
                <div
                  aria-live="polite"
                  className="verba-fade-in mt-4 flex flex-wrap items-center gap-2 rounded-[16px] bg-[#F2F3F6] px-4 py-2.5 text-xs dark:bg-[#1A1A20]"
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
                          <span className="text-[#9CA3AF] dark:text-[#71717A]" aria-hidden="true">
                            →
                          </span>
                        )}
                        <span
                          className={
                            active
                              ? "font-semibold text-[#11131D] dark:text-[#FFFFFF]"
                              : done
                              ? "font-medium text-[#065F46] dark:text-emerald-200"
                              : "text-[#6B7280] dark:text-[#A1A1AA]"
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
                  className="mt-4 flex items-center gap-2 rounded-[16px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </section>
          ))}

        {importError && (
          <div
            role="alert"
            className="verba-fade-in mt-6 flex items-center justify-between gap-2 rounded-[20px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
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
            className="verba-fade-in mt-8 space-y-6"
          >
            <div className="verba-glass-obsidian flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <div className="h-6 w-36 rounded-full bg-white/15" />
                <div className="h-6 w-28 rounded-full bg-white/15" />
                <div className="h-6 w-32 rounded-full bg-white/15" />
              </div>
              <div className="h-7 w-24 rounded-full bg-white/25" />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
              <div className="verba-sheet rounded-[24px] p-6 sm:p-7 lg:col-span-5">
                <div className="verba-skeleton-line h-5 w-36 rounded-full" />
                <div className="mt-4 space-y-2.5 border-l-2 border-black/[0.08] pl-3.5 dark:border-white/[0.08]">
                  <div className="verba-skeleton-line h-3.5 w-11/12 rounded-full" />
                  <div className="verba-skeleton-line h-3.5 w-full rounded-full" />
                  <div className="verba-skeleton-line h-3.5 w-4/5 rounded-full" />
                  <div className="verba-skeleton-line h-3.5 w-9/12 rounded-full" />
                </div>
              </div>
              <div className="space-y-6 lg:col-span-7">
                <div className="verba-sheet rounded-[24px] p-6 sm:p-7">
                  <div className="verba-skeleton-line h-5 w-48 rounded-full" />
                  <div className="mt-4 space-y-3">
                    <div className="verba-skeleton-line h-14 w-full rounded-[16px]" />
                    <div className="verba-skeleton-line h-14 w-full rounded-[16px]" />
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Aligned 3-Column 01 / 02 / 03 Strip */}
        {!hasResult && !isAnalyzing && (
          <section
            aria-label="How Verba works"
            className="verba-enter verba-delay-4 mt-16 grid grid-cols-1 gap-5 md:grid-cols-3"
          >
            <div className="verba-glass-light rounded-[24px] p-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#11131D] font-mono-telemetry text-xs font-semibold text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
                01
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                Paste raw request
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                Drop in any WhatsApp chat, email, or note—pre-scanned locally
                before any API call.
              </p>
            </div>
            <div className="verba-glass-light rounded-[24px] p-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#11131D] font-mono-telemetry text-xs font-semibold text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
                02
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                Extract structured draft
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                Separates confirmed requirements, unstated TBC fields, and
                blocking client questions.
              </p>
            </div>
            <div className="verba-glass-light rounded-[24px] p-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#11131D] font-mono-telemetry text-xs font-semibold text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
                03
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                Rust/WASM verifies quotes
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                Downgrades ungrounded claims, pins UTF-16 spans, and seals
                portable snapshots.
              </p>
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
                className="verba-fade-in verba-sheet rounded-[24px] p-5"
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquarePlus className="h-4 w-4 text-[#11131D] dark:text-[#F8F8FA]" />
                    <h2 className="text-base font-semibold tracking-[-0.015em] text-[#11131D] dark:text-[#F8F8FA]">
                      Add Client Reply (Round{" "}
                      {(revisions[revisions.length - 1]?.roundNumber ?? 1) + 1})
                    </h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleLoadSampleReply}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#F2F3F6] px-3 py-1 text-xs font-medium text-[#11131D] transition hover:bg-[#E7E9EE] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                    >
                      <Sparkles className="h-3 w-3 text-[#F5A623]" />
                      Load Sample Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsReplyComposerOpen(false)}
                      className="cursor-pointer text-xs font-medium text-[#6B7280] underline underline-offset-2 hover:text-[#11131D] dark:text-[#A1A1AA] dark:hover:text-[#F8F8FA]"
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
                  className="w-full rounded-[16px] border border-black/[0.06] bg-[#F6F6F8] p-3.5 text-sm leading-relaxed text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50 dark:focus:bg-[#16161B]"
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
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                      <span>Tip: Ctrl/Cmd + Enter to analyze revision</span>
                      <span
                        className={`font-mono-telemetry ${
                          overLimit ? "font-semibold text-[#9F1239] dark:text-rose-200" : ""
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
                    className="mt-2 flex flex-wrap items-center gap-1.5 rounded-[14px] bg-[#11131D] px-3.5 py-2 text-[11px] text-[#D1D5DB] dark:border dark:border-white/[0.1] dark:bg-[#16161C]"
                  >
                    <span className="font-semibold text-[#FFFFFF]">
                      Reply pre-scan
                    </span>
                    <span className="text-[#6B7280]" aria-hidden="true">·</span>
                    <span>
                      {replyPreflight.scan.vague_count} vague{" "}
                      {replyPreflight.scan.vague_count === 1
                        ? "phrase"
                        : "phrases"}
                    </span>
                    {replyPreflight.scan.contradiction_count > 0 && (
                      <>
                        <span className="text-[#6B7280]" aria-hidden="true">·</span>
                        <span className="font-medium text-[#FFF1F2]">
                          {replyPreflight.scan.contradiction_count} conflict
                        </span>
                      </>
                    )}
                    <span className="text-[#6B7280]" aria-hidden="true">·</span>
                    <span className="font-mono-telemetry text-[#FFFFFF]">
                      {replyPreflight.executionMs.toFixed(2)} ms
                    </span>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={handleAnalyzeReply}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#11131D] px-4.5 py-2 text-xs font-semibold text-[#FFFFFF] transition hover:bg-[#1E2233] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Comparing Revision...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-[#F5A623]" />
                        Analyze &amp; Compare Revision
                      </>
                    )}
                  </button>
                </div>

                {isAnalyzing && (
                  <div
                    aria-live="polite"
                    className="verba-fade-in mt-3 flex flex-wrap items-center gap-2 rounded-[14px] bg-[#F2F3F6] px-3 py-2 text-xs dark:bg-[#1A1A20]"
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
                            <span className="text-[#9CA3AF] dark:text-[#71717A]" aria-hidden="true">
                              →
                            </span>
                          )}
                          <span
                            className={
                              active
                                ? "font-semibold text-[#11131D] dark:text-[#FFFFFF]"
                                : done
                                ? "font-medium text-[#065F46] dark:text-emerald-200"
                                : "text-[#6B7280] dark:text-[#A1A1AA]"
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
                    className="mt-3 flex items-center gap-2 rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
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
                className={`verba-fade-in rounded-[20px] border px-4 py-3 text-xs ${
                  snapshotIntegrity.status === "tampered"
                    ? "border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                    : "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {snapshotIntegrity.status === "tampered" ? (
                      <>
                        <ShieldAlert className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
                        <span className="font-semibold">
                          Integrity seal mismatch — this snapshot was modified
                          after export
                        </span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5 shrink-0 text-[#16A34A] dark:text-emerald-400" />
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
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#FFFFFF] px-3 py-0.5 text-[11px] font-semibold text-[#9F1239] hover:bg-[#FFF1F2] dark:bg-[#1A1A20] dark:text-rose-200 dark:hover:bg-[#27272F]"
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
                    <div className="mt-2.5 space-y-1.5 border-t border-[#FECDD3] pt-2 text-[11px] dark:border-rose-500/30">
                      <p className="text-[#9F1239] dark:text-rose-200">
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
                className="verba-fade-in flex items-center justify-between gap-2 rounded-[18px] border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-medium text-[#065F46] dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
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

            {/* Mobile-only sticky segmented pill tabs (zero drawer overlap) */}
            <div
              role="tablist"
              aria-label="Workspace Sections"
              className="verba-glass-light sticky top-[106px] z-20 grid grid-cols-3 gap-1 rounded-full p-1 sm:top-[72px] lg:hidden"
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
                    onClick={() => handleSelectMobileTab(tab.id)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-semibold transition-all duration-200 ease-[var(--ease-tactile)] ${
                      active
                        ? "bg-[#11131D] text-[#FFFFFF] shadow-xs dark:bg-[#FFFFFF] dark:text-[#09090B]"
                        : "text-[#6B7280] hover:text-[#11131D] dark:text-[#A1A1AA] dark:hover:text-[#F8F8FA]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono-telemetry text-[10px] ${
                        active
                          ? "bg-white/15 text-[#FFFFFF] dark:bg-black/10 dark:text-[#09090B]"
                          : "bg-[#FFFFFF] text-[#6B7280] dark:bg-[#1A1A20] dark:text-[#A1A1AA]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
              {/* Left Column: Pinned Original Message */}
              <div
                className={`verba-enter verba-delay-1 lg:col-span-5 lg:sticky lg:top-[152px] ${
                  mobileTab === "source"
                    ? mobileSwapActive
                      ? "block verba-mobile-swap"
                      : "block"
                    : "hidden lg:block"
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
                    mobileTab === "brief"
                      ? mobileSwapActive
                        ? "block verba-mobile-swap"
                        : "block"
                      : "hidden lg:block"
                  }`}
                >
                  {/* Verified Requirements Breakdown */}
                  <section
                    aria-label="Verified Requirements Breakdown"
                    className="verba-sheet verba-enter verba-delay-2 overflow-hidden rounded-[24px]"
                  >
                    <header className="space-y-3 border-b border-black/[0.06] bg-[#FFFFFF] px-6 py-5 dark:border-white/[0.08] dark:bg-[#131317] sm:px-7">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#11131D] dark:text-[#F8F8FA]">
                          Extracted Requirements
                        </h2>
                        <span className="font-mono-telemetry text-xs text-[#6B7280] dark:text-[#A1A1AA]">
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
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                                active
                                  ? "bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]"
                                  : isDimmed
                                  ? "bg-[#F6F6F8] text-[#9CA3AF] hover:bg-[#F2F3F6] hover:text-[#11131D] dark:bg-[#16161B] dark:text-[#71717A] dark:hover:bg-[#1A1A20] dark:hover:text-[#F8F8FA]"
                                  : "bg-[#F2F3F6] text-[#11131D] hover:bg-[#E5E7EB] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                              }`}
                            >
                              <span>{pill.label}</span>
                              <span
                                className={`font-mono-telemetry text-[11px] ${
                                  active ? "opacity-80" : "opacity-75"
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
                          <div className="px-6 py-10 text-center text-sm text-[#6B7280] dark:text-[#A1A1AA]">
                            No requirements match the{" "}
                            <span className="font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                              {reqFilter}
                            </span>{" "}
                            filter.
                          </div>
                        );
                      }

                      return (
                        <ul className="space-y-3 bg-[#F6F6F8] p-5 dark:bg-[#0E0E12] sm:p-6">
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

                            const dotColor =
                              req.status === "Confirmed"
                                ? "bg-[#16A34A] dark:bg-emerald-400"
                                : req.status === "Unclear"
                                ? "bg-[#F5A623]"
                                : "bg-[#E11D48] dark:bg-rose-400";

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
                                className={`rounded-[22px] p-5 transition-all duration-200 ease-[var(--ease-tactile)] sm:p-6 ${
                                  isSelected
                                    ? "verba-obsidian-silk text-[#FFFFFF] shadow-[0_10px_28px_-10px_rgba(17,19,29,0.45)]"
                                    : isHovered
                                    ? "border border-black/[0.12] bg-[#FFFFFF] shadow-sm dark:border-white/[0.18] dark:bg-[#16161C]"
                                    : "border border-black/[0.06] bg-[#FFFFFF] shadow-[0_2px_10px_-4px_rgba(17,19,29,0.05)] dark:border-white/[0.08] dark:bg-[#131317] dark:shadow-none"
                                }`}
                              >
                                <div className="flex items-start justify-between gap-4">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
                                      <span
                                        aria-hidden="true"
                                        className={`h-2 w-2 rounded-full ${dotColor}`}
                                      />
                                      <span
                                        className={
                                          isSelected
                                            ? "text-[#D1D5DB]"
                                            : "text-[#6B7280] dark:text-[#A1A1AA]"
                                        }
                                      >
                                        {req.category}
                                      </span>
                                      {req.downgraded_by_guardrail && (
                                        <span className="text-[#FB7185]">
                                          · Downgraded
                                        </span>
                                      )}
                                      {req.numeric_mismatch && (
                                        <span className="text-[#FB7185]">
                                          · Ungrounded number
                                        </span>
                                      )}
                                    </div>

                                    <h3
                                      className={`mt-1.5 text-[15.5px] font-semibold tracking-[-0.01em] ${
                                        isSelected
                                          ? "text-[#FFFFFF]"
                                          : "text-[#11131D] dark:text-[#F8F8FA]"
                                      }`}
                                    >
                                      {req.title}
                                    </h3>

                                    {req.note && (
                                      <p
                                        className={`mt-1 text-sm leading-relaxed ${
                                          isSelected
                                            ? "text-[#D1D5DB]"
                                            : "text-[#6B7280] dark:text-[#A1A1AA]"
                                        }`}
                                      >
                                        {req.note}
                                      </p>
                                    )}

                                    {req.guardrail_reason && (
                                      <p className="mt-2 rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1.5 text-xs text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                                        <strong>Guardrail:</strong>{" "}
                                        {req.guardrail_reason}
                                      </p>
                                    )}

                                    {req.quote && (
                                      <div className="mt-2.5 flex flex-wrap items-baseline gap-2 text-xs">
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
                                            className={`inline-flex cursor-pointer items-baseline gap-2 text-left transition ${
                                              isSelected
                                                ? "text-[#D1D5DB] hover:text-[#FFFFFF]"
                                                : "text-[#6B7280] hover:text-[#11131D] dark:text-[#A1A1AA] dark:hover:text-[#F8F8FA]"
                                            }`}
                                          >
                                            <span className="italic">
                                              &ldquo;{req.quote}&rdquo;
                                            </span>
                                            <span
                                              className={`shrink-0 font-mono-telemetry text-[11px] ${
                                                isSelected
                                                  ? "text-[#9CA3AF] dark:text-[#A1A1AA]"
                                                  : "text-[#9CA3AF] dark:text-[#71717A]"
                                              }`}
                                            >
                                              [{req.span[0]}:{req.span[1]}]
                                            </span>
                                          </button>
                                        ) : (
                                          <span className="text-xs italic text-[#9F1239] dark:text-rose-200">
                                            Unverified quote: &ldquo;{req.quote}
                                            &rdquo;
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {clickable && req.span ? (
                                    <button
                                      type="button"
                                      aria-label={`Locate "${req.title}" in source`}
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
                                      className={`group verba-interactive inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full ${
                                        isSelected
                                          ? "bg-[#FFFFFF] text-[#11131D] dark:text-[#09090B]"
                                          : "bg-[#11131D] text-[#FFFFFF] hover:scale-105 hover:bg-[#1E2233] active:scale-95 dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                                      }`}
                                    >
                                      {isSelected ? (
                                        <Check className="h-4 w-4" />
                                      ) : (
                                        <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px]" />
                                      )}
                                    </button>
                                  ) : (
                                    <span
                                      aria-hidden="true"
                                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F3F6] text-[#9CA3AF] dark:bg-[#1A1A20] dark:text-[#71717A]"
                                    >
                                      <Check className="h-4 w-4" />
                                    </span>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      );
                    })()}
                  </section>

                  <div className="verba-enter verba-delay-3">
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
                </div>

                {/* Editable, Checkable & Reorderable Client Questions */}
                <div
                  className={`verba-enter verba-delay-3 ${
                    mobileTab === "questions"
                      ? mobileSwapActive
                        ? "block verba-mobile-swap"
                        : "block"
                      : "hidden lg:block"
                  }`}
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
