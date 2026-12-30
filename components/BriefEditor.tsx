"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  Copy,
  Download,
  Eye,
  HelpCircle,
  Lock,
  Mail,
  MessageSquare,
  FileCode2,
  Link2,
  Plus,
  Printer,
  ShieldAlert,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  formatEmailExport,
  formatMarkdownSpec,
  formatWhatsAppExport,
} from "@/lib/exporters";
import type {
  DeliverableItem,
  EditableBrief,
  EditableQuestion,
  QuestionTier,
  ReadinessOutput,
  SnapshotIntegrityState,
  VerificationSummary,
} from "@/lib/schemas";

type ExportChannel = "whatsapp" | "email" | "markdown";

interface BriefEditorProps {
  brief: EditableBrief;
  questions: EditableQuestion[];
  readiness: ReadinessOutput;
  verificationSummary: VerificationSummary;
  revisionLabel?: string;
  readOnly?: boolean;
  sealInfo?: SnapshotIntegrityState | null;
  isSavingSnapshot?: boolean;
  isCopyingLink?: boolean;
  onSaveSnapshot?: () => void;
  onCopyVerifyLink?: () => void;
  onComputeSealForPrint?: () => Promise<SnapshotIntegrityState | null>;
  onSimulateTamper?: () => void;
  onNotify?: (message: string, tone?: "success" | "warning" | "error") => void;
  onChange: (next: EditableBrief) => void;
}

interface ClientQuestionsPanelProps {
  questions: EditableQuestion[];
  brief: EditableBrief;
  readiness: ReadinessOutput;
  verificationSummary: VerificationSummary;
  revisionLabel?: string;
  sealCode?: string;
  readOnly?: boolean;
  onNotify?: (message: string, tone?: "success" | "warning" | "error") => void;
  onChange: (next: EditableQuestion[]) => void;
}

const SINGLE_FIELDS: Array<{
  key: keyof Omit<EditableBrief, "deliverables" | "project_title" | "client_name">;
  label: string;
  multiline?: boolean;
  fullWidth?: boolean;
}> = [
  { key: "goal", label: "Project Goal", multiline: true, fullWidth: true },
  { key: "timeline", label: "Timeline & Milestones" },
  { key: "target_users", label: "Target Audience" },
  { key: "content_ownership", label: "Content & Asset Ownership" },
  { key: "acceptance_criteria", label: "Acceptance Criteria" },
  { key: "scope", label: "Confirmed Scope", multiline: true, fullWidth: true },
];

function isUnconfirmed(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return trimmed.length === 0 || trimmed === "to be confirmed";
}

function channelLabel(channel: ExportChannel): string {
  switch (channel) {
    case "whatsapp":
      return "WhatsApp / Chat";
    case "email":
      return "Email";
    case "markdown":
      return "Markdown Spec";
  }
}

