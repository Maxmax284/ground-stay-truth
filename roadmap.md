# Manual balance link repair (Nov 30 2026)
- [x] Remove Modify Stay automatic payment dispatch in the screen and server; ignore old auto-send flags
- [x] Restore deliberate admin/manager balance links with fee confirmation; keep guest self-service deposit-only
- [x] 98 regressions pass; deployed modify-stay/create-payment-link/guest-payment-link; synthetic mobile guest page verified; no charge or guest notification
- [ ] Manual balance live staff click-through: blocked by account authenticator; frontend awaits publishing

# CampStay UX pass
- [x] Deposit-only online checkout: removed balance/full controls; deployed deposit guards; live balance/full/security requests rejected; 93 regressions pass; no unexpired non-deposit links found
- [ ] Deposit-only staff click-through: blocked by staff authenticator gate; guest blocked-link screen verified with synthetic response; no charge or notification sent
- [x] Guest identity repair: preserve account owner, show booking guest, add audited admin/manager name editing, restore Kenny's account
- [ ] Guest identity staff save/read-back verification (blocked by authenticator-code gate)
- [x] Remove social Camp Pass and exporter; retain existing guest logistics and logbook
- [x] Review guest aesthetics/usability and propose logistics-first refinements without implementing them
- [x] Mobile containment gate: guest portal, preview, messages, alerts, tabs, floating controls, safe areas
- [x] Shared Fight Camp Departure Board visual primitives and reduced-motion coverage
- [x] Guest calm arrival board consistency
- [x] Staff operating-board consistency
- [x] Engine-room and notification taxonomy consistency
- [x] Authenticated guest-preview QA at 360, 375, 390, 414px and desktop
- [x] Android Chrome, iPhone Safari, and iPhone home-screen viewport simulation
- [x] Build/typecheck validation
- [ ] Physical-device touch/PWA verification and staff workflow click-through (staff MFA required)

- [x] After-hours Phase 2 built (switches off); go-live waits on management staffing + verified staff phone alerts

# PMS Roadmap (Oct 2026)
- [x] Phase 1: comms security, honest push status, append-only ops audit, Alert readiness card
- [x] Phase 1: staff alert email field on Front Desk panel (managers/admins get escalation emails there)
- [ ] Phase 1 leftover: Thailand-time audit timeline view; record practice-run result
- [x] Phase 2: guided setup steps in Alert readiness; on-duty primary/backup emailed at their alert email (approved responders only)
- [ ] Phase 3: sandbox end-to-end escalation test + launch gate (needs management approval, real phones)
- [ ] Phase 4: room readiness, housekeeping, maintenance, tasks
- [ ] Phase 5: unified PMS oversight/reporting

# Project monitoring repairs (Nov 2026)
- [x] Restore authenticated hourly scheduled guest emails; retired Telegram polling stays off
- [x] Preserve phone and preferred language for newly created guest accounts

# Document security remediation (Nov 2026)
- [x] Security-only repair plan reviewed with separate authorization gates
- [ ] Containment actions (G1): awaiting explicit authorization; no live changes authorized by plan review alone
- [x] Isolated synthetic development (G2): prepared unwired access/link/upload, retention and verification candidates; 70 security tests and 13 regressions pass with fabricated fixtures only
- [ ] G2 database/storage integration evidence: blocked pending an independent test backend and separately authorized schema/policy preparation; local tests do not prove RLS or storage enforcement
- [ ] Production policies, storage settings and code (G3/G4): separate rollout authorization required
- [ ] Retention disposition and historical-link remediation (G5/G6): legal policy and explicit action approval required
- [ ] Archives connector (G7): remains disabled; separate authorization required

# Payment sync repair (Dec 2026)
- [x] Corrected the one deposit paid on a retried checkout that never reached the ledger
- [x] Retried checkouts now settle on the ledger; failed ledger writes are flagged instead of dropped
- [ ] Live retried-checkout payment not exercised (needs a real card payment)

# Room-swap audit repair (Dec 18 2026)
- [x] Fix live swap audit column and staff-source attribution; preserve existing swap safeguards
- [x] 12 room-move/audit regression checks pass; live function uses the correct actor/source and retains guards; build clean
- [ ] Actual staff room-swap click-through: requires authorized staff to retry; no live booking moved during repair

# Paid balance-link confirmation (Dec 18 2026)
- [x] Confirmed paid links hit the new-collection limit before their receipt status; correct the ordering and recognize exact-session ledger evidence
- [x] Handle already-paid checkout responses and label confirmed amounts as paid, not due
- [x] 71 payment tests pass, including 8 real-handler synthetic cases; browser checks cover return/reopen/poll/checkout race and blocked unpaid links; build clean
- [x] Deployed only guest-payment-link; live invalid-token request rejected with 400; no charge, message or settled-record changes
- [ ] Real paid-link return not exercised: needs an authorized real checkout; frontend changes await publishing

# OpenRail Slice 3 — weekly reconciliation screen (Dec 21 2026)
- [x] Management-only, read-only weekly screen: each booking's balance against recorded payments, with review flags; database refuses non-management
- [x] 17 rule tests pass
- [ ] Signed-in manager/admin click-through not done (staff authenticator gate)
- [ ] Live database rule changes: held until Max says which (Front Desk payment access, viewer payment-link access, weekly reconciliation job key)
- [ ] Booking screens overstate the balance on a live booking with a fully refunded payment (surfaced by the mismatch flag; not changed)
