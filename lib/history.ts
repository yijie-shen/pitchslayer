// Local score history: gives a returning beta user a number to beat.
// Stored per-browser in localStorage; never sent anywhere.

const STORAGE_KEY = "ps_score_history";
const MAX_RECORDS = 30;

interface ScoreRecord {
  s: number;
  t: string;
  k?: string;
  r?: string;
}

export interface SessionRecordResult {
  best: number;
  previous: number | null;
  isNewBest: boolean;
  runs: number;
}

function scopeKey(scope: string): string {
  let hash = 2166136261;
  for (let index = 0; index < scope.length; index += 1) {
    hash ^= scope.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function recordSession(score: number, scope?: string, runId?: string): SessionRecordResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const records: ScoreRecord[] = Array.isArray(parsed)
      ? parsed.filter(
          (item): item is ScoreRecord =>
            typeof item === "object" &&
            item !== null &&
            Number.isFinite((item as ScoreRecord).s),
        )
      : [];

    const key = scope ? scopeKey(scope) : undefined;
    const comparable = key ? records.filter((item) => item.k === key) : records;
    const duplicate = runId
      ? comparable.find((item) => item.r === runId)
      : undefined;
    const priorRuns = runId ? comparable.filter((item) => item.r !== runId) : comparable;
    const previous = priorRuns.length > 0 ? Math.max(...priorRuns.map((item) => item.s)) : null;

    if (!duplicate) {
      records.push({
        s: score,
        t: new Date().toISOString(),
        ...(key ? { k: key } : {}),
        ...(runId ? { r: runId } : {}),
      });
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(-MAX_RECORDS)));

    return {
      best: previous === null ? score : Math.max(previous, score),
      previous,
      isNewBest: previous !== null && score > previous,
      runs: comparable.length + (duplicate ? 0 : 1),
    };
  } catch {
    return { best: score, previous: null, isNewBest: false, runs: 1 };
  }
}
