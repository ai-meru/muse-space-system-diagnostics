// Selection logic for the ファイルサイズの推移 graph.
//
// The graph plots EVERY measurement stored in the dashboard history
// over the most recent 30 days (calendar days in the user's kept
// timezone — see below — today included) — no per-day representative
// collapsing: several runs on the same day all appear as their own
// points, positioned by their actual measurement instant, so
// before/after comparisons within one day (e.g. a slimming repair)
// stay visible. The latest measurement overall is always included,
// even when it falls outside the window (the dashboard never loses
// its current state).
//
// This module is intentionally free of any runtime imports so the exact
// production logic can be exercised directly by a verification script.

export type GraphCandidate = {
  measuredAt: string; // ISO 8601 instant
  origin: string | null; // "scheduled" | "manual" | "repair" | null (unknown)
  memoryBytes: number;
  residentBytes: number;
  fixedCount: number; // items fixed by the repair embedded in that run (0 when none)
};

export type GraphPoint = {
  measuredAt: string;
  memoryBytes: number;
  residentBytes: number;
  fixedCount: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Fallback used when no kept timezone has been recorded yet. A neutral
// zone, never a fixed regional name.
export const FALLBACK_TIME_ZONE = "UTC";

// Calendar day (YYYY-MM-DD) of an instant in the user's kept timezone
// (the IANA name the server recorded — see readKeptTimezone in
// actions.ts). While no kept timezone has been recorded (null), or the
// recorded value is not a usable IANA name, the day boundary falls
// back to UTC.
export function dayKeyInTimeZone(
  iso: string,
  timeZone: string | null | undefined,
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const format = (tz: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone ?? FALLBACK_TIME_ZONE);
  } catch {
    parts = format(FALLBACK_TIME_ZONE);
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function dayKeyToUtcMs(dayKey: string): number {
  return Date.parse(`${dayKey}T00:00:00.000Z`);
}

export function selectGraphPoints(
  candidates: readonly GraphCandidate[],
  timeZone: string | null | undefined,
  now: Date = new Date(),
): GraphPoint[] {
  if (candidates.length === 0) return [];
  const sorted = [...candidates].sort((a, b) =>
    a.measuredAt < b.measuredAt ? -1 : a.measuredAt > b.measuredAt ? 1 : 0,
  );
  const latest = sorted[sorted.length - 1];
  if (!latest) return [];

  // Window: the last 30 calendar days in the kept timezone, today
  // included.
  const todayKey = dayKeyInTimeZone(now.toISOString(), timeZone);
  const windowStartMs = dayKeyToUtcMs(todayKey) - 29 * DAY_MS;

  const selected: GraphCandidate[] = [];
  const selectedSet = new Set<GraphCandidate>();
  for (const c of sorted) {
    const key = dayKeyInTimeZone(c.measuredAt, timeZone);
    if (!key) continue;
    if (dayKeyToUtcMs(key) < windowStartMs) continue;
    selected.push(c);
    selectedSet.add(c);
  }

  // The latest measurement is always plotted, even when it is older
  // than the 30-day window (there is nothing in-window to show then,
  // and the current state must not disappear).
  if (!selectedSet.has(latest)) {
    selected.push(latest);
    selectedSet.add(latest);
  }

  selected.sort((a, b) =>
    a.measuredAt < b.measuredAt ? -1 : a.measuredAt > b.measuredAt ? 1 : 0,
  );
  return selected.map((c) => ({
    measuredAt: c.measuredAt,
    memoryBytes: c.memoryBytes,
    residentBytes: c.residentBytes,
    fixedCount: c.fixedCount,
  }));
}
