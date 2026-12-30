export const HISTORY_STORAGE_KEY = "verba-recent-briefs";
export const MAX_HISTORY_ITEMS = 5;

export interface LocalHistoryEntry {
  id: string;
  title: string;
  sealCode: string;
  readinessScore: number;
  roundCount: number;
  savedAt: string;
  envelopeJson: string;
}

function isValidHistoryEntry(value: unknown): value is LocalHistoryEntry {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.title === "string" &&
    typeof v.sealCode === "string" &&
    typeof v.readinessScore === "number" &&
    typeof v.roundCount === "number" &&
    typeof v.savedAt === "string" &&
    typeof v.envelopeJson === "string"
  );
}

export function loadLocalHistory(): LocalHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHistoryEntry).slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveToLocalHistory(
  entry: LocalHistoryEntry
): LocalHistoryEntry[] {
  if (typeof window === "undefined") return [];
  const existing = loadLocalHistory().filter(
    (item) => item.sealCode !== entry.sealCode && item.id !== entry.id
  );
  let next = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS);

  while (next.length > 0) {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      return next;
    } catch {
      next = next.slice(0, next.length - 1);
    }
  }
  return loadLocalHistory();
}

export function clearLocalHistory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {}
}
