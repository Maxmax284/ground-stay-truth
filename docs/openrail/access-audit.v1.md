# OpenRail Slice 2 — payment access audit (v1)

Read on 18 Dec 2026 from the live access rules and current source. Rules and
function definitions only; no payment rows, guest data or secrets were read.
Nothing was changed. Every finding below is an observation for a decision,
not a fix.

## Who can read what today (database level)

Roles: admin, manager, front_desk_supervisor, front_desk, maintenance, viewer, guest.

| Record | Read access | Scoped by property |
|---|---|---|
| `payments` | admin (all); manager, supervisor, front desk via `can_read_payments`; guest for own bookings | yes for staff, except rows with no booking |
| `payment_links` | admin, manager, plus everyone in `has_ops_read` (supervisor, front desk, viewer) | no |
| `payment_link_events` | same as `payment_links` | no |
| `payment_events` (raw provider notices) | admin only | n/a |
| `payment_reconciliation_log` | admin only | n/a |
| `payment_rejection_log` | admin, manager, supervisor | no |
| `security_deposits` | admin, manager, supervisor; guest for own | no |
| `tax_invoices` | admin, manager; guest for own | no |
| `booking_adjustments` | admin, manager, supervisor, front desk, viewer; guest for own active | no |

Maintenance has no read access to any of these. Writes were not re-audited
here beyond what the table shows (reception may add cash/transfer rows only,
through `can_record_offline_payment` and the manual-row check).

## Findings

- F1. There is no management-only financial surface at database level. No
  aggregate view or function exists; every financial figure in the app is
  computed in the browser from individual rows.
- F2. Front desk and supervisors can read every payment row of their
  property. That is needed for booking-level work, but it also means they
  could total the property's collections themselves. An Observatory limited
  to management cannot be enforced by hiding a screen; it needs its own
  aggregate functions with a management check, and the row access of
  reception has to be judged separately.
- F3. The Reports page is open to manager, admin and viewer
  (`src/lib/permissions.ts`). Viewer is not in `can_read_payments`, so the
  payment query on that page should return nothing for a viewer. Seen in the
  rules; not exercised with a viewer account.
- F4. Viewer can read all payment links and link events, across properties
  (`has_ops_read`), and booking adjustments. Links carry amounts.
- F5. The listener and the return page do not compare the amount the
  provider says was paid with the amount expected. On a tracked attempt the
  ledger keeps the expected amount. Checkout amounts are set on the server,
  so the exposure is small, but v1.4 asks for verified amount and currency.
  Pinned as-is by a behaviour test.
- F6. `payment_links`, `payment_rejection_log`, `security_deposits`,
  `tax_invoices` and `booking_adjustments` read rules are role-only, not
  property-scoped.
- F7. Raw provider notices and the reconciliation log are admin-only. Good.

## What the Observatory will need (design only, not built)

1. Aggregate functions that check the caller is authorised management
   (admin, manager; exact list to be confirmed by Max) and has access to the
   property, and return totals only.
2. No reliance on route permissions for confidentiality.
3. A decision on F2 and F4 before any expanded finance data is shown.

## Not verified

Behaviour with real accounts of each role; storage rules; anything in Lamai
Core or Lamai Archives (untouched and uninspected).
