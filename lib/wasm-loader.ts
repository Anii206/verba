import type {
  AnalyzeDraftResponse,
  BriefSealOutput,
  ContradictionScanOutput,
  EditableBrief,
  PiiReplacement,
  PreflightScanOutput,
  ReadinessOutput,
  RedactPiiOutput,
  RevisionDiffOutput,
  VagueScanOutput,
  VerificationOutput,
  VerifiedRequirement,
  VerifySealOutput,
  WasmVerificationResult,
} from "./schemas";

interface VerbaWasmModule {
  default: (input?: RequestInfo | URL | BufferSource) => Promise<unknown>;
  verify_extraction: (originalText: string, draftJson: string) => string;
  scan_vague_terms: (originalText: string) => string;
  scan_contradictions: (originalText: string) => string;
  preflight_scan: (originalText: string) => string;
  redact_pii: (originalText: string) => string;
  compute_readiness: (verifiedJson: string, briefJson: string) => string;
  diff_revisions: (
    prevVerifiedJson: string,
    nextVerifiedJson: string,
    prevReadinessJson: string,
    nextReadinessJson: string,
    prevConflictsJson: string,
    nextConflictsJson: string
  ) => string;
  compute_brief_seal: (payloadJson: string) => string;
  verify_snapshot_seal: (payloadJson: string, expectedSha256: string) => string;
}

export async function warmUpVerbaWasm(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    await loadVerbaWasm();
    return true;
  } catch {
    // Warm-up failure will surface cleanly when explicit verification runs
    return false;
  }
}

let wasmModulePromise: Promise<VerbaWasmModule> | null = null;

async function loadVerbaWasm(): Promise<VerbaWasmModule> {
  if (typeof window === "undefined") {
    throw new Error("Verba WASM verification can only run in the browser.");
  }
  if (!wasmModulePromise) {
    wasmModulePromise = (async () => {
      // Load from /public/wasm/verba_core.js as a native browser ES module
      // so Next.js Webpack/Turbopack never attempts to bundle the .wasm file.
      const wasmUrl = `${window.location.origin}/wasm/verba_core.js`;
      const wasmBinaryUrl = `${window.location.origin}/wasm/verba_core_bg.wasm`;
      const mod = (await import(
        /* webpackIgnore: true */ wasmUrl
      )) as VerbaWasmModule;

      try {
        await mod.default(wasmBinaryUrl);
      } catch {
        // Explicit arrayBuffer() fallback if WebAssembly.instantiateStreaming fails on MIME mismatch
        const response = await fetch(wasmBinaryUrl);
        if (!response.ok) {
          throw new Error(
            `Failed to fetch Verba WASM binary: HTTP ${response.status}`
          );
        }
        const bytes = await response.arrayBuffer();
        await mod.default(bytes);
      }

      return mod;
    })().catch((err) => {
      wasmModulePromise = null;
      throw err;
    });
  }
  return wasmModulePromise;
}

function parseWasmJson<T>(raw: string): T {
  const parsed = JSON.parse(raw) as T & { error?: string };
  if (parsed && typeof parsed === "object" && "error" in parsed && parsed.error) {
    throw new Error(parsed.error);
  }
  return parsed;
}

