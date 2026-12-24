// Pure date maths for the public availability calendar. No Deno or browser
// APIs, so edge functions, the /stay page and the tests share one rule:
// a stay is bookable only when ONE room is free for every night of it.
//
// Ranges are ISO dates (YYYY-MM-DD) with an exclusive end (the checkout day).

export interface DateRange {
  start: string;
  end: string;
}

const DAY_MS = 86_400_000;
const toDay = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY_MS);
const toIso = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Sort and merge overlapping or touching ranges. */
export function mergeRanges(ranges: DateRange[]): DateRange[] {
  const sorted = ranges
    .filter((r) => r?.start && r?.end && r.end > r.start)
    .map((r) => ({ start: r.start.slice(0, 10), end: r.end.slice(0, 10) }))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const out: DateRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) {
      if (r.end > last.end) last.end = r.end;
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

/**
 * Nights a guest cannot book in a room type between `from` and `to`.
 * A night is open only when some single room is free that night as part of a
 * gap of at least `minNights` (a gap still open at `to` always counts).
 */
export function bookableBlockedRanges(
  rooms: DateRange[][],
  from: string,
  to: string,
  minNights = 1,
): DateRange[] {
  const start = toDay(from);
  const n = toDay(to) - start;
  if (n <= 0) return [];
  const need = Math.max(1, Math.floor(minNights) || 1);
  const open = new Array<boolean>(n).fill(false);

  for (const room of rooms) {
    const busy = new Array<boolean>(n).fill(false);
    for (const r of room) {
      const s = Math.max(toDay(r.start), start);
      const e = Math.min(toDay(r.end), start + n);
      for (let d = s; d < e; d++) busy[d - start] = true;
    }
    let i = 0;
    while (i < n) {
      if (busy[i]) { i++; continue; }
      let j = i;
      while (j < n && !busy[j]) j++;
      if (j - i >= need || j === n) for (let k = i; k < j; k++) open[k] = true;
      i = j;
    }
  }

  const blocked: DateRange[] = [];
  let runStart = -1;
  for (let i = 0; i <= n; i++) {
    const isBlocked = i < n && !open[i];
    if (isBlocked && runStart < 0) runStart = i;
    if (!isBlocked && runStart >= 0) {
      blocked.push({ start: toIso(start + runStart), end: toIso(start + i) });
      runStart = -1;
    }
  }
  return blocked;
}

/**
 * How long a guest arriving on `checkIn` can stay without changing rooms.
 * `checkOut` is the latest checkout day, or null when a room has nothing
 * booked after that date. `nights` is 0 when no room is free that night.
 */
export function longestStayFrom(
  rooms: DateRange[][],
  checkIn: string,
): { nights: number; checkOut: string | null } {
  const ci = toDay(checkIn);
  let best = ci;
  for (const room of rooms) {
    if (room.some((r) => toDay(r.start) <= ci && ci < toDay(r.end))) continue;
    const next = room.map((r) => toDay(r.start)).filter((s) => s > ci);
    if (next.length === 0) return { nights: Number.POSITIVE_INFINITY, checkOut: null };
    best = Math.max(best, Math.min(...next));
  }
  return { nights: best - ci, checkOut: toIso(best) };
}

/** True when one room is free for every night of the stay. */
export function stayFitsOneRoom(rooms: DateRange[][], checkIn: string, checkOut: string): boolean {
  if (checkOut <= checkIn) return false;
  const stay = longestStayFrom(rooms, checkIn);
  return stay.checkOut === null || stay.checkOut >= checkOut.slice(0, 10);
}

/**
 * A room counts as closed when maintenance covers at least half of the next
 * `windowNights` nights, so the "rooms of this type" count stays honest.
 */
export function isOutOfService(maintenance: DateRange[], today: string, windowNights = 30): boolean {
  const start = toDay(today);
  let blockedNights = 0;
  for (const r of mergeRanges(maintenance)) {
    const s = Math.max(toDay(r.start), start);
    const e = Math.min(toDay(r.end), start + windowNights);
    if (e > s) blockedNights += e - s;
  }
  return blockedNights * 2 >= windowNights;
}

/** Add whole days to an ISO date. */
export function addDaysIso(iso: string, days: number): string {
  return toIso(toDay(iso) + days);
}
