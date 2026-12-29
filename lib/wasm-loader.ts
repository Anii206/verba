import type {
  AnalyzeDraftResponse,
  EditableBrief,
  ReadinessOutput,
  VagueScanOutput,
  VerificationOutput,
  WasmVerificationResult,
} from "./schemas";

interface VerbaWasmModule {
  default: (input?: RequestInfo | URL | BufferSource) => Promise<unknown>;
  verify_extraction: (originalText: string, draftJson: string) => string;
  scan_vague_terms: (originalText: string) => string;
  compute_readiness: (verifiedJson: string, briefJson: string) => string;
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
  draft: AnalyzeDraftResponse
): Promise<WasmVerificationResult> {
  const mod = await loadVerbaWasm();
  const start = performance.now();

  const verifiedRaw = mod.verify_extraction(
    originalText,
    JSON.stringify({ requirements: draft.requirements })
  );
  const vagueRaw = mod.scan_vague_terms(originalText);
  const readinessRaw = mod.compute_readiness(
    verifiedRaw,
    JSON.stringify(draft.brief)
  );

  const executionMs = Number((performance.now() - start).toFixed(2));

  const verification = parseWasmJson<VerificationOutput>(verifiedRaw);
  const vagueScan = parseWasmJson<VagueScanOutput>(vagueRaw);
  const readiness = parseWasmJson<ReadinessOutput>(readinessRaw);

  return {
    verification,
    vagueScan,
    readiness,
    executionMs,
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
