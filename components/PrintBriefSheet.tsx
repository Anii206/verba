"use client";

import { useEffect, useState } from "react";
import { VerbaMark } from "@/components/VerbaMark";
import type {
  EditableBrief,
  EditableQuestion,
  ReadinessOutput,
  SnapshotIntegrityState,
  VerificationSummary,
  VerifiedRequirement,
} from "@/lib/schemas";

export interface PrintBriefSheetProps {
  originalText: string;
  brief: EditableBrief;
  questions: EditableQuestion[];
  requirements?: VerifiedRequirement[];
  readiness: ReadinessOutput;
  verificationSummary: VerificationSummary;
  revisionLabel?: string;
  sealInfo?: SnapshotIntegrityState | null;
}

const BRIEF_FIELDS: Array<{
  key: keyof Omit<EditableBrief, "deliverables" | "project_title" | "client_name">;
  label: string;
}> = [
  { key: "goal", label: "Project Goal" },
  { key: "target_users", label: "Target Audience" },
  { key: "scope", label: "Confirmed Scope" },
  { key: "timeline", label: "Timeline & Milestones" },
  { key: "content_ownership", label: "Content & Asset Ownership" },
  { key: "acceptance_criteria", label: "Acceptance Criteria" },
];

function isUnconfirmed(value: string): boolean {
  const trimmed = value.trim().toLowerCase();
  return trimmed.length === 0 || trimmed === "to be confirmed";
}

