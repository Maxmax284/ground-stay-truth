import { useState, useMemo, useCallback, useRef } from "react";
import { addDays, subDays, addMonths, subMonths, startOfDay, startOfMonth, endOfMonth, format, isSameDay } from "date-fns";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { CalendarGrid } from "@/components/CalendarGrid";
import { CalendarMonthView } from "@/components/CalendarMonthView";
import { CalendarDayView } from "@/components/CalendarDayView";
import { CalendarLegend } from "@/components/CalendarLegend";
import { BookingFormDialog } from "@/components/BookingFormDialog";
import { BookingDetailSheet } from "@/components/BookingDetailSheet";
import { ApplyDiscountDialog } from "@/components/ApplyDiscountDialog";
import { MaintenanceBlockDialog } from "@/components/MaintenanceBlockDialog";
import { MaintenanceBlockManageDialog } from "@/components/MaintenanceBlockManageDialog";
import type { MaintenanceBlock } from "@/hooks/useMaintenanceBlocks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUnits } from "@/hooks/useUnits";
import { useBookings } from "@/hooks/useBookings";
import { useMaintenanceBlocks } from "@/hooks/useMaintenanceBlocks";
import { useAuth } from "@/hooks/useAuth";
import { usePolicySettings } from "@/hooks/usePolicySettings";
import { useUnitGroups } from "@/hooks/useUnitGroups";
import { useCalendarPayments } from "@/hooks/useCalendarPayments";
import { supabase } from "@/integrations/supabase/client";
import { permissions } from "@/lib/permissions";
import { useIsMobile } from "@/hooks/use-mobile";
import { ChevronLeft, ChevronRight, CalendarDays, Wrench, LayoutGrid, Calendar, List } from "lucide-react";
import { STATE_VARIANTS, type BookingState } from "@/lib/bookingStateMachine";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { toast } from "@/hooks/use-toast";
import { resolveGuestDisplayName } from "@/lib/guestDisplay";
import { ToastAction } from "@/components/ui/toast";
import type { DragResult } from "@/hooks/useCalendarDragDrop";
import { canMoveBookingRoom } from "@/lib/roomMove";
import { MoveRoomDialog } from "@/components/MoveRoomDialog";
import { useBookingDiscountFlags } from "@/hooks/usePriceStory";

type ViewMode = "timeline" | "month" | "day";

const DEFAULT_DAYS = 30;
const MOBILE_DAYS = 7;

