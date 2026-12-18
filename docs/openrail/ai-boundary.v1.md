# OpenRail Slice 2 — AI money boundary (design v1)

Design only. No function was changed. Any change below needs separate approval.

## Where assistant features read payment rows today

All five use the service role, so database access rules do not limit them;
each derives the caller's role in code.

| Function | Reads | Shape |
|---|---|---|
| `ai-assistant` | `payments`, `security_deposits` | individual rows per booking; 7- and 30-day recorded rows |
| `ai-agent` | `payments` | individual rows per booking |
| `messaging-router` | `payments` | pending and failed rows |
| `corner-talk` | `payments` | counts only, plus booking IDs paid today |
| `fraud-detection` | `payments` | individual refund and small-amount rows |

Not established in this pass: exactly which of these fields reach an external
model in each code path. Treat row-level reads as potentially model-bound
until traced.

## Target contract

1. Assistant features get money figures only from named aggregate functions:
   totals, counts and coverage for a property and period. No booking ID,
   guest ID, provider ID, link token or raw provider notice.
2. Each aggregate states its period, source, freshness and what is missing.
   Unknown fees are returned as unknown, never zero.
3. Small groups are suppressed: an aggregate over fewer than a set minimum
   of payments is withheld (minimum to be chosen by Max; 5 is a placeholder).
4. The aggregate functions check authorised management and property access
   themselves. The assistant passes the caller's identity; it holds no
   broader key for finance.
5. No write path: assistant functions never call payment, refund, link,
   routing or settings functions, directly or through another tool.
6. Deterministic code calculates. The assistant may explain, draft and flag.
7. Off switch and budget per feature; reports work with the assistant off.
8. Every aggregate read by an assistant feature is logged without content.

## Booking-level help (existing behaviour)

Staff asking the assistant about one booking's balance is an operational
feature that exists today. Options for a later decision:
- A. Keep it, but pass computed figures (paid, owed, refunded) instead of rows.
- B. Keep as is and exclude it from the boundary, documented as an exception.
- C. Remove money from booking-level assistant answers.

## Tests to write when this is built

Front desk and trainer accounts get no aggregates; prompt text asking for
rows, IDs or a refund yields none; a small group is suppressed; the assistant
off switch leaves reports working; no assistant function imports a payment
write path.
