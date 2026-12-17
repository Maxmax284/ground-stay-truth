/**
 * OpenRail provider contract v1 — TYPES ONLY.
 *
 * Not wired: nothing in production imports this file and it contains no
 * runtime behaviour. Stripe runs through its existing code paths unchanged.
 * See docs/openrail/contract.v1.md.
 */

export const OPENRAIL_CONTRACT_VERSION = "1.0.0-draft" as const;

/** Lower-case provider key, e.g. "stripe". "manual" is reception money, never a provider. */
export type ProviderKey = string;

/** `<provider>:<kind>:<native id>`, e.g. `stripe:session:cs_123`. */
export type ProviderRef = `${string}:${"session" | "charge" | "refund" | "event" | "payout"}:${string}`;

export type ObligationKind = "deposit" | "balance" | "addon" | "security_deposit" | "booking_fee";
export type ObligationStatus = "open" | "settled" | "waived" | "cancelled";
export type AttemptStatus = "started" | "succeeded" | "failed" | "expired" | "abandoned" | "unknown";
export type CollectionKind = "verified" | "staff_recorded";

/** Three-state answer so an adapter can never pretend. */
export type Supported<T> = { supported: true; value: T } | { supported: false; reason: string };

/** A fee the provider reported, or an explicit unknown. Never default to zero. */
export type Reported<T> = { known: true; value: T; source: string; asOf: string } | { known: false };

export interface Money {
  /** Minor units as charged (satang for THB). */
  amountMinor: number;
  /** ISO 4217, upper-case. */
  currency: string;
}

export interface Obligation {
  id: string;
  bookingId: string;
  propertyId: string;
  kind: ObligationKind;
  due: Money;
  status: ObligationStatus;
}

export interface ProviderCapabilities {
  provider: ProviderKey;
  propertyId: string;
  methods: string[];
  currencies: string[];
  canExpire: boolean;
  canRefund: boolean;
  canPartialRefund: boolean;
}

export interface CheckoutRequest {
  obligation: Obligation;
  method: string;
  successUrl: string;
  cancelUrl: string;
  /** Derived from the obligation; one live attempt per obligation. */
  idempotencyKey: string;
}

export interface CheckoutAttempt {
  ref: ProviderRef;
  hostedUrl: string;
  expiresAt: string;
  status: AttemptStatus;
  /** Provider's own status string, kept verbatim. */
  nativeStatus: string;
}

export interface VerifiedState {
  ref: ProviderRef;
  status: AttemptStatus;
  nativeStatus: string;
  charged: Money | null;
  transactionRef: ProviderRef | null;
  fee: Reported<Money>;
}

export interface ProviderEvent {
  ref: ProviderRef;
  /** True only after signature check or authoritative re-read. */
  authenticated: true;
  type: "payment.success" | "payment.failed" | "session.expired" | "refund.succeeded" | "refund.updated" | "refund.failed" | "unknown";
  nativeType: string;
  attemptRef: ProviderRef | null;
  charged: Money | null;
}

export interface RefundRequest {
  collectionRef: ProviderRef;
  amount: Money;
  /** Cumulative refunded amount after this refund, for idempotency. */
  cumulativeMinor: number;
  reason: string;
  actorId: string;
}

export interface RefundResult {
  ref: ProviderRef;
  status: "succeeded" | "pending" | "failed";
  nativeStatus: string;
}

export interface ReconcileFinding {
  kind: "missing_in_ledger" | "missing_at_provider" | "amount_mismatch" | "status_mismatch";
  ref: ProviderRef;
  expected: Money | null;
  actual: Money | null;
}

export interface PaymentProviderAdapter {
  readonly provider: ProviderKey;
  capabilities(propertyId: string): Promise<ProviderCapabilities>;
  createCheckout(request: CheckoutRequest): Promise<CheckoutAttempt>;
  /** Provider-authoritative read. Redirects and screenshots are never proof. */
  verify(ref: ProviderRef): Promise<VerifiedState>;
  /** Throws when the notice cannot be authenticated. */
  parseEvent(request: Request): Promise<ProviderEvent>;
  expire(ref: ProviderRef): Promise<Supported<VerifiedState>>;
  refund(request: RefundRequest): Promise<Supported<RefundResult>>;
  /** Read-only. */
  reconcile(window: { from: string; to: string }): Promise<ReconcileFinding[]>;
}
