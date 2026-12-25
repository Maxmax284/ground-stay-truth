// PAYMENT-CRITICAL. One place that decides how a Stripe Checkout session lands
// in the `payments` ledger, shared by checkout start, the webhook and the
// verify-on-return fallback.
//
// Why: a guest can abandon checkout and come back later. Stripe then issues a
// NEW session for the same payment link. The ledger used to key the row on the
// link (not the session), so the second attempt's paid session collided with
// the abandoned row and was silently dropped. Rows are now matched by session,
// an abandoned row for the same link is re-pointed at the new session, and any
// write failure throws instead of being swallowed.

export interface SessionPaymentRow {
  id: string;
  status: string;
  payment_type?: string | null;
  provider_session_id: string | null;
  idempotency_key: string | null;
}

export type SettlementPlan =
  | { action: "already_recorded"; id: string }
  | { action: "update"; id: string }
  | { action: "insert" };

export const sessionPaymentKey = (sessionId: string) => `stripe_${sessionId}`;

/** Ledger key shared by every checkout attempt of one payment link (legacy). */
export const linkPaymentKey = (linkId: string, amount: number | string) => `paylink_${linkId}_${amount}`;

const sameLink = (row: SessionPaymentRow, linkKey: string | null | undefined) =>
  !!linkKey && row.idempotency_key === linkKey;

/** A paid session arrived: which ledger row does the money belong to? */
export function planSettlement(
  rows: SessionPaymentRow[],
  sessionId: string,
  linkKey?: string | null,
): SettlementPlan {
  const bySession = rows.find((r) => r.provider_session_id === sessionId);
  if (bySession) {
    return bySession.status === "recorded"
      ? { action: "already_recorded", id: bySession.id }
      : { action: "update", id: bySession.id };
  }
  // Earlier, unpaid attempt of the same link (abandoned / expired / failed).
  const earlier = rows.find((r) => sameLink(r, linkKey) && r.status !== "recorded");
  if (earlier) return { action: "update", id: earlier.id };
  return { action: "insert" };
}

/** Checkout is starting: reuse the link's unpaid row or create a new one. */
export function planCheckoutPending(
  rows: SessionPaymentRow[],
  sessionId: string,
  linkKey: string,
): { action: "none" } | { action: "retarget"; id: string } | { action: "insert"; key: string } {
  if (rows.some((r) => r.provider_session_id === sessionId)) return { action: "none" };
  const earlier = rows.find((r) => sameLink(r, linkKey) && r.status !== "recorded");
  if (earlier) return { action: "retarget", id: earlier.id };
  const keyTaken = rows.some((r) => r.idempotency_key === linkKey);
  return { action: "insert", key: keyTaken ? sessionPaymentKey(sessionId) : linkKey };
}

async function loadRows(client: any, bookingId: string): Promise<SessionPaymentRow[]> {
  const { data, error } = await client
    .from("payments")
    .select("id, status, payment_type, provider_session_id, idempotency_key")
    .eq("booking_id", bookingId)
    .eq("provider", "stripe");
  if (error) throw new Error(`payments lookup failed: ${error.message}`);
  return (data ?? []) as SessionPaymentRow[];
}

/** Track a started checkout session. Throws when the ledger write fails. */
export async function trackCheckoutSession(
  client: any,
  opts: { bookingId: string; sessionId: string; linkKey: string; expiresAt: string; insert: Record<string, unknown> },
): Promise<void> {
  const plan = planCheckoutPending(await loadRows(client, opts.bookingId), opts.sessionId, opts.linkKey);
  if (plan.action === "none") return;
  if (plan.action === "retarget") {
    const { error } = await client.from("payments").update({
      status: "pending",
      provider_status: "pending",
      provider_session_id: opts.sessionId,
      expires_at: opts.expiresAt,
    }).eq("id", plan.id).neq("status", "recorded");
    if (error) throw new Error(`pending payment retarget failed: ${error.message}`);
    return;
  }
  const { error } = await client.from("payments").insert({
    ...opts.insert,
    booking_id: opts.bookingId,
    status: "pending",
    provider: "stripe",
    provider_session_id: opts.sessionId,
    provider_status: "pending",
    idempotency_key: plan.key,
    expires_at: opts.expiresAt,
  });
  if (error) throw new Error(`pending payment insert failed: ${error.message}`);
}

/**
 * Record a session Stripe confirmed as paid. Idempotent per session.
 * Throws when the money could not be written to the ledger.
 */
export async function settlePaidSession(
  client: any,
  opts: {
    bookingId: string;
    sessionId: string;
    transactionId: string | null;
    linkKey?: string | null;
    receiptUrl?: string | null;
    /** Used only when no existing row matches. */
    insert: Record<string, unknown>;
  },
): Promise<{ paymentId: string; paymentType: string | null; outcome: SettlementPlan["action"] }> {
  const rows = await loadRows(client, opts.bookingId);
  const plan = planSettlement(rows, opts.sessionId, opts.linkKey);
  const typeOf = (id: string) => rows.find((r) => r.id === id)?.payment_type ?? null;

  if (plan.action === "already_recorded") {
    return { paymentId: plan.id, paymentType: typeOf(plan.id), outcome: plan.action };
  }

  const paid: Record<string, unknown> = {
    status: "recorded",
    provider_status: "completed",
    provider_transaction_id: opts.transactionId,
    provider_session_id: opts.sessionId,
  };
  if (opts.receiptUrl) paid["receipt_url"] = opts.receiptUrl;

  if (plan.action === "update") {
    const { data, error } = await client.from("payments").update(paid)
      .eq("id", plan.id).neq("status", "recorded").select("id");
    if (error) throw new Error(`payment record update failed: ${error.message}`);
    // Zero rows means a parallel caller recorded it first — still settled.
    return { paymentId: plan.id, paymentType: typeOf(plan.id), outcome: data?.length ? "update" : "already_recorded" };
  }

  const { data, error } = await client.from("payments").insert({
    ...opts.insert,
    ...paid,
    booking_id: opts.bookingId,
    provider: "stripe",
    idempotency_key: sessionPaymentKey(opts.sessionId),
  }).select("id, payment_type").single();
  if (error) {
    if (error.code === "23505") {
      // Same session inserted by a parallel caller (webhook vs. return page).
      const again = (await loadRows(client, opts.bookingId)).find((r) => r.provider_session_id === opts.sessionId);
      if (again) return { paymentId: again.id, paymentType: again.payment_type ?? null, outcome: "already_recorded" };
    }
    throw new Error(`payment record insert failed: ${error.message}`);
  }
  return { paymentId: data.id, paymentType: data.payment_type ?? null, outcome: "insert" };
}
