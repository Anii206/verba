"use client";

import { useState } from "react";
import {
  Check,
  CheckSquare,
  Copy,
  FileCode2,
  FileText,
  Plus,
  Square,
  Trash2,
} from "lucide-react";
import { formatBriefMarkdown, formatBriefPlainText } from "@/lib/exporters";
import type { DeliverableItem, EditableBrief } from "@/lib/schemas";

interface BriefEditorProps {
  brief: EditableBrief;
  onChange: (next: EditableBrief) => void;
}

const SINGLE_FIELDS: Array<{
  key: keyof Omit<EditableBrief, "deliverables">;
  label: string;
  multiline?: boolean;
}> = [
  { key: "goal", label: "Project Goal", multiline: true },
  { key: "target_users", label: "Target Users" },
  { key: "scope", label: "Confirmed Scope", multiline: true },
  { key: "timeline", label: "Timeline & Milestones" },
  { key: "content_ownership", label: "Content & Asset Ownership" },
  { key: "acceptance_criteria", label: "Acceptance Criteria", multiline: true },
];

function isUnconfirmed(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return trimmed.length === 0 || trimmed === "to be confirmed";
}

export function BriefEditor({ brief, onChange }: BriefEditorProps) {
  const [newDeliverable, setNewDeliverable] = useState("");
  const [copiedFormat, setCopiedFormat] = useState<"plain" | "markdown" | null>(
    null
  );

  const handleFieldChange = (
    key: keyof Omit<EditableBrief, "deliverables">,
    value: string
  ) => {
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
          : [{ id: `del-${Date.now()}`, text: "To be confirmed", checked: false }],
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

  const handleCopy = async (format: "plain" | "markdown") => {
    const payload =
      format === "plain"
        ? formatBriefPlainText(brief)
        : formatBriefMarkdown(brief);
    await navigator.clipboard.writeText(payload);
    setCopiedFormat(format);
    window.setTimeout(() => {
      setCopiedFormat((prev) => (prev === format ? null : prev));
    }, 1800);
  };

  return (
    <section
      aria-label="Editable Verified Brief"
      className="rounded-xl border border-[#DFD3C0] bg-[#FFFDF9] shadow-xs"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7DEC9] bg-[#EFE7DA]/70 px-4 py-3 rounded-t-xl">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-[#3E1018]">
            Verified Project Brief
          </h2>
          <p className="text-xs text-[#62564E]">
            Inline-editable fields · Unstated details stay flagged as{" "}
            <span className="font-medium text-[#8A4B08]">To be confirmed</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy("plain")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFD3C0] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-medium text-[#3E1018] transition hover:border-[#5B1A24] hover:bg-[#F7EAEC]"
          >
            {copiedFormat === "plain" ? (
              <Check className="h-3.5 w-3.5 text-[#1F5E3B]" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-[#5B1A24]" />
            )}
            {copiedFormat === "plain" ? "Copied!" : "Copy Plain Text"}
          </button>

          <button
            type="button"
            onClick={() => handleCopy("markdown")}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#5B1A24] bg-[#5B1A24] px-2.5 py-1.5 text-xs font-medium text-[#FFFDF9] transition hover:bg-[#3E1018]"
          >
            {copiedFormat === "markdown" ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5" />
            )}
            {copiedFormat === "markdown" ? "Copied!" : "Copy Markdown"}
          </button>
        </div>
      </header>

      <div className="space-y-4 p-4">
        <div className="grid gap-3.5 sm:grid-cols-2">
          {SINGLE_FIELDS.map((field) => {
            const val = brief[field.key];
            const unconfirmed = isUnconfirmed(val);
            const fullWidth = field.multiline;

            return (
              <div
                key={field.key}
                className={`rounded-lg border p-3 transition ${
                  unconfirmed
                    ? "border-[#E6C596] bg-[#FDF8EE]"
                    : "border-[#E7DEC9] bg-[#F6F1E9]/45"
                } ${fullWidth ? "sm:col-span-2" : ""}`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor={`brief-${field.key}`}
                    className="text-xs font-semibold uppercase tracking-wider text-[#5B1A24]"
                  >
                    {field.label}
                  </label>
                  {unconfirmed && (
                    <span className="rounded-full border border-[#D8B480] bg-[#FDF1DC] px-2 py-0.5 text-[11px] font-semibold text-[#8A4B08]">
                      To be confirmed
                    </span>
                  )}
                </div>

                {field.multiline ? (
                  <textarea
                    id={`brief-${field.key}`}
                    rows={2}
                    value={val}
                    onChange={(e) =>
                      handleFieldChange(field.key, e.target.value)
                    }
                    className="w-full resize-y rounded-md border border-transparent bg-[#FFFDF9]/80 px-2.5 py-1.5 text-sm text-[#1F1B18] focus:border-[#5B1A24] focus:bg-[#FFFDF9] focus:outline-none"
                  />
                ) : (
                  <input
                    id={`brief-${field.key}`}
                    type="text"
                    value={val}
                    onChange={(e) =>
                      handleFieldChange(field.key, e.target.value)
                    }
                    className="w-full rounded-md border border-transparent bg-[#FFFDF9]/80 px-2.5 py-1.5 text-sm text-[#1F1B18] focus:border-[#5B1A24] focus:bg-[#FFFDF9] focus:outline-none"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-[#E7DEC9] bg-[#F6F1E9]/45 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#5B1A24]">
              Deliverables Checklist
            </span>
            <span className="text-xs text-[#62564E]">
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
                  className="flex items-center gap-2 rounded-md border border-[#E7DEC9] bg-[#FFFDF9] px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    aria-label={`Toggle ${item.text}`}
                    onClick={() => handleToggleDeliverable(item.id)}
                    className="cursor-pointer text-[#5B1A24] hover:text-[#3E1018]"
                  >
                    {item.checked ? (
                      <CheckSquare className="h-4 w-4 text-[#1F5E3B]" />
                    ) : (
                      <Square className="h-4 w-4 text-[#8D7D70]" />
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
                        ? "line-through text-[#62564E]"
                        : "text-[#1F1B18]"
                    }`}
                  />

                  {unconfirmed && (
                    <span className="shrink-0 rounded-full bg-[#FDF1DC] px-2 py-0.5 text-[10px] font-semibold text-[#8A4B08]">
                      To be confirmed
                    </span>
                  )}

                  <button
                    type="button"
                    aria-label={`Remove ${item.text}`}
                    onClick={() => handleRemoveDeliverable(item.id)}
                    className="cursor-pointer p-1 text-[#8D7D70] hover:text-[#7E1D2A]"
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
              className="min-w-0 flex-1 rounded-lg border border-[#DFD3C0] bg-[#FFFDF9] px-3 py-1.5 text-sm text-[#1F1B18] placeholder:text-[#8D7D70] focus:border-[#5B1A24] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddDeliverable}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#5B1A24] bg-[#5B1A24] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] transition hover:bg-[#3E1018]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E7DEC9] pt-2 text-[11px] text-[#62564E]">
          <Copy className="h-3 w-3" />
          <span>Exports always reflect your latest inline edits.</span>
        </div>
      </div>
    </section>
  );
}