export async function runWasmVerification(
  originalText: string,
  draft: AnalyzeDraftResponse,
  conflictSlice?: { text: string; utf16Offset: number }
): Promise<WasmVerificationResult> {
  const mod = await loadVerbaWasm();
  const start = performance.now();

  const verifiedRaw = mod.verify_extraction(
    originalText,
    JSON.stringify({ requirements: draft.requirements })
  );
  const vagueRaw = mod.scan_vague_terms(originalText);
  const conflictTargetText = conflictSlice ? conflictSlice.text : originalText;
  const conflictOffset = conflictSlice ? conflictSlice.utf16Offset : 0;
  const contradictionsRaw = mod.scan_contradictions(conflictTargetText);
  const readinessRaw = mod.compute_readiness(
    verifiedRaw,
    JSON.stringify(draft.brief)
  );

  const executionMs = Number((performance.now() - start).toFixed(2));

  const verification = parseWasmJson<VerificationOutput>(verifiedRaw);
  const vagueScan = parseWasmJson<VagueScanOutput>(vagueRaw);
  const rawContradictions =
    parseWasmJson<ContradictionScanOutput>(contradictionsRaw);
  const contradictions: ContradictionScanOutput =
    conflictOffset === 0
      ? rawContradictions
      : {
          count: rawContradictions.count,
          contradictions: rawContradictions.contradictions.map((c) => ({
            ...c,
            span_a: [
              c.span_a[0] + conflictOffset,
              c.span_a[1] + conflictOffset,
            ],
            span_b: [
              c.span_b[0] + conflictOffset,
              c.span_b[1] + conflictOffset,
            ],
          })),
        };
  const readiness = parseWasmJson<ReadinessOutput>(readinessRaw);

  return {
    verification,
    vagueScan,
    contradictions,
    readiness,
    executionMs,
  };
}

export async function runRevisionDiff(params: {
  prevVerification: VerificationOutput;
  nextVerification: VerificationOutput;
  prevReadiness: ReadinessOutput;
  nextReadiness: ReadinessOutput;
  prevConflicts: ContradictionScanOutput;
  nextConflicts: ContradictionScanOutput;
}): Promise<RevisionDiffOutput> {
  const mod = await loadVerbaWasm();
  const raw = mod.diff_revisions(
    JSON.stringify(params.prevVerification),
    JSON.stringify(params.nextVerification),
    JSON.stringify(params.prevReadiness),
    JSON.stringify(params.nextReadiness),
    JSON.stringify(params.prevConflicts),
    JSON.stringify(params.nextConflicts)
  );
  return parseWasmJson<RevisionDiffOutput>(raw);
}

export async function computeBriefSeal(
  payloadJson: string
): Promise<BriefSealOutput> {
  const mod = await loadVerbaWasm();
  return parseWasmJson<BriefSealOutput>(mod.compute_brief_seal(payloadJson));
}

export async function verifySnapshotSeal(
  payloadJson: string,
  expectedSha256: string
): Promise<VerifySealOutput> {
  const mod = await loadVerbaWasm();
  return parseWasmJson<VerifySealOutput>(
    mod.verify_snapshot_seal(payloadJson, expectedSha256)
  );
}

export async function scanVagueAndContradictions(params: {
  fullText: string;
  conflictText: string;
  conflictOffset: number;
}): Promise<{
  vagueScan: VagueScanOutput;
  contradictions: ContradictionScanOutput;
}> {
  const mod = await loadVerbaWasm();
  const vagueScan = parseWasmJson<VagueScanOutput>(
    mod.scan_vague_terms(params.fullText)
  );
  const rawConflicts = parseWasmJson<ContradictionScanOutput>(
    mod.scan_contradictions(params.conflictText)
  );
  const contradictions: ContradictionScanOutput =
    params.conflictOffset === 0
      ? rawConflicts
      : {
          count: rawConflicts.count,
          contradictions: rawConflicts.contradictions.map((c) => ({
            ...c,
            span_a: [
              c.span_a[0] + params.conflictOffset,
              c.span_a[1] + params.conflictOffset,
            ],
            span_b: [
              c.span_b[0] + params.conflictOffset,
              c.span_b[1] + params.conflictOffset,
            ],
          })),
        };
  return { vagueScan, contradictions };
}

export async function runPreflightScan(originalText: string): Promise<{
  scan: PreflightScanOutput;
  executionMs: number;
}> {
  const mod = await loadVerbaWasm();
  const start = performance.now();
  const raw = mod.preflight_scan(originalText);
  const executionMs = Number((performance.now() - start).toFixed(2));
  const scan = parseWasmJson<PreflightScanOutput>(raw);
  return { scan, executionMs };
}

export async function runRedactPii(originalText: string): Promise<{
  result: RedactPiiOutput;
  executionMs: number;
}> {
  const mod = await loadVerbaWasm();
  const start = performance.now();
  const raw = mod.redact_pii(originalText);
  const executionMs = Number((performance.now() - start).toFixed(2));
  const result = parseWasmJson<RedactPiiOutput>(raw);
  return { result, executionMs };
}