const CalendarView = () => {
  const { t } = useTranslation();
  const { isAdmin, role } = useAuth();
  const { data: units } = useUnits();
  const { data: policies } = usePolicySettings();
  const { data: unitGroupsData } = useUnitGroups();
  const isMobile = useIsMobile();
  const allUnits = useMemo(() => units ?? [], [units]);
  const queryClient = useQueryClient();

  // Drag-and-drop permission: admin or manager only
  const canDragDrop = !isMobile && canMoveBookingRoom(role);

  // Undo state for drag-drop
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mutation for drag-and-drop booking updates
  const dragUpdateMutation = useMutation({
    mutationFn: async (result: DragResult) => {
      // Fetch current booking values before updating
      const { data: currentBooking } = await supabase
        .from("bookings")
        .select("state, check_in, check_out, unit_id")
        .eq("id", result.bookingId)
        .single();

      const updates = {
        check_in: result.newCheckIn,
        check_out: result.newCheckOut,
        unit_id: result.newUnitId,
      };
      const { error } = await supabase
        .from("bookings")
        .update(updates)
        .eq("id", result.bookingId);
      if (error) throw error;

      // Log the change with actual current state
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from("booking_state_log").insert({
        booking_id: result.bookingId,
        to_state: currentBooking?.state ?? "confirmed",
        changed_by: user?.id ?? null,
        reason: `Calendar drag: moved to ${result.newCheckIn} – ${result.newCheckOut}`,
      });

      return {
        bookingId: result.bookingId,
        oldCheckIn: currentBooking?.check_in,
        oldCheckOut: currentBooking?.check_out,
        oldUnitId: currentBooking?.unit_id,
        state: currentBooking?.state ?? "confirmed",
      };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["bookings"] });

      // Clear any previous undo timeout
      if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

      const { dismiss } = toast({
        title: "Booking updated",
        description: "Dates and room assignment saved.",
        action: (
          <ToastAction altText="Undo" onClick={() => {
            if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);
            if (data.oldCheckIn && data.oldCheckOut && data.oldUnitId) {
              undoMutation.mutate({
                bookingId: data.bookingId,
                oldCheckIn: data.oldCheckIn,
                oldCheckOut: data.oldCheckOut,
                oldUnitId: data.oldUnitId,
                state: data.state,
              });
            }
            dismiss();
          }}>
            Undo
          </ToastAction>
        ),
      });

      // Auto-dismiss undo window after 10s
      undoTimeoutRef.current = setTimeout(() => {
        undoTimeoutRef.current = null;
        dismiss();
      }, 10000);
    },
    onError: (err: Error) => {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  // Undo mutation: revert booking to previous values
  const undoMutation = useMutation({
    mutationFn: async (data: { bookingId: string; oldCheckIn: string; oldCheckOut: string; oldUnitId: string; state: string }) => {
      const { error } = await supabase
        .from("bookings")
        .update({ check_in: data.oldCheckIn, check_out: data.oldCheckOut, unit_id: data.oldUnitId })
        .eq("id", data.bookingId);
      if (error) throw error;

      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from("booking_state_log").insert({
        booking_id: data.bookingId,
        to_state: data.state as any,
        changed_by: user?.id ?? null,
        reason: "Calendar drag: reverted",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
      toast({ title: "Reverted", description: "Booking restored to its previous dates and room." });
    },
    onError: (err: Error) => {
      toast({ title: "Undo failed", description: err.message, variant: "destructive" });
    },
  });
  const [viewMode, setViewMode] = useState<ViewMode>("timeline");
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));

  // Timeline state
  const days = isMobile ? MOBILE_DAYS : DEFAULT_DAYS;
  const [startDate, setStartDate] = useState(() => startOfDay(new Date()));
  const timelineEnd = addDays(startDate, days);

  // Month view state
  const [currentMonth, setCurrentMonth] = useState(() => startOfMonth(new Date()));

  const [mobileUnitId, setMobileUnitId] = useState<string>("");
  const selectedMobileUnit = useMemo(() => {
    if (!isMobile) return null;
    const id = mobileUnitId || allUnits[0]?.id;
    return allUnits.find((u) => u.id === id) ?? allUnits[0] ?? null;
  }, [isMobile, mobileUnitId, allUnits]);

  // Compute date range based on view mode
  const dateRange = useMemo(() => {
    if (viewMode === "month") {
      const ms = startOfMonth(currentMonth);
      const me = endOfMonth(currentMonth);
      return { from: format(ms, "yyyy-MM-dd"), to: format(addDays(me, 1), "yyyy-MM-dd") };
    }
    if (viewMode === "day") {
      return { from: format(selectedDay, "yyyy-MM-dd"), to: format(addDays(selectedDay, 1), "yyyy-MM-dd") };
    }
    return { from: format(startDate, "yyyy-MM-dd"), to: format(timelineEnd, "yyyy-MM-dd") };
  }, [viewMode, currentMonth, selectedDay, startDate, timelineEnd]);

  const { data: allBookings } = useBookings({ dateFrom: dateRange.from, dateTo: dateRange.to });
  const { data: maintenanceBlocks } = useMaintenanceBlocks({ dateFrom: dateRange.from, dateTo: dateRange.to });

  // Hide cancelled & no-show bookings from calendar views (they remain in Bookings page for audit)
  const bookings = useMemo(
    () => (allBookings ?? []).filter((b) => b.state !== "cancelled" && b.state !== "no_show"),
    [allBookings]
  );
  const bookingIds = useMemo(() => bookings.map((b) => b.id), [bookings]);
  const { data: priceFlags } = useBookingDiscountFlags(bookingIds);
  const { data: paymentSummaries } = useCalendarPayments(bookingIds);

  // Confirmation dialog for checked-in bookings
  const [pendingDrag, setPendingDrag] = useState<DragResult | null>(null);
  const [showDragConfirm, setShowDragConfirm] = useState(false);
  // Pure room move (dates unchanged) goes through the confirmed move flow.
  const [moveRequest, setMoveRequest] = useState<{ bookingId: string; targetUnitId: string } | null>(null);

  const handleBookingDragEnd = useCallback((result: DragResult) => {
    const booking = (bookings ?? []).find(b => b.id === result.bookingId);
    const datesUnchanged =
      !!booking &&
      booking.check_in.slice(0, 10) === result.newCheckIn &&
      booking.check_out.slice(0, 10) === result.newCheckOut;

    if (datesUnchanged && result.newUnitId !== booking!.unit_id) {
      setMoveRequest({ bookingId: result.bookingId, targetUnitId: result.newUnitId });
      return;
    }

    if (booking?.state === "checked_in") {
      setPendingDrag(result);
      setShowDragConfirm(true);
      return;
    }
    dragUpdateMutation.mutate(result);
  }, [dragUpdateMutation, bookings]);

  const moveBooking = useMemo(() => {
    if (!moveRequest) return null;
    const b = (bookings ?? []).find((x) => x.id === moveRequest.bookingId);
    if (!b) return null;
    return {
      id: b.id,
      unit_id: b.unit_id,
      check_in: b.check_in,
      check_out: b.check_out,
      unitName: (b as any).units?.name ?? allUnits.find((u) => u.id === b.unit_id)?.name ?? null,
      guestName: resolveGuestDisplayName(b as any),
    };
  }, [moveRequest, bookings, allUnits]);

  const confirmDragMove = useCallback(() => {
    if (pendingDrag) dragUpdateMutation.mutate(pendingDrag);
    setShowDragConfirm(false);
    setPendingDrag(null);
  }, [pendingDrag, dragUpdateMutation]);


  const cancelDragMove = useCallback(() => {
    setShowDragConfirm(false);
    setPendingDrag(null);
    queryClient.invalidateQueries({ queryKey: ["bookings"] });
  }, [queryClient]);

  const [newBookingUnit, setNewBookingUnit] = useState<string | undefined>();
  const [newBookingDate, setNewBookingDate] = useState<string | undefined>();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [discountBooking, setDiscountBooking] = useState<any | null>(null);
  const [showMaintenanceDialog, setShowMaintenanceDialog] = useState(false);
  const [activeBlock, setActiveBlock] = useState<MaintenanceBlock | null>(null);
  const canManageBlocks = permissions.canManageMaintenanceBlocks(role);
  const activeBlockUnitName = useMemo(
    () => allUnits.find((u) => u.id === activeBlock?.unit_id)?.name,
    [allUnits, activeBlock]
  );
  const canApplyDiscount = role === "admin" || role === "manager";

  const handleCellClick = (unitId: string, date: string) => {
    setNewBookingUnit(unitId);
    setNewBookingDate(date);
    setShowCreateDialog(true);
  };

  const handleBookingClick = (bookingId: string) => {
    setSelectedBookingId(bookingId);
  };

  // Timeline nav
  const stepSize = isMobile ? 3 : 7;
  const goBack = () => setStartDate((d) => subDays(d, stepSize));
  const goForward = () => setStartDate((d) => addDays(d, stepSize));
  const goToday = () => {
    setStartDate(startOfDay(new Date()));
    setCurrentMonth(startOfMonth(new Date()));
    setSelectedDay(startOfDay(new Date()));
  };

  // Month nav
  const prevMonth = () => setCurrentMonth((m) => subMonths(m, 1));
  const nextMonth = () => setCurrentMonth((m) => addMonths(m, 1));

  // Day nav
  const prevDay = () => setSelectedDay((d) => subDays(d, 1));
  const nextDay = () => setSelectedDay((d) => addDays(d, 1));

  const cleaningBufferHours = useMemo(() => {
    const setting = policies?.find((p) => p.key === "cleaning_buffer_hours");
    return setting ? Number(setting.value) : 4;
  }, [policies]);

  const mobileDays = useMemo(() => {
    if (!isMobile || !selectedMobileUnit || viewMode !== "timeline") return [];
    const result = [];
    for (let i = 0; i < MOBILE_DAYS; i++) {
      const date = addDays(startDate, i);
      const dateStr = format(date, "yyyy-MM-dd");
      const booking = (bookings ?? []).find((b) => {
        if (b.unit_id !== selectedMobileUnit.id) return false;
        return dateStr >= b.check_in && dateStr < b.check_out;
      });
      const maintenance = (maintenanceBlocks ?? []).find((mb) => {
        if (mb.unit_id !== selectedMobileUnit.id) return false;
        return dateStr >= mb.start_date && dateStr <= mb.end_date;
      });
      result.push({ date, dateStr, booking, maintenance });
    }
    return result;
  }, [isMobile, selectedMobileUnit, startDate, bookings, maintenanceBlocks, viewMode]);

  const handleMonthDayClick = (date: Date) => {
    setSelectedDay(date);
    setViewMode("day");
  };

  return (
    <DashboardLayout>
      <div className="space-y-4" data-ai-focus="calendar">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("calendar.title")}</h1>
            <p className="text-muted-foreground mt-1">
              {viewMode === "day"
                ? format(selectedDay, "EEEE, MMMM d, yyyy")
                : viewMode === "month"
                  ? format(currentMonth, "MMMM yyyy")
                  : isMobile
                    ? t("calendar.visualOverview")
                    : t("calendar.visualOverviewAll")}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* View toggle */}
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(v) => v && setViewMode(v as ViewMode)}
              className="border rounded-md"
            >
              <ToggleGroupItem value="timeline" aria-label="Timeline" className="text-xs px-2.5 h-8">
                <List className="h-3.5 w-3.5 mr-1" />
                {!isMobile && t("calendar.viewMode.timeline")}
              </ToggleGroupItem>
              <ToggleGroupItem value="month" aria-label="Month" className="text-xs px-2.5 h-8">
                <LayoutGrid className="h-3.5 w-3.5 mr-1" />
                {!isMobile && t("calendar.viewMode.month")}
              </ToggleGroupItem>
              <ToggleGroupItem value="day" aria-label="Day" className="text-xs px-2.5 h-8">
                <Calendar className="h-3.5 w-3.5 mr-1" />
                {!isMobile && t("calendar.viewMode.day")}
              </ToggleGroupItem>
            </ToggleGroup>

            {/* Navigation */}
            <Button variant="outline" size="icon" onClick={viewMode === "month" ? prevMonth : viewMode === "day" ? prevDay : goBack}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={goToday}>
              <CalendarDays className="h-4 w-4 mr-1" /> {t("common.today")}
            </Button>
            <Button variant="outline" size="icon" onClick={viewMode === "month" ? nextMonth : viewMode === "day" ? nextDay : goForward}>
              <ChevronRight className="h-4 w-4" />
            </Button>

            {viewMode === "timeline" && (
              <span className="text-sm text-muted-foreground">
                {format(startDate, "MMM d")} – {format(addDays(startDate, days - 1), "MMM d")}
              </span>
            )}

            {permissions.canManageMaintenanceBlocks(role) && (
              <Button variant="outline" size="sm" onClick={() => setShowMaintenanceDialog(true)}>
                <Wrench className="h-4 w-4 mr-1" /> {t("calendar.block")}
              </Button>
            )}
          </div>
        </div>

        {viewMode === "timeline" && isMobile && allUnits.length > 0 && (
          <Select value={selectedMobileUnit?.id ?? ""} onValueChange={setMobileUnitId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t("calendar.selectUnit")} />
            </SelectTrigger>
            <SelectContent>
              {allUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <CalendarLegend />

        {/* Timeline view */}
        {viewMode === "timeline" && (
          isMobile ? (
            <div className="space-y-2">
              {mobileDays.map(({ date, dateStr, booking, maintenance }) => {
                const isToday = isSameDay(date, new Date());
                return (
                  <div
                    key={dateStr}
                    className={`rounded-lg border p-3 ${
                      maintenance
                        ? "bg-destructive/10 border-destructive/30"
                        : booking
                          ? "bg-primary/5 border-primary/20"
                          : "bg-card cursor-pointer active:bg-accent/50"
                    } ${isToday ? "ring-2 ring-primary/40" : ""}`}
                    onClick={() => {
                      if (booking) {
                        handleBookingClick(booking.id);
                      } else if (maintenance) {
                        setActiveBlock(maintenance);
                      } else if (selectedMobileUnit) {
                        handleCellClick(selectedMobileUnit.id, dateStr);
                      }
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-sm text-foreground">
                          {format(date, "EEE, MMM d")}
                          {isToday && <span className="text-primary ml-1 text-xs">({t("common.today")})</span>}
                        </p>
                      </div>
                      {maintenance ? (
                        <Badge variant="destructive" className="text-[10px]">
                          <Wrench className="h-3 w-3 mr-0.5" /> {t("calendar.blocked")}
                        </Badge>
                      ) : booking ? (
                        <Badge className={STATE_VARIANTS[booking.state as BookingState] ?? ""}>
                          {t(`states.${booking.state}`)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("calendar.available")}</span>
                      )}
                    </div>
                    {maintenance?.reason && (
                      <p className="text-xs text-muted-foreground mt-1">{maintenance.reason}</p>
                    )}
                    {booking && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {resolveGuestDisplayName(booking as any)} · {format(new Date(booking.check_in), "MMM d")}–{format(new Date(booking.check_out), "MMM d")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <CalendarGrid
              units={allUnits}
              bookings={bookings ?? []}
              maintenanceBlocks={maintenanceBlocks ?? []}
              onMaintenanceClick={setActiveBlock}
              startDate={startDate}
              days={DEFAULT_DAYS}
              cleaningBufferHours={cleaningBufferHours}
              onCellClick={handleCellClick}
              onBookingClick={handleBookingClick}
              unitGroups={unitGroupsData ?? []}
              paymentSummaries={paymentSummaries ?? []}
              canDragDrop={canDragDrop}
              onBookingDragEnd={handleBookingDragEnd}
              onApplyDiscount={canApplyDiscount ? (b) => setDiscountBooking(b) : undefined}
              priceFlags={priceFlags}
              policies={policies}
            />
          )
        )}

        {/* Month view */}
        {viewMode === "month" && (
          <CalendarMonthView
            currentMonth={currentMonth}
            bookings={bookings ?? []}
            maintenanceBlocks={maintenanceBlocks ?? []}

            onDayClick={handleMonthDayClick}
          />
        )}

        {/* Day view */}
        {viewMode === "day" && (
          <CalendarDayView
            date={selectedDay}
            units={allUnits}
            bookings={bookings ?? []}
            maintenanceBlocks={maintenanceBlocks ?? []}
            onMaintenanceClick={setActiveBlock}
            onBookingClick={handleBookingClick}
            onAvailableClick={handleCellClick}
          />
        )}
      </div>

      <MaintenanceBlockManageDialog
        block={activeBlock}
        unitName={activeBlockUnitName}
        canManage={canManageBlocks}
        onOpenChange={(o) => { if (!o) setActiveBlock(null); }}
      />

      <BookingFormDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        defaultUnitId={newBookingUnit}
        defaultCheckIn={newBookingDate}
      />

      <BookingDetailSheet
        bookingId={selectedBookingId}
        open={!!selectedBookingId}
        onOpenChange={(open) => !open && setSelectedBookingId(null)}
        isAdmin={isAdmin}
      />

      {discountBooking && (
        <ApplyDiscountDialog
          open={!!discountBooking}
          onOpenChange={(o) => !o && setDiscountBooking(null)}
          bookingId={discountBooking.id}
          currentTotal={Number(discountBooking.total_price ?? 0)}
          originalTotal={(discountBooking as any).original_total ?? null}
          hasUnpaidLink={false}
          policies={policies ?? []}
        />
      )}

      <MaintenanceBlockDialog
        open={showMaintenanceDialog}
        onOpenChange={setShowMaintenanceDialog}
        units={allUnits}
      />

      <AlertDialog open={showDragConfirm} onOpenChange={setShowDragConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move checked-in booking?</AlertDialogTitle>
            <AlertDialogDescription>
              This guest is currently staying. Changing dates or room for an active stay may cause confusion. Are you sure you want to proceed?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelDragMove}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDragMove}>Move Booking</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MoveRoomDialog
        open={!!moveRequest}
        onOpenChange={(o) => { if (!o) setMoveRequest(null); }}
        booking={moveBooking}
        units={allUnits}
        fixedTargetUnitId={moveRequest?.targetUnitId ?? null}
      />
    </DashboardLayout>
  );
};

export default CalendarView;
