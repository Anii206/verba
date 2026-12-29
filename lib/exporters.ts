import type { ClientQuestion, EditableBrief } from "./schemas";

export function formatBriefPlainText(brief: EditableBrief): string {
  const deliverables = brief.deliverables
    .map((d) => `  ${d.checked ? "[x]" : "[ ]"} ${d.text}`)
    .join("\n");

  return [
    "PROJECT BRIEF (VERIFIED)",
    "========================",
    `Goal: ${brief.goal}`,
    `Target Users: ${brief.target_users}`,
    `Scope: ${brief.scope}`,
    "",
    "Deliverables Checklist:",
    deliverables || "  [ ] To be confirmed",
    "",
    `Timeline: ${brief.timeline}`,
    `Content Ownership: ${brief.content_ownership}`,
    `Acceptance Criteria: ${brief.acceptance_criteria}`,
  ].join("\n");
}

export function formatBriefMarkdown(brief: EditableBrief): string {
  const deliverables = brief.deliverables
    .map((d) => `- [${d.checked ? "x" : " "}] ${d.text}`)
    .join("\n");

  return [
    "# Project Brief (Verified)",
    "",
    `- **Goal:** ${brief.goal}`,
    `- **Target Users:** ${brief.target_users}`,
    `- **Scope:** ${brief.scope}`,
    `- **Timeline:** ${brief.timeline}`,
    `- **Content Ownership:** ${brief.content_ownership}`,
    `- **Acceptance Criteria:** ${brief.acceptance_criteria}`,
    "",
    "## Deliverables Checklist",
    deliverables || "- [ ] To be confirmed",
  ].join("\n");
}

export function formatQuestionsPlainText(questions: ClientQuestion[]): string {
  if (questions.length === 0) {
    return "No open client questions.";
  }
  const lines = questions.map(
    (q, idx) =>
      `${idx + 1}. [${q.priority}] ${q.question}${q.reason ? `\n   Why: ${q.reason}` : ""}`
  );
  return [
    "CLIENT CLARIFICATION QUESTIONS",
    "==============================",
    ...lines,
  ].join("\n");
}

export function formatQuestionsMarkdown(questions: ClientQuestion[]): string {
  if (questions.length === 0) {
    return "## Client Clarification Questions\n\nNo open client questions.";
  }
  const lines = questions.map(
    (q, idx) =>
      `${idx + 1}. **[${q.priority}]** ${q.question}${q.reason ? `\n   - *Why it matters:* ${q.reason}` : ""}`
  );
  return ["## Client Clarification Questions", "", ...lines].join("\n");
}
