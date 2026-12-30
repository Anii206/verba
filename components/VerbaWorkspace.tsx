"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderOpen,
  Loader2,
  Lock,
  MessageSquarePlus,
  PencilLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import {
  BriefEditor,
  ClientQuestionsPanel,
} from "@/components/BriefEditor";
import { PrintBriefSheet } from "@/components/PrintBriefSheet";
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
import { cleanDroppedChatText } from "@/lib/chatCleaner";
import {
  clearLocalHistory,
  loadLocalHistory,
  saveToLocalHistory,
  type LocalHistoryEntry,
} from "@/lib/history";
import { GENERIC_SAMPLE_REPLY, SAMPLE_REQUESTS } from "@/lib/samples";
import { buildShareUrl, decodeSharePayload } from "@/lib/shareLink";
import {
  MAX_INPUT_CHARS,
  type AnalyzeApiResponse,
  type ClientQuestion,
  type ContradictionMatch,
  type EditableBrief,
  type EditableQuestion,
  type PiiShieldReceipt,
  type PreflightScanOutput,
  type ReadinessOutput,
  type RedactPiiOutput,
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
  parseAndVerifySnapshotText,
} from "@/lib/snapshot";
import {
  computeBriefSeal,
  computeLiveReadiness,
  rehydrateDraftWithPii,
  runPreflightScan,
  runRedactPii,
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

const MAX_DROP_BYTES = 200 * 1024; // 200 KB

interface HudPreflightSummary {
  vagueCount: number;
  conflictCount: number;
  executionMs: number;
}

interface ToastState {
  id: number;
  message: string;
  tone: "success" | "warning" | "error";
}

function VerificationProgressHud({
  stage,
  preflight,
  label = "gemma-4-26b-a4b-it",
}: {
  stage: 1 | 2 | 3;
  preflight: HudPreflightSummary | null;
  label?: string;
}) {
  const preScanBadge = preflight
    ? `${preflight.executionMs < 1 ? "<1 ms" : `${preflight.executionMs.toFixed(2)} ms`} · ${preflight.vagueCount} vague · ${preflight.conflictCount} ${preflight.conflictCount === 1 ? "conflict" : "conflicts"}`
    : "<1 ms local scan";

  const steps = [
    {
      id: 1 as const,
      title: "Scanning message locally",
      detail: preScanBadge,
      done: true,
      active: false,
    },
    {
      id: 2 as const,
      title: "Organizing confirmed scope & questions",
      detail: label,
      done: stage > 2,
      active: stage === 1 || stage === 2,
    },
    {
      id: 3 as const,
      title: "Checking quotes & locking brief seal",
      detail: stage >= 3 ? "Running locally" : "Queued",
      done: false,
      active: stage === 3,
    },
  ];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Verification Progress"
      className="verba-glass-obsidian verba-reveal-down mt-4 rounded-[20px] p-4 text-xs text-[#FFFFFF]"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold tracking-tight text-[#FFFFFF]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#F5A623]" />
          Verification Pipeline
        </span>
        <span className="font-mono-telemetry text-[11px] text-[#9CA3AF] dark:text-[#A1A1AA]">
          Step {Math.max(2, stage)} / 3
        </span>
      </div>

      <ol className="space-y-2">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-white/[0.08] bg-white/[0.04] px-3 py-2"
          >
            <div className="flex items-center gap-2">
              {step.done ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
              ) : step.active ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#F5A623]" />
              ) : (
                <span
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                />
              )}
              <span
                className={
                  step.done || step.active
                    ? "font-medium text-[#FFFFFF]"
                    : "text-[#9CA3AF] dark:text-[#A1A1AA]"
                }
              >
                {step.title}
              </span>
            </div>
            <span className="font-mono-telemetry text-[11px] text-[#D1D5DB]">
              {step.detail}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function deriveProjectTitle(goal: string): string {
  const trimmed = goal.trim().replace(/[.!?]+$/, "");
  if (!trimmed || trimmed.toLowerCase() === "to be confirmed") {
    return "";
  }
  if (trimmed.length <= 72) return trimmed;
  const sliced = trimmed.slice(0, 72);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function toEditableBrief(
  draft: AnalyzeApiResponse["draft"],
  existing?: EditableBrief
): EditableBrief {
  return {
    project_title: existing?.project_title?.trim()
      ? existing.project_title
      : deriveProjectTitle(draft.brief.goal),
    client_name: existing?.client_name ?? "",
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
  const [liveSeal, setLiveSeal] = useState<SnapshotIntegrityState | null>(null);
  const [canRestoreSeal, setCanRestoreSeal] = useState(false);
  const [showTamperHashes, setShowTamperHashes] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>("");
  const [isWasmReady, setIsWasmReady] = useState(false);
  const [mobileSwapActive, setMobileSwapActive] = useState(false);
  const [hudPreflight, setHudPreflight] = useState<HudPreflightSummary | null>(
    null
  );
  const [piiShieldEnabled, setPiiShieldEnabled] = useState(true);
  const [piiPreflight, setPiiPreflight] = useState<{
    result: RedactPiiOutput;
    executionMs: number;
  } | null>(null);
  const [piiReceipt, setPiiReceipt] = useState<PiiShieldReceipt | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [historyEntries, setHistoryEntries] = useState<LocalHistoryEntry[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isCopyingLink, setIsCopyingLink] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const requestIdRef = useRef<number>(0);
  const isTamperingRef = useRef<boolean>(false);
  const isSavingRef = useRef<boolean>(false);
  const isCopyingLinkRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reqCardRefs = useRef<Record<number, HTMLLIElement | null>>({});
  const integrityBannerRef = useRef<HTMLElement | null>(null);
  const historyButtonRef = useRef<HTMLButtonElement | null>(null);
  const historyPopoverRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const cleanBackupRef = useRef<{
    revisions: RevisionSnapshot[];
    activeRevisionIndex: number;
    brief: EditableBrief;
    questions: EditableQuestion[];
    seal: SnapshotIntegrityState;
  } | null>(null);

  const showToast = (
    message: string,
    tone: "success" | "warning" | "error" = "success"
  ) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const resetDrag = () => {
      dragDepthRef.current = 0;
      setIsDragActive(false);
    };
    window.addEventListener("dragend", resetDrag);
    window.addEventListener("drop", resetDrag);
    return () => {
      window.removeEventListener("dragend", resetDrag);
      window.removeEventListener("drop", resetDrag);
    };
  }, []);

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

  // Warm-load Rust/WASM module, hydrate local history, and decode #s=... share links on mount
  useEffect(() => {
    let active = true;
    setHistoryEntries(loadLocalHistory());

    warmUpVerbaWasm().then((ready) => {
      if (active && ready) {
        setIsWasmReady(true);
      }
    });

    const processHash = (rawHash: string) => {
      if (!rawHash || !rawHash.startsWith("#s=")) return;
      decodeSharePayload(rawHash)
        .then((json) => {
          if (!active) return;
          return importSnapshotText(json, "verify-link");
        })
        .catch((err) => {
          if (!active) return;
          window.history.replaceState(
            null,
            "",
            window.location.pathname + window.location.search
          );
          const msg =
            err instanceof Error
              ? err.message
              : "Invalid or corrupted share link.";
          setImportError(msg);
          showToast(msg, "error");
        });
    };

    processHash(window.location.hash);

    const onHashChange = () => {
      processHash(window.location.hash);
    };
    window.addEventListener("hashchange", onHashChange);

    return () => {
      active = false;
      window.removeEventListener("hashchange", onHashChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close Recent history popover on Escape / click-outside and restore focus
  useEffect(() => {
    if (!isHistoryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const focusInside =
          document.activeElement instanceof Node &&
          historyPopoverRef.current?.contains(document.activeElement);
        setIsHistoryOpen(false);
        if (focusInside) {
          window.requestAnimationFrame(() => historyButtonRef.current?.focus());
        }
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (historyPopoverRef.current?.contains(target)) return;
      if (historyButtonRef.current?.contains(target)) return;
      setIsHistoryOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [isHistoryOpen]);

  // Debounced instant local pre-flight + PII scan when composer has >= 15 characters
  useEffect(() => {
    const trimmed = inputText.trim();
    if (trimmed.length < 5) {
      setPreflightState(null);
      setPiiPreflight(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (trimmed.length >= 15) {
        runPreflightScan(inputText)
          .then((res) => {
            if (!cancelled) {
              setPreflightState(res);
            }
          })
          .catch(() => {});
      } else {
        setPreflightState(null);
      }

      runRedactPii(inputText)
        .then((res) => {
          if (!cancelled) {
            setPiiPreflight(res);
          }
        })
        .catch(() => {});
    }, 90);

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

  useEffect(() => {
    if (!hasResult || !editableBrief || revisions.length === 0) {
      setLiveSeal(null);
      return;
    }
    let cancelled = false;
    const payloadJson = buildCanonicalPayloadJson({
      revisions,
      activeRevisionIndex,
      brief: editableBrief,
      questions,
    });
    computeBriefSeal(payloadJson)
      .then((seal) => {
        if (!cancelled) {
          setLiveSeal({
            status: "sealed",
            sealCode: seal.seal_code,
            expectedSha256: seal.sha256,
            computedSha256: seal.sha256,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasResult, revisions, activeRevisionIndex, editableBrief, questions]);

  const handleAnalyze = async (overrideText?: string, sampleId?: string) => {
    if (inFlightRef.current) return;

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

    inFlightRef.current = true;
    const reqId = ++requestIdRef.current;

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

    runPreflightScan(raw)
      .then((res) => {
        if (!controller.signal.aborted && requestIdRef.current === reqId) {
          setHudPreflight({
            vagueCount: res.scan.vague_count,
            conflictCount: res.scan.contradiction_count,
            executionMs: res.executionMs,
          });
          setPipelineStage((prev) => (prev < 2 ? 2 : prev));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && requestIdRef.current === reqId) {
          setHudPreflight({ vagueCount: 0, conflictCount: 0, executionMs: 0.4 });
          setPipelineStage((prev) => (prev < 2 ? 2 : prev));
        }
      });

    const stageTimer = window.setTimeout(() => {
      if (!controller.signal.aborted && requestIdRef.current === reqId) {
        setPipelineStage((prev) => (prev < 2 ? 2 : prev));
      }
    }, 350);

    try {
      let outboundText = raw;
      let piiReplacements: RedactPiiOutput["replacements"] = [];
      let piiMs = 0;

      if (piiShieldEnabled) {
        const piiRes = await runRedactPii(raw);
        if (controller.signal.aborted || requestIdRef.current !== reqId) return;
        outboundText = piiRes.result.redacted_text;
        piiReplacements = piiRes.result.replacements;
        piiMs = piiRes.executionMs;
      }

      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: outboundText }),
        signal: controller.signal,
      });

      const payload = (await response.json()) as AnalyzeApiResponse & {
        error?: string;
      };
      if (controller.signal.aborted || requestIdRef.current !== reqId) return;

      if (!response.ok || payload.error) {
        throw new Error(payload.error || "Failed to analyze client request.");
      }

      const rehydratedDraft = rehydrateDraftWithPii(
        payload.draft,
        piiReplacements
      );

      setPipelineStage(3);
      const verified = await runWasmVerification(raw, rehydratedDraft);
      if (controller.signal.aborted || requestIdRef.current !== reqId) return;

      const initialBrief = toEditableBrief(rehydratedDraft);
      const initialQuestions = toEditableQuestions(
        rehydratedDraft.client_questions
      );
      const resolvedModel = payload.model_used ?? payload.model;
      setPiiReceipt({
        maskedCount: piiReplacements.length,
        executionMs: piiMs,
        kinds: Array.from(new Set(piiReplacements.map((r) => r.kind))),
        enabled: piiShieldEnabled,
      });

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
      setCanRestoreSeal(false);
      cleanBackupRef.current = null;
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

      persistBriefToHistory({
        revisions: [rev1],
        activeRevisionIndex: 0,
        brief: initialBrief,
        questions: initialQuestions,
        readinessScore: verified.readiness.score,
        rawText: raw,
      });
    } catch (err) {
      if (
        controller.signal.aborted ||
        requestIdRef.current !== reqId ||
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
      if (requestIdRef.current === reqId) {
        inFlightRef.current = false;
        if (abortControllerRef.current === controller) {
          setIsAnalyzing(false);
        }
      }
    }
  };

  const handleAnalyzeReply = async () => {
    if (inFlightRef.current) return;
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

    inFlightRef.current = true;
    const reqId = ++requestIdRef.current;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAnalyzing(true);
    setPipelineStage(1);
    setReplyError(null);
    setActiveHighlight(null);

    runPreflightScan(trimmedReply)
      .then((res) => {
        if (!controller.signal.aborted && requestIdRef.current === reqId) {
          setHudPreflight({
            vagueCount: res.scan.vague_count,
            conflictCount: res.scan.contradiction_count,
            executionMs: res.executionMs,
          });
          setPipelineStage((prev) => (prev < 2 ? 2 : prev));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && requestIdRef.current === reqId) {
          setHudPreflight({ vagueCount: 0, conflictCount: 0, executionMs: 0.4 });
          setPipelineStage((prev) => (prev < 2 ? 2 : prev));
        }
      });

    const stageTimer = window.setTimeout(() => {
      if (!controller.signal.aborted && requestIdRef.current === reqId) {
        setPipelineStage((prev) => (prev < 2 ? 2 : prev));
      }
    }, 350);

    try {
      let outboundThread = nextCanonicalText;
      let piiReplacements: RedactPiiOutput["replacements"] = [];
      let piiMs = 0;

      if (piiShieldEnabled) {
        const piiRes = await runRedactPii(nextCanonicalText);
        if (controller.signal.aborted || requestIdRef.current !== reqId) return;
        outboundThread = piiRes.result.redacted_text;
        piiReplacements = piiRes.result.replacements;
        piiMs = piiRes.executionMs;
      }

      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: outboundThread }),
        signal: controller.signal,
      });

      const payload = (await response.json()) as AnalyzeApiResponse & {
        error?: string;
      };
      if (controller.signal.aborted || requestIdRef.current !== reqId) return;

      if (!response.ok || payload.error) {
        throw new Error(payload.error || "Failed to analyze client reply.");
      }

      const rehydratedDraft = rehydrateDraftWithPii(
        payload.draft,
        piiReplacements
      );

      setPipelineStage(3);
      const verified = await runWasmVerification(
        nextCanonicalText,
        rehydratedDraft,
        { text: trimmedReply, utf16Offset: nextStart }
      );
      if (controller.signal.aborted || requestIdRef.current !== reqId) return;

      const diff = await runRevisionDiff({
        prevVerification: latestRev.wasmResult.verification,
        nextVerification: verified.verification,
        prevReadiness: latestRev.wasmResult.readiness,
        nextReadiness: verified.readiness,
        prevConflicts: latestRev.wasmResult.contradictions,
        nextConflicts: verified.contradictions,
      });
      if (controller.signal.aborted || requestIdRef.current !== reqId) return;

      const nextRound = latestRev.roundNumber + 1;
      const nextBrief = toEditableBrief(
        rehydratedDraft,
        editableBrief ?? undefined
      );
      const nextQuestions = toEditableQuestions(
        rehydratedDraft.client_questions
      );
      const resolvedModel = payload.model_used ?? payload.model;
      setPiiReceipt({
        maskedCount: piiReplacements.length,
        executionMs: piiMs,
        kinds: Array.from(new Set(piiReplacements.map((r) => r.kind))),
        enabled: piiShieldEnabled,
      });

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
      setCanRestoreSeal(false);
      cleanBackupRef.current = null;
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

      persistBriefToHistory({
        revisions: nextRevisions,
        activeRevisionIndex: nextRevisions.length - 1,
        brief: nextBrief,
        questions: nextQuestions,
        readinessScore: verified.readiness.score,
        rawText: nextCanonicalText,
      });
    } catch (err) {
      if (
        controller.signal.aborted ||
        requestIdRef.current !== reqId ||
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
      if (requestIdRef.current === reqId) {
        inFlightRef.current = false;
        if (abortControllerRef.current === controller) {
          setIsAnalyzing(false);
        }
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
    requestIdRef.current += 1;
    inFlightRef.current = false;
    isTamperingRef.current = false;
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
    setLiveSeal(null);
    setCanRestoreSeal(false);
    cleanBackupRef.current = null;
    setShowTamperHashes(false);
    setImportError(null);
    setHudPreflight(null);
    setPiiReceipt(null);
    setStatusAnnouncement("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setErrorMsg(null);
    setIsComposerExpanded(true);
  };

  const markWorkspaceEdited = () => {
    setHasUserEdits(true);
    setCanRestoreSeal(false);
    cleanBackupRef.current = null;
    setSnapshotIntegrity((prev) =>
      prev && prev.status !== "tampered" ? null : prev
    );
  };

  const handleSaveSnapshot = async () => {
    if (
      isSavingRef.current ||
      isSavingSnapshot ||
      !editableBrief ||
      revisions.length === 0 ||
      isViewingOlderRevision
    ) {
      return;
    }

    isSavingRef.current = true;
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

      const sealedState: SnapshotIntegrityState = {
        status: "sealed",
        sealCode: seal.seal_code,
        expectedSha256: seal.sha256,
        computedSha256: seal.sha256,
        sealedAt: envelope.sealed_at,
      };
      setSnapshotIntegrity(sealedState);
      setCanRestoreSeal(false);
      cleanBackupRef.current = null;
      setShowTamperHashes(false);
      setStatusAnnouncement(
        `Saved sealed snapshot ${filename} with seal ${seal.seal_code}.`
      );
      showToast("Saved sealed .verba.json", "success");
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Failed to save snapshot."
      );
    } finally {
      isSavingRef.current = false;
      setIsSavingSnapshot(false);
    }
  };

  const handleSimulateTamper = async () => {
    if (
      isTamperingRef.current ||
      snapshotIntegrity?.status === "tampered" ||
      !editableBrief ||
      revisions.length === 0
    ) {
      return;
    }
    isTamperingRef.current = true;
    setImportError(null);

    try {
      const { envelope, seal } = await createSealedSnapshotEnvelope({
        revisions,
        activeRevisionIndex,
        brief: editableBrief,
        questions,
      });

      if (!cleanBackupRef.current) {
        cleanBackupRef.current = {
          revisions,
          activeRevisionIndex,
          brief: editableBrief,
          questions,
          seal: {
            status: "verified",
            sealCode: seal.seal_code,
            expectedSha256: seal.sha256,
            computedSha256: seal.sha256,
            sealedAt: envelope.sealed_at,
          },
        };
      }

      const parsedPayload = JSON.parse(envelope.payload_json) as {
        revisions: RevisionSnapshot[];
        activeRevisionIndex: number;
        brief: EditableBrief;
        questions: EditableQuestion[];
      };
      const origGoal = parsedPayload.brief.goal;
      parsedPayload.brief = {
        ...parsedPayload.brief,
        goal: origGoal.endsWith(" ")
          ? `${origGoal.slice(0, -1)}.`
          : `${origGoal} `,
      };

      const mutatedEnvelopeJson = JSON.stringify({
        ...envelope,
        payload_json: JSON.stringify(parsedPayload),
      });

      const verifiedResult = await parseAndVerifySnapshotText(mutatedEnvelopeJson);
      setEditableBrief(verifiedResult.payload.brief);
      setSnapshotIntegrity({
        status: verifiedResult.status,
        sealCode: verifiedResult.envelope.seal_code,
        expectedSha256: verifiedResult.sealResult.expected_sha256,
        computedSha256: verifiedResult.sealResult.computed_sha256,
        sealedAt: verifiedResult.envelope.sealed_at,
      });
      setCanRestoreSeal(true);
      setShowTamperHashes(true);
      setStatusAnnouncement(
        "Simulated 1-byte tamper: Rust/WASM detected SHA-256 seal mismatch."
      );
      showToast("Simulated 1-byte tamper — SHA-256 mismatch detected", "error");
      window.requestAnimationFrame(() => {
        const reduced = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        integrityBannerRef.current?.scrollIntoView({
          behavior: reduced ? "auto" : "smooth",
          block: "center",
        });
      });
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Failed to simulate tamper check."
      );
    } finally {
      isTamperingRef.current = false;
    }
  };

  const handleRestoreVerifiedSeal = async () => {
    if (isTamperingRef.current) return;
    const backup = cleanBackupRef.current;
    if (!backup) return;

    isTamperingRef.current = true;
    try {
      const { envelope } = await createSealedSnapshotEnvelope({
        revisions: backup.revisions,
        activeRevisionIndex: backup.activeRevisionIndex,
        brief: backup.brief,
        questions: backup.questions,
      });
      const verified = await parseAndVerifySnapshotText(JSON.stringify(envelope));

      setRevisions(verified.payload.revisions);
      setActiveRevisionIndex(verified.payload.activeRevisionIndex);
      setEditableBrief(verified.payload.brief);
      setQuestions(verified.payload.questions);
      setSnapshotIntegrity({
        status: verified.status,
        sealCode: verified.envelope.seal_code,
        expectedSha256: verified.sealResult.expected_sha256,
        computedSha256: verified.sealResult.computed_sha256,
        sealedAt: verified.envelope.sealed_at,
      });
      setCanRestoreSeal(false);
      cleanBackupRef.current = null;
      setShowTamperHashes(false);
      setStatusAnnouncement(
        `Restored verified snapshot with seal ${verified.envelope.seal_code}.`
      );
      showToast("Restored verified SHA-256 seal", "success");
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Failed to restore verified seal."
      );
    } finally {
      isTamperingRef.current = false;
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

  const persistBriefToHistory = (params: {
    revisions: RevisionSnapshot[];
    activeRevisionIndex: number;
    brief: EditableBrief;
    questions: EditableQuestion[];
    readinessScore: number;
    rawText: string;
  }) => {
    createSealedSnapshotEnvelope({
      revisions: params.revisions,
      activeRevisionIndex: params.activeRevisionIndex,
      brief: params.brief,
      questions: params.questions,
    })
      .then(({ envelope, seal }) => {
        const customTitle = params.brief.project_title?.trim();
        const goal = params.brief.goal.trim();
        const fallbackLine =
          params.rawText
            .split("\n")
            .map((l) => l.trim())
            .find(Boolean) ?? "Client brief";
        const rawTitle =
          customTitle ||
          (goal && goal.toLowerCase() !== "to be confirmed"
            ? goal
            : fallbackLine);
        const title =
          rawTitle.length > 52 ? `${rawTitle.slice(0, 52).trim()}…` : rawTitle;

        const next = saveToLocalHistory({
          id: `hist-${Date.now()}`,
          title,
          sealCode: seal.seal_code,
          readinessScore: params.readinessScore,
          roundCount: params.revisions.length,
          savedAt: envelope.sealed_at,
          envelopeJson: JSON.stringify(envelope),
        });
        setHistoryEntries(next);
      })
      .catch(() => {});
  };

  const handleCopyVerifyLink = async () => {
    if (
      isCopyingLinkRef.current ||
      isCopyingLink ||
      !editableBrief ||
      revisions.length === 0 ||
      isViewingOlderRevision
    ) {
      return;
    }

    isCopyingLinkRef.current = true;
    setIsCopyingLink(true);
    setImportError(null);
    try {
      const { envelope } = await createSealedSnapshotEnvelope({
        revisions,
        activeRevisionIndex,
        brief: editableBrief,
        questions,
      });
      const shareUrl = await buildShareUrl(envelope);
      try {
        await navigator.clipboard.writeText(shareUrl);
      } catch {
        throw new Error(
          "Clipboard permission blocked. Try Save Brief File instead."
        );
      }
      showToast("Copied zero-server verify link", "success");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to build shareable verify link.";
      setImportError(msg);
      showToast(msg, "error");
    } finally {
      isCopyingLinkRef.current = false;
      setIsCopyingLink(false);
    }
  };

  const importSnapshotText = async (
    rawText: string,
    sourceLabel: "file" | "verify-link" | "history" = "file"
  ) => {
    requestIdRef.current += 1;
    inFlightRef.current = false;
    isTamperingRef.current = false;
    abortControllerRef.current?.abort();
    setIsAnalyzing(false);
    setImportError(null);
    setErrorMsg(null);

    try {
      const parsed = await parseAndVerifySnapshotText(rawText);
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
      setIsHistoryOpen(false);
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
      setCanRestoreSeal(false);
      cleanBackupRef.current = null;
      setShowTamperHashes(parsed.status === "tampered");
      setStatusAnnouncement(
        parsed.status === "verified"
          ? `Verified snapshot loaded with seal ${parsed.envelope.seal_code}.`
          : "Warning: Integrity seal mismatch detected in loaded snapshot."
      );
      showToast(
        parsed.status === "verified"
          ? sourceLabel === "verify-link"
            ? `Verified link ${parsed.envelope.seal_code}`
            : `Verified ${parsed.envelope.seal_code}`
          : "Integrity seal mismatch detected",
        parsed.status === "verified" ? "success" : "error"
      );
    } catch (err) {
      if (sourceLabel === "verify-link") {
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search
        );
      }
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to open .verba.json snapshot.";
      setImportError(msg);
      showToast(msg, "error");
    }
  };

  const importSnapshotFile = async (file: File) => {
    try {
      const parsed = await parseAndVerifySnapshotFile(file);
      await importSnapshotText(JSON.stringify(parsed.envelope), "file");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to open .verba.json snapshot.";
      setImportError(msg);
      showToast(msg, "error");
    }
  };

  const handleImportSnapshotChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await importSnapshotFile(file);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragActive(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragActive(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragActive(false);

    const file = e.dataTransfer?.files?.[0];
    if (!file) return;

    if (file.size > MAX_DROP_BYTES) {
      const msg = "Dropped file exceeds the 200 KB limit.";
      setImportError(msg);
      showToast(msg, "error");
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isJson =
      lowerName.endsWith(".verba.json") ||
      lowerName.endsWith(".json") ||
      file.type === "application/json";
    const isTxt = lowerName.endsWith(".txt") || file.type === "text/plain";

    if (isJson) {
      await importSnapshotFile(file);
      return;
    }

    if (isTxt) {
      try {
        const rawText = await file.text();
        const cleaned = cleanDroppedChatText(rawText);
        const finalText = cleaned.text;
        const trimmed = finalText.trim();
        if (trimmed.length < 5) {
          const msg = "Dropped .txt file must contain at least 5 characters.";
          setImportError(msg);
          showToast(msg, "error");
          return;
        }
        if (trimmed.length > MAX_INPUT_CHARS) {
          const msg = `Dropped .txt message exceeds the ${MAX_INPUT_CHARS.toLocaleString()}-character limit.`;
          setImportError(msg);
          showToast(msg, "error");
          return;
        }
        setImportError(null);
        setErrorMsg(null);
        setActiveSampleId(null);
        setInputText(finalText);
        if (hasResult) {
          setIsComposerExpanded(true);
        }
        runPreflightScan(finalText)
          .then((res) => setPreflightState(res))
          .catch(() => {});
        runRedactPii(finalText)
          .then((res) => setPiiPreflight(res))
          .catch(() => {});
        if (cleaned.isWhatsAppExport) {
          showToast(
            cleaned.removedNoiseLines > 0
              ? `Cleaned WhatsApp export (removed ${cleaned.removedNoiseLines} ${
                  cleaned.removedNoiseLines === 1 ? "noise line" : "noise lines"
                })`
              : "Cleaned WhatsApp export",
            "success"
          );
        } else {
          showToast("Loaded .txt message for Rust pre-scan", "success");
        }
      } catch {
        const msg = "Unable to read dropped .txt file.";
        setImportError(msg);
        showToast(msg, "error");
      }
      return;
    }

    const unsupportedMsg =
      "Unsupported file type. Drop a .verba.json snapshot or .txt message.";
    setImportError(unsupportedMsg);
    showToast(unsupportedMsg, "error");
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
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative z-10 min-h-screen bg-transparent text-[#11131D] dark:text-[#F8F8FA]"
    >
      {!hasResult && <AmbientBackdrop />}
      {isDragActive && (
        <div
          aria-live="polite"
          data-testid="verba-drop-overlay"
          className="no-print pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#11131D]/20 p-6 backdrop-blur-[6px] dark:bg-black/45"
        >
          <div className="verba-glass-light verba-pop-in pointer-events-none flex max-w-md flex-col items-center gap-3 rounded-[28px] px-8 py-7 text-center shadow-2xl">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
              <Upload className="h-5 w-5" />
            </span>
            <p className="text-base font-semibold tracking-[-0.015em] text-[#11131D] dark:text-[#F8F8FA]">
              Drop .verba.json to verify seal or .txt message to audit
            </p>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              Up to 200 KB · Verified locally in Rust/WASM
            </p>
          </div>
        </div>
      )}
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
            <button
              type="button"
              onClick={() => {
                setIsHistoryOpen(false);
                if (hasResult) {
                  handleRequestNewMessage();
                } else {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              aria-label={hasResult ? "Back to Verba home" : "Verba Briefs"}
              className="flex cursor-pointer items-center gap-3 rounded-xl text-left"
            >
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
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <span
                title={
                  isWasmReady
                    ? "verba-core.wasm · Zero server storage"
                    : "Initializing local Rust/WASM engine · Zero server storage"
                }
                className="verba-glass-pill inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 font-mono-telemetry text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA]"
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isWasmReady ? "bg-[#22C55E] verba-live-dot" : "bg-[#F5A623]"
                  }`}
                />
                <span>Private · Runs Locally</span>
              </span>

              <button
                type="button"
                title="Open & verify a saved .verba.json brief"
                onClick={() => {
                  setIsHistoryOpen(false);
                  fileInputRef.current?.click();
                }}
                className="verba-glass-pill verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#11131D] hover:bg-white/95 dark:text-[#F8F8FA] dark:hover:bg-[#27272F]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                Open Saved Brief
              </button>

              {historyEntries.length > 0 && (
                <div className="relative">
                  <button
                    ref={historyButtonRef}
                    type="button"
                    data-testid="verba-recent-button"
                    aria-expanded={isHistoryOpen}
                    onClick={() => {
                      setIsAuditDrawerOpen(false);
                      setIsHistoryOpen((o) => !o);
                    }}
                    className="verba-glass-pill verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#11131D] hover:bg-white/95 dark:text-[#F8F8FA] dark:hover:bg-[#27272F]"
                  >
                    <Clock className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                    Recent ({historyEntries.length})
                  </button>

                  {isHistoryOpen && (
                    <div
                      ref={historyPopoverRef}
                      role="dialog"
                      aria-label="Recent local briefs"
                      className="verba-pop-in verba-glass-light absolute right-0 top-full z-40 mt-2 w-[min(340px,calc(100vw-24px))] rounded-[20px] p-3.5 shadow-[0_18px_40px_-10px_rgba(17,19,29,0.28)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.85)]"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 px-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#A1A1AA]">
                          Local Brief History
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            clearLocalHistory();
                            setHistoryEntries([]);
                            setIsHistoryOpen(false);
                            showToast("Cleared local brief history", "success");
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[#9F1239] hover:bg-[#FFF1F2] dark:text-rose-200 dark:hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3 w-3" />
                          Clear history
                        </button>
                      </div>

                      <ul className="space-y-1.5">
                        {historyEntries.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() =>
                                importSnapshotText(item.envelopeJson, "history")
                              }
                              className="verba-interactive flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[14px] border border-black/[0.06] bg-[#FFFFFF] px-3 py-2 text-left hover:border-black/[0.14] hover:bg-[#F6F6F8] dark:border-white/[0.08] dark:bg-[#131317] dark:hover:border-white/[0.18] dark:hover:bg-[#1A1A20]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                                  {item.title}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 font-mono-telemetry text-[10px] text-[#6B7280] dark:text-[#A1A1AA]">
                                  <span>{item.sealCode.slice(0, 13)}…</span>
                                  <span>·</span>
                                  <span>Rev {item.roundCount}</span>
                                </div>
                              </div>
                              <span className="shrink-0 rounded-full bg-[#F2F3F6] px-2 py-0.5 font-mono-telemetry text-[10px] font-semibold text-[#11131D] dark:bg-[#1A1A20] dark:text-[#F8F8FA]">
                                {item.readinessScore}%
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <ThemeToggle />

              {hasResult && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsHistoryOpen(false);
                      setIsReplyComposerOpen((o) => !o);
                    }}
                    className="verba-interactive inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-[#11131D] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5 text-[#F5A623]" />
                    + Paste Client&apos;s Reply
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
                    Turn messy client chats
                  </span>
                  <span className="block font-normal text-[#9CA3AF] dark:text-[#71717A]">
                    into clear, quote-backed
                  </span>
                  <span className="block text-[#11131D] dark:text-[#FFFFFF]">project briefs.</span>
                </h2>
                <p className="mt-3 max-w-[520px] text-[15px] leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                  Paste a WhatsApp message or email. Verba pulls out confirmed details, flags missing info, and writes your follow-up questions — without inventing facts.
                </p>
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
                    Paste client message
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
                  placeholder="Paste a WhatsApp chat, email, or rough project note — or click any example below to try instantly..."
                  className="verba-scroll verba-interactive min-h-[148px] w-full rounded-[18px] border border-[#11131D]/[0.08] bg-white/75 p-4 text-[15px] leading-relaxed text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50 dark:focus:bg-[#16161B] sm:p-5"
                />

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                      Nothing saved on servers · Checked locally
                    </span>

                    <button
                      type="button"
                      data-testid="verba-pii-shield-toggle"
                      aria-pressed={piiShieldEnabled}
                      onClick={() => setPiiShieldEnabled((v) => !v)}
                      title="Mask emails, phones, UPI IDs & API keys locally in Rust/WASM before any API call"
                      className={`verba-glass-pill verba-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        piiShieldEnabled
                          ? "text-[#11131D] dark:text-[#F8F8FA]"
                          : "opacity-60 text-[#6B7280] dark:text-[#A1A1AA]"
                      }`}
                    >
                      <Lock
                        className={`h-3 w-3 ${
                          piiShieldEnabled &&
                          (piiPreflight?.result.replacements.length ?? 0) > 0
                            ? "text-[#16A34A] dark:text-emerald-400"
                            : "text-[#6B7280] dark:text-[#A1A1AA]"
                        }`}
                      />
                      <span>
                        PII Shield
                        {!piiShieldEnabled
                          ? " · Off"
                          : (piiPreflight?.result.replacements.length ?? 0) > 0
                          ? ` · ${piiPreflight!.result.replacements.length} masked`
                          : ""}
                      </span>
                    </button>
                  </div>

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
                      className="group verba-cta-primary verba-interactive inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold hover:-translate-y-[1px] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span>Create Brief</span>
                      <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px]" />
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
                      <span>{errorMsg}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAnalyze()}
                      className="verba-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#9F1239] px-3 py-1 text-xs font-semibold text-[#FFFFFF] hover:bg-[#881337] dark:bg-rose-500 dark:text-[#FFFFFF] dark:hover:bg-rose-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry Verification
                    </button>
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
                        Instant Check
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
                          Clear message — ready to organize
                        </span>
                      ) : (
                        <>
                          {preflightState.scan.vague_count > 0 && (
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#FEF9EC]">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full bg-[#F5A623]"
                              />
                              Found {preflightState.scan.vague_count} vague{" "}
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
                          <span className="text-[#D1D5DB]">— ready to organize</span>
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
                  Or click a real example to try it live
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
                  Paste client message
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
                placeholder="Paste a WhatsApp chat, email, or rough project note — or click any example below to try instantly..."
                className="verba-scroll verba-interactive min-h-[148px] w-full rounded-[18px] border border-[#11131D]/[0.08] bg-white/75 p-4 text-[15px] leading-relaxed text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50 dark:focus:bg-[#16161B] sm:p-5"
              />

              {/* Clean Bottom Action Bar */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Nothing saved on servers · Checked locally
                  </span>

                  <button
                    type="button"
                    data-testid="verba-pii-shield-toggle"
                    aria-pressed={piiShieldEnabled}
                    onClick={() => setPiiShieldEnabled((v) => !v)}
                    title="Mask emails, phones, UPI IDs & API keys locally in Rust/WASM before any API call"
                    className={`verba-glass-pill verba-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      piiShieldEnabled
                        ? "text-[#11131D] dark:text-[#F8F8FA]"
                        : "opacity-60 text-[#6B7280] dark:text-[#A1A1AA]"
                    }`}
                  >
                    <Lock
                      className={`h-3 w-3 ${
                        piiShieldEnabled &&
                        (piiPreflight?.result.replacements.length ?? 0) > 0
                          ? "text-[#16A34A] dark:text-emerald-400"
                          : "text-[#6B7280] dark:text-[#A1A1AA]"
                      }`}
                    />
                    <span>
                      PII Shield
                      {!piiShieldEnabled
                        ? " · Off"
                        : (piiPreflight?.result.replacements.length ?? 0) > 0
                        ? ` · ${piiPreflight!.result.replacements.length} masked`
                        : ""}
                    </span>
                  </button>
                </div>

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
                    className="verba-cta-primary verba-interactive inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <span>Create Brief</span>
                        <ArrowUpRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {isAnalyzing && (
                <VerificationProgressHud
                  stage={pipelineStage}
                  preflight={hudPreflight}
                />
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
                    <span>{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAnalyze()}
                    className="verba-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#9F1239] px-3 py-1 text-xs font-semibold text-[#FFFFFF] hover:bg-[#881337] dark:bg-rose-500 dark:text-[#FFFFFF] dark:hover:bg-rose-400"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry Verification
                  </button>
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
                Paste any messy chat
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                Drop in a WhatsApp message, email, or rough note (or drag a .txt chat right onto the page).
              </p>
            </div>
            <div className="verba-glass-light rounded-[24px] p-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#11131D] font-mono-telemetry text-xs font-semibold text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
                02
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                See what&apos;s confirmed vs. missing
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                Every confirmed detail links back to the client&apos;s exact words, and unclear spots become ready-to-ask questions.
              </p>
            </div>
            <div className="verba-glass-light rounded-[24px] p-6">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#11131D] font-mono-telemetry text-xs font-semibold text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]">
                03
              </span>
              <h3 className="mt-3.5 text-sm font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                Send follow-up &amp; lock scope
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                Copy a polite WhatsApp/email reply, export a clean PDF, or save a tamper-proof brief file.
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
                        Updating Brief...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-[#F5A623]" />
                        Update Brief &amp; Show Changes
                      </>
                    )}
                  </button>
                </div>

                {isAnalyzing && (
                  <VerificationProgressHud
                    stage={pipelineStage}
                    preflight={hudPreflight}
                  />
                )}

                {replyError && (
                  <div
                    role="alert"
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs text-[#9F1239] dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-[#E11D48] dark:text-rose-400" />
                      <span>{replyError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleAnalyzeReply}
                      className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#9F1239] px-3 py-1 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#881337] dark:bg-rose-500 dark:text-[#FFFFFF] dark:hover:bg-rose-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry Verification
                    </button>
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
              onOpenAuditDrawer={() => {
                setIsHistoryOpen(false);
                setIsAuditDrawerOpen(true);
              }}
            />

            {/* Snapshot Integrity Strip (only when sealed or imported) */}
            {snapshotIntegrity && (
              <section
                ref={integrityBannerRef}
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
                    <div className="flex flex-wrap items-center gap-2">
                      {canRestoreSeal && (
                        <button
                          type="button"
                          onClick={handleRestoreVerifiedSeal}
                          className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#11131D] px-3 py-1 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore Original Seal
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowTamperHashes((v) => !v)}
                        className="verba-interactive inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#FFFFFF] px-3 py-1 text-[11px] font-semibold text-[#9F1239] hover:bg-[#FFF1F2] dark:bg-[#1A1A20] dark:text-rose-200 dark:hover:bg-[#27272F]"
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
                    </div>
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
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#11131D] dark:text-[#F8F8FA]">
                            Confirmed Scope &amp; Details
                          </h2>
                          <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                            Click any card to verify its exact quote in the message
                          </p>
                        </div>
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
                      sealInfo={snapshotIntegrity ?? liveSeal}
                      isSavingSnapshot={isSavingSnapshot}
                      isCopyingLink={isCopyingLink}
                      onSaveSnapshot={handleSaveSnapshot}
                      onCopyVerifyLink={handleCopyVerifyLink}
                      onComputeSealForPrint={handleComputeSealForPrint}
                      onSimulateTamper={handleSimulateTamper}
                      onNotify={showToast}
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
                      (snapshotIntegrity ?? liveSeal) &&
                      (snapshotIntegrity ?? liveSeal)?.status !== "tampered"
                        ? (snapshotIntegrity ?? liveSeal)?.sealCode
                        : undefined
                    }
                    readOnly={
                      isViewingOlderRevision ||
                      snapshotIntegrity?.status === "tampered"
                    }
                    onNotify={showToast}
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
              sealInfo={snapshotIntegrity ?? liveSeal}
              piiReceipt={piiReceipt}
              onSimulateTamper={handleSimulateTamper}
            />
          </>
        )}
        </main>
      </div>

      {/* Floating Pill Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          data-testid="verba-toast"
          className="no-print pointer-events-none fixed bottom-5 right-5 z-50"
        >
          <div className="verba-pop-in verba-glass-obsidian pointer-events-none inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-[#FFFFFF]">
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                toast.tone === "error"
                  ? "bg-[#FB7185]"
                  : toast.tone === "warning"
                  ? "bg-[#F5A623]"
                  : "bg-[#22C55E]"
              }`}
            />
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* White-Paper Print / PDF Brief Sheet */}
      {hasResult && wasmResult && editableBrief && (
        <PrintBriefSheet
          originalText={analyzedText}
          brief={editableBrief}
          questions={questions}
          requirements={wasmResult.verification.requirements}
          readiness={liveReadiness ?? wasmResult.readiness}
          verificationSummary={wasmResult.verification.summary}
          revisionLabel={revisionLabel}
          sealInfo={snapshotIntegrity ?? liveSeal}
        />
      )}
    </div>
  );
}
