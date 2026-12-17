# Project OpenRail — CampStay blueprint v1.0 (plan only)

Status: read-only discovery complete. Nothing was edited, deployed, called live or sent. Approval of this plan authorises only Slice 1 (below); every later phase needs its own go/no-go.

## 1. Baseline (Phase 0 evidence)

- Commit `fc7b857a` (11 Dec 2026). Payment tests: 8 files, 94 tests, all passing.
- Live data: Stripe is the only online provider (47 recorded card deposits, 4 recorded online balances, 2 full refunds, no partial refunds). 70 reception payments recorded as `manual` (cash / bank transfer / other). All 104 payment links are THB; 3 are still inside their expiry window.
- Stripe listener health: healthy, last success 14 Dec. All 75 stored Stripe events processed.

What is built today:

| Area | Where | State |
|---|---|---|
| Obligations-first ledger | `payments` rows with `provider='pending'` created by DB triggers `auto_create_pending_deposit` / `_security_deposit` / `_booking_fee` | Built, but obligation, attempt and collection share one row |
| Deposit-only rule + manual balance exception | `_shared/depositOnly.ts`, `create-payment-link`, `guest-payment-link` | Built, tested |
| Retry-safe session settlement | `_shared/sessionPayment.ts` | Built, tested |
| Signed links, abuse lock, audit | `payment_links` (hashed token), `payment_link_events` | Built |
| Listener: signature check, event dedupe | `payment-webhook` (`constructEventAsync`, unique `provider_event_id`) | Built, Stripe-only |
| Refunds | `refund-payment` (admin only, Stripe idempotency key; non-Stripe = labelled DB-only record) | Built |
| Missed-event recovery | `reconcile-stripe-payments` (admin button), `payment-webhook-watchdog` (hourly) | Built |
| Expiry | `expire-stale-bookings` (every 30 min) | Built |
| Reports | `/reports` (manager, admin, viewer), `/admin/payment-report` (admin only in page) | Built, THB only, no fees |
| Sandbox | `properties.is_sandbox`, `reset_sandbox` | Built |

## 2. Gaps found (evidence, not assumptions)

1. **Weekly reconciliation is almost certainly not running its checks.** `payment-reconciliation` looks up the Stripe key as `STRIPE_SECRET_KEY`; the stored name is `stripe_secret_key`, so it exits with "skipped". The job reports success weekly and `payment_reconciliation_log` has 0 rows. Existing defect, independent of OpenRail.
2. **No "adapter" exists beyond a stub.** `process-payment` has a `ProviderAdapter` with one method (create checkout) and one implementation. Stripe is called directly in 7 functions, with two separate checkout-creation paths and two API versions. The saved note that PayPal is normalised is not true in code.
3. **Ledger cannot describe a second provider or currency.** `payments` has no currency, fee, FX rate, settlement or original-amount fields. Currency lives only on `payment_links` and a global `currency_code` setting. Event IDs are unique but not namespaced by provider. `payment_reconciliation_log.stripe_object_id` is Stripe-specific.
4. **No fee data is captured anywhere** (no balance-transaction or payout reads). The Observatory cannot show real Stripe cost today; it must show "unknown", not zero.
5. **The 3% reception card surcharge is words only** — guest copy and memory, no setting, no calculation. Legality and card-scheme permission are unverified and out of scope to change.
6. **AI currently reads payment rows.** `ai-assistant`, `ai-agent`, `corner-talk`, `fraud-detection` query `payments` / `payment_events` with the service role (amount, provider, booking id; per-booking rows for guest chat). No write paths found, but this is not the aggregate-only boundary Division III requires.
7. **Access is wider than "management only".** `can_read_payments` includes front desk; `/reports` includes the viewer role.
8. **Minor inconsistencies:** deposit fallback is 100% in `expire-stale-bookings` vs 20% elsewhere (global setting is 20, so no live effect); `payment-reconciliation` and `payment-webhook-watchdog` have no in-code caller check (config-level protection not verified).

Not inspected: Lamai Core. The contract below is written so Core can adopt it without sharing CampStay's database, credentials or runtime.

## 3. Target shape

```text
obligation  ->  attempt(s)  ->  collection  ->  refund / dispute  ->  settlement
(what is owed)  (provider     (verified by      (original provider)   (payout, fees, FX)
                 session)      provider only)
```

Minimal adapter contract (same in both apps, separate deployments):

- `capabilities()` — methods, currencies, refund/partial-refund/expire support, per property
- `createCheckout(obligation, method)` — hosted checkout only
- `verify(reference)` and `parseEvent(request)` — provider-authoritative; redirects and screenshots never count
- `expire(reference)`, `refund(collection, amount)` — where supported, else explicit "unsupported"
- `reconcile(window)` — provider truth vs ledger, read-only output

