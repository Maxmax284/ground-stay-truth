/**
 * Weekly reconciliation — management only (admin, manager).
 * Read-only: compares each booking's balance with the payments actually
 * recorded. The database refuses anyone else; hiding this route is not the
 * control. Nothing on this page writes to a booking or a payment.
 */
import { useMemo, useState } from "react";
import { useSearchParams } from "@/lib/router-compat";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { format, parseISO } from "date-fns";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Scale, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingDetailSheet } from "@/components/BookingDetailSheet";
import { useAuth } from "@/hooks/useAuth";
import { useProperty } from "@/hooks/useProperty";
import { usePolicySettings } from "@/hooks/usePolicySettings";
import { useDisplayLabels } from "@/lib/displayLabels";
import { formatPrice } from "@/lib/currency";
import {
  addDays,
  campToday,
  reconcileBooking,
  summarize,
  weekStart,
  type ReconBooking,
  type ReconFlag,
  type ReconStatus,
} from "@/lib/reconciliation";

const FLAG_DEFAULTS: Record<ReconFlag, string> = {
  overpaid: "Overpaid",
  unpaid_after_checkout: "Checked out still owing",
  money_held_on_cancelled: "Money held on a cancelled booking",
  no_payment_recorded: "Confirmed with no payment recorded",
  no_price: "No price on the booking",
  unverified_card: "Card payment with no provider proof",
  balance_mismatch: "Booking screens show a different balance",
};

const STATUS_DEFAULTS: Record<ReconStatus, string> = {
  attention: "Needs review",
  due: "Balance due",
  settled: "Settled",
  closed: "Closed",
};

const STATUS_CLASS: Record<ReconStatus, string> = {
  attention: "bg-destructive/10 text-destructive border-0",
  due: "bg-warning/15 text-warning-foreground border-0",
  settled: "bg-success/15 text-[hsl(var(--success))] border-0",
  closed: "bg-muted text-muted-foreground border-0",
};

function useWeeklyReconciliation(week: string, propertyId: string | null | undefined) {
  return useQuery({
    queryKey: ["weekly-reconciliation", week, propertyId ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_weekly_payment_reconciliation", {
        _week_start: week,
        ...(propertyId ? { _property_id: propertyId } : {}),
      });
      if (error) throw error;
      return ((data ?? []) as unknown as ReconBooking[]).map((b) => ({
        ...b,
        payments: Array.isArray(b.payments) ? b.payments : [],
      }));
    },
  });
}

export default function Reconciliation() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const { activePropertyId } = useProperty();
  const { data: policies } = usePolicySettings();
  const { bookingState } = useDisplayLabels();
  const [params, setParams] = useSearchParams();
  const [openBooking, setOpenBooking] = useState<string | null>(null);

  const week = weekStart(params.get("week"));
  const thisWeek = weekStart(campToday());
  const show = params.get("show") === "all" ? "all" : "attention";
  const q = params.get("q") ?? "";

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const { data, isLoading, isError, refetch, isFetching } = useWeeklyReconciliation(week, activePropertyId);

  const rows = useMemo(
    () => (data ?? []).map((b) => ({ booking: b, result: reconcileBooking(b) })),
    [data],
  );
  const summary = useMemo(() => summarize(rows.map((r) => r.result)), [rows]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => show === "all" || r.result.status === "attention")
      .filter(
        (r) =>
          !needle ||
          [r.booking.guest_name, r.booking.unit_name].some((v) => (v ?? "").toLowerCase().includes(needle)),
      )
      .sort((a, b) => Number(b.result.status === "attention") - Number(a.result.status === "attention"));
  }, [rows, show, q]);

  const money = (n: number) => formatPrice(n, policies);
  const day = (d: string) => format(parseISO(d), "MMM d");

  return (
    <DashboardLayout>
      <div className="space-y-4 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary shrink-0" />
              {t("reconciliation.title", "Weekly reconciliation")}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {t(
                "reconciliation.subtitle",
                "Each booking's balance against the payments actually recorded. Read-only — nothing here changes a booking or a payment.",
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11"
              aria-label={t("reconciliation.prevWeek", "Previous week")}
              onClick={() => setParam("week", addDays(week, -7))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="px-2 text-center min-w-[9.5rem]">
              <div className="text-sm font-medium tabular-nums">
                {day(week)} – {format(parseISO(addDays(week, 6)), "MMM d, yyyy")}
              </div>
              <div className="text-[11px] text-muted-foreground">{t("reconciliation.campTime", "Thailand time")}</div>
            </div>
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11"
              aria-label={t("reconciliation.nextWeek", "Next week")}
              onClick={() => setParam("week", addDays(week, 7))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {week !== thisWeek && (
              <Button variant="ghost" className="h-11" onClick={() => setParam("week", null)}>
                {t("reconciliation.thisWeek", "This week")}
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            {
              label: t("reconciliation.tiles.needsReview", "Needs review"),
              value: String(summary.attention),
              tone: summary.attention > 0 ? "text-destructive" : "",
            },
            { label: t("reconciliation.tiles.outstanding", "Still owed"), value: money(summary.outstanding), tone: "" },
            { label: t("reconciliation.tiles.received", "Recorded as kept"), value: money(summary.kept), tone: "" },
            {
              label: t("reconciliation.tiles.settled", "Settled"),
              value: `${summary.settled} / ${summary.total}`,
              tone: "",
            },
          ].map((tile) => (
            <Card key={tile.label}>
              <CardContent className="p-3">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{tile.label}</div>
                <div className={`text-lg font-semibold tabular-nums mt-1 ${tile.tone}`}>
                  {isLoading ? <Skeleton className="h-6 w-20" /> : tile.value}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-md border p-0.5" role="group">
            {(["attention", "all"] as const).map((v) => (
              <Button
                key={v}
                size="sm"
                variant={show === v ? "default" : "ghost"}
                className="h-10"
                aria-pressed={show === v}
                onClick={() => setParam("show", v === "all" ? "all" : null)}
              >
                {v === "attention"
                  ? t("reconciliation.filterAttention", "Needs review")
                  : t("reconciliation.filterAll", "All bookings")}
              </Button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8 h-11"
              placeholder={t("reconciliation.search", "Search guest or room…")}
              aria-label={t("reconciliation.search", "Search guest or room…")}
              value={q}
              onChange={(e) => setParam("q", e.target.value || null)}
            />
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-6 text-center space-y-3">
              <AlertTriangle className="h-6 w-6 text-destructive mx-auto" />
              <p className="text-sm">
                {t(
                  "reconciliation.error",
                  "Could not load this week. This screen is for managers and admins only.",
                )}
              </p>
              <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
                {t("reconciliation.retry", "Try again")}
              </Button>
            </CardContent>
          </Card>
        ) : visible.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center space-y-2">
              <CheckCircle2 className="h-6 w-6 text-[hsl(var(--success))] mx-auto" />
              <p className="text-sm text-muted-foreground">
                {rows.length === 0
                  ? t("reconciliation.empty", "No bookings or payments in this week.")
                  : show === "attention" && !q
                    ? t("reconciliation.emptyAttention", "Nothing needs review this week.")
                    : t("reconciliation.emptyFilter", "No bookings match.")}
              </p>
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-2">
            {visible.map(({ booking: b, result: r }) => (
              <li key={b.booking_id} className="rounded-md border bg-card p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm truncate">
                        {b.guest_name || t("reconciliation.guest", "Guest")}
                      </span>
                      <Badge className={`text-[10px] ${STATUS_CLASS[r.status]}`}>
                        {t(`reconciliation.status.${r.status}`, STATUS_DEFAULTS[r.status])}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {b.unit_name ?? "—"} · {day(b.check_in)} → {format(parseISO(b.check_out), "MMM d, yyyy")} ·{" "}
                      {bookingState(b.state)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-10 px-2 text-xs shrink-0"
                    onClick={() => setOpenBooking(b.booking_id)}
                  >
                    {t("reconciliation.open", "Open")} <ExternalLink className="h-3 w-3 ml-1" />
                  </Button>
                </div>

                <dl className="grid grid-cols-3 gap-2 mt-3 text-sm">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">
                      {t("reconciliation.cols.expected", "Should be paid")}
                    </dt>
                    <dd className="tabular-nums font-medium">{r.status === "closed" || b.state === "cancelled" || b.state === "no_show" ? "—" : money(r.expected)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">
                      {t("reconciliation.cols.received", "Recorded as kept")}
                    </dt>
                    <dd className="tabular-nums font-medium">{money(r.kept)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">
                      {r.ledgerCredit > 0
                        ? t("reconciliation.cols.credit", "Overpaid by")
                        : t("reconciliation.cols.balance", "Still owed")}
                    </dt>
                    <dd className="tabular-nums font-semibold">
                      {money(r.ledgerCredit > 0 ? r.ledgerCredit : r.ledgerBalance)}
                    </dd>
                  </div>
                </dl>

                {(r.flags.length > 0 || r.refunded > 0) && (
                  <ul className="mt-2 space-y-1">
                    {r.flags.map((f) => (
                      <li key={f} className="text-xs text-destructive flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        <span>
                          {t(`reconciliation.flags.${f}`, FLAG_DEFAULTS[f])}
                          {f === "balance_mismatch" &&
                            ` (${t("reconciliation.shownInApp", "they show {{amount}}", { amount: money(r.appBalance) })})`}
                        </span>
                      </li>
                    ))}
                    {r.refunded > 0 && (
                      <li className="text-xs text-muted-foreground">
                        {t("reconciliation.refunded", "Refunded: {{amount}}", { amount: money(r.refunded) })}
                      </li>
                    )}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <BookingDetailSheet
        bookingId={openBooking}
        open={!!openBooking}
        onOpenChange={(o) => !o && setOpenBooking(null)}
        isAdmin={role === "admin"}
      />
    </DashboardLayout>
  );
}
