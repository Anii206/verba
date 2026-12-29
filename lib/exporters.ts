import type {
  EditableBrief,
  EditableQuestion,
  ReadinessOutput,
  VerificationSummary,
} from "./schemas";

export interface ExportOptions {
  omitAnswered?: boolean;
  revisionLabel?: string;
  sealCode?: string;
}

function isTbc(val: string): boolean {
  const norm = val.trim().toLowerCase();
  return norm.length === 0 || norm === "to be confirmed";
}

function filterQuestions(
  questions: EditableQuestion[],
  omitAnswered = true
): EditableQuestion[] {
  const list = omitAnswered
    ? questions.filter((q) => !q.answered)
    : questions;
  return [...list].sort((a, b) => {
    if (a.tier === b.tier) return 0;
    return a.tier === "Blocking" ? -1 : 1;
  });
}

export function formatWhatsAppExport(
  brief: EditableBrief,
  questions: EditableQuestion[],
  options: ExportOptions = {}
): string {
  const activeQuestions = filterQuestions(
    questions,
    options.omitAnswered ?? true
  );

  const confirmedLines: string[] = [];
  const tbcLines: string[] = [];

  const fields: Array<[string, string]> = [
    ["Goal", brief.goal],
    ["Target Users", brief.target_users],
    ["Scope", brief.scope],
    ["Timeline", brief.timeline],
    ["Content Ownership", brief.content_ownership],
    ["Acceptance Criteria", brief.acceptance_criteria],
  ];

  for (const [label, value] of fields) {
    if (isTbc(value)) {
      tbcLines.push(`• ${label}: To be confirmed`);
    } else {
      confirmedLines.push(`• ${label}: ${value}`);
    }
  }

  const deliverableItems = brief.deliverables.filter((d) => !isTbc(d.text));
  if (deliverableItems.length > 0) {
    confirmedLines.push(
      `• Deliverables: ${deliverableItems.map((d) => d.text).join(", ")}`
    );
  } else {
    tbcLines.push("• Deliverables: To be confirmed");
  }

  const sections: string[] = [
    "Hi! Thanks for sharing the project details. Here is a quick summary of what is confirmed so far and a few points to lock down:",
    "",
  ];

  if (confirmedLines.length > 0) {
    sections.push("Confirmed so far:", ...confirmedLines, "");
  }

  if (tbcLines.length > 0) {
    sections.push("Still to confirm:", ...tbcLines, "");
  }

  if (activeQuestions.length > 0) {
    sections.push(
      "Quick questions before we finalize:",
      ...activeQuestions.map(
        (q, idx) => `${idx + 1}. (${q.tier}) ${q.question}`
      )
    );
  } else {
    sections.push("All clarification questions have been answered.");
  }

  return sections.join("\n").trim();
}

export function formatEmailExport(
  brief: EditableBrief,
  questions: EditableQuestion[],
  options: ExportOptions = {}
): string {
  const activeQuestions = filterQuestions(
    questions,
    options.omitAnswered ?? true
  );

  const subjectGoal = isTbc(brief.goal)
    ? "Project Scope"
    : brief.goal.slice(0, 56).replace(/[.!?]+$/, "");

  const deliverableText =
    brief.deliverables.filter((d) => !isTbc(d.text)).length > 0
      ? brief.deliverables
          .filter((d) => !isTbc(d.text))
          .map((d) => `- ${d.text}`)
          .join("\n")
      : "- To be confirmed";

  const tbcFields: string[] = [];
  if (isTbc(brief.target_users)) tbcFields.push("Target Users");
  if (isTbc(brief.timeline)) tbcFields.push("Timeline & Milestones");
  if (isTbc(brief.content_ownership)) tbcFields.push("Content & Asset Ownership");
  if (isTbc(brief.acceptance_criteria)) tbcFields.push("Acceptance Criteria");

  const lines: string[] = [
    `Subject: Confirming Scope & Next Steps — ${subjectGoal}`,
    "",
    "Hello,",
    "",
    "Thank you for sending over your project notes. Based strictly on what you shared, here is our structured summary so we stay aligned:",
    "",
    `Goal: ${brief.goal}`,
    `Target Users: ${brief.target_users}`,
    `Scope: ${brief.scope}`,
    `Timeline: ${brief.timeline}`,
    `Content Ownership: ${brief.content_ownership}`,
    `Acceptance Criteria: ${brief.acceptance_criteria}`,
    "",
    "Deliverables:",
    deliverableText,
    "",
  ];

  if (tbcFields.length > 0) {
    lines.push(
      `Items still marked "To be confirmed": ${tbcFields.join(", ")}.`,
      ""
    );
  }

  if (activeQuestions.length > 0) {
    lines.push(
      "To prevent surprises or rework, could you please clarify the following?",
      "",
      ...activeQuestions.map(
        (q, idx) => `${idx + 1}. [${q.tier}] ${q.question}`
      ),
      ""
    );
  }

  lines.push(
    "Once these details are confirmed, we can lock the final deliverables and schedule.",
    "",
    "Best regards,"
  );

  return lines.join("\n");
}

export function formatMarkdownSpec(
  brief: EditableBrief,
  questions: EditableQuestion[],
  readiness?: ReadinessOutput | null,
  summary?: VerificationSummary | null,
  options: ExportOptions = {}
): string {
  const activeQuestions = filterQuestions(
    questions,
    options.omitAnswered ?? true
  );

  const badge = (val: string) =>
    isTbc(val) ? "`To be confirmed`" : `\`Confirmed\` — ${val}`;

  const deliverables = brief.deliverables
    .map((d) => `- [${d.checked ? "x" : " "}] ${d.text}`)
    .join("\n");

  const revPrefix = options.revisionLabel
    ? `**Revision:** ${options.revisionLabel} · `
    : "";
  const sealSuffix = options.sealCode
    ? ` · **Seal:** \`${options.sealCode}\``
    : "";

  const metaLine =
    readiness && summary
      ? `> ${revPrefix}**Readiness:** ${readiness.score}% · **Verified Quotes:** ${summary.verified_quote_count}/${summary.total_requirements} · **Blocking Unknowns:** ${readiness.blocking_unknowns}${sealSuffix}`
      : `> ${revPrefix}**Status:** Quote-verified brief${sealSuffix}`;

  const questionLines =
    activeQuestions.length > 0
      ? activeQuestions.map(
          (q, idx) =>
            `${idx + 1}. [${q.answered ? "x" : " "}] **[${q.tier}]** ${q.question}${
              q.reason ? `\n   - *Context:* ${q.reason}` : ""
            }`
        )
      : ["No open clarification questions."];

  return [
    "# Project Brief Specification",
    "",
    metaLine,
    "",
    "## Scope & Metadata",
    `- **Goal:** ${badge(brief.goal)}`,
    `- **Target Users:** ${badge(brief.target_users)}`,
    `- **Scope:** ${badge(brief.scope)}`,
    `- **Timeline:** ${badge(brief.timeline)}`,
    `- **Content Ownership:** ${badge(brief.content_ownership)}`,
    `- **Acceptance Criteria:** ${badge(brief.acceptance_criteria)}`,
    "",
    "## Deliverables Checklist",
    deliverables || "- [ ] To be confirmed",
    "",
    "## Client Clarification Questions",
    ...questionLines,
  ].join("\n");
}
