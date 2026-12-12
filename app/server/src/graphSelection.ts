// Selection logic for the ファイルサイズの推移 graph.
//
// The graph plots EVERY measurement stored in the dashboard history
// over the most recent 30 days (Asia/Tokyo calendar days, today
// included) — no per-day representative collapsing: several runs on
// the same day all appear as their own points, positioned by their
// actual measurement instant, so before/after comparisons within one
// day (e.g. a slimming repair) stay visible. The latest measurement
// overall is always included, even when it falls outside the window
// (the dashboard never loses its current state).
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

// Calendar day (YYYY-MM-DD) of an instant in Asia/Tokyo — the user's
// home timezone, and the timezone the daily schedule runs in.
export function tokyoDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function dayKeyToUtcMs(dayKey: string): number {
  return Date.parse(`${dayKey}T00:00:00.000Z`);
}

export function selectGraphPoints(
  candidates: readonly GraphCandidate[],
  now: Date = new Date(),
): GraphPoint[] {
  if (candidates.length === 0) return [];
  const sorted = [...candidates].sort((a, b) =>
    a.measuredAt < b.measuredAt ? -1 : a.measuredAt > b.measuredAt ? 1 : 0,
  );
  const latest = sorted[sorted.length - 1];
  if (!latest) return [];

  // Window: the last 30 Tokyo calendar days including today.
  const todayKey = tokyoDayKey(now.toISOString());
  const windowStartMs = dayKeyToUtcMs(todayKey) - 29 * DAY_MS;

  const selected: GraphCandidate[] = [];
  const selectedSet = new Set<GraphCandidate>();
  for (const c of sorted) {
    const key = tokyoDayKey(c.measuredAt);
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
