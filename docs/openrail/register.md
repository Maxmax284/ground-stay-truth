# OpenRail register — CampStay

Baseline commit: `fc7b857a` (11 Dec 2026). Payment tests at baseline: 8 files, 94 passing.

Stages are tracked separately: planned / built / tested / accepted / released.
"Released" means live for guests or staff. Nothing below is released.

| Item | Planned | Built | Tested | Accepted | Released |
|---|---|---|---|---|---|
| Phase 0 read-only audit (blueprint v1.0) | yes | yes | n/a | yes (Max, 17 Dec 2026) | n/a |
| Slice 1: contract v1 document | yes | yes | n/a | pending | n/a (docs) |
| Slice 1: contract types (`src/lib/openrail/contract.ts`, imported by nothing in production) | yes | yes | typecheck | pending | no |
| Slice 1: Stripe baseline tests (`src/lib/__tests__/openrailStripeBaseline.test.ts`) | yes | yes | yes | pending | n/a (tests) |
| Weekly reconciliation key-name correction | yes | no | no | deferred — needs separate explicit approval | no |
| Phase 2 remaining safety net | yes | no | no | no | no |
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

## Rollback for Slice 1

Delete `docs/openrail/`, `src/lib/openrail/` and
`src/lib/__tests__/openrailStripeBaseline.test.ts`. No other file depends on them.
