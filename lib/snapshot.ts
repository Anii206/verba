import { z } from "zod";
import {
  RequirementStatusSchema,
  type BriefSealOutput,
  type EditableBrief,
  type EditableQuestion,
  type RevisionSnapshot,
  type VerifySealOutput,
} from "./schemas";
import { computeBriefSeal, verifySnapshotSeal } from "./wasm-loader";

export const MAX_SNAPSHOT_BYTES = 512 * 1024; // 512 KB

const SpanSchema = z.tuple([
  z.number().int().min(0),
  z.number().int().min(0),
]);

const DeliverableItemSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().max(500),
  checked: z.boolean(),
});

const EditableBriefSchema = z.object({
  project_title: z.string().max(300).optional(),
  client_name: z.string().max(200).optional(),
  goal: z.string().max(2000),
  target_users: z.string().max(1000),
  scope: z.string().max(4000),
  deliverables: z.array(DeliverableItemSchema).min(1).max(100),
  timeline: z.string().max(1000),
  content_ownership: z.string().max(1000),
  acceptance_criteria: z.string().max(2000),
});

const EditableQuestionSchema = z.object({
  id: z.string().min(1).max(120),
  tier: z.enum(["Blocking", "Clarifying"]),
  question: z.string().max(2000),
  reason: z.string().max(1000),
  answered: z.boolean(),
});

const VerifiedRequirementSchema = z.object({
  title: z.string().max(400),
  category: z.string().max(120),
  status: RequirementStatusSchema,
  original_status: RequirementStatusSchema,
  quote: z.string().max(4000),
  note: z.string().max(1000),
  quote_verified: z.boolean(),
  span: SpanSchema.nullable(),
  match_score: z.number().min(0).max(1),
  numeric_mismatch: z.boolean().default(false),
  downgraded_by_guardrail: z.boolean(),
  guardrail_reason: z.string().max(1000).nullable(),
});

const VerificationSummarySchema = z.object({
  total_requirements: z.number().int().min(0),
  confirmed_count: z.number().int().min(0),
  unclear_count: z.number().int().min(0),
  missing_count: z.number().int().min(0),
  verified_quote_count: z.number().int().min(0),
  downgraded_count: z.number().int().min(0),
});

const VagueTermMatchSchema = z.object({
  term: z.string().max(200),
  normalized_term: z.string().max(100),
  category: z.string().max(80),
  span: SpanSchema,
  prompt: z.string().max(500),
});

const ContradictionMatchSchema = z.object({
  category: z.string().max(80),
  quote_a: z.string().max(400),
  span_a: SpanSchema,
  quote_b: z.string().max(400),
  span_b: SpanSchema,
  explanation: z.string().max(800),
  suggested_question: z.string().max(800),
});

const ReadinessOutputSchema = z.object({
  score: z.number().int().min(0).max(100),
  confirmed: z.number().int().min(0),
  unclear: z.number().int().min(0),
  missing: z.number().int().min(0),
  downgraded: z.number().int().min(0),
  tbc_fields: z.number().int().min(0),
  blocking_unknowns: z.number().int().min(0),
});

const UpgradedItemSchema = z.object({
  title: z.string().max(400),
  from_status: RequirementStatusSchema,
  to_status: RequirementStatusSchema,
  kind: z.enum(["newly_confirmed", "clarified", "regressed"]),
  match_score: z.number().min(0).max(1),
  quote: z.string().max(4000),
  span: SpanSchema.nullable(),
});

const ScopeAdditionItemSchema = z.object({
  title: z.string().max(400),
  category: z.string().max(120),
  status: RequirementStatusSchema,
  quote: z.string().max(4000),
  span: SpanSchema.nullable(),
});

const RemovedRequirementItemSchema = z.object({
  title: z.string().max(400),
  category: z.string().max(120),
  status: RequirementStatusSchema,
});

