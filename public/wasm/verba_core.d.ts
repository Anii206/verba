/* tslint:disable */
/* eslint-disable */

export function compute_brief_seal(payload_json: string): string;

export function compute_readiness(verified_json: string, brief_json: string): string;

export function diff_revisions(prev_verified_json: string, next_verified_json: string, prev_readiness_json: string, next_readiness_json: string, prev_conflicts_json: string, next_conflicts_json: string): string;

export function preflight_scan(original_text: string): string;

export function redact_pii(text: string): string;

export function scan_contradictions(original_text: string): string;

export function scan_vague_terms(original_text: string): string;

export function verify_extraction(original_text: string, draft_json: string): string;

export function verify_snapshot_seal(payload_json: string, expected_sha256: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly compute_brief_seal: (a: number, b: number) => [number, number];
    readonly compute_readiness: (a: number, b: number, c: number, d: number) => [number, number];
    readonly diff_revisions: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number];
    readonly preflight_scan: (a: number, b: number) => [number, number];
    readonly redact_pii: (a: number, b: number) => [number, number];
    readonly scan_contradictions: (a: number, b: number) => [number, number];
    readonly scan_vague_terms: (a: number, b: number) => [number, number];
    readonly verify_extraction: (a: number, b: number, c: number, d: number) => [number, number];
    readonly verify_snapshot_seal: (a: number, b: number, c: number, d: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
