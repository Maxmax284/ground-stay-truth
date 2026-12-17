# OpenRail payment provider contract — v1 (draft, not wired)

Status: PLANNED. Documentation and types only. Nothing in production imports
this contract; Stripe runs exactly as before. Types: `src/lib/openrail/contract.ts`.

Scope: a shared *shape* for CampStay and Lamai Core. Each app keeps its own
ledger, credentials, deployment and business rules. This contract creates no
shared runtime, database or cross-app access.

## 1. Lifecycle

```text
obligation -> attempt(s) -> collection -> refund / dispute -> settlement
```

| Stage | Meaning | Who may create it |
|---|---|---|
| Obligation | Money a booking owes (deposit, balance, add-on, security deposit) | Booking rules / authorised staff |
| Attempt | One hosted checkout at one provider | Server only |
| Collection | Money the provider confirms it holds | Verified provider event or verified provider read; staff-recorded reception money is a separate, labelled kind |
| Refund / dispute | Money going back | Authorised human, through the original provider where supported |
| Settlement | Payout to the bank, with fees and FX | Provider report only |

Today's `payments` table stores obligation, attempt and collection in one row.
v1 does not change that; it names the stages so later phases can separate them
additively.

## 2. Status vocabulary (mapping from today's values)

| Today (`payments.status` / `provider`) | Contract meaning |
|---|---|
| `pending` + provider `pending` | obligation: `open` |
| `pending` + provider `stripe` + session id | attempt: `started` |
| `cancelled` + provider_status `expired`/`abandoned`/`pending` | attempt: `expired` or `abandoned` |
| `recorded` + provider `stripe` | collection: `verified` |
| `recorded` + provider `manual` | collection: `staff_recorded` (never "verified") |
| `partially_refunded`, `refunded` | collection with refund total |
| `waived` | obligation: `waived` (collected inside another payment, or by authorised waiver) |
| anything unrecognised | `unknown` — blocks retry and needs a person |

Provider-native statuses are always kept verbatim next to the contract status.

## 3. Adapter operations

| Operation | Rule |
|---|---|
| `capabilities()` | Declares methods, currencies and which optional operations exist, per property/entity. Nothing is assumed. |
| `createCheckout()` | Hosted checkout only. Amount, currency, booking and merchant are set server-side. |
| `verify()` | Reads the provider. A browser redirect or screenshot is never proof. |
| `parseEvent()` | Authenticates the provider's notice (signature or authoritative re-read) before anything is trusted. |
| `expire()` | Optional. If unsupported the adapter says `unsupported`; it never pretends. |
| `refund()` | Optional. Original provider only. `unsupported` leads to an authorised, audited manual exception, never an invented success. |
| `reconcile()` | Read-only comparison of provider truth and ledger. |

## 4. Identity and idempotency

- Provider references are namespaced: `<provider>:<kind>:<native id>` (for
  example `stripe:session:cs_...`). Existing un-namespaced Stripe IDs stay valid
  and are read as `stripe:` forever.
- One provider event is processed once (today: unique `provider_event_id`).
- One obligation has at most one attempt that can still succeed. While a prior
  attempt is `started` or `unknown`, no attempt is opened at another provider.
- Refund requests carry a key derived from the collection and the cumulative
  refunded amount (today: `refund_<payment id>_<cumulative satang>`).

## 5. Money fields (reserved, not yet stored)

Charge amount and currency as charged; processing, FX, payout and dispute fees
as reported by the provider; exchange rate with source and timestamp; settlement
currency and date. A missing value is `unknown`, never zero. Amounts in
different currencies are never added without a stored conversion.

## 6. Routing and switches (later phases)

Deterministic server rule: approved methods for the property/entity plus the
guest's own choice. No AI, no quotas, no nationality rules. New providers and
methods default off. A kill switch stops new checkouts only; events,
verification, refunds and reconciliation for in-flight payments keep working.

## 7. Not in v1

No schema change, no new provider, no fee capture, no reporting, no AI access.
Omise, PromptPay, QR, wallets, Wise, Airwallex and Xendit are unverified
candidates; no capability or rate is assumed here.

## 8. Change control

Contract changes are versioned (`contract.v2.md`), never edited in place once a
version is accepted. Lamai Core may adopt a version independently.