const RevisionDiffOutputSchema = z.object({
  readiness_before: z.number().int().min(0).max(100),
  readiness_after: z.number().int().min(0).max(100),
  readiness_delta: z.number().int(),
  confirmed_before: z.number().int().min(0),
  confirmed_after: z.number().int().min(0),
  downgraded_after: z.number().int().min(0),
  tbc_before: z.number().int().min(0),
  tbc_after: z.number().int().min(0),
  tbc_delta: z.number().int(),
  newly_confirmed: z.array(UpgradedItemSchema).max(200),
  upgraded_items: z.array(UpgradedItemSchema).max(200),
  scope_additions: z.array(ScopeAdditionItemSchema).max(200),
  removed_or_deferred: z.array(RemovedRequirementItemSchema).max(200),
  resolved_conflicts: z.array(ContradictionMatchSchema).max(50),
  new_conflicts: z.array(ContradictionMatchSchema).max(50),
});

const RevisionSectionSchema = z.object({
  label: z.string().min(1).max(120),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
});

const RevisionSnapshotSchema = z
  .object({
    id: z.string().min(1).max(120),
    roundNumber: z.number().int().min(1).max(50),
    label: z.string().min(1).max(120),
    canonicalText: z.string().min(5).max(12000),
    sections: z.array(RevisionSectionSchema).min(1).max(50),
    mode: z.enum(["ai", "fallback"]),
    model: z.string().min(1).max(120),
    fallback_reason: z
      .enum(["no_api_key", "upstream_error", "invalid_response"])
      .optional(),
    wasmResult: z.object({
      verification: z.object({
        requirements: z.array(VerifiedRequirementSchema).max(200),
        summary: VerificationSummarySchema,
      }),
      vagueScan: z.object({
        terms: z.array(VagueTermMatchSchema).max(400),
        count: z.number().int().min(0),
      }),
      contradictions: z.object({
        contradictions: z.array(ContradictionMatchSchema).max(50),
        count: z.number().int().min(0),
      }),
      readiness: ReadinessOutputSchema,
      executionMs: z.number().min(0),
    }),
    brief: EditableBriefSchema,
    questions: z.array(EditableQuestionSchema).max(200),
    diffFromPrev: RevisionDiffOutputSchema.nullable(),
  })
  .superRefine((rev, ctx) => {
    const len = rev.canonicalText.length;
    const validSpan = (s: [number, number]) =>
      s[0] >= 0 && s[1] <= len && s[0] < s[1];

    for (const sec of rev.sections) {
      if (sec.start > sec.end || sec.end > len) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Snapshot section offsets exceed canonicalText length.",
        });
        return;
      }
    }

    for (const req of rev.wasmResult.verification.requirements) {
      if (req.span && !validSpan(req.span)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Requirement span offset is out of range.",
        });
        return;
      }
    }

    for (const vague of rev.wasmResult.vagueScan.terms) {
      if (!validSpan(vague.span)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Vague term span offset is out of range.",
        });
        return;
      }
    }

    for (const c of rev.wasmResult.contradictions.contradictions) {
      if (!validSpan(c.span_a) || !validSpan(c.span_b)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Contradiction span offset is out of range.",
        });
        return;
      }
    }
  });

export const SnapshotPayloadSchema = z
  .object({
    revisions: z.array(RevisionSnapshotSchema).min(1).max(50),
    activeRevisionIndex: z.number().int().min(0),
    brief: EditableBriefSchema,
    questions: z.array(EditableQuestionSchema).max(200),
  })
  .superRefine((data, ctx) => {
    if (data.activeRevisionIndex >= data.revisions.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "activeRevisionIndex is out of range for revisions.",
      });
    }
  });

export type SnapshotPayload = z.infer<typeof SnapshotPayloadSchema>;

export const VerbaSnapshotEnvelopeSchema = z.object({
  format: z.literal("verba-snapshot"),
  schema_version: z.literal(1),
  sealed_at: z.string().min(10).max(64),
  revision_count: z.number().int().min(1).max(50),
  seal_sha256: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{64}$/, "Invalid SHA-256 hex digest."),
  seal_code: z
    .string()
    .trim()
    .regex(
      /^VRB-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/,
      "Invalid VRB seal code."
    ),
  payload_json: z.string().min(2).max(MAX_SNAPSHOT_BYTES),
});

