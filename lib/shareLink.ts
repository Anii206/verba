import type { VerbaSnapshotEnvelope } from "./snapshot";

export const MAX_SHARE_HASH_BYTES = 16 * 1024; // 16 KB encoded limit
const MAX_DECOMPRESSED_BYTES = 256 * 1024; // 256 KB deflate-bomb guard

function toBase64Url(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(encoded: string): Uint8Array {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") {
    return null;
  }
  try {
    const stream = new CompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const outPromise = new Response(stream.readable).arrayBuffer();
    await writer.write(copy);
    await writer.close();
    const buf = await outPromise;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function readStreamWithLimit(
  readable: ReadableStream<Uint8Array>
): Promise<Uint8Array> {
  const reader = readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_DECOMPRESSED_BYTES) {
        await reader.cancel();
        throw new Error("Decoded share link exceeds maximum snapshot size.");
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser does not support compressed share links.");
  }
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const readPromise = readStreamWithLimit(stream.readable);
  const writePromise = writer
    .write(copy)
    .then(() => writer.close())
    .catch(() => {
      // Ignore write abort errors when readStreamWithLimit cancels on bomb ceiling
    });

  const [decompressed] = await Promise.all([readPromise, writePromise]);
  return decompressed;
}

export async function encodeSharePayload(snapshotJson: string): Promise<string> {
  const utf8Bytes = new TextEncoder().encode(snapshotJson);
  const compressed = await compressDeflateRaw(utf8Bytes);

  const encoded =
    compressed && compressed.byteLength < utf8Bytes.byteLength
      ? `z.${toBase64Url(compressed)}`
      : `u.${toBase64Url(utf8Bytes)}`;

  if (encoded.length > MAX_SHARE_HASH_BYTES) {
    throw new Error(
      "Sealed brief exceeds the 16 KB share-link limit. Download .verba.json instead."
    );
  }

  return encoded;
}

export async function decodeSharePayload(hashFragment: string): Promise<string> {
  const rawHash = hashFragment.startsWith("#")
    ? hashFragment.slice(1)
    : hashFragment;
  if (!rawHash.startsWith("s=")) {
    throw new Error("Invalid share link hash format.");
  }

  const encoded = rawHash.slice(2).trim();
  if (!encoded || encoded.length > MAX_SHARE_HASH_BYTES) {
    throw new Error("Share link payload is empty or exceeds the 16 KB limit.");
  }

  if (encoded.startsWith("z.")) {
    const compressed = fromBase64Url(encoded.slice(2));
    const decompressed = await decompressDeflateRaw(compressed);
    return new TextDecoder().decode(decompressed);
  }

  if (encoded.startsWith("u.")) {
    const rawBytes = fromBase64Url(encoded.slice(2));
    if (rawBytes.byteLength > MAX_DECOMPRESSED_BYTES) {
      throw new Error("Decoded share link exceeds maximum snapshot size.");
    }
    return new TextDecoder().decode(rawBytes);
  }

  throw new Error("Unsupported share link encoding.");
}

export async function buildShareUrl(
  envelope: VerbaSnapshotEnvelope
): Promise<string> {
  const encoded = await encodeSharePayload(JSON.stringify(envelope));
  return `${window.location.origin}${window.location.pathname}#s=${encoded}`;
}
