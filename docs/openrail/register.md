# OpenRail register — CampStay

Baseline commit: `fc7b857a` (11 Dec 2026). Payment tests at baseline: 8 files, 94 passing.

Stages are tracked separately: planned / built / tested / accepted / released.
"Released" means live for guests or staff. Nothing below is released.

| Item | Planned | Built | Tested | Accepted | Released |
|---|---|---|---|---|---|
| Phase 0 read-only audit (blueprint v1.0) | yes | yes | n/a | yes (Max, 17 Dec 2026) | n/a |
| Slice 1: contract v1 document | yes | yes | n/a | yes (Max, 18 Dec 2026) | n/a (docs) |
| Slice 1: contract types (`src/lib/openrail/contract.ts`, imported by nothing in production) | yes | yes | typecheck | yes (Max, 18 Dec 2026) | no |
| Slice 1: Stripe baseline tests (`src/lib/__tests__/openrailStripeBaseline.test.ts`) | yes | yes | yes | yes (Max, 18 Dec 2026) | n/a (tests) |
| Weekly reconciliation key-name correction | yes | no | no | deferred — needs separate explicit approval | no |
| Slice 2: Stripe behaviour tests (`src/lib/__tests__/openrailStripeBehaviour.test.ts`, 15 tests, run the real settlement module against an in-memory ledger) | yes | yes | yes | pending | n/a (tests) |
| Slice 2: payment access audit (`access-audit.v1.md`) | yes | yes | n/a (read-only) | pending | n/a (docs) |
| Slice 2: AI money boundary design (`ai-boundary.v1.md`) | yes | yes (design only) | no | pending | no |
| Slice 2: runtime tests of the listener, refund function and database rules on an isolated backend | yes | no | no | no | no |
| Access fixes from the audit (F2, F4, F5, F6) | no — each needs its own approval | no | no | no | no |
| Phase 3 disabled adapter seams + additive ledger fields | yes | no | no | no | no |
| Phase 4 Omise evaluation (isolated backend) | yes | no | no | no | no |
| Phase 5 controlled rollout | yes | no | no | no | no |
| Phase 6 Financial Observatory (authorised management only) | yes | no | no | no | no |
| Phase 7 AI aggregate-only boundary | yes | no | no | no | no |
| Phase 8 regional expansion | yes | no | no | no | no |

## How the baseline tests work

- Rules that already live in importable modules are executed directly
  (deposit-only, manual balance exception, retry settlement, outstanding
  balance, reception payment guard).
- Rules written inline inside backend functions (refund arithmetic and key,
  duplicate-notice handling, late paid notice, booking expiry) cannot be
  executed without changing production code. They are covered two ways: a
  mirror of the arithmetic with synthetic numbers, and a "source pin" that
  fails if the exact production line changes. A source pin proves the code has
  not changed; it does not prove runtime behaviour.
- All data is synthetic. No provider call, no database read, no guest data.

## Behaviour recorded as-is (observations, not approvals)

1. A paid notice that arrives after the booking was cancelled is written to the
   ledger, and the booking stays cancelled. No automatic refund or re-confirm.
2. The 30-minute expiry job skips any booking that has a payment row in
   `recorded` or `pending`. Seen in source; not exercised at runtime here.
3. Non-Stripe refunds are database-only records labelled
   "[Manual record — no provider call]".
4. The payments ledger has no currency, fee or settlement fields.

## Open decisions

- Reconciliation key-name correction: deferred by Max.
- Observatory audience: authorised management only; no permission changes made.
- Lamai Core: untouched and not inspected.

## Slice 2 notes (18 Dec 2026)

- Built in the main project with synthetic data, at Max's direction, instead
  of on an isolated backend. No schema, function, setting or live data changed.
- What the behaviour tests prove: the shared settlement step credits once
  under retry, duplicate, simultaneous, late and failed-write conditions.
- What they do not prove: the listener's signature check, event log and
  booking confirmation; refunds; database rules; anything with the real
  provider. Those remain source-pinned or unverified.
- The draft "OpenRail isolated test backend" is unused by this slice and was
  never accepted into the main project.
- `src/integrations/supabase/previewAuthStorage.ts` (commit `b6bae891`) is
  platform-managed and outside OpenRail scope (Max, option A, 18 Dec 2026).

## Rollback for Slice 2

Delete `src/lib/__tests__/openrailStripeBehaviour.test.ts`,
`docs/openrail/access-audit.v1.md` and `docs/openrail/ai-boundary.v1.md`, and
revert this register. Nothing else depends on them.

## Rollback for Slice 1

Delete `docs/openrail/`, `src/lib/openrail/` and
`src/lib/__tests__/openrailStripeBaseline.test.ts`. No other file depends on them.