export type VerbaSnapshotEnvelope = z.infer<typeof VerbaSnapshotEnvelopeSchema>;

export interface ParsedSnapshotResult {
  status: "verified" | "tampered";
  envelope: VerbaSnapshotEnvelope;
  payload: SnapshotPayload;
  sealResult: VerifySealOutput;
}

export function buildCanonicalPayloadJson(params: {
  revisions: RevisionSnapshot[];
  activeRevisionIndex: number;
  brief: EditableBrief;
  questions: EditableQuestion[];
}): string {
  return JSON.stringify({
    revisions: params.revisions,
    activeRevisionIndex: params.activeRevisionIndex,
    brief: params.brief,
    questions: params.questions,
  });
}

export async function createSealedSnapshotEnvelope(params: {
  revisions: RevisionSnapshot[];
  activeRevisionIndex: number;
  brief: EditableBrief;
  questions: EditableQuestion[];
}): Promise<{
  envelope: VerbaSnapshotEnvelope;
  filename: string;
  seal: BriefSealOutput;
}> {
  const payload_json = buildCanonicalPayloadJson(params);
  const seal = await computeBriefSeal(payload_json);

  const envelope: VerbaSnapshotEnvelope = {
    format: "verba-snapshot",
    schema_version: 1,
    sealed_at: new Date().toISOString(),
    revision_count: params.revisions.length,
    seal_sha256: seal.sha256,
    seal_code: seal.seal_code,
    payload_json,
  };

  return {
    envelope,
    filename: `verba-brief-${seal.seal_code}.verba.json`,
    seal,
  };
}

export async function parseAndVerifySnapshotText(
  rawText: string
): Promise<ParsedSnapshotResult> {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_SNAPSHOT_BYTES) {
    throw new Error("Snapshot file exceeds the 512 KB size limit.");
  }

  let parsedOuter: unknown;
  try {
    parsedOuter = JSON.parse(rawText);
  } catch {
    throw new Error("Snapshot file is not valid JSON.");
  }

  const envelopeCheck = VerbaSnapshotEnvelopeSchema.safeParse(parsedOuter);
  if (!envelopeCheck.success) {
    throw new Error(
      envelopeCheck.error.issues[0]?.message ||
        "Invalid .verba.json snapshot envelope."
    );
  }
  const envelope = envelopeCheck.data;

  let parsedInner: unknown;
  try {
    parsedInner = JSON.parse(envelope.payload_json);
  } catch {
    throw new Error("Snapshot payload_json is not valid JSON.");
  }

  const payloadCheck = SnapshotPayloadSchema.safeParse(parsedInner);
  if (!payloadCheck.success) {
    throw new Error(
      payloadCheck.error.issues[0]?.message ||
        "Snapshot payload failed schema validation."
    );
  }

  const sealResult = await verifySnapshotSeal(
    envelope.payload_json,
    envelope.seal_sha256
  );

  return {
    status: sealResult.valid ? "verified" : "tampered",
    envelope,
    payload: payloadCheck.data,
    sealResult,
  };
}

export async function parseAndVerifySnapshotFile(
  file: File
): Promise<ParsedSnapshotResult> {
  if (file.size > MAX_SNAPSHOT_BYTES) {
    throw new Error("Snapshot file exceeds the 512 KB size limit.");
  }

  const lowerName = file.name.toLowerCase();
  const validExt = lowerName.endsWith(".json");
  const validMime =
    file.type === "" ||
    file.type === "application/json" ||
    file.type === "text/json";

  if (!validExt && !validMime) {
    throw new Error("Please choose a .verba.json or .json snapshot file.");
  }

  const rawText = await file.text();
  return parseAndVerifySnapshotText(rawText);
}
