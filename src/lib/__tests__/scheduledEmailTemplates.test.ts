import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const registry = read("supabase/functions/_shared/transactional-email-templates/registry.ts");
const registered = new Set(
  [...registry.matchAll(/^\s{2}([a-z0-9_]+):\s*[A-Za-z0-9_]+,?\s*$/gm)].map((m) => m[1]),
);

function templatesUsedBy(path: string): string[] {
  const src = read(path);
  return [
    ...[...src.matchAll(/sendEmail\(\s*"([a-z0-9_]+)"/g)].map((m) => m[1]!),
    ...[...src.matchAll(/templateName:\s*"([a-z0-9_]+)"/g)].map((m) => m[1]!),
  ];
}

describe("scheduled guest emails", () => {
  it("has a registry to check against", () => {
    expect(registered.has("deposit_reminder")).toBe(true);
    expect(registered.size).toBeGreaterThan(5);
  });

  it.each([
    "supabase/functions/send-scheduled-emails/index.ts",
    "supabase/functions/expire-stale-bookings/index.ts",
  ])("%s only sends templates that exist", (path) => {
    const used = templatesUsedBy(path);
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(registered, `template "${name}"`).toContain(name);
  });

  it("deposit reminders use the registered template, not a 12h/24h name", () => {
    const src = read("supabase/functions/send-scheduled-emails/index.ts");
    expect(src).toMatch(/sendEmail\(\s*"deposit_reminder"/);
    expect(src).not.toMatch(/"deposit_reminder_(12|24)h"/);
  });
});

describe("room availability check", () => {
  it("never pages staff when someone browses sold-out dates", () => {
    const src = read("supabase/functions/auto-assign-unit/index.ts");
    expect(src).not.toMatch(/emitAdminAlert/);
    expect(src).not.toMatch(/room_assignment_needed/);
  });
});
