export interface ChatCleanResult {
  text: string;
  isWhatsAppExport: boolean;
  removedNoiseLines: number;
}

const DIRECTIONAL_RE = /[\ufeff\u200e\u200f\u202a-\u202e]/g;

// Matches:
// - Android/Desktop: "12/05/26, 4:15 pm - Rohan: ..." or "12/05/2026, 16:15 - Rohan: ..."
// - iOS bracketed: "[12/05/26, 4:15:22 PM] Rohan: ..." or "[12/29, 7:15 PM] Rohan: ..."
const WHATSAPP_ANDROID_RE =
  /^\s*\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?,\s+\d{1,2}:\d{2}(?::\d{2})?(?:[\s\u00a0\u202f]*[ap]\.?m\.?)?\s+[-–]\s+(.*)$/i;
const WHATSAPP_IOS_RE =
  /^\s*\[\d{1,2}[\/.\-]\d{1,2}(?:[\/.\-]\d{2,4})?,\s+\d{1,2}:\d{2}(?::\d{2})?(?:[\s\u00a0\u202f]*[ap]\.?m\.?)?\]\s*(.*)$/i;

const SENDER_PREFIX_RE = /^[^:\n]{1,80}:\s*(.*)$/;

const NOISE_BODY_PATTERNS: RegExp[] = [
  /^messages and calls are end-to-end encrypted\b/i,
  /^<media omitted>$/i,
  /^(?:image|audio|video|sticker|gif|document|contact card)\s+omitted$/i,
  /^this message was deleted\.?$/i,
  /^you deleted this message\.?$/i,
  /^waiting for this message(?:\.\s*this may take a while)?\.?$/i,
  /^null$/i,
  /^missed (?:voice|video) call$/i,
  /^you changed the subject\b/i,
  /^.+?\s+changed the (?:subject|group description|this group's icon)\b/i,
  /^.+?\s+created group\s+"/i,
  /^.+?\s+(?:added|removed|left|joined using this group's invite link)\b/i,
];

function stripDirectional(line: string): string {
  return line.replace(DIRECTIONAL_RE, "");
}

function matchWhatsAppHeader(line: string): string | null {
  const androidMatch = line.match(WHATSAPP_ANDROID_RE);
  if (androidMatch) return androidMatch[1];
  const iosMatch = line.match(WHATSAPP_IOS_RE);
  if (iosMatch) return iosMatch[1];
  return null;
}

function isWhatsAppNoise(content: string): boolean {
  const trimmed = stripDirectional(content).trim();
  if (!trimmed) return false;

  // Check whole content (for un-attributed system lines like encryption banners)
  if (NOISE_BODY_PATTERNS.some((re) => re.test(trimmed))) {
    return true;
  }

  // Also check body after "Sender: ..." (e.g., "Rohan: <Media omitted>")
  const senderMatch = trimmed.match(SENDER_PREFIX_RE);
  if (senderMatch) {
    const afterSender = stripDirectional(senderMatch[1]).trim();
    if (afterSender && NOISE_BODY_PATTERNS.some((re) => re.test(afterSender))) {
      return true;
    }
  }

  return false;
}

/**
 * Detects standard Android/iOS WhatsApp `.txt` chat exports, removes encryption banners,
 * omitted-media placeholders, and deleted-message notices, and strips repetitive timestamps
 * while preserving clean `Sender: message` lines and multi-line continuations.
 * Non-WhatsApp `.txt` inputs are returned verbatim.
 */
export function cleanDroppedChatText(raw: string): ChatCleanResult {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");

  let headerCount = 0;
  for (const line of lines) {
    const cleanLine = stripDirectional(line);
    if (matchWhatsAppHeader(cleanLine) !== null) {
      headerCount += 1;
    }
  }

  if (headerCount === 0) {
    return {
      text: raw,
      isWhatsAppExport: false,
      removedNoiseLines: 0,
    };
  }

  let removedNoiseLines = 0;
  const cleanedLines: string[] = [];

  for (const rawLine of lines) {
    const line = stripDirectional(rawLine).trimEnd();
    const headerBody = matchWhatsAppHeader(line);

    if (headerBody !== null) {
      const body = headerBody.trim();
      if (!body || isWhatsAppNoise(body)) {
        removedNoiseLines += 1;
        continue;
      }
      cleanedLines.push(body);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      if (cleanedLines.length > 0 && cleanedLines[cleanedLines.length - 1] !== "") {
        cleanedLines.push("");
      }
      continue;
    }

    if (isWhatsAppNoise(trimmed)) {
      removedNoiseLines += 1;
      continue;
    }

    cleanedLines.push(trimmed);
  }

  while (cleanedLines.length > 0 && cleanedLines[0] === "") {
    cleanedLines.shift();
  }
  while (
    cleanedLines.length > 0 &&
    cleanedLines[cleanedLines.length - 1] === ""
  ) {
    cleanedLines.pop();
  }

  // Collapse double newlines cleanly between separate messages
  const joined = cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  return {
    text: joined,
    isWhatsAppExport: true,
    removedNoiseLines,
  };
}
