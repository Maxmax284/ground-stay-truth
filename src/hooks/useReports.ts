import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { startOfMonth, endOfMonth, eachDayOfInterval, format, subMonths, differenceInDays } from "date-fns";
import { BLOCKING_STATES, type BookingState } from "@/lib/bookingStateMachine";
import { useProperty } from "@/hooks/useProperty";

export function useReports(monthOffset = 0) {
  const refDate = subMonths(new Date(), monthOffset);
  const rangeStart = format(startOfMonth(refDate), "yyyy-MM-dd");
  const rangeEnd = format(endOfMonth(refDate), "yyyy-MM-dd");
  const { activePropertyId } = useProperty();

  const bookings = useQuery({
    queryKey: ["reports", "bookings", rangeStart, rangeEnd, activePropertyId],
    queryFn: async () => {
      let query = supabase
        .from("bookings")
        .select("id, unit_id, check_in, check_out, state, total_price, price_override, units(name)")
        .lte("check_in", rangeEnd)
        .gte("check_out", rangeStart);
      if (activePropertyId) query = query.eq("property_id", activePropertyId);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  // Fetch payments with refund data for net revenue calculation
  const payments = useQuery({
    queryKey: ["reports", "payments", rangeStart, rangeEnd, activePropertyId],
    queryFn: async () => {
      const bookingIds = bookings.data?.map((b) => b.id) ?? [];
      if (bookingIds.length === 0) return [];
      const { data, error } = await supabase
        .from("payments")
        .select("booking_id, amount, refund_amount, status")
        .in("booking_id", bookingIds);
      if (error) throw error;
      return data;
    },
    enabled: !!bookings.data,
  });

  const units = useQuery({
    queryKey: ["reports", "units", activePropertyId],
    queryFn: async () => {
      let query = supabase
        .from("units")
        .select("id, name, base_price")
        .eq("is_active", true);
      if (activePropertyId) query = query.eq("property_id", activePropertyId);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const maintenanceBlocks = useQuery({
    queryKey: ["reports", "maintenance_blocks", rangeStart, rangeEnd, activePropertyId],
    queryFn: async () => {
      let query = supabase
        .from("maintenance_blocks")
        .select("id, unit_id, start_date, end_date")
        .lte("start_date", rangeEnd)
        .gte("end_date", rangeStart);
      // Filter by units belonging to active property
      if (activePropertyId) {
        const unitIds = (units.data ?? []).map((u) => u.id);
        if (unitIds.length > 0) query = query.in("unit_id", unitIds);
        else return [];
      }
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    enabled: !activePropertyId || !!units.data,
  });

  // Derived: occupancy per day
  const daysInRange = eachDayOfInterval({ start: startOfMonth(refDate), end: endOfMonth(refDate) });
  const totalUnitDays = (units.data?.length ?? 1) * daysInRange.length;

  const occupancyByDay = daysInRange.map((day) => {
    const dayStr = format(day, "yyyy-MM-dd");
    const occupied = (bookings.data ?? []).filter(
      (b) =>
        BLOCKING_STATES.includes(b.state as BookingState) &&
        b.check_in <= dayStr &&
        b.check_out > dayStr
    ).length;
    return { date: format(day, "MMM d"), occupied, total: units.data?.length ?? 0 };
  });

  const totalOccupiedDays = occupancyByDay.reduce((s, d) => s + d.occupied, 0);
  const occupancyRate = totalUnitDays > 0 ? Math.round((totalOccupiedDays / totalUnitDays) * 100) : 0;

  // Derive net revenue per unit (gross - refunds) using actual payment data when available
  const paymentsByBooking = new Map<string, { gross: number; refunds: number }>();
  (payments.data ?? []).forEach((p) => {
    const entry = paymentsByBooking.get(p.booking_id!) ?? { gross: 0, refunds: 0 };
    entry.gross += Number(p.amount);
    entry.refunds += Number(p.refund_amount ?? 0);
    paymentsByBooking.set(p.booking_id!, entry);
  });

  const revenueByUnit = (units.data ?? []).map((unit) => {
    const unitBookings = (bookings.data ?? []).filter((b) => b.unit_id === unit.id);
    const revenue = unitBookings.reduce((sum, b) => {
      const paymentData = paymentsByBooking.get(b.id);
      if (paymentData) {
        return sum + paymentData.gross - paymentData.refunds;
      }
      const price = b.price_override ?? b.total_price ?? 0;
      return sum + Number(price);
    }, 0);
    return { name: unit.name, revenue };
  });

  // Derived: state distribution
  const stateCounts: Record<string, number> = {};
  (bookings.data ?? []).forEach((b) => {
    stateCounts[b.state] = (stateCounts[b.state] ?? 0) + 1;
  });
  const stateDistribution = Object.entries(stateCounts).map(([state, count]) => ({
    state,
    count,
  }));

  // Derived: blocked vs bookable per unit (now includes maintenance)
  const blockedVsBookable = (units.data ?? []).map((unit) => {
    const unitBookings = (bookings.data ?? []).filter((b) => b.unit_id === unit.id);
    const unitMaintenance = (maintenanceBlocks.data ?? []).filter((m) => m.unit_id === unit.id);
    let bookedDays = 0;
    let blockedDays = 0;
    let maintenanceDays = 0;

    daysInRange.forEach((day) => {
      const dayStr = format(day, "yyyy-MM-dd");
      const booked = unitBookings.some(
        (b) =>
          BLOCKING_STATES.includes(b.state as BookingState) &&
          b.check_in <= dayStr &&
          b.check_out > dayStr
      );
      if (booked) {
        bookedDays++;
        return;
      }
      const inMaintenance = unitMaintenance.some(
        (m) => m.start_date <= dayStr && m.end_date >= dayStr
      );
      if (inMaintenance) {
        maintenanceDays++;
        return;
      }
      const blocked = unitBookings.some(
        (b) =>
          ["cancelled", "no_show"].includes(b.state) === false &&
          !BLOCKING_STATES.includes(b.state as BookingState) &&
          b.check_in <= dayStr &&
          b.check_out > dayStr
      );
      if (blocked) blockedDays++;
    });

    const availableDays = daysInRange.length - bookedDays - blockedDays - maintenanceDays;
    return { name: unit.name, booked: bookedDays, blocked: blockedDays, maintenance: maintenanceDays, available: availableDays };
  });

  // ── Advanced KPIs ──
  const totalRevenue = revenueByUnit.reduce((s, u) => s + u.revenue, 0);
  const adr = totalOccupiedDays > 0 ? totalRevenue / totalOccupiedDays : 0;
  const revpar = totalUnitDays > 0 ? totalRevenue / totalUnitDays : 0;

  // ── 30-day Forward Occupancy Forecast ──
  const forecastBookings = useQuery({
    queryKey: ["reports", "forecast", activePropertyId],
    queryFn: async () => {
      const today = format(new Date(), "yyyy-MM-dd");
      const futureEnd = format(new Date(Date.now() + 30 * 86400000), "yyyy-MM-dd");
      let query = supabase
        .from("bookings")
        .select("unit_id, check_in, check_out, state")
        .in("state", ["confirmed", "pending_deposit", "checked_in"])
        .lte("check_in", futureEnd)
        .gte("check_out", today);
      if (activePropertyId) query = query.eq("property_id", activePropertyId);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const forecastOccupancy = (() => {
    const today = new Date();
    const futureDays = eachDayOfInterval({ start: today, end: new Date(today.getTime() + 29 * 86400000) });
    const unitCount = units.data?.length ?? 1;
    const totalSlots = futureDays.length * unitCount;
    let occupiedSlots = 0;
    futureDays.forEach((day) => {
      const dayStr = format(day, "yyyy-MM-dd");
      const occ = (forecastBookings.data ?? []).filter(
        (b) => b.check_in <= dayStr && b.check_out > dayStr
      ).length;
      occupiedSlots += occ;
    });
    return totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0;
  })();

  return {
    isLoading: bookings.isLoading || units.isLoading || maintenanceBlocks.isLoading || payments.isLoading,
    occupancyByDay,
    occupancyRate,
    revenueByUnit,
    stateDistribution,
    blockedVsBookable,
    rangeLabel: format(refDate, "MMMM yyyy"),
    adr,
    revpar,
    totalRevenue,
    forecastOccupancy,
    forecastLoading: forecastBookings.isLoading,
    rawBookings: bookings.data ?? [],
  };
}