Routing: deterministic server rule = approved methods for property/entity + guest's choice. No AI, no quotas, no nationality. Stripe stays default. New providers/methods are off by default with kill switches per provider/method/property; a disabled provider still receives events, verifies and refunds its in-flight payments. No second attempt on another provider while a prior attempt can still succeed.

## 4. Gated roadmap

| # | Phase | Scope | Live change | Size | Rollback | Go/no-go owner |
|---|---|---|---|---|---|---|
| 0 | Audit | This document | None | Done | n/a | Max |
| 1 | Common contract | Versioned contract doc + types + fixtures; decision record | None | S | Delete files | Max |
| 2 | Stripe safety net | Characterisation tests of today's behaviour; fix reconciliation key (separate approval) | None, except optional fix | S–M | Revert commit | Max |
| 3 | Disabled seams | Wrap existing Stripe calls behind the contract one function at a time; additive nullable ledger columns (currency, fee, provider-namespaced IDs); flags default off | Must be byte-equivalent for Stripe | L | Per-function revert; columns unused | Max + Nikki |
| 4 | Omise evaluation | Verify methods for the actual merchant entity; sandbox on an isolated backend (preview shares live) | None | M | n/a | Nikki (commercial) |
| 5 | Controlled rollout | One method, one property, real fee/refund review | Yes, gated | M | Kill switch | Nikki + Max |
| 6 | Observatory | Extend `/admin/payment-report`: fees, net vs settled, concentration, simulator | Read-only | L | Hide tab | Max |
| 7 | AI boundary | Aggregate-only read view; remove row-level payment reads from AI functions; injection/escalation tests; off by default | Reduces AI access | M | Flag off | Max |
| 8 | Regional | Bali / Albania per legal entity | Separate approval | — | — | Management + legal |

Credits cannot be estimated reliably; sizes are relative.

## 5. Proposed first implementation slice (no live behaviour change)

Files only, no schema, no deploy, no function edits:

- `docs/openrail/contract.v1.md` — adapter contract, status vocabulary mapped from today's values (`pending/recorded/cancelled/refunded/waived`), ID namespacing rule, idempotency rule.
- `docs/openrail/register.md` — planned / built / tested / accepted / released, per item.
- `src/lib/openrail/contract.ts` — types only, imported by nothing in production.
- `src/lib/__tests__/openrailStripeBaseline.test.ts` — characterisation tests against existing pure logic and synthetic fixtures:
  - open legacy link (deposit; old balance/full link rejected, already-paid still verifiable)
  - late paid event after link expiry / after booking auto-cancelled
  - booking expiry with and without a recorded payment
  - partial then full refund totals and the refund idempotency key
  - manual cash / transfer never carrying provider IDs
  - overlapping attempts on one link (abandon then pay)
  - duplicate event delivery

Acceptance: 94 existing tests + new tests pass; `git diff` touches no file under `supabase/`, no page or component; build log clean.
Stop triggers: any test requires changing production code to pass; any need to read real guest rows.
Rollback: delete the four files.

Separate optional approval (one-line fix, live effect): correct the key name in `payment-reconciliation` so weekly checks actually run. First run may surface old mismatches as admin alerts.

## 6. Risk register

| Risk | Impact | Control |
|---|---|---|
| Refactor changes Stripe behaviour | Lost or double-recorded deposits | Phase 2 tests first; one function per release; legacy path kept |
| Preview shares the live backend | Sandbox test hits real ledger | Provider sandbox only on an isolated backend |
| Two providers charge one obligation | Double charge | One live attempt per obligation; unknown state blocks retry |
| Disabled provider with in-flight payment | Unrefundable / unreconciled | Kill switch stops new checkouts only |
| Fees shown as zero | False profitability | "Unknown" state + coverage % |
| Mixed currencies summed | Wrong totals | Per-currency totals; conversion only with stored rate, source, time |
| AI sees row-level money data | Privacy / indirect execution | Phase 7 aggregate view, service role removed from AI reads |
| Surcharge not permitted by scheme or law | Compliance | Unchanged; flagged for Nikki's legal/provider check |
| Omise method not available to the entity | Wasted build | Phase 4 written confirmation before any code |

## 7. Assumptions and unknowns

- Stripe's actual rate ("over 5%") is Nikki's statement; not verified in data because fees are not stored.
- Omise, PromptPay, cross-border QR, Wise, Airwallex, Xendit: no capability or rate is assumed; all require confirmation for the real merchant entity.
- Which legal entity holds the Stripe account, and whether Lamai Core shares it, is not recorded in this project.
- "Management-only" role set for the Observatory needs Max's decision (admin only, or admin + manager).

## 8. Decisions needed from you

1. Approve Slice 1 (section 5) as described.
2. Approve or defer the reconciliation key fix.
3. Observatory audience: admin only, or admin + manager.
