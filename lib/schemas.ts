import { z } from "zod";

export const MAX_INPUT_CHARS = 12000;

export const AnalyzeRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(5, "Please paste a client message (at least 5 characters).")
    .max(
      MAX_INPUT_CHARS,
      `Client message must be under ${MAX_INPUT_CHARS.toLocaleString()} characters.`
    ),
});

export const RequirementStatusSchema = z.enum([
  "Confirmed",
  "Unclear",
  "Missing",
]);

export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;

export const DraftRequirementSchema = z.object({
  title: z.string().trim().min(1),
  category: z.string().trim().min(1).default("Scope"),
  status: RequirementStatusSchema,
  quote: z.string().default(""),
  note: z.string().default(""),
});

export type DraftRequirement = z.infer<typeof DraftRequirementSchema>;

export const BriefSchema = z.object({
  goal: z.string().trim().min(1).default("To be confirmed"),
  target_users: z.string().trim().min(1).default("To be confirmed"),
  scope: z.string().trim().min(1).default("To be confirmed"),
  deliverables: z
    .array(z.string().trim().min(1))
    .min(1)
    .default(["To be confirmed"]),
  timeline: z.string().trim().min(1).default("To be confirmed"),
  content_ownership: z.string().trim().min(1).default("To be confirmed"),
  acceptance_criteria: z.string().trim().min(1).default("To be confirmed"),
});

export type BriefData = z.infer<typeof BriefSchema>;

export const ClientQuestionSchema = z.object({
  priority: z.enum(["High", "Medium", "Low"]).default("Medium"),
  question: z.string().trim().min(1),
  reason: z.string().trim().default(""),
});

export type ClientQuestion = z.infer<typeof ClientQuestionSchema>;

export const AnalyzeDraftResponseSchema = z.object({
  requirements: z.array(DraftRequirementSchema),
  brief: BriefSchema,
  client_questions: z.array(ClientQuestionSchema),
});

export type AnalyzeDraftResponse = z.infer<typeof AnalyzeDraftResponseSchema>;

export type FallbackReason =
  | "no_api_key"
  | "upstream_error"
  | "invalid_response";

export interface AnalyzeApiResponse {
  mode: "ai" | "fallback";
  model: string;
  model_used?: string;
  fallback_reason?: FallbackReason;
  draft: AnalyzeDraftResponse;
}

export interface VerifiedRequirement {
  title: string;
  category: string;
  status: RequirementStatus;
  original_status: RequirementStatus;
  quote: string;
  note: string;
  quote_verified: boolean;
  span: [number, number] | null;
  match_score: number;
  numeric_mismatch: boolean;
  downgraded_by_guardrail: boolean;
  guardrail_reason: string | null;
}

export interface VerificationSummary {
  total_requirements: number;
  confirmed_count: number;
  unclear_count: number;
  missing_count: number;
  verified_quote_count: number;
  downgraded_count: number;
}

export interface VerificationOutput {
  requirements: VerifiedRequirement[];
  summary: VerificationSummary;
}

export interface VagueTermMatch {
  term: string;
  normalized_term: string;
  category: string;
  span: [number, number];
  prompt: string;
}

export interface VagueScanOutput {
  terms: VagueTermMatch[];
  count: number;
}

export interface ReadinessOutput {
  score: number;
  confirmed: number;
  unclear: number;
  missing: number;
  downgraded: number;
  tbc_fields: number;
  blocking_unknowns: number;
}

export interface ContradictionMatch {
  category: "timeline" | "budget" | "scope" | string;
  quote_a: string;
  span_a: [number, number];
  quote_b: string;
  span_b: [number, number];
  explanation: string;
  suggested_question: string;
}

export interface ContradictionScanOutput {
  contradictions: ContradictionMatch[];
  count: number;
}

export interface PreflightScanOutput {
  vague_count: number;
  contradiction_count: number;
  char_count: number;
  word_count: number;
  sample_vague: string[];
  conflict_categories: string[];
}

export interface UpgradedItem {
  title: string;
  from_status: RequirementStatus;
  to_status: RequirementStatus;
  kind: "newly_confirmed" | "clarified" | "regressed";
  match_score: number;
  quote: string;
  span: [number, number] | null;
}

export interface ScopeAdditionItem {
  title: string;
  category: string;
  status: RequirementStatus;
  quote: string;
  span: [number, number] | null;
}

export interface RemovedRequirementItem {
  title: string;
  category: string;
  status: RequirementStatus;
}

export interface RevisionDiffOutput {
  readiness_before: number;
  readiness_after: number;
  readiness_delta: number;
  confirmed_before: number;
  confirmed_after: number;
  downgraded_after: number;
  tbc_before: number;
  tbc_after: number;
  tbc_delta: number;
  newly_confirmed: UpgradedItem[];
  upgraded_items: UpgradedItem[];
  scope_additions: ScopeAdditionItem[];
  removed_or_deferred: RemovedRequirementItem[];
  resolved_conflicts: ContradictionMatch[];
  new_conflicts: ContradictionMatch[];
}

export interface RevisionSection {
  label: string;
  start: number;
  end: number;
}

export interface RevisionSnapshot {
  id: string;
  roundNumber: number;
  label: string;
  canonicalText: string;
  sections: RevisionSection[];
  mode: "ai" | "fallback";
  model: string;
  fallback_reason?: FallbackReason;
  wasmResult: WasmVerificationResult;
  brief: EditableBrief;
  questions: EditableQuestion[];
  diffFromPrev: RevisionDiffOutput | null;
}

export interface BriefSealOutput {
  sha256: string;
  seal_code: string;
}

export interface VerifySealOutput {
  valid: boolean;
  expected_sha256: string;
  computed_sha256: string;
  seal_code: string;
}

export interface SnapshotIntegrityState {
  status: "sealed" | "verified" | "tampered";
  sealCode: string;
  expectedSha256: string;
  computedSha256: string;
  sealedAt?: string;
}

export interface PiiReplacement {
  token: string;
  original: string;
  kind: "email" | "phone" | "upi" | "secret" | string;
}

export interface RedactPiiOutput {
  redacted_text: string;
  replacements: PiiReplacement[];
}

export interface PiiShieldReceipt {
  maskedCount: number;
  executionMs: number;
  kinds: string[];
  enabled: boolean;
}

export interface WasmVerificationResult {
  verification: VerificationOutput;
  vagueScan: VagueScanOutput;
  contradictions: ContradictionScanOutput;
  readiness: ReadinessOutput;
  executionMs: number;
}

export interface DeliverableItem {
  id: string;
  text: string;
  checked: boolean;
}

export type QuestionTier = "Blocking" | "Clarifying";

export interface EditableQuestion {
  id: string;
  tier: QuestionTier;
  question: string;
  reason: string;
  answered: boolean;
}

export interface EditableBrief {
  project_title?: string;
  client_name?: string;
  goal: string;
  target_users: string;
  scope: string;
  deliverables: DeliverableItem[];
  timeline: string;
  content_ownership: string;
  acceptance_criteria: string;
}
