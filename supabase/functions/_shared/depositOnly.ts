// Shared checkout policy; no provider calls or database side effects.
export function isDepositCollection(collect: unknown): boolean {
  return collect === undefined || collect === null || collect === "deposit";
}

export function isDepositLink(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  const m = metadata as Record<string, unknown>;
  // Missing metadata is not proof that a historical link was a deposit.
  return m["collect"] === "deposit" && m["payment_type"] === "deposit";
}

export function depositCheckoutAmount(total: number, percentage: number, override?: unknown): number | null {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(percentage) || percentage <= 0 || percentage >= 100) return null;
  const deposit = Math.round(total * percentage / 100);
  if (deposit <= 0 || deposit >= total) return null;
  if (override === undefined || override === null || override === 0) return deposit;
  const amount = Number(override);
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount) > deposit) return null;
  return Math.round(amount) > 0 ? Math.round(amount) : null;
}
// Balance exceptions are minted only after a server-authorized manual staff action.
export function canCreateManualBalance(role: string, acknowledged: unknown): boolean {
  return ["admin", "manager"].includes(role) && acknowledged === true;
}

export function isManualBalanceLink(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  const m = metadata as Record<string, unknown>;
  return m["collect"] === "balance" && m["payment_type"] === "balance"
    && m["created_via"] === "create-payment-link" && m["manual_balance"] === true
    && m["fee_acknowledged"] === true && ["admin", "manager"].includes(String(m["role"]));
}

export function remainingBalance(total: number, payments: Array<{ amount: number; status: string; refund_amount?: number | null; payment_type?: string | null }>): number | null {
  if (!Number.isFinite(total) || total < 0) return null;
  const paid = payments.filter(p => ["recorded", "partially_refunded"].includes(p.status))
    .reduce((s, p) => s + Number(p.amount), 0);
  const refunds = payments.filter(p => ["refunded", "partially_refunded"].includes(p.status))
    .reduce((s, p) => s + Number(p.refund_amount ?? 0), 0);
  const addons = payments.filter(p => p.payment_type === "addon" && ["pending", "recorded", "partially_refunded", "waived"].includes(p.status))
    .reduce((s, p) => s + Number(p.amount), 0);
  const balance = Math.round((total + addons - paid + refunds) * 100) / 100;
  return Number.isFinite(balance) ? Math.max(0, balance < 1 ? 0 : balance) : null;
}