export function PrintBriefSheet({
  originalText,
  brief,
  questions,
  requirements = [],
  readiness,
  verificationSummary,
  revisionLabel,
  sealInfo = null,
}: PrintBriefSheetProps) {
  const [formattedDate, setFormattedDate] = useState("");

  useEffect(() => {
    setFormattedDate(
      new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    );
  }, []);

  const confirmedFields = BRIEF_FIELDS.filter(
    (f) => !isUnconfirmed(brief[f.key])
  );
  const unresolvedFields = BRIEF_FIELDS.filter((f) =>
    isUnconfirmed(brief[f.key])
  );
  const confirmedDeliverables = brief.deliverables.filter(
    (d) => !isUnconfirmed(d.text)
  );
  const unresolvedDeliverables = brief.deliverables.filter((d) =>
    isUnconfirmed(d.text)
  );
  const openQuestions = questions.filter((q) => !q.answered);
  const citedRequirements = requirements.filter(
    (r) => Boolean(r.quote) && r.status !== "Missing"
  );

  const projectTitle = brief.project_title?.trim();
  const clientName = brief.client_name?.trim();

  return (
    <article
      aria-label="Verified Scope and Sign-Off Print Sheet"
      className="print-only mx-auto max-w-3xl bg-[#FFFFFF] text-[#11131D]"
    >
      {/* Executive Document Header */}
      <header className="mb-5 border-b-2 border-[#11131D] pb-3.5">
        <div className="flex items-start justify-between gap-6">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <VerbaMark size={26} />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
                Verba — Verified Scope &amp; Sign-Off Sheet
              </div>
              <h1 className="mt-0.5 text-xl font-bold tracking-[-0.02em] text-[#11131D]">
                {projectTitle || "Verified Project Scope Brief"}
              </h1>
              <p className="mt-0.5 text-[11px] text-[#4B5563]">
                {clientName ? (
                  <>
                    <strong className="text-[#11131D]">Prepared For:</strong>{" "}
                    {clientName} ·{" "}
                  </>
                ) : null}
                {formattedDate ? `Prepared ${formattedDate} · ` : ""}
                {revisionLabel ? `${revisionLabel} · ` : ""}
                Rust/WASM quote verification ({verificationSummary.verified_quote_count}/
                {verificationSummary.total_requirements} verbatim quotes ·{" "}
                {verificationSummary.downgraded_count} AI assumptions downgraded)
              </p>
            </div>
          </div>

          <div className="shrink-0 text-right font-mono-telemetry text-[11px] text-[#11131D]">
            <div className="font-bold">Readiness {readiness.score}%</div>
            {sealInfo && (
              <div className="mt-0.5 text-[10px] text-[#6B7280]">
                {sealInfo.sealCode} ·{" "}
                {sealInfo.status === "tampered" ? "TAMPERED" : "VERIFIED"}
              </div>
            )}
          </div>
        </div>

        {sealInfo && (
          <div className="mt-2 rounded border border-[#D4D7DF] bg-[#F8F9FB] px-2.5 py-1.5 font-mono-telemetry text-[10px] text-[#11131D] break-all">
            <strong>SHA-256 Fingerprint ({sealInfo.sealCode}):</strong>{" "}
            {sealInfo.computedSha256}
          </div>
        )}
      </header>

      {/* 1. Confirmed Scope & Deliverables */}
      <section className="print-avoid-break mb-5">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#11131D]">
          Confirmed Scope &amp; Deliverables
        </h2>

        {confirmedFields.length === 0 && confirmedDeliverables.length === 0 ? (
          <p className="text-xs italic text-[#6B7280]">
            No confirmed fields recorded yet.
          </p>
        ) : (
          <table className="w-full border-collapse text-xs">
            <tbody>
              {confirmedFields.map((field) => (
                <tr key={field.key} className="border-b border-[#D4D7DF]">
                  <th className="w-44 py-2 pr-3 text-left font-semibold align-top text-[#11131D]">
                    {field.label}
                  </th>
                  <td className="py-2 align-top text-[#11131D] break-words [overflow-wrap:anywhere]">
                    {brief[field.key]}
                  </td>
                </tr>
              ))}
              {confirmedDeliverables.length > 0 && (
                <tr className="border-b border-[#D4D7DF]">
                  <th className="w-44 py-2 pr-3 text-left font-semibold align-top text-[#11131D]">
                    Deliverables
                  </th>
                  <td className="py-2 align-top text-[#11131D]">
                    <ul className="space-y-1">
                      {confirmedDeliverables.map((d) => (
                        <li key={d.id}>
                          {d.checked ? "☑" : "☐"} {d.text}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </section>

      {/* 2. Verbatim Source Citations */}
      {citedRequirements.length > 0 && (
        <section className="print-avoid-break mb-5">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#11131D]">
            Verified Requirements &amp; Verbatim Citations
          </h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-[#11131D] text-left uppercase tracking-wider text-[#6B7280]">
                <th className="py-1.5 pr-2 font-semibold">Requirement</th>
                <th className="py-1.5 pr-2 font-semibold">Status</th>
                <th className="py-1.5 pr-2 font-semibold">Client Quote</th>
                <th className="py-1.5 font-semibold">Span</th>
              </tr>
            </thead>
            <tbody>
              {citedRequirements.map((req, idx) => (
                <tr key={`${req.title}-${idx}`} className="border-b border-[#D4D7DF]">
                  <td className="py-1.5 pr-2 font-medium align-top text-[#11131D]">
                    {req.title}
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap align-top text-[#11131D]">
                    {req.status}
                  </td>
                  <td className="py-1.5 pr-2 italic align-top text-[#4B5563]">
                    &ldquo;{req.quote}&rdquo;
                  </td>
                  <td className="py-1.5 font-mono-telemetry whitespace-nowrap align-top text-[#6B7280]">
                    {req.span ? `[${req.span[0]}:${req.span[1]}]` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* 3. Unresolved / Explicitly Excluded Until Confirmed */}
      <section className="print-avoid-break mb-5 rounded border border-[#11131D] bg-[#F8F9FB] p-3.5">
        <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#11131D]">
          Unresolved / Explicitly Excluded Until Confirmed
        </h2>
        <p className="mb-2 text-[11px] text-[#4B5563]">
          Items below are not included in committed delivery scope until written
          confirmation is provided by the client:
        </p>

        {unresolvedFields.length === 0 &&
        unresolvedDeliverables.length === 0 &&
        openQuestions.length === 0 ? (
          <p className="text-xs font-medium text-[#065F46]">
            All scope fields and client clarification questions are resolved.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {(unresolvedFields.length > 0 || unresolvedDeliverables.length > 0) && (
              <ul className="list-disc space-y-0.5 pl-4 text-[#11131D]">
                {unresolvedFields.map((f) => (
                  <li key={f.key}>
                    <strong>{f.label}:</strong> To be confirmed
                  </li>
                ))}
                {unresolvedDeliverables.map((d) => (
                  <li key={d.id}>
                    <strong>Deliverable:</strong> {d.text}
                  </li>
                ))}
              </ul>
            )}

            {openQuestions.length > 0 && (
              <div>
                <div className="mb-1 text-[11px] font-semibold text-[#11131D]">
                  Open Client Clarification Questions ({openQuestions.length}):
                </div>
                <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[#11131D]">
                  {openQuestions.map((q) => (
                    <li key={q.id}>
                      <strong>[{q.tier}]</strong> {q.question}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 4. Verbatim Client Request */}
      <section className="print-avoid-break mb-6">
        <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#11131D]">
          Original Client Request (Verbatim Reference)
        </h2>
        <blockquote className="border-l-2 border-[#11131D] pl-3 text-[11px] leading-relaxed text-[#374151] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {originalText}
        </blockquote>
      </section>

      {/* 5. Formal Dual Approval & Sign-Off */}
      <section className="print-avoid-break border-t-2 border-[#11131D] pt-4">
        <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-[#11131D]">
          Approval &amp; Sign-Off
        </h2>

        <div className="grid grid-cols-2 gap-8 text-xs text-[#11131D]">
          <div className="space-y-4">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Prepared By (Agency / Lead)
              </div>
              <div className="mt-7 border-b border-[#11131D]" />
              <div className="mt-1 flex justify-between text-[10px] text-[#6B7280]">
                <span>Signature &amp; Printed Name</span>
                <span>Date</span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Client Approval{clientName ? ` · ${clientName}` : ""}
              </div>
              <div className="mt-7 border-b border-[#11131D]" />
              <div className="mt-1 flex justify-between text-[10px] text-[#6B7280]">
                <span>Signature &amp; Printed Name</span>
                <span>Date</span>
              </div>
            </div>
          </div>
        </div>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#D4D7DF] pt-2 text-[10px] text-[#6B7280]">
          <span>
            Verified locally via Verba Rust/WASM · Zero server storage
          </span>
          {sealInfo && (
            <span className="font-mono-telemetry text-[#11131D]">
              Seal: {sealInfo.sealCode}
            </span>
          )}
        </footer>
      </section>
    </article>
  );
}
