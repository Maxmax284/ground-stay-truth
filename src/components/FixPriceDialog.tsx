/**
 * "Fix price" — manager/admin price correction on a booking that already has
 * a payment recorded. The paid money stays exactly as it is; only the total
 * (and so the balance at reception) moves. It can never go below what has
 * been paid, so it can never create a refund. The server enforces all of
 * this again (apply-booking-adjustment → correct_price).
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useUnits } from "@/hooks/useUnits";
import { usePricingRules } from "@/hooks/usePricingRules";
import { calculatePricing } from "@/lib/pricingCalculator";
import { calculateOutstanding } from "@/lib/paymentTypes";
import { formatPrice } from "@/lib/currency";
import { decidePriceCorrection } from "../../supabase/functions/_shared/priceCorrection";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  booking: {
    id: string;
    state: string;
    total_price: number | null;
    check_in: string;
    check_out: string;
    num_guests?: number | null;
    unit_id?: string | null | undefined;
    property_id?: string | null;
  };
  payments: any[] | null | undefined;
  policies?: any[] | undefined;
}

type ReasonKey = "solo" | "wrong_rate" | "other";
const NONE = "__none__";

export function FixPriceDialog({ open, onOpenChange, booking, payments, policies }: Props) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const qc = useQueryClient();
  const { data: units } = useUnits();
  const { data: rules } = usePricingRules();

  const [reason, setReason] = useState<ReasonKey>("solo");
  const [rateChoice, setRateChoice] = useState<string>(NONE);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setReason("solo"); setRateChoice(NONE); setAmount(""); setNote(""); }
  }, [open, booking.id]);

  const currentTotal = Number(booking.total_price ?? 0);
  const guests = Math.max(1, Number(booking.num_guests ?? 1));
  const money = (n: number) => formatPrice(n, policies);

  // What this exact stay would cost at each room type's published rate.
  const rateOptions = useMemo(() => {
    const out: { id: string; label: string; total: number }[] = [];
    if (!units || !rules || !booking.check_in || !booking.check_out) return out;
    const price = (u: any) =>
      calculatePricing(u, booking.check_in, booking.check_out, rules as any, undefined, policies as any, undefined, 0, guests).total;
    const own = units.find((u) => u.id === booking.unit_id) as any;
    if (own && own.pricing_type === "per_person" && Number(own.min_billable_guests ?? 0) > guests) {
      out.push({
        id: "own-actual",
        label: t("bookingDetail.fixPrice.rateOwnRoom", { count: guests, defaultValue: "This room, charged for {{count}} guest only" }),
        total: price({ ...own, min_billable_guests: null }),
      });
    }
    const seen = new Set<string>();
    for (const u of units as any[]) {
      if (!u.is_active || !u.group_id || seen.has(u.group_id)) continue;
      if (booking.property_id && u.property_id !== booking.property_id) continue;
      if (own && u.group_id === own.group_id) continue;
      if (Number(u.capacity ?? 1) < guests) continue;
      seen.add(u.group_id);
      out.push({
        id: u.group_id,
        label: t("bookingDetail.fixPrice.rateOf", { room: u.unit_groups?.name ?? u.name, defaultValue: "{{room}} rate" }),
        total: price(u),
      });
    }
    return out.filter((o) => o.total > 0).sort((a, b) => a.total - b.total);
  }, [units, rules, booking.check_in, booking.check_out, booking.unit_id, booking.property_id, policies, guests, t]);

  const newTotal = Number(amount);
  const hasAmount = amount.trim() !== "" && Number.isFinite(newTotal);
  const decision = hasAmount
    ? decidePriceCorrection({ state: booking.state, currentTotal, newTotal, payments: payments ?? [] })
    : null;
  const owedAfter = decision?.ok ? calculateOutstanding(decision.newTotal, (payments ?? []) as any).outstanding : null;
  const paid = decidePriceCorrection({ state: booking.state, currentTotal, newTotal: currentTotal + 1, payments: payments ?? [] }).roomPaid;

  const reasonLabels: Record<ReasonKey, string> = {
    solo: t("bookingDetail.fixPrice.reasonSolo", { defaultValue: "Solo guest — single rate" }),
    wrong_rate: t("bookingDetail.fixPrice.reasonWrongRate", { defaultValue: "Wrong rate charged" }),
    other: t("bookingDetail.fixPrice.reasonOther", { defaultValue: "Other" }),
  };
  // Guests can see the label on their booking, so it stays neutral; the typed note is staff-only.
  const guestLabel: Record<ReasonKey, string> = {
    solo: "Price correction — single-guest rate",
    wrong_rate: "Price correction — rate fixed",
    other: "Price correction",
  };
  const noteMissing = reason === "other" && !note.trim();
  const canSubmit = !saving && !!decision?.ok && !noteMissing;

  const submit = async () => {
    if (!session || !decision?.ok) return;
    setSaving(true);
    try {
      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/apply-booking-adjustment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          action: "correct_price",
          bookingId: booking.id,
          newTotal: decision.newTotal,
          reason: guestLabel[reason],
          internalNote: note.trim() || undefined,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        toast.error(json?.error || t("bookingDetail.fixPrice.failed", { defaultValue: "Price was not changed." }));
        return;
      }
      toast.success(t("bookingDetail.fixPrice.done", { amount: money(json.newTotal), defaultValue: "Price fixed. New total {{amount}}." }));
      for (const key of ["booking", "booking-payments", "booking-financials-payments", "booking-adjustments", "payment-links"]) {
        qc.invalidateQueries({ queryKey: [key, booking.id] });
      }
      qc.invalidateQueries({ queryKey: ["bookings"] });
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message || "Network error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-4 w-4" />
            {t("bookingDetail.fixPrice.title", { defaultValue: "Fix price" })}
          </DialogTitle>
          <DialogDescription>
            {t("bookingDetail.fixPrice.intro", {
              defaultValue: "Change the total on a booking that is already paid. Money already paid stays as it is — only what's owed at reception changes.",
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("bookingDetail.fixPrice.chargedNow", { defaultValue: "Charged now" })}</span>
              <span className="tabular-nums font-medium">{money(currentTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("bookingDetail.fixPrice.alreadyPaid", { defaultValue: "Already paid" })}</span>
              <span className="tabular-nums">{money(paid)}</span>
            </div>
          </div>

          <div>
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("bookingDetail.fixPrice.why", { defaultValue: "1. Why" })}
            </Label>
            <div className="mt-1 grid gap-2">
              {(Object.keys(reasonLabels) as ReasonKey[]).map((k) => (
                <Button
                  key={k}
                  type="button"
                  variant={reason === k ? "default" : "outline"}
                  className="h-11 justify-start"
                  aria-pressed={reason === k}
                  onClick={() => setReason(k)}
                >
                  {reasonLabels[k]}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("bookingDetail.fixPrice.newPrice", { defaultValue: "2. New total" })}
            </Label>
            {rateOptions.length > 0 && (
              <Select
                value={rateChoice}
                onValueChange={(v) => {
                  setRateChoice(v);
                  const opt = rateOptions.find((o) => o.id === v);
                  if (opt) setAmount(String(opt.total));
                }}
              >
                <SelectTrigger className="h-11" aria-label={t("bookingDetail.fixPrice.useRate", { defaultValue: "Use a room rate" })}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("bookingDetail.fixPrice.useRate", { defaultValue: "Use a room rate" })}…</SelectItem>
                  {rateOptions.map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.label} — {money(o.total)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Input
              id="fix-price-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              className="h-11"
              value={amount}
              aria-label={t("bookingDetail.fixPrice.amountLabel", { defaultValue: "New total in baht" })}
              placeholder={t("bookingDetail.fixPrice.amountPlaceholder", { defaultValue: "Or type the new total" })}
              onChange={(e) => { setAmount(e.target.value); setRateChoice(NONE); }}
            />
          </div>

          <div>
            <Label htmlFor="fix-price-note">
              {t("bookingDetail.fixPrice.note", { defaultValue: "Staff note" })}
              {reason === "other" && <span className="text-destructive"> *</span>}
            </Label>
            <Textarea
              id="fix-price-note"
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("bookingDetail.fixPrice.notePlaceholder", { defaultValue: "What was agreed, and with whom. Guests never see this." })}
            />
          </div>

          {decision?.ok && (
            <div className="rounded-md border border-primary/40 bg-primary/5 p-3 text-sm space-y-1" role="status">
              <div className="flex justify-between font-medium">
                <span>{t("bookingDetail.fixPrice.newTotal", { defaultValue: "New total" })}</span>
                <span className="tabular-nums">{money(decision.newTotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{t("bookingDetail.fixPrice.staysPaid", { defaultValue: "Stays paid" })}</span>
                <span className="tabular-nums">{money(decision.roomPaid)}</span>
              </div>
              <div className="flex justify-between font-medium border-t pt-1 mt-1">
                <span>{t("bookingDetail.fixPrice.owedAtReception", { defaultValue: "Owed at reception" })}</span>
                <span className="tabular-nums">{money(owedAfter ?? 0)}</span>
              </div>
            </div>
          )}
          {decision && decision.ok === false && (
            <p className="text-sm text-destructive" role="alert">{decision.message}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {t("bookingDetail.fixPrice.footnote", { defaultValue: "Logged with your name. The guest is not messaged — tell them yourself." })}
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            {t("common.cancel", { defaultValue: "Cancel" })}
          </Button>
          <Button onClick={submit} disabled={!canSubmit} className="h-11">
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {t("bookingDetail.fixPrice.confirm", { defaultValue: "Confirm new price" })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
