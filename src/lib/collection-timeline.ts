import type { Sample } from "@/lib/snp-data";

export function filterCollectionDate<T extends Pick<Sample, "date">>(samples: T[], date: string | null): T[] {
  return date === null ? samples : samples.filter((sample) => sample.date === date);
}

// Timeline playback builds up: samples collected on or before the current date stay on the map,
// so earlier samples do not disappear when the timeline moves on. Undated samples are left out
// while a date is chosen (they cannot be placed in time).
export function filterUpToDate<T extends Pick<Sample, "date">>(samples: T[], date: string | null): T[] {
  return date === null ? samples : samples.filter((sample) => !!sample.date && sample.date <= date);
}

export function collectionEvents<T extends Pick<Sample, "date">>(samples: T[]) {
  const grouped = new Map<string, T[]>();
  for (const sample of samples) {
    const group = grouped.get(sample.date) ?? [];
    group.push(sample);
    grouped.set(sample.date, group);
  }
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
}

const DAY_MS = 86_400_000;

// The axis runs from the first to the last collection date, with a small margin (3% of the span,
// at least one day) so the end markers are not cut off. Month lines are drawn only where a month
// starts inside that range, so no empty months are shown before or after the samples.
export function collectionTimeScale(dates: string[]) {
  const times = dates.map((date) => Date.parse(`${date}T00:00:00Z`));
  const lo = Math.min(...times), hi = Math.max(...times);
  const pad = Math.max(DAY_MS, (hi - lo) * 0.03);
  const start = lo - pad, end = hi + pad;
  const months: string[] = [];
  const from = new Date(start);
  for (let month = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)); month.getTime() < end; month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1))) {
    months.push(month.toISOString().slice(0, 10));
  }
  const positionTime = (time: number) => (time - start) / (end - start) * 100;
  return { start, end, months, positionTime, position: (date: string) => positionTime(Date.parse(`${date}T00:00:00Z`)) };
}

export const DATE_HOLD_MS = 3000;
export const DATE_TRAVEL_MS = 4000;

// Ease-in-out so the cursor accelerates away from a date and settles gently on the next one.
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export function collectionPlayback(dates: string[], elapsed: number) {
  if (!dates.length) return null;
  const segment = DATE_HOLD_MS + DATE_TRAVEL_MS;
  const index = Math.min(Math.floor(Math.max(0, elapsed) / segment), dates.length - 1);
  const date = dates[index];
  if (!date) return null;
  const next = dates[index + 1];
  const local = Math.max(0, elapsed) - index * segment;
  const fraction = next ? easeInOut(Math.min(1, Math.max(0, (local - DATE_HOLD_MS) / DATE_TRAVEL_MS))) : 0;
  const time = Date.parse(`${date}T00:00:00Z`);
  return {
    date,
    time: next ? time + (Date.parse(`${next}T00:00:00Z`) - time) * fraction : time,
    dwelling: local < DATE_HOLD_MS,
    complete: elapsed >= (dates.length - 1) * segment + DATE_HOLD_MS,
  };
}