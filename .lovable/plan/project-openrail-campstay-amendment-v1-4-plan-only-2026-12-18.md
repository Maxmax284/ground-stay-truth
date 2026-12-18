# Project OpenRail — CampStay amendment v1.4 (plan only)

NO edits, migrations, deployments, activations, provider calls or messages happened in this pass. Only this plan file was written. Lamai Core and Lamai Archives were not opened. This amends the v1.0 roadmap in place; nothing is renumbered or restarted. Approval of this plan approves the plan only, not a build slice.

## 1. Discovery baseline (observed in the earlier 18 Dec audit; not re-run for this amendment)

- Construction baseline commit `60833ead` (Slice 1); subsequent plan-only saves are not construction. The working tree was clean at that audit. Before it: `b6bae891`, `360cc1ef`, `fc7b857a`.
- Test run today: 42 files, 524 tests, all passing. Slice 1 file holds 27 tests; about 20 of its assertions are source pins/mirrors. Those prove code text is unchanged, not runtime behaviour.
- `src/lib/openrail/contract.ts` is still imported by nothing in production.
- No file under `supabase/` changed since `fc7b857a`.

| Item | Planned | Built | Tested | Accepted | Released |
|---|---|---|---|---|---|
| Slice 0 audit | yes | yes | n/a | yes | n/a |
| Slice 1 contract doc, types, baseline tests | yes | yes | yes (synthetic) | formal acceptance pending; scope decision resolved | not applicable |
| Reconciliation key-name correction | yes | no | no | deferred by Max | no |
| Slices 2–8 | yes | no | no | no | no |

Not rechecked live in this pass (carried from v1.0, 17 Dec): cron list, row counts, listener health, open-link count.

## 2. Scope review: `previewAuthStorage.ts`

- Where it came from: commit `b6bae891`, authored by the platform bot on 17 Dec 08:47 UTC with the message "Work in progress", before the Slice 1 commit. The Slice 1 commit itself touches five paths only (four approved files plus the plan archive).
- What changed (2 lines): the preview sign-in helper's request ID now comes from the browser's secure random generator instead of `Math.random`, and replies are accepted only if they come from the editor's own parent window as well as an allowed origin.
- Why: not recorded in the commit. The file is platform-generated and is not meant to be hand-edited in this project, so the likely source is a platform template refresh. That is an inference, not a confirmed fact.
- Impact: affects sign-in storage only while the app is shown inside the editor preview. Both lines tighten checks. No payment, booking or published-site path reads it. Unverified: whether preview sign-in was exercised after the change.
- Max selected Option A on 18 Dec 2026: leave the file untouched; record it as platform-managed, outside OpenRail scope, in the register at the next explicitly approved slice. This resolves the scope-review choice only, not Slice 1 acceptance or Slice 2 authorization.
- Original options (retained for traceability):
  - A. Record as "platform-managed, outside OpenRail scope" in the register at the next approved slice. Recommended.
  - B. Ask for a preview sign-in check before accepting Slice 1.
  - C. Revert. Not recommended: the file is platform-owned and a revert would likely be overwritten, and it weakens two checks.

## 3. What will NOT change

Stripe as the working default; existing links, receipts, listener, refunds, statuses; 20% default deposit-only online collection; the manager/admin manual balance-link exception with fee warning; reception balances; cash and verified bank transfer; legacy IDs and history; booking lifecycle. No quotas, no nationality rules, no AI in routing, no blind retry or failover while an attempt may still pay. Kill switches stop new attempts only.

## 4. Evidence and gaps (current source)

1. `payment-reconciliation` still looks up `STRIPE_SECRET_KEY` (line 16). Deferred, untouched.
2. Stripe is still called directly in several functions; one adapter stub. No second provider code.
3. `payments` has no currency, fee, FX or settlement fields; obligation, attempt and collection share a row.
4. AI functions `ai-assistant`, `ai-agent`, `corner-talk`, `fraud-detection` still read `payments` rows.
5. `/reports` allows manager, admin and viewer (`src/lib/permissions.ts:51`); `/admin/payment-report` has no route-level role list (checked inside the page). `can_read_payments` is wider than management.
6. No outbox or delivery-queue table found by name search. Existing outbound pieces that could be reused as a pattern: signed `vanta-dispatch` / `fenrir-dispatch`, `_shared/internalAuth.ts`, `integration_secrets`, `messagingRetry.ts`.
7. Step-up confirmation exists (`StepUpDialog`, used by refunds) and can be reused for sensitive settings.
8. Admin alert catalog and email channel exist for management briefings.

## 5. Amended roadmap (same numbers)

| # | Slice | v1.4 additions | Live change | Prerequisite |
|---|---|---|---|---|
| 0 | Discovery | none | none | done |
| 1 | Foundation | scope-review decision (section 2) | none | Max's acceptance |
| 2 | Stripe safeguards | behavioural tests that run real function logic (duplicate, late, concurrent, unknown, refund); early access boundary: verify management-only read rules at database level and write the finding; AI payment-read restriction designed here, changed only on separate approval | none unless access fix is separately approved | isolated backend for runtime tests |
| 3 | Disabled seams | additive nullable fields (charge currency, original amount, fees, FX source/date/rate, settlement, namespaced IDs, staff-recorded vs provider-verified); sync contract v1 document and types; all flags off | none; Stripe must behave identically | Slice 2 accepted |
| 4 | Sandbox evaluation | Omise; PromptPay as a method through Stripe or Omise, not a third integration; Wise as a guest-sent bank transfer reconciled against evidence; written confirmation of entity eligibility, pricing, FX, payout, refund, dispute | none | isolated backend; commercial answers from Nikki |
| 5 | Controlled activation | one method, one property, each approved alone; guest pending/unknown/do-not-pay-again states; sync simulated against a synthetic receiver only | yes, gated | Slice 4 evidence |
| 6 | Observatory | four tabs (Overview, Payments, Reports, Settings); weekly Monday and monthly day-one briefings; mandatory critical alerts; connector readiness status | read-only reporting | fee data from Slice 3 onward |
| 7 | Advisory AI | aggregate-only summaries; row-level reads removed; reports work with AI off | reduces AI access | Slice 6 |
| 8 | Future candidates | other providers and branches only on demand | separate | management and legal |
| — | Reconciliation key fix | separate approval, unchanged | yes | Max |
| — | Real Archives link | separate bilateral approval after an Archives readiness review | yes | both sides |

Every slice ships with: allowed file list, tests, rollback, register update, explicit approval. No slice deploys or self-approves.

## 6. CampStay-only synchronisation boundary

```text
[ one local database transaction ]
  CampStay verified collection / lifecycle revision
                +
  immutable synchronization event / outbox record
[ commit both, or neither ]
   |
   | asynchronous delivery after commit; retain while receiver is offline
   v
read-only pull endpoint: scoped token, property/entity filter, cursor + pages
   |                                  no write-back, no shared database,
   v                                  no provider credentials, records not funds
[ future receiver — NOT built, NOT connected, NOT inspected ]
```

- Record contract (versioned, source-namespaced): source app, entity, property; stable obligation / collection / transaction IDs and links to the original; unique event ID; revision and checkpoint; event and observed times; charge and settlement currency; exact minor-unit amounts; provider and method; verified status with evidence reference; fees and FX as known or unknown; refund, dispute, adjustment; minimal booking or invoice reference. No card data, credentials or personal detail beyond that.
- Updates are the life of one collection, never new revenue.
- Atomicity refinement: prefer recording the local payment/lifecycle revision and its uniquely identified synchronization event in the same database transaction. Do not write the event as a best-effort second step after committing the payment. Delivery status may live separately from immutable event evidence.
- Provider collection cannot be part of that database transaction. If the local transaction fails after the provider has collected money, the payment remains real: durable provider-event intake, provider retries and authoritative recovery must eventually record it once. Do not falsely acknowledge successful ingestion before durable acceptance, initiate a replacement charge, or treat an Archives failure as a failed customer payment.
- If existing architecture requires a non-atomic equivalent, it needs separate design review and behavioral proof: a durable local change journal/evidence source, deterministic missing-event reconstruction, unique collection/revision keys, monitored backlog, bounded recovery target and explicit gap alerts. An in-memory callback, best-effort request or periodic scan with no durable evidence is insufficient.
- External receiver availability never participates in the payment transaction. CampStay commits locally and delivers later; receiver downtime must not prevent bookings/payments, trigger charges/refunds, or lose events. Archives remains disabled and unconnected.
- Receiver acknowledges only after its own durable commit; replay is safe; unsupported versions are quarantined; bounded retries with backoff; daily gap check; freshness and pending counts shown in the Observatory.
- Backfill: dry-run preview, dedupe, explicit approval, deterministic checkpoint; unknown historical fees stay unknown.
- Three reconciliations kept apart: provider/bank vs ledger, CampStay vs receiver, historical matching.
- Planned in Slice 3 as documents and types, Slice 5 as an isolated atomicity/recovery simulation, Slice 6 as a disabled capability. Any production transaction/outbox wiring requires expressly listed scope and approval; it is not implicitly authorized by the contract. Payments and bookings never wait on the receiver.

## 7. Acceptance gates

- Per slice: only listed paths changed; full test suite green; no change in Stripe behaviour unless that slice says so; rollback rehearsed.
- Slice 2: tests execute real logic for duplicate, late, concurrent, unknown and refund cases; access rules proven at database level, not screen level.
- Slice 3: existing rows read identically; new fields empty, shown as unknown, never zero.
- Slice 5: no second attempt offered while one may still pay; switch-off leaves verification and refunds working. Isolated tests must crash before commit, between local writes and after commit/before delivery; simulate receiver downtime, duplicate delivery, concurrent revisions, lost acknowledgments and recovery. Assert no committed collection revision lacks a durable event or approved recoverable evidence; no double credit; one converged receiver record per collection revision; no payment failure caused by receiver downtime. Prove rollback/replay and ordered revision convergence with real transactions, not source pins.
- Slice 6: non-management account gets nothing from the data layer; overview readable in five seconds; mixed currencies never added; stale and partial data labelled.
- Slice 7: prompt-injection and escalation tests fail closed; reports identical with AI off.
- Final: architecture review plus a human experience review by Max and Nikki.

## 8. Risks, conflicts, missing prerequisites

| Item | Type | Note |
|---|---|---|
| No isolated backend exists; preview shares live | Blocker for runtime tests and any sandbox | Needed before Slice 2 behavioural tests and Slice 4 |
| Behavioural tests may need small refactors to make inline logic callable | Scope conflict with "no Stripe change" | Each refactor must be listed and approved in Slice 2 |
| Weekly reconciliation still skipping | Known, deferred | Observatory "reconciliation exceptions" will read empty until fixed |
| No fee data stored | Gap | Costs show as unknown until Slice 3 capture exists |
| Entity holding the Stripe account not recorded here | Missing | Needed for any eligibility check |
| Omise, PromptPay, Wise eligibility and pricing | Unverified | Official provider confirmation only; nothing assumed |
| 3% reception card surcharge | Unverified legality | Unchanged |
| Receiver compatibility | Unverified | Contract may need a v2 after the Archives review |
| Payment committed without durable sync evidence | Integrity risk | Same-transaction event preferred; alternative requires proven durable reconstruction and monitored recovery; actual mechanism is not implemented |
| Briefing recipients | Decision | Which named managers receive mandatory alerts |

## 9. Decisions requested

1. Accept this v1.4 amendment as the roadmap of record.
2. Slice 1 scope review: Option A selected; register update deferred until the next explicitly approved slice.
3. Isolated backend planning: authorized on 18 Dec 2026. Provisioning, migrations, deployment and runtime execution remain unauthorized.
4. Formal Slice 1 acceptance remains pending. Max's latest message recommends accepting the roadmap and closing Slice 1, but explicitly grants no further approval; do not mark either accepted from that recommendation.

Nothing further will be built until a slice is explicitly approved.


## 10. Isolated backend prerequisite — planning authorized, creation not authorized

Purpose: exercise actual CampStay payment handlers, database constraints and role boundaries without reaching the operational backend. This is a test environment, not a competing product or a shared runtime. No changes to the existing preview connection, published app, live credentials, cron or deferred reconciliation key.

### Proposed preparation sequence within Slice 2

1. Establish a separately approved, independently addressed test backend. A structure-only Lovable Cloud remix is a documented candidate, not an action authorized here. Before approving that route, confirm destination isolation, controllable outbound behavior, applicable costs and supported test deployment access. Do not assume a remix alone makes testing safe. If these controls cannot be demonstrated, stop and propose another isolated environment for approval.
2. Review migration history and function source before any copy or deployment: remove or neutralize production destinations in the isolated copy, prohibit copying integration secrets or real accounts, and keep scheduled jobs and notifications disabled. No production database export or guest-file copying. Seed synthetic properties, users, bookings, obligations and attempts only.
3. Use independent test authentication and test-only provider credentials after separate authorization. Initially use provider fixtures through an injected test transport; actual provider sandbox requests require explicit approval. No live payment links, charges, refunds, email, push, WhatsApp or external receiver calls.
4. Run target-identity checks before every write/test: fail closed if the backend matches production, credentials are live, a production destination is reachable, or required isolation evidence is absent. Restrict outbound network access to approved test destinations; configuration labels alone are insufficient.
5. Execute real handler/database behavior against synthetic records: duplicate and concurrent notices, overlapping attempts, late payments after cancellation/expiration, unknown status, verified amount/currency mismatch, ledger write failure/recovery, partial refunds, staff-recorded transfers and management-only aggregate access. Source pins remain supplemental evidence only.
6. Produce a redacted results register distinguishing fixture execution, database enforcement and any separately authorized provider sandbox tests. No claim of end-to-end provider validation from fixtures alone.

### Authorization and acceptance gates

- This answer authorizes planning only. Separate explicit Slice 2 approval must enumerate provisioning, allowed file paths, isolated migrations/functions, test credentials, costs and permitted external test calls. Nothing starts merely because the plan is presented.
- Before provisioning: approve the environment choice, owner/access, cost ceiling, cleanup approach and migration/outbound review. Current availability, cost and enforcement capability remain unverified; no environment was created or inspected here.
- Before runtime tests: demonstrate distinct backend identity, no copied PII/secrets, blocked production egress, synthetic-only data, independent credentials and disabled outbound jobs/notifications. Failure of any check blocks execution.
- During tests: abort on any production request, unexpected communication, live credential detection, unexplained duplicate credit, property-scope leak or missing durable payment evidence. Preserve only redacted synthetic diagnostics.
- Rollback: stop isolated runners and jobs, revoke test-only credentials and remove approved isolated resources according to the agreed cleanup procedure. Never restore, reset or delete production as test cleanup.
- Completion requires reproducible behavioral results and human review; provisioning is not evidence that Slice 2 passed. Slice 1 remains built/synthetically tested with acceptance pending; Slices 2–8 remain unbuilt and unauthorized.

Only the plan was amended for these decisions. No register, roadmap, project knowledge, application code, backend, credentials, external service or live routing was changed. Lamai Core and Lamai Archives remain untouched and uninspected.