export function BriefEditor({
  brief,
  questions,
  readiness,
  verificationSummary,
  revisionLabel,
  readOnly = false,
  sealInfo = null,
  isSavingSnapshot = false,
  isCopyingLink = false,
  onSaveSnapshot,
  onCopyVerifyLink,
  onComputeSealForPrint,
  onSimulateTamper,
  onNotify,
  onChange,
}: BriefEditorProps) {
  const [newDeliverable, setNewDeliverable] = useState("");
  const [activeChannel, setActiveChannel] = useState<ExportChannel>("whatsapp");
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isSealPopoverOpen, setIsSealPopoverOpen] = useState(false);
  const [omitAnswered, setOmitAnswered] = useState(true);
  const [copiedChannel, setCopiedChannel] = useState<ExportChannel | null>(
    null
  );
  const [copiedSeal, setCopiedSeal] = useState(false);
  const [userEditedKeys, setUserEditedKeys] = useState<Record<string, boolean>>({});
  const previewToggleRef = useRef<HTMLButtonElement | null>(null);
  const previewPanelRef = useRef<HTMLDivElement | null>(null);
  const sealButtonRef = useRef<HTMLButtonElement | null>(null);
  const sealPopoverRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const sealTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (sealTimerRef.current !== null) window.clearTimeout(sealTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setUserEditedKeys({});
  }, [verificationSummary]);

  // Close export preview on Escape and restore focus if focus was inside preview
  useEffect(() => {
    if (!isPreviewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const focusInside =
          document.activeElement instanceof Node &&
          previewPanelRef.current?.contains(document.activeElement);
        setIsPreviewOpen(false);
        if (focusInside) {
          window.requestAnimationFrame(() => previewToggleRef.current?.focus());
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPreviewOpen]);

  // Close integrity seal popover on Escape / click-outside and restore focus
  useEffect(() => {
    if (!isSealPopoverOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const focusInside =
          document.activeElement instanceof Node &&
          sealPopoverRef.current?.contains(document.activeElement);
        setIsSealPopoverOpen(false);
        if (focusInside) {
          window.requestAnimationFrame(() => sealButtonRef.current?.focus());
        }
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (sealPopoverRef.current?.contains(target)) return;
      if (sealButtonRef.current?.contains(target)) return;
      setIsSealPopoverOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [isSealPopoverOpen]);

  const activeSealCode =
    sealInfo && sealInfo.status !== "tampered" ? sealInfo.sealCode : undefined;

  const exportPayloads = useMemo(
    () => ({
      whatsapp: formatWhatsAppExport(brief, questions, {
        omitAnswered,
        revisionLabel,
      }),
      email: formatEmailExport(brief, questions, {
        omitAnswered,
        revisionLabel,
      }),
      markdown: formatMarkdownSpec(
        brief,
        questions,
        readiness,
        verificationSummary,
        { omitAnswered, revisionLabel, sealCode: activeSealCode }
      ),
    }),
    [
      brief,
      questions,
      readiness,
      verificationSummary,
      omitAnswered,
      revisionLabel,
      activeSealCode,
    ]
  );

  const handleFieldChange = (
    key: keyof Omit<EditableBrief, "deliverables" | "project_title" | "client_name">,
    value: string
  ) => {
    setUserEditedKeys((prev) => ({
      ...prev,
      [key]: !isUnconfirmed(value),
    }));
    onChange({
      ...brief,
      [key]: value,
    });
  };

  const handleToggleDeliverable = (id: string) => {
    onChange({
      ...brief,
      deliverables: brief.deliverables.map((d) =>
        d.id === id ? { ...d, checked: !d.checked } : d
      ),
    });
  };

  const handleDeliverableText = (id: string, text: string) => {
    onChange({
      ...brief,
      deliverables: brief.deliverables.map((d) =>
        d.id === id ? { ...d, text } : d
      ),
    });
  };

  const handleRemoveDeliverable = (id: string) => {
    const filtered = brief.deliverables.filter((d) => d.id !== id);
    onChange({
      ...brief,
      deliverables:
        filtered.length > 0
          ? filtered
          : [
              {
                id: `del-${Date.now()}`,
                text: "To be confirmed",
                checked: false,
              },
            ],
    });
  };

  const handleAddDeliverable = () => {
    const trimmed = newDeliverable.trim();
    if (!trimmed) return;
    const item: DeliverableItem = {
      id: `del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      checked: false,
    };
    const cleanedExisting = brief.deliverables.filter(
      (d) => !isUnconfirmed(d.text)
    );
    onChange({
      ...brief,
      deliverables: [...cleanedExisting, item],
    });
    setNewDeliverable("");
  };

  const handleCopy = async (channel: ExportChannel) => {
    try {
      await navigator.clipboard.writeText(exportPayloads[channel]);
    } catch {
      onNotify?.("Clipboard permission blocked", "error");
      return;
    }
    setCopiedChannel(channel);
    onNotify?.(
      channel === "whatsapp"
        ? "Copied WhatsApp reply"
        : channel === "email"
        ? "Copied email draft"
        : "Copied Markdown spec",
      "success"
    );
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedChannel((prev) => (prev === channel ? null : prev));
      copyTimerRef.current = null;
    }, 1800);
  };

  const handleCopySealHash = async () => {
    if (!sealInfo) return;
    try {
      await navigator.clipboard.writeText(sealInfo.computedSha256);
    } catch {
      onNotify?.("Clipboard permission blocked", "error");
      return;
    }
    setCopiedSeal(true);
    onNotify?.("Copied SHA-256 digest", "success");
    if (sealTimerRef.current !== null) {
      window.clearTimeout(sealTimerRef.current);
    }
    sealTimerRef.current = window.setTimeout(() => {
      setCopiedSeal(false);
      sealTimerRef.current = null;
    }, 1800);
  };

  const handlePrint = async () => {
    if (!sealInfo && onComputeSealForPrint) {
      await onComputeSealForPrint();
      window.setTimeout(() => window.print(), 60);
      return;
    }
    window.print();
  };

  return (
    <section
      aria-label="Editable Verified Brief"
      className="verba-sheet overflow-hidden rounded-[24px]"
    >
      <header className="space-y-4 border-b border-black/[0.06] bg-[#FFFFFF] px-6 py-5 dark:border-white/[0.08] dark:bg-[#131317] sm:px-7">
        {/* Minimal Editable Document Title & Client Row (used in Seal, Verify Links & Sign-Off PDF) */}
        <div className="grid grid-cols-1 gap-3 border-b border-black/[0.05] pb-3.5 dark:border-white/[0.06] sm:grid-cols-[1.45fr_1fr]">
          <div>
            <label
              htmlFor="brief-project-title"
              className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] dark:text-[#71717A]"
            >
              Project Title
            </label>
            <input
              id="brief-project-title"
              type="text"
              readOnly={readOnly}
              maxLength={140}
              value={brief.project_title ?? ""}
              onChange={(e) =>
                !readOnly &&
                onChange({ ...brief, project_title: e.target.value })
              }
              placeholder="Untitled Project Brief"
              className="mt-0.5 -mx-2.5 w-[calc(100%+1.25rem)] rounded-[10px] border border-transparent bg-transparent px-2.5 py-1 text-[15px] font-semibold tracking-[-0.015em] text-[#11131D] placeholder:font-normal placeholder:text-[#9CA3AF] hover:bg-[#F6F6F8] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:hover:bg-white/[0.04] dark:focus:border-white/50 dark:focus:bg-[#16161B]"
            />
          </div>

          <div>
            <label
              htmlFor="brief-client-name"
              className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] dark:text-[#71717A]"
            >
              Client / Prepared For
            </label>
            <input
              id="brief-client-name"
              type="text"
              readOnly={readOnly}
              maxLength={100}
              value={brief.client_name ?? ""}
              onChange={(e) =>
                !readOnly &&
                onChange({ ...brief, client_name: e.target.value })
              }
              placeholder="Add client name (optional)"
              className="mt-0.5 -mx-2.5 w-[calc(100%+1.25rem)] rounded-[10px] border border-transparent bg-transparent px-2.5 py-1 text-sm font-medium text-[#11131D] placeholder:font-normal placeholder:text-[#9CA3AF] hover:bg-[#F6F6F8] focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:hover:bg-white/[0.04] dark:focus:border-white/50 dark:focus:bg-[#16161B]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#11131D] dark:text-[#F8F8FA]">
            Verified Project Brief
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
            Click any field to edit · Unclear items stay marked{" "}
            <span className="font-medium text-[#9A6300] dark:text-amber-200">Needs confirmation</span>
          </p>
        </div>

        {/* Grouped Action Toolbar: Ready-to-Send Reply | Save & Export */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08] sm:flex-nowrap">
          {/* Group 1: Ready-to-Send Reply */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] dark:text-[#71717A]">
              Ready-to-Send Reply
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "whatsapp", label: "Copy for WhatsApp", icon: MessageSquare },
                  { id: "email", label: "Copy Email", icon: Mail },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const copied = copiedChannel === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveChannel(id);
                      handleCopy(id);
                    }}
                    className={`verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                      copied
                        ? "bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-500/15 dark:text-emerald-200"
                        : "bg-[#F2F3F6] text-[#11131D] hover:bg-[#E5E7EB] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                    }`}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-emerald-400" />
                    ) : (
                      <Icon className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                    )}
                    {copied ? "Copied" : label}
                  </button>
                );
              })}

              <button
                ref={previewToggleRef}
                type="button"
                onClick={() => {
                  setIsSealPopoverOpen(false);
                  setIsPreviewOpen((prev) => !prev);
                }}
                className={`verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                  isPreviewOpen
                    ? "bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]"
                    : "bg-[#F2F3F6] text-[#11131D] hover:bg-[#E5E7EB] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {isPreviewOpen ? "Hide Preview" : "Preview"}
              </button>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="hidden h-9 w-px shrink-0 self-center bg-black/[0.06] dark:bg-white/[0.08] sm:block"
          />

          {/* Group 2: Save & Export */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CA3AF] dark:text-[#71717A]">
              Save &amp; Export
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrint}
                className="verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full bg-[#F2F3F6] px-3 py-1 text-xs font-medium text-[#11131D] hover:bg-[#E5E7EB] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
              >
                <Printer className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                Print / PDF
              </button>

              {onCopyVerifyLink && (
                <button
                  type="button"
                  disabled={isCopyingLink}
                  onClick={onCopyVerifyLink}
                  className="verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full bg-[#F2F3F6] px-3 py-1 text-xs font-medium text-[#11131D] hover:bg-[#E5E7EB] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                >
                  <Link2 className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                  {isCopyingLink ? "Encoding..." : "Copy Verify Link"}
                </button>
              )}

              {onSaveSnapshot && (
                <button
                  type="button"
                  disabled={isSavingSnapshot}
                  onClick={onSaveSnapshot}
                  className="verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full bg-[#11131D] px-3.5 py-1 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E2233] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                >
                  <Download className="h-3.5 w-3.5 text-[#F5A623]" />
                  {isSavingSnapshot ? "Sealing..." : "Save Brief File"}
                </button>
              )}

              {sealInfo && sealInfo.status !== "tampered" && (
                <div className="relative">
                  <button
                    ref={sealButtonRef}
                    type="button"
                    data-testid="verba-seal-button"
                    aria-expanded={isSealPopoverOpen}
                    onClick={() => {
                      setIsPreviewOpen(false);
                      setIsSealPopoverOpen((o) => !o);
                    }}
                    title={`Inspect tamper-proof SHA-256 seal (${sealInfo.sealCode})`}
                    className="verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full bg-[#11131D] px-3 py-1 font-mono-telemetry text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                  >
                    <Lock className="h-3 w-3 text-[#F5A623]" />
                    Tamper-Proof Seal · {sealInfo.sealCode}
                  </button>

                  {isSealPopoverOpen && (
                    <div
                      ref={sealPopoverRef}
                      role="dialog"
                      aria-label="Integrity seal details"
                      className="verba-pop-in verba-glass-light absolute right-0 top-full z-30 mt-2 w-[min(320px,calc(100vw-32px))] rounded-[20px] p-4 shadow-[0_18px_40px_-10px_rgba(17,19,29,0.28)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.85)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono-telemetry text-xs font-semibold text-[#11131D] dark:text-[#F8F8FA]">
                          <Lock className="h-3.5 w-3.5 text-[#16A34A] dark:text-emerald-400" />
                          {sealInfo.sealCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsSealPopoverOpen(false)}
                          aria-label="Close seal popover"
                          className="verba-interactive cursor-pointer rounded-full bg-[#F2F3F6] p-1 text-[#6B7280] hover:bg-[#E5E7EB] hover:text-[#11131D] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:hover:bg-[#27272F] dark:hover:text-[#F8F8FA]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="mt-2 text-[11px] leading-relaxed text-[#6B7280] dark:text-[#A1A1AA]">
                        Deterministic FIPS 180-4 SHA-256 seal computed locally in Rust/WASM.
                      </p>

                      <div className="mt-2 rounded-[12px] border border-black/[0.06] bg-[#FFFFFF] p-2.5 font-mono-telemetry text-[10px] leading-relaxed break-all text-[#11131D] dark:border-white/[0.08] dark:bg-[#0D0D11] dark:text-[#E4E4E7]">
                        {sealInfo.computedSha256}
                      </div>

                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={handleCopySealHash}
                            className="verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full bg-[#F2F3F6] px-3 py-1 text-[11px] font-semibold text-[#11131D] hover:bg-[#E5E7EB] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                          >
                            {copiedSeal ? (
                              <Check className="h-3 w-3 text-[#16A34A] dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedSeal ? "Copied SHA-256" : "Copy SHA-256"}
                          </button>

                          {onSimulateTamper && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsSealPopoverOpen(false);
                                onSimulateTamper();
                              }}
                              className="verba-interactive inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1 text-[11px] font-semibold text-[#9F1239] hover:bg-[#FFE4E6] dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                            >
                              <ShieldAlert className="h-3 w-3 text-[#E11D48] dark:text-rose-400" />
                              Test Tamper Alert (Change 1 Character)
                            </button>
                          )}
                        </div>
                        {onSimulateTamper && (
                          <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                            Proves that editing even 1 character breaks the seal.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Collapsible Export Preview Panel */}
      {isPreviewOpen && (
        <div
          ref={previewPanelRef}
          className="verba-pop-in verba-glass-light mx-6 my-4 rounded-[20px] p-4 sm:mx-7"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["whatsapp", "email", "markdown"] as const).map((channel) => (
                <button
                  key={channel}
                  type="button"
                  onClick={() => setActiveChannel(channel)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                    activeChannel === channel
                      ? "bg-[#11131D] text-[#FFFFFF] dark:bg-[#FFFFFF] dark:text-[#09090B]"
                      : "bg-[#FFFFFF] text-[#11131D] hover:bg-[#F2F3F6] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                  }`}
                >
                  {channelLabel(channel)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                <input
                  type="checkbox"
                  checked={omitAnswered}
                  onChange={(e) => setOmitAnswered(e.target.checked)}
                  className="accent-[#11131D] dark:accent-[#FFFFFF]"
                />
                Omit answered questions
              </label>

              <button
                type="button"
                onClick={() => handleCopy(activeChannel)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#11131D] px-3 py-1 text-xs font-semibold text-[#FFFFFF] transition hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
              >
                {copiedChannel === activeChannel ? (
                  <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedChannel === activeChannel ? "Copied" : "Copy"}
              </button>

              <button
                type="button"
                onClick={() => setIsPreviewOpen(false)}
                aria-label="Close export preview"
                className="cursor-pointer rounded-full bg-[#FFFFFF] p-1.5 text-[#6B7280] hover:bg-[#F2F3F6] hover:text-[#11131D] dark:bg-[#1A1A20] dark:text-[#A1A1AA] dark:hover:bg-[#27272F] dark:hover:text-[#F8F8FA]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <pre className="verba-scroll max-h-72 overflow-auto rounded-[16px] border border-black/[0.06] bg-[#FFFFFF] p-3.5 font-mono-telemetry text-xs leading-relaxed text-[#11131D] whitespace-pre-wrap break-words [overflow-wrap:anywhere] dark:border-white/[0.08] dark:bg-[#0D0D11] dark:text-[#F8F8FA]">
            {exportPayloads[activeChannel]}
          </pre>
          <span className="sr-only" aria-live="polite">
            {copiedChannel ? `${channelLabel(copiedChannel)} copied to clipboard.` : ""}
          </span>
        </div>
      )}

      <div className="space-y-5 p-6 sm:p-7">
        <div className="grid gap-4 sm:grid-cols-2">
          {SINGLE_FIELDS.map((field) => {
            const val = brief[field.key];
            const unconfirmed = isUnconfirmed(val);
            const fullWidth = Boolean(field.fullWidth);

            return (
              <div
                key={field.key}
                className={`rounded-[20px] p-4 transition-[background-color,border-color,box-shadow] duration-250 ease-[var(--ease-tactile)] ${
                  unconfirmed
                    ? "border border-dashed border-[#F5A623]/70 bg-[#F2F3F6] dark:border-[#F5A623]/55 dark:bg-[#1A1A20]"
                    : "border border-black/[0.06] bg-[#FFFFFF] shadow-[0_2px_10px_-4px_rgba(17,19,29,0.05)] dark:border-white/[0.08] dark:bg-[#16161B] dark:shadow-none"
                } ${fullWidth ? "sm:col-span-2" : ""}`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor={`brief-${field.key}`}
                    className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#A1A1AA]"
                  >
                    {field.label}
                  </label>
                  {unconfirmed ? (
                    <span
                      key={`${field.key}-tbc`}
                      className="verba-pop-in inline-flex items-center gap-1 rounded-full bg-[#FEF9EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A6300] dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623]" aria-hidden="true" />
                      Needs confirmation
                    </span>
                  ) : (
                    <span
                      key={`${field.key}-ok`}
                      className="verba-pop-in inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-semibold text-[#065F46] dark:bg-emerald-500/15 dark:text-emerald-200"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A] dark:bg-emerald-400" aria-hidden="true" />
                      {userEditedKeys[field.key] ? "Confirmed by you" : "Confirmed"}
                    </span>
                  )}
                </div>

                {field.multiline ? (
                  <textarea
                    id={`brief-${field.key}`}
                    rows={2}
                    readOnly={readOnly}
                    value={val}
                    onChange={(e) =>
                      !readOnly && handleFieldChange(field.key, e.target.value)
                    }
                    className={`verba-interactive w-full resize-y rounded-[12px] px-2.5 py-1.5 text-sm text-[#11131D] focus:border focus:border-solid focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:text-[#F8F8FA] dark:focus:border-white/50 dark:focus:bg-[#16161B] ${
                      unconfirmed
                        ? "border-0 border-b border-dashed border-[#F5A623] bg-[#FFFFFF] dark:bg-[#121216]"
                        : "border border-transparent bg-[#F6F6F8] dark:bg-[#121216]"
                    }`}
                  />
                ) : (
                  <input
                    id={`brief-${field.key}`}
                    type="text"
                    readOnly={readOnly}
                    value={val}
                    onChange={(e) =>
                      !readOnly && handleFieldChange(field.key, e.target.value)
                    }
                    className={`verba-interactive w-full rounded-[12px] px-2.5 py-1.5 text-sm text-[#11131D] focus:border focus:border-solid focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:text-[#F8F8FA] dark:focus:border-white/50 dark:focus:bg-[#16161B] ${
                      unconfirmed
                        ? "border-0 border-b border-dashed border-[#F5A623] bg-[#FFFFFF] dark:bg-[#121216]"
                        : "border border-transparent bg-[#F6F6F8] dark:bg-[#121216]"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-[20px] bg-[#F2F3F6] p-4 dark:bg-[#1A1A20] sm:p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#11131D] dark:text-[#F8F8FA]">
              Deliverables Checklist
            </span>
            <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              {brief.deliverables.filter((d) => d.checked).length}/
              {brief.deliverables.length} confirmed
            </span>
          </div>

          <ul className="space-y-2">
            {brief.deliverables.map((item) => {
              const unconfirmed = isUnconfirmed(item.text);
              return (
                <li
                  key={item.id}
                  className="flex items-center gap-2 rounded-[14px] bg-[#FFFFFF] px-3 py-2 shadow-2xs dark:border dark:border-white/[0.06] dark:bg-[#131317]"
                >
                  <button
                    type="button"
                    aria-label={`Toggle ${item.text}`}
                    onClick={() => handleToggleDeliverable(item.id)}
                    className="cursor-pointer text-[#11131D] hover:text-[#1E2233] dark:text-[#F8F8FA] dark:hover:text-[#E4E4E7]"
                  >
                    {item.checked ? (
                      <CheckSquare className="h-4 w-4 text-[#16A34A] dark:text-emerald-400" />
                    ) : (
                      <Square className="h-4 w-4 text-[#9CA3AF] dark:text-[#71717A]" />
                    )}
                  </button>

                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) =>
                      handleDeliverableText(item.id, e.target.value)
                    }
                    className={`min-w-0 flex-1 bg-transparent text-sm focus:outline-none ${
                      item.checked
                        ? "line-through text-[#6B7280] dark:text-[#A1A1AA]"
                        : "text-[#11131D] dark:text-[#F8F8FA]"
                    }`}
                  />

                  {unconfirmed && (
                    <span className="shrink-0 rounded-full bg-[#FEF9EC] px-2 py-0.5 text-[10px] font-semibold text-[#9A6300] dark:bg-amber-500/15 dark:text-amber-200">
                      Needs confirmation
                    </span>
                  )}

                  <button
                    type="button"
                    aria-label={`Remove ${item.text}`}
                    onClick={() => handleRemoveDeliverable(item.id)}
                    className="cursor-pointer p-1 text-[#9CA3AF] hover:text-[#9F1239] dark:text-[#71717A] dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={newDeliverable}
              onChange={(e) => setNewDeliverable(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddDeliverable();
                }
              }}
              placeholder="Add deliverable (e.g., Deployed staging preview)..."
              className="min-w-0 flex-1 rounded-full border border-black/[0.06] bg-[#FFFFFF] px-4 py-1.5 text-sm text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50"
            />
            <button
              type="button"
              onClick={handleAddDeliverable}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#11131D] px-4 py-1.5 text-xs font-medium text-[#FFFFFF] transition hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] pt-2 text-[11px] text-[#6B7280] dark:border-white/[0.08] dark:text-[#A1A1AA]">
          <Copy className="h-3 w-3" />
          <span>Exports always reflect your latest brief and question edits.</span>
          <span className="sr-only" aria-live="polite">
            {copiedChannel ? `${channelLabel(copiedChannel)} copied to clipboard.` : ""}
          </span>
        </div>
      </div>
    </section>
  );
}

export function ClientQuestionsPanel({
  questions,
  brief,
  readiness,
  verificationSummary,
  revisionLabel,
  sealCode,
  readOnly = false,
  onNotify,
  onChange,
}: ClientQuestionsPanelProps) {
  const [newQuestionText, setNewQuestionText] = useState("");
  const [newQuestionTier, setNewQuestionTier] =
    useState<QuestionTier>("Blocking");
  const [copiedChannel, setCopiedChannel] = useState<ExportChannel | null>(
    null
  );
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const unansweredCount = questions.filter((q) => !q.answered).length;

  const handleToggleAnswered = (id: string) => {
    onChange(
      questions.map((q) => (q.id === id ? { ...q, answered: !q.answered } : q))
    );
  };

  const handleToggleTier = (id: string) => {
    onChange(
      questions.map((q) =>
        q.id === id
          ? {
              ...q,
              tier: q.tier === "Blocking" ? "Clarifying" : "Blocking",
            }
          : q
      )
    );
  };

  const handleEditQuestion = (id: string, text: string) => {
    onChange(
      questions.map((q) => (q.id === id ? { ...q, question: text } : q))
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const next = [...questions];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    onChange(next);
  };

  const handleDelete = (id: string) => {
    onChange(questions.filter((q) => q.id !== id));
  };

  const handleAddQuestion = () => {
    const trimmed = newQuestionText.trim();
    if (!trimmed) return;
    const item: EditableQuestion = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tier: newQuestionTier,
      question: trimmed,
      reason: "Added manually during brief review.",
      answered: false,
    };
    onChange([...questions, item]);
    setNewQuestionText("");
  };

  const handleCopyChannel = async (channel: ExportChannel) => {
    const payload =
      channel === "whatsapp"
        ? formatWhatsAppExport(brief, questions, {
            omitAnswered: true,
            revisionLabel,
          })
        : channel === "email"
        ? formatEmailExport(brief, questions, {
            omitAnswered: true,
            revisionLabel,
          })
        : formatMarkdownSpec(brief, questions, readiness, verificationSummary, {
            omitAnswered: true,
            revisionLabel,
            sealCode,
          });
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      onNotify?.("Clipboard permission blocked", "error");
      return;
    }
    setCopiedChannel(channel);
    onNotify?.(
      channel === "whatsapp"
        ? "Copied WhatsApp reply"
        : channel === "email"
        ? "Copied email draft"
        : "Copied Markdown spec",
      "success"
    );
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedChannel((prev) => (prev === channel ? null : prev));
      copyTimerRef.current = null;
    }, 1800);
  };

  return (
    <section
      aria-label="Prioritized Client Questions"
      className="verba-sheet overflow-hidden rounded-[24px]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-[#FFFFFF] px-6 py-4 dark:border-white/[0.08] dark:bg-[#131317] sm:px-7">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-[#11131D] dark:text-[#F8F8FA]" />
          <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#11131D] dark:text-[#F8F8FA]">
            Needs Client Confirmation ({unansweredCount} open)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "whatsapp", label: "WhatsApp", icon: MessageSquare },
              { id: "email", label: "Email", icon: Mail },
              { id: "markdown", label: "Markdown", icon: FileCode2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const copied = copiedChannel === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleCopyChannel(id)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                  copied
                    ? "bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-500/15 dark:text-emerald-200"
                    : "bg-[#F2F3F6] text-[#11131D] hover:bg-[#E5E7EB] dark:bg-[#1A1A20] dark:text-[#E4E4E7] dark:hover:bg-[#27272F]"
                }`}
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-emerald-400" />
                ) : (
                  <Icon className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#A1A1AA]" />
                )}
                {copied ? "Copied" : label}
              </button>
            );
          })}
        </div>
      </header>

      {questions.length === 0 ? (
        <p className="p-5 text-sm text-[#6B7280] dark:text-[#A1A1AA]">
          No client clarification questions yet. Add one below or click a vague
          phrase in the Original Message.
        </p>
      ) : (
        <ol className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {questions.map((q, idx) => (
            <li
              key={q.id}
              className={`p-5 transition sm:px-7 ${
                q.answered ? "bg-[#F6F6F8] opacity-70 dark:bg-[#0E0E12]" : ""
              }`}
            >
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  aria-label={
                    q.answered ? "Mark question unanswered" : "Mark answered"
                  }
                  onClick={() => handleToggleAnswered(q.id)}
                  className="mt-1 cursor-pointer text-[#11131D] hover:text-[#1E2233] dark:text-[#F8F8FA] dark:hover:text-[#E4E4E7]"
                >
                  {q.answered ? (
                    <CheckSquare className="h-4 w-4 text-[#16A34A] dark:text-emerald-400" />
                  ) : (
                    <Square className="h-4 w-4 text-[#9CA3AF] dark:text-[#71717A]" />
                  )}
                </button>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-telemetry text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleTier(q.id)}
                        title="Click to toggle Blocking / Clarifying"
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                          q.tier === "Blocking"
                            ? "bg-[#FFF1F2] text-[#9F1239] hover:bg-[#FFE4E6] dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                            : "bg-[#FEF9EC] text-[#9A6300] hover:bg-[#FDE68A]/50 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            q.tier === "Blocking" ? "bg-[#E11D48] dark:bg-rose-400" : "bg-[#F5A623]"
                          }`}
                        />
                        {q.tier}
                      </button>
                      {q.answered && (
                        <span className="text-[11px] font-medium text-[#065F46] dark:text-emerald-200">
                          Answered (omitted from replies)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        aria-label="Move question up"
                        className="cursor-pointer rounded-full p-1.5 text-[#6B7280] hover:bg-[#F2F3F6] hover:text-[#11131D] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#A1A1AA] dark:hover:bg-[#1A1A20] dark:hover:text-[#F8F8FA]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === questions.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        aria-label="Move question down"
                        className="cursor-pointer rounded-full p-1.5 text-[#6B7280] hover:bg-[#F2F3F6] hover:text-[#11131D] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#A1A1AA] dark:hover:bg-[#1A1A20] dark:hover:text-[#F8F8FA]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(q.id)}
                        aria-label="Delete question"
                        className="cursor-pointer rounded-full p-1.5 text-[#9CA3AF] hover:bg-[#FFF1F2] hover:text-[#9F1239] dark:text-[#71717A] dark:hover:bg-rose-500/15 dark:hover:text-rose-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    readOnly={readOnly}
                    value={q.question}
                    onChange={(e) =>
                      !readOnly && handleEditQuestion(q.id, e.target.value)
                    }
                    aria-label={`Question ${idx + 1}`}
                    className={`w-full resize-y rounded-[12px] border border-transparent bg-[#F6F6F8] px-3 py-1.5 text-sm focus:border-[#11131D] focus:bg-[#FFFFFF] focus:outline-none dark:bg-[#121216] dark:focus:border-white/50 dark:focus:bg-[#16161B] ${
                      q.answered
                        ? "line-through text-[#6B7280] dark:text-[#A1A1AA]"
                        : "text-[#11131D] dark:text-[#F8F8FA]"
                    }`}
                  />

                  {q.reason && (
                    <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                      Why it matters: {q.reason}
                    </p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {/* Add Custom Question */}
      <div className="border-t border-black/[0.06] bg-[#F6F6F8] px-6 py-4 dark:border-white/[0.08] dark:bg-[#0E0E12] sm:px-7">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setNewQuestionTier((t) =>
                t === "Blocking" ? "Clarifying" : "Blocking"
              )
            }
            title="Toggle priority for new question"
            className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
              newQuestionTier === "Blocking"
                ? "bg-[#FFF1F2] text-[#9F1239] dark:bg-rose-500/15 dark:text-rose-200"
                : "bg-[#FEF9EC] text-[#9A6300] dark:bg-amber-500/15 dark:text-amber-200"
            }`}
          >
            {newQuestionTier}
          </button>
          <input
            type="text"
            value={newQuestionText}
            onChange={(e) => setNewQuestionText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddQuestion();
              }
            }}
            placeholder="Add a custom client question..."
            className="min-w-[180px] flex-1 rounded-full border border-black/[0.06] bg-[#FFFFFF] px-4 py-1.5 text-sm text-[#11131D] placeholder:text-[#9CA3AF] focus:border-[#11131D] focus:outline-none dark:border-white/[0.08] dark:bg-[#121216] dark:text-[#F8F8FA] dark:placeholder:text-[#71717A] dark:focus:border-white/50"
          />
          <button
            type="button"
            onClick={handleAddQuestion}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#11131D] px-4 py-1.5 text-xs font-semibold text-[#FFFFFF] transition hover:bg-[#1E2233] dark:bg-[#FFFFFF] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Question
          </button>
        </div>
      </div>
    </section>
  );
}

export { PrintBriefSheet } from "@/components/PrintBriefSheet";
