// Shared checkout policy; no provider calls or database side effects.
export function isDepositCollection(collect: unknown): boolean {
  return collect === undefined || collect === null || collect === "deposit";
}

export function isDepositLink(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  const m = metadata as Record<string, unknown>;
  // Missing metadata is not proof that a historical link was a deposit.
  return m.collect === "deposit" && m.payment_type === "deposit";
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