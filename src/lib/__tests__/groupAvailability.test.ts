import { describe, expect, it } from "vitest";
import {
  bookableBlockedRanges,
  isOutOfService,
  longestStayFrom,
  mergeRanges,
  stayFitsOneRoom,
} from "../../../supabase/functions/_shared/groupAvailability";

describe("public availability: one room must be free for the whole stay", () => {
  // Room A is free until Jan 10, room B is free from Jan 10: every night has
  // a free room, but nobody can stay Jan 8-12 without changing rooms.
  const roomA = [{ start: "2027-01-10", end: "2027-01-20" }];
  const roomB = [{ start: "2027-01-01", end: "2027-01-10" }];

  it("rejects a stay that would need two different rooms", () => {
    expect(stayFitsOneRoom([roomA, roomB], "2027-01-08", "2027-01-12")).toBe(false);
    expect(stayFitsOneRoom([roomA, roomB], "2027-01-05", "2027-01-10")).toBe(true);
  });

  it("reports the latest checkout reachable in a single room", () => {
    expect(longestStayFrom([roomA, roomB], "2027-01-08")).toEqual({ nights: 2, checkOut: "2027-01-10" });
    expect(longestStayFrom([roomA, roomB], "2027-01-12")).toEqual({ nights: Infinity, checkOut: null });
    expect(longestStayFrom([roomA], "2027-01-12").nights).toBe(0);
  });

  it("blocks a night only when every room is taken", () => {
    const a = [{ start: "2027-01-03", end: "2027-01-06" }];
    const b = [{ start: "2027-01-05", end: "2027-01-08" }];
    expect(bookableBlockedRanges([a, b], "2027-01-01", "2027-01-15", 1)).toEqual([
      { start: "2027-01-05", end: "2027-01-06" },
    ]);
  });

  it("blocks gaps shorter than the minimum stay", () => {
    const room = [
      { start: "2027-01-01", end: "2027-01-05" },
      { start: "2027-01-07", end: "2027-01-12" },
    ];
    expect(bookableBlockedRanges([room], "2027-01-01", "2027-01-20", 3)).toEqual([
      { start: "2027-01-01", end: "2027-01-12" },
    ]);
    expect(bookableBlockedRanges([room], "2027-01-01", "2027-01-20", 2)).toEqual([
      { start: "2027-01-01", end: "2027-01-05" },
      { start: "2027-01-07", end: "2027-01-12" },
    ]);
  });

  it("blocks everything when the room type has no rooms", () => {
    expect(bookableBlockedRanges([], "2027-01-01", "2027-01-04")).toEqual([{ start: "2027-01-01", end: "2027-01-04" }]);
  });

  it("merges overlapping and back-to-back ranges", () => {
    expect(mergeRanges([
      { start: "2027-01-05", end: "2027-01-08" },
      { start: "2027-01-01", end: "2027-01-05" },
      { start: "2027-01-07", end: "2027-01-09" },
    ])).toEqual([{ start: "2027-01-01", end: "2027-01-09" }]);
  });

  it("counts a room as closed when maintenance covers most of the next month", () => {
    const renovation = [
      { start: "2026-08-01", end: "2026-12-31" },
      { start: "2027-01-01", end: "2027-05-31" },
    ];
    expect(isOutOfService(renovation, "2026-12-24")).toBe(true);
    expect(isOutOfService([{ start: "2026-12-26", end: "2026-12-29" }], "2026-12-24")).toBe(false);
    expect(isOutOfService([], "2026-12-24")).toBe(false);
  });
});