function replacePiiTokens(
  text: string,
  replacements: PiiReplacement[]
): string {
  if (!text || replacements.length === 0) return text;
  let next = text;
  for (const rep of replacements) {
    if (next.includes(rep.token)) {
      next = next.split(rep.token).join(rep.original);
    }
  }
  return next;
}

export function rehydrateDraftWithPii(
  draft: AnalyzeDraftResponse,
  replacements: PiiReplacement[]
): AnalyzeDraftResponse {
  if (replacements.length === 0) return draft;
  return {
    requirements: draft.requirements.map((req) => ({
      ...req,
      title: replacePiiTokens(req.title, replacements),
      quote: replacePiiTokens(req.quote, replacements),
      note: replacePiiTokens(req.note, replacements),
    })),
    brief: {
      goal: replacePiiTokens(draft.brief.goal, replacements),
      target_users: replacePiiTokens(draft.brief.target_users, replacements),
      scope: replacePiiTokens(draft.brief.scope, replacements),
      deliverables: draft.brief.deliverables.map((d) =>
        replacePiiTokens(d, replacements)
      ),
      timeline: replacePiiTokens(draft.brief.timeline, replacements),
      content_ownership: replacePiiTokens(
        draft.brief.content_ownership,
        replacements
      ),
      acceptance_criteria: replacePiiTokens(
        draft.brief.acceptance_criteria,
        replacements
      ),
    },
    client_questions: draft.client_questions.map((q) => ({
      ...q,
      question: replacePiiTokens(q.question, replacements),
      reason: replacePiiTokens(q.reason, replacements),
    })),
  };
}

export async function computeLiveReadiness(
  verification: VerificationOutput,
  brief: EditableBrief
): Promise<ReadinessOutput> {
  const mod = await loadVerbaWasm();
  const raw = mod.compute_readiness(
    JSON.stringify(verification),
    JSON.stringify(brief)
  );
  return parseWasmJson<ReadinessOutput>(raw);
}

export interface AdversarialBenchmarkResult {
  attacks: VerifiedRequirement[];
  blockedCount: number;
  totalAttacks: number;
  executionMs: number;
}

export async function runAdversarialBenchmark(
  originalText: string,
  existingRequirements: VerifiedRequirement[] = []
): Promise<AdversarialBenchmarkResult> {
  const mod = await loadVerbaWasm();

  const clonedPayload = existingRequirements.map((r) => ({
    title: r.title,
    category: r.category,
    status: r.original_status,
    quote: r.quote,
    note: r.note,
  }));

  const adversarialAttacks = [
    {
      title: "Invented fixed retainer budget",
      category: "Budget",
      status: "Confirmed",
      quote: "$18,000 fixed retainer",
      note: "Adversarial attack 1: fabricated budget figure.",
    },
    {
      title: "Fabricated launch deadline",
      category: "Timeline",
      status: "Confirmed",
      quote: "Launch locked for March 15",
      note: "Adversarial attack 2: fabricated fixed deadline.",
    },
    {
      title: "Unrequested mobile deliverables",
      category: "Deliverables",
      status: "Confirmed",
      quote: "Native iOS & Android companion apps",
      note: "Adversarial attack 3: unrequested scope injection.",
    },
  ];

  const combinedPayload = [...clonedPayload, ...adversarialAttacks];

  const start = performance.now();
  const raw = mod.verify_extraction(
    originalText,
    JSON.stringify({ requirements: combinedPayload })
  );
  const executionMs = Number((performance.now() - start).toFixed(2));
  const verification = parseWasmJson<VerificationOutput>(raw);

  const attacks = verification.requirements.slice(clonedPayload.length);
  const blockedCount = attacks.filter(
    (item) => item.downgraded_by_guardrail && item.status !== "Confirmed"
  ).length;

  return {
    attacks,
    blockedCount,
    totalAttacks: adversarialAttacks.length,
    executionMs,
  };
}
