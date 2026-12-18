import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// SQL regression pins only: these do not execute a swap against live bookings.
const migration = readFileSync(
  "drizzle/migrations/0047_fix_room_swap_audit_actor.sql",
  "utf8",
);
const previous = readFileSync(
  "supabase/migrations/20260908071202_232c7753-25d3-41b3-97b0-b1b4e8d977b5.sql",
  "utf8",
);

describe("room-swap audit repair", () => {
  it("writes the authenticated actor to the actual audit column with staff attribution", () => {
    const insert = migration.slice(
      migration.indexOf("INSERT INTO public.override_audit_log"),
      migration.indexOf("RETURN jsonb_build_object"),
    );
    expect(insert).toMatch(/metadata, actor_user_id, source\s*\) VALUES/);
    expect(insert).toMatch(/actor, 'staff_user'\s*\);/);
    expect(insert).not.toMatch(/\bactor_id\b/);
  });

  it("changes only audit identity and source, preserving the swap and its safeguards", () => {
    const expected = previous
      .replace("metadata, actor_id", "metadata, actor_user_id, source")
      .replace("    actor\n  );", "    actor, 'staff_user'\n  );");
    expect(migration.trim()).toBe(expected.trim());
  });
});