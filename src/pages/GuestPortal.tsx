import { useState, useMemo, useEffect, useCallback } from "react";
import { AmenityList } from "@/components/AmenityBadge";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMarkMessagesRead } from "@/hooks/useBookings";
import { format, startOfMonth, addMonths, subMonths, formatDistanceToNow } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeMessageContent } from "@/lib/sanitize";
import { useAuth } from "@/hooks/useAuth";
import { useGuestHistory } from "@/hooks/useGuestHistory";
import { usePolicySettings } from "@/hooks/usePolicySettings";
import { getDepositPolicy } from "@/lib/depositPolicy";
import { logGuestPortalEvent, detectInAppBrowser } from "@/lib/guestPortalTelemetry";
import { GuestInAppBrowserBanner } from "@/components/GuestInAppBrowserBanner";
import { GuestEmailFallbackNotice } from "@/components/GuestEmailFallbackNotice";


import { useSearchParams } from "@/lib/router-compat";
import GuestLayout from "@/components/GuestLayout";
import ProfileEditor from "@/components/ProfileEditor";
import { CalendarMonthView } from "@/components/CalendarMonthView";
import { GuestBookingRequestForm } from "@/components/GuestBookingRequestForm";
import { GuestDocumentUpload } from "@/components/GuestDocumentUpload";
import { BookingConfirmationDocument } from "@/components/BookingConfirmationDocument";
import { calculateRefund } from "@/lib/refundCalculator";
import { formatPrice } from "@/lib/currency";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import { CarouselDots } from "@/components/CarouselDots";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  CalendarDays, ArrowRight, Home, Info, MessageCircle, Send,
  ChevronLeft, ChevronRight, Eye, CalendarPlus, User, Circle,
  MessageSquare, FileText, XCircle, Wrench, ClipboardCheck,
  Clock, ListChecks, Shield, MapPin, Heart, Star, ChevronDown, Waves,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { GuestNowCard, computeNowState } from "@/components/GuestNowCard";
import { JourneyBanner } from "@/components/guest/JourneyBanner";
import { CampLogbook } from "@/components/guest/CampLogbook";
import { LanguageSuggestionBanner } from "@/components/guest/LanguageSuggestionBanner";
import { GuestWelcomeFlow } from "@/components/guest/GuestWelcomeFlow";
import { WelcomeSheetCard } from "@/components/guest/WelcomeSheetCard";
import { GuestLanguagePicker } from "@/components/guest/GuestLanguagePicker";
import { resolveJourneyStage } from "@/lib/guestJourneyStage";
import { useAirportPickup } from "@/hooks/useAirportPickups";
import { WhileYouWaitTab } from "@/components/WhileYouWaitTab";
import { differenceInCalendarDays } from "date-fns";
import { GuestStaySupport } from "@/components/GuestStaySupport";
import { GuestPreviewControls } from "@/components/GuestPreviewControls";
import { GuestArrivedSignal } from "@/components/guest/GuestArrivedSignal";
import { IslandGuideCard } from "@/components/guest/IslandGuideCard";
import { MessagingConnectCard } from "@/components/MessagingConnectCard";
import { GuestPersonalGuideCard } from "@/components/GuestPersonalGuideCard";
import { GuestStaySummary } from "@/components/GuestStaySummary";
import { GuestPickupCard } from "@/components/GuestPickupCard";
import { GuestFlightTracker } from "@/components/GuestFlightTracker";
import { GuestJourneyIntake } from "@/components/GuestJourneyIntake";
import { ArrivalRouteFAQ } from "@/components/ArrivalRouteFAQ";
import { GuestDepositSection } from "@/components/GuestDepositSection";
import { GuestPaymentSummary } from "@/components/GuestPaymentSummary";
import { PaymentGuideLink } from "@/components/PaymentGuideLink";
import { BookingAdjustmentsCard } from "@/components/BookingAdjustmentsCard";
import { PreArrivalChecklist } from "@/components/PreArrivalChecklist";
import { GuestStayUpdatesPrompt } from "@/components/GuestStayUpdatesPrompt";
import { CampCommunicationCard } from "@/components/guest/CampCommunicationCard";
import { GuestHeadsUpStrip } from "@/components/GuestHeadsUpStrip";
import { GuestPlaybook } from "@/components/GuestPlaybook";
import { TheRockReader } from "@/components/the-rock/TheRockReader";
import { ReviewFormDialog } from "@/components/ReviewFormDialog";
import { StarRating } from "@/components/StarRating";
import { useGuestReviews } from "@/hooks/useReviews";
import { useProfile } from "@/hooks/useProfile";
import { STATE_VARIANTS, type BookingState } from "@/lib/bookingStateMachine";
import { toast } from "sonner";

// Inline photo carousel for room type cards
function RoomPhotoCarousel({ photos, name }: { photos: string[]; name: string }) {
  const [api, setApi] = useState<CarouselApi>();
  return (
    <div>
      <div className="relative">
        <Carousel className="w-full" opts={{ loop: true }} setApi={setApi}>
          <CarouselContent>
            {photos.map((photo, i) => (
              <CarouselItem key={i}>
                <div className="aspect-[16/9] overflow-hidden">
                  <img src={photo} alt={`${name} ${i + 1}`} className="w-full h-full object-cover" />
                </div>
              </CarouselItem>
            ))}
          </CarouselContent>
          {photos.length > 1 && (
            <>
              <CarouselPrevious className="left-2 h-8 w-8 opacity-70 hover:opacity-100" />
              <CarouselNext className="right-2 h-8 w-8 opacity-70 hover:opacity-100" />
            </>
          )}
        </Carousel>
      </div>
      <CarouselDots api={api} count={photos.length} />
    </div>
  );
}

const GuestPortal = () => {
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const { data: policies } = usePolicySettings();
  const [searchParams] = useSearchParams();
  const isPreview = searchParams.get("preview") === "true" && (role === "admin" || role === "manager");
  const viewAsParam = isPreview ? searchParams.get("as") : null;
  const effectiveGuestId = viewAsParam || user?.id;
  const isViewingAsGuest = !!viewAsParam;

  // When viewing as a specific guest, fetch THAT guest's profile name for display
  const { data: viewAsProfile } = useQuery({
    queryKey: ["preview-as-profile", viewAsParam],
    enabled: !!viewAsParam,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("full_name, email")
        .eq("user_id", viewAsParam!)
        .maybeSingle();
      return data;
    },
  });

  const { data: guestHistory } = useGuestHistory(effectiveGuestId);
  const { data: guestReviews } = useGuestReviews(effectiveGuestId);
  const { profile: profileQuery } = useProfile();
  const guestName = viewAsParam
    ? (viewAsProfile?.full_name ?? viewAsProfile?.email ?? null)
    : (profileQuery.data?.full_name ?? null);
  const queryClient = useQueryClient();

  // Month view state for Calendar tab
  const [calMonth, setCalMonth] = useState(() => startOfMonth(new Date()));
  // Booking request dialog
  const [bookingFormOpen, setBookingFormOpen] = useState(false);
  const [bookingFormUnitId, setBookingFormUnitId] = useState<string | undefined>();

  // Auto-open booking form when arriving with ?unit=<id> from the Stay page
  // Also handle ?action=landed for deep-linking from flight landed notifications
  useEffect(() => {
    const unitFromUrl = searchParams.get("unit");
    if (unitFromUrl && !bookingFormOpen) {
      setBookingFormUnitId(unitFromUrl);
      setBookingFormOpen(true);
    }
    const actionFromUrl = searchParams.get("action");
    if (actionFromUrl === "landed") {
      setFocusSection("landed");
    }
    if (actionFromUrl === "messages") {
      setActiveTab("messages");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Audit-log every "View as Guest" session, once per (admin, viewed_guest) pair per browser session
  useEffect(() => {
    if (!isViewingAsGuest || !viewAsParam || !user?.id) return;
    const key = `gs_audit_viewas_${user.id}_${viewAsParam}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    supabase.rpc("log_staff_audit_event", {
      _event_type: "guest_portal_view_as",
      _severity: "info",
      _actor_id: user.id,
      _target_user_id: viewAsParam,
      _reason: "Admin viewed Guest Portal as this guest (read-only preview)",
      _metadata: { route: "/guest", mode: "read_only" } as any,
    }).then(({ error }) => {
      if (error) console.warn("audit log failed:", error.message);
    });
  }, [isViewingAsGuest, viewAsParam, user?.id]);

  // Active tab state (controlled for action-button navigation)
  const [activeTab, setActiveTab] = useState("bookings");

  const [focusSection, setFocusSection] = useState<string | null>(null);
  const [extrasOpen, setExtrasOpen] = useState(false);

  // Listen for tab-switch events from action buttons
  useEffect(() => {
    const handler = (e: CustomEvent<{ tab: string; section?: string }>) => {
      const tab = e.detail?.tab;
      if (tab) setActiveTab(tab);
      setFocusSection(e.detail?.section ?? null);
    };
    window.addEventListener("guest-portal-action", handler as EventListener);
    return () => window.removeEventListener("guest-portal-action", handler as EventListener);
  }, []);

  // Messages tab state
  const [selectedThread, setSelectedThread] = useState<string | null>(null);
  const markRead = useMarkMessagesRead();

  const handleOpenThread = (bookingId: string) => {
    setSelectedThread(bookingId);
    markRead.mutate(bookingId);
  };

  const { data: bookings, isLoading, error: bookingsError, refetch: refetchBookings } = useQuery({
    queryKey: ["guest-bookings", effectiveGuestId], enabled: !!effectiveGuestId,
    queryFn: async () => {
      const { data, error } = await supabase.from("bookings").select("*, units(name, photos, amenities, rules, capacity, reviews_enabled)").eq("guest_id", effectiveGuestId!).order("check_in", { ascending: false });
      if (error) throw error; return data;
    },
  });

  // ── Portal health telemetry ──────────────────────────────────────────────
  // Staff read these in Operations Monitor → Guest Portal Health. This is the
  // only way we can tell "the guest paid easily" from "the guest got stuck".
  useEffect(() => {
    const inApp = detectInAppBrowser();
    logGuestPortalEvent({
      event: "guest_portal_loaded",
      status: "ok",
      component: "GuestPortal",
      metadata: { in_app: inApp.isInApp },
    });
    if (inApp.isInApp) {
      logGuestPortalEvent({
        event: "guest_in_app_browser_detected",
        status: "warn",
        severity: "warning",
        component: "GuestPortal",
        message: `Portal opened inside ${inApp.label}`,
      });
    }
  }, []);

  useEffect(() => {
    if (isLoading) return;
    if (bookingsError) {
      logGuestPortalEvent({
        event: "guest_portal_load_failed",
        component: "GuestPortal",
        errorCode: "bookings_query_failed",
        errorMessage: String((bookingsError as any)?.message ?? "Bookings query failed"),
      });
      return;
    }
    if (!bookings) return;
    if (bookings.length === 0) {
      logGuestPortalEvent({
        event: "guest_booking_missing",
        status: "warn",
        severity: "warning",
        component: "GuestPortal",
        message: "Signed-in guest has no bookings linked to their account",
      });
      return;
    }
    logGuestPortalEvent({
      event: "guest_booking_loaded",
      status: "ok",
      component: "GuestPortal",
      bookingId: bookings[0]?.id ?? null,
      metadata: { booking_count: bookings.length, states: bookings.map((b: any) => b.state) },
    });
  }, [isLoading, bookingsError, bookings]);

  const bookingIds = bookings?.map((b) => b.id) ?? [];


  // Check if any of the guest's bookings have training links
  const { data: guestTrainingLinks } = useQuery({
    queryKey: ["guest-training-links", bookingIds],
    enabled: bookingIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_training_links")
        .select("id, booking_id, training_packages(name, duration_days, price)")
        .in("booking_id", bookingIds);
      if (error) throw error;
      return data;
    },
  });
  const hasTrainingAssociation = (guestTrainingLinks ?? []).length > 0;


  const { data: messages } = useQuery({
    queryKey: ["guest-messages", bookingIds], enabled: bookingIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("messages").select("id, booking_id, content, created_at, sender_id, is_internal").in("booking_id", bookingIds).eq("is_internal", false).order("created_at", { ascending: true });
      if (error) throw error; return data;
    },
  });

  // Realtime for messages
  useEffect(() => {
    if (bookingIds.length === 0) return;
    const channel = supabase.channel("guest-messages-realtime").on(
      "postgres_changes", { event: "*", schema: "public", table: "messages" },
      () => {
        queryClient.invalidateQueries({ queryKey: ["guest-messages"] });
      }
    ).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [bookingIds.join(","), queryClient]);

  // Realtime for the guest's own bookings and pickups — arrival/departure
  // dates, status flips and pickup changes re-pull instantly, matching the
  // front-desk calendar. RLS scopes the stream to rows this guest can read.
  useEffect(() => {
    if (!effectiveGuestId) return;
    const channel = supabase.channel("guest-stay-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => {
        queryClient.invalidateQueries({ queryKey: ["guest-bookings"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "airport_pickups" }, () => {
        queryClient.invalidateQueries({ queryKey: ["airport_pickup"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [effectiveGuestId, queryClient]);

  const messagesByBooking = useMemo(() => {
    const map = new Map<string, typeof messages>();
    (messages ?? []).forEach((m) => { if (!map.has(m.booking_id)) map.set(m.booking_id, []); map.get(m.booking_id)!.push(m); });
    return map;
  }, [messages]);

  // Build inbox threads for Messages tab
  const inboxThreads = useMemo(() => {
    if (!bookings || !messages) return [];
    return bookings
      .map((b) => {
        const msgs = messagesByBooking.get(b.id) ?? [];
        const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
        const unread = msgs.filter((m) => m.sender_id !== user?.id && !(m as any).read_at).length;
        return {
          booking_id: b.id,
          unit_name: b.units?.name ?? "—",
          state: b.state as BookingState,
          check_in: b.check_in,
          check_out: b.check_out,
          total_messages: msgs.length,
          unread_count: unread,
          last_message_at: lastMsg?.created_at ?? b.created_at,
          last_message_content: lastMsg?.content ?? "",
        };
      })
      .filter((t) => t.total_messages > 0 || !["completed", "cancelled", "no_show"].includes(t.state))
      .sort((a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime());
  }, [bookings, messages, messagesByBooking, user?.id]);

  const { data: units } = useQuery({
    queryKey: ["guest-units"],
    queryFn: async () => {
      const { data, error } = await supabase.from("units").select("id, name, description, capacity, base_price, weekend_price, cleaning_fee, min_nights, amenities, photos, group_id, unit_groups(name)").eq("is_active", true).order("name");
      if (error) throw error; return data;
    },
  });

  // Build one card per room type, sorted highest price → lowest (premium first)
  const roomTypeCards = useMemo(() => {
    if (!units) return [];
    const map = new Map<string, { groupId: string; name: string; description: string | null; units: typeof units }>();
    for (const u of units) {
      if (u.group_id && u.unit_groups?.name) {
        if (!map.has(u.group_id)) map.set(u.group_id, { groupId: u.group_id, name: u.unit_groups.name, description: u.description, units: [] });
        map.get(u.group_id)!.units.push(u);
      }
    }
    return Array.from(map.values())
      .map((g) => {
        const rep = g.units.reduce((best, u) => (u.base_price > best!.base_price ? u : best), g.units[0]);
        return {
          groupId: g.groupId,
          name: g.name,
          description: g.description ?? rep!.description,
          capacity: rep!.capacity,
          base_price: rep!.base_price,
          weekend_price: rep!.weekend_price,
          cleaning_fee: rep!.cleaning_fee,
          min_nights: rep!.min_nights,
          amenities: rep!.amenities,
          photos: rep!.photos,
          unitCount: g.units.length,
        };
      })
      .sort((a, b) => a.base_price - b.base_price);
  }, [units]);

  const cancellationSummary = useMemo(() => {
    if (!policies) return null;
    const freeDays = policies.find((p) => p.key === "free_cancellation_days");
    const partialDays = policies.find((p) => p.key === "partial_refund_days");
    const noRefundHours = policies.find((p) => p.key === "no_refund_hours");
    return { free: freeDays ? Number(freeDays.value) : 7, partial: partialDays ? Number(partialDays.value) : 3, noRefund: noRefundHours ? Number(noRefundHours.value) : 72 };
  }, [policies]);

  const upcomingBookings = bookings?.filter((b) => ["inquiry", "soft_hold", "pending_approval", "pending_deposit", "confirmed"].includes(b.state)) ?? [];
  const confirmedBookings = bookings?.filter((b) => b.state === "confirmed") ?? [];
  const activeBookings = bookings?.filter((b) => b.state === "checked_in") ?? [];
  const pastBookings = bookings?.filter((b) => ["completed", "cancelled", "no_show"].includes(b.state)) ?? [];

  // Derive location tags from bookings for intelligence filtering
  const guestLocations = useMemo(() => {
    const relevantBookings = [...activeBookings, ...confirmedBookings, ...upcomingBookings];
    const locs = new Set<string>();
    for (const b of relevantBookings) {
      const details = b.arrival_details as Record<string, any> | null;
      if (details?.["confirmed_airport"] === "BKK" || details?.["arrival_type"] === "flight") locs.add("bkk");
      if (details?.["confirmed_airport"] === "USM" || details?.["arrival_location_type"] === "airport") locs.add("samui");
      if (details?.["arrival_type"] === "ferry") { locs.add("nathon"); locs.add("lipa_noi"); }
      if (details?.["arrival_type"] === "bus") locs.add("bus");
      if (activeBookings.length > 0) locs.add("island");
      if (details?.["confirmed_airport"] === "BKK" && (details?.["arrival_location_type"] !== "airport" || details?.["arrival_type"] === "flight")) locs.add("transit");
    }
    return locs.size > 0 ? [...locs] : undefined;
  }, [activeBookings, confirmedBookings, upcomingBookings]);

  // Derive journey phase for contextual intel
  const journeyPhase = useMemo((): "pre_arrival" | "transit" | "arrival" | "stay" | "departure" | undefined => {
    if (activeBookings.length > 0) {
      // Check if any active booking is near check-out
      const nearCheckout = activeBookings.some((b) => {
        const co = new Date(b.check_out);
        const now = new Date();
        const hoursLeft = (co.getTime() - now.getTime()) / (1000 * 60 * 60);
        return hoursLeft <= 24 && hoursLeft > 0;
      });
      return nearCheckout ? "departure" : "stay";
    }
    if (confirmedBookings.length > 0) {
      const soonest = confirmedBookings.reduce((a, b) =>
        new Date(a.check_in) < new Date(b.check_in) ? a : b
      );
      const details = soonest.arrival_details as Record<string, any> | null;
      const hoursToCheckin = (new Date(soonest.check_in).getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursToCheckin <= 12) {
        if (details?.["guest_landed_at"] && details?.["confirmed_airport"] === "BKK") return "transit";
        return "arrival";
      }
      return "pre_arrival";
    }
    return undefined;
  }, [activeBookings, confirmedBookings]);

  // ── The single "Now" state: one booking, one obvious next move ────────────
  const nowBooking = useMemo(() => {
    const pending = upcomingBookings.find((b: any) => b.state === "pending_deposit");
    if (pending) return pending;
    if (activeBookings.length > 0) return activeBookings[0];
    if (confirmedBookings.length > 0) {
      return confirmedBookings.reduce((a: any, b: any) =>
        new Date(a.check_in) < new Date(b.check_in) ? a : b
      );
    }
    return upcomingBookings[0] ?? null;
  }, [upcomingBookings, activeBookings, confirmedBookings]);

  const nowState = useMemo(
    () =>
      computeNowState({
        pendingDeposit: nowBooking?.state === "pending_deposit",
        checkedIn: activeBookings.some((b: any) => b.id === nowBooking?.id),
        confirmedCheckIn: nowBooking?.check_in ?? null,
        hasAnyBooking: Boolean(nowBooking),
      }),
    [nowBooking, activeBookings]
  );

  // Presentation only: which stage imagery/tint the portal wears. Reads the
  // pickup row that already exists for this booking — it never creates or
  // changes one.
  const nowPickupQuery = useAirportPickup(nowBooking?.id ?? null);
  const journeyStage = useMemo(
    () =>
      resolveJourneyStage({
        nowState,
        journeyPhase,
        awaitingPickup: Boolean(nowPickupQuery.data?.pickup_enabled),
      }),
    [nowState, journeyPhase, nowPickupQuery.data]
  );

  // The one booking whose pickup card the welcome flow shows at the top, so the
  // bookings list below can skip it instead of showing a second copy.
  const hoistedPickupBookingId =
    (journeyStage === "island_approach" || journeyStage === "pickup") &&
    nowPickupQuery.data?.pickup_enabled
      ? nowBooking?.id ?? null
      : null;





  // Which airport matters right now. Read-only: it reflects the leg the guest
  // is on and never changes a booking, a flight record or a pickup.
  const legAirport = useMemo((): { code: string; label: string } | null => {
    if (!nowBooking || nowState === "onsite") return null;
    const details = (nowBooking.arrival_details ?? null) as Record<string, any> | null;
    if (journeyStage === "island_approach" || journeyStage === "pickup") {
      return { code: "USM", label: t("airportGuidance.legArrival", "Arriving") };
    }
    if (journeyStage === "bangkok" || journeyStage === "transit") {
      const code = details?.["confirmed_airport"] ?? details?.["transit_airport"] ?? "BKK";
      return { code, label: t("airportGuidance.legConnection", "Your connection") };
    }
    const code = details?.["confirmed_airport"] ?? details?.["arrival_airport"] ?? null;
    return code ? { code, label: t("airportGuidance.legArrival", "Arriving") } : null;
  }, [nowBooking, nowState, journeyStage, t]);

  const openBookingForm = (unitId?: string) => {
    setBookingFormUnitId(unitId);
    setBookingFormOpen(true);
  };

  return (
    <GuestLayout>
      {/* max-w-full + overflow guard: nothing in the portal may push past the
          phone's width — long emails, wide cards, tab rows included. */}
      <div className="space-y-6 w-full max-w-full overflow-x-hidden">
        {isPreview && <GuestPreviewControls />}
        {/* Admin "view as guest": everything stays full-strength and navigable
            (tabs, accordions, links, menus). Only actions that would write on
            the guest's behalf are intercepted. Real guests are untouched. */}
        <fieldset
          className="space-y-6 min-w-0 max-w-full m-0 p-0 border-0"
          onSubmitCapture={isViewingAsGuest ? (e) => { e.preventDefault(); e.stopPropagation(); toast.info("Preview: read-only, nothing was saved."); } : undefined}
          onClickCapture={isViewingAsGuest ? (e) => {
            const el = e.target as HTMLElement;
            const navigable = el.closest('[role="tab"],[aria-expanded],[aria-controls],a,[role="option"],[role="combobox"],[role="menuitem"],[data-preview-allow]');
            if (navigable) return;
            const action = el.closest('button,[role="button"],[role="switch"],[role="checkbox"],input[type="checkbox"],input[type="file"],input[type="submit"]');
            if (action) {
              e.preventDefault();
              e.stopPropagation();
              toast.info("Preview: read-only, actions are off for admins viewing as a guest.");
            }
          } : undefined}
        >
        <div className="station-header flex min-w-0 items-center justify-between">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">{t("guestPortal.myStay")}</h1>
            <p className="text-muted-foreground text-sm mt-0.5 sm:mt-1">{t("guestPortal.subtitle")}</p>
          </div>
        </div>

        {/* In-app browsers (Instagram/Facebook/LINE) break Stripe redirects —
            warn loudly and give a one-tap way into Safari/Chrome. */}
        <GuestInAppBrowserBanner />

        {/* ── One quiet, opt-in language offer based on the device's own setting. */}
        <LanguageSuggestionBanner />

        {/* ── Stage atmosphere. Presentation only — the truth is in the card
            directly below it. ─────────────────────────────────────────────── */}
        <JourneyBanner stage={journeyStage} guestName={guestName} />

        <CampLogbook
          booking={nowBooking ?? pastBookings.find((b) => b.state === "completed") ?? null}
          completed={!nowBooking && pastBookings.some((b) => b.state === "completed")}
        />

        {/* ── One "Now" card. One state, one obvious next move. ───────────── */}
        <GuestNowCard
          key={nowState}
          state={nowState}
          unitName={nowBooking?.units?.name ?? null}
          checkIn={nowBooking?.check_in ?? null}
          checkOut={nowBooking?.check_out ?? null}
          nightsAway={
            nowBooking && nowState !== "onsite"
              ? Math.max(0, differenceInCalendarDays(new Date(nowBooking.check_in), new Date()))
              : null
          }
          contactEmail={profileQuery.data?.email ?? user?.email ?? null}
          onGo={(tab, section) => {
            setActiveTab(tab);
            setFocusSection(section ?? null);
          }}
        />

        {/* Flight radar promoted to the hero while they're travelling */}
        {nowState === "flight" && nowBooking && (
          <GuestFlightTracker bookingId={nowBooking.id} guestName={guestName} />
        )}

        {/* ── The welcome flow: countdown → the airport on this leg → pickup →
            the island guide, in that order, for whichever stage they're at.
            Arrangement only; every card still owns its own data. ─────────── */}
        <GuestWelcomeFlow
          stage={journeyStage}
          bookingId={nowBooking?.id ?? null}
          checkIn={nowBooking?.check_in ?? null}
          unitName={nowBooking?.units?.name ?? null}
          guestName={guestName}
          legAirport={legAirport}
          pickupEnabled={Boolean(nowPickupQuery.data?.pickup_enabled)}
        />

        {/* The one obvious way to reach the camp. Sits under the next-step cards
            on purpose: operational truth first, then "here's how to ask". */}
        <CampCommunicationCard
          bookingId={nowBooking?.id ?? null}
          guestName={guestName}
          bookingReference={nowBooking?.units?.name ?? null}
        />

        {/* Guest notification enrollment — benefit-framed, not technical.
            Sits in the main flow, not the collapsed extras: iPhone guests
            must see the Add-to-Home-Screen steps without expanding anything. */}
        <GuestStayUpdatesPrompt />

        {/* Everything else — setup, perks, intelligence — one tap deeper. */}
        <Collapsible open={extrasOpen} onOpenChange={setExtrasOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="outline" size="sm" className="w-full justify-between h-9 text-xs">
              <span>{t("guestPortal.moreTitle", "Setup, perks & heads-up")}</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${extrasOpen ? "rotate-180" : ""}`} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-4">
            {/* The guest's own language choice. Never inferred from where they
                are flying from — staff keep reading in English or Thai. */}
            <GuestLanguagePicker />


            {guestHistory?.isReturning && (
              <Card className="border-primary/30 bg-primary/5">
                <CardContent className="flex items-center gap-3 py-4">
                  <Heart className="h-5 w-5 text-primary shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-foreground">{t("loyalty.welcomeBack")}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("loyalty.stayCount", { count: (guestHistory.completedStays ?? 0) + 1 })}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {(upcomingBookings.length > 0 || activeBookings.length > 0) && (
              <GuestPersonalGuideCard
                variant={activeBookings.length === 0 && confirmedBookings.length > 0 ? "pre_arrival" : "portal"}
              />
            )}

            <GuestStaySummary focusSection={focusSection} onSectionFocused={() => setFocusSection(null)} />

            {(upcomingBookings.length > 0 || activeBookings.length > 0) && (
              <GuestEmailFallbackNotice
                bookingId={(upcomingBookings[0] ?? activeBookings[0])?.id ?? null}
                depositDue={upcomingBookings.some((b: any) => b.state === "pending_deposit")}
              />
            )}

            <GuestHeadsUpStrip
              locations={guestLocations}
              journeyPhase={journeyPhase}
              onLearnMore={() => setActiveTab("island-guide")}
            />

          </CollapsibleContent>
        </Collapsible>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 max-w-full space-y-4">
          <div className="camp-pass-meta px-1">{t("guestPortal.stayBoard", "Stay board")}</div>
          {/* Phone: one row that scrolls sideways — wrapping rows overflow the
              fixed-height list and overlap whatever sits below it. */}
          <TabsList className="guest-tab-rail flex h-auto w-full max-w-full flex-nowrap justify-start gap-1 overflow-x-auto overscroll-x-contain scroll-smooth snap-x">
            <TabsTrigger value="bookings" className="shrink-0 snap-start">{t("guestPortal.myBookings")}</TabsTrigger>
            <TabsTrigger value="listings" className="shrink-0 snap-start">{t("guestPortal.listings")}</TabsTrigger>
            <TabsTrigger value="messages" className="flex shrink-0 snap-start items-center gap-1.5">
              {t("messages.title")}
              {inboxThreads.some((t) => t.unread_count > 0) && (
                <Circle className="h-2 w-2 fill-primary text-primary" />
              )}
            </TabsTrigger>
            {(activeBookings.length > 0 || confirmedBookings.length > 0) && (
              <TabsTrigger value="stay-support" className="flex shrink-0 snap-start items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5" />
                {t("staySupport.tabLabel")}
              </TabsTrigger>
            )}
            {confirmedBookings.length > 0 && (
              <TabsTrigger value="pre-arrival" className="flex shrink-0 snap-start items-center gap-1.5">
                <ClipboardCheck className="h-3.5 w-3.5" />
                {t("preArrival.title", "Pre-Arrival")}
              </TabsTrigger>
            )}
            <TabsTrigger value="calendar" className="shrink-0 snap-start">{t("nav.calendar")}</TabsTrigger>
            {hasTrainingAssociation && (
              <TabsTrigger value="camp-info" className="shrink-0 snap-start">{t("guestPortal.campInfo")}</TabsTrigger>
            )}
            <TabsTrigger value="island-guide" className="flex shrink-0 snap-start items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" />
              Island Guide
            </TabsTrigger>
            <TabsTrigger value="while-you-wait" className="flex shrink-0 snap-start items-center gap-1.5">
              <Waves className="h-3.5 w-3.5" />
              {t("whileYouWait.tab", "While You Wait")}
            </TabsTrigger>
            <TabsTrigger value="policies" className="shrink-0 snap-start">{t("guestPortal.policies")}</TabsTrigger>
            <TabsTrigger value="profile" className="shrink-0 snap-start">{t("guestPortal.profile")}</TabsTrigger>
          </TabsList>

          {/* ── Bookings Tab ── */}
          <TabsContent value="bookings">
            <div className="space-y-6">
              <div className="flex justify-end">
                <Button onClick={() => openBookingForm()} size="sm">
                  <CalendarPlus className="h-4 w-4 mr-1.5" />
                  {t("guestBooking.requestBooking")}
                </Button>
              </div>
              {activeBookings.length > 0 && <Section title={t("guestPortal.currentlyCheckedIn")}>{activeBookings.map((b) => <GuestBookingCard key={b.id} booking={b} messages={messagesByBooking.get(b.id) ?? []} userId={user?.id} policies={policies ?? undefined} guestReviews={guestReviews} guestName={guestName} hidePickup={b.id === hoistedPickupBookingId} />)}</Section>}
              {upcomingBookings.length > 0 && <Section title={t("guestPortal.upcoming")}>{upcomingBookings.map((b) => <GuestBookingCard key={b.id} booking={b} messages={messagesByBooking.get(b.id) ?? []} userId={user?.id} policies={policies ?? undefined} guestReviews={guestReviews} guestName={guestName} hidePickup={b.id === hoistedPickupBookingId} />)}</Section>}
              {pastBookings.length > 0 && <Section title={t("guestPortal.pastStays")}>{pastBookings.map((b) => <GuestBookingCard key={b.id} booking={b} messages={messagesByBooking.get(b.id) ?? []} userId={user?.id} policies={policies ?? undefined} guestReviews={guestReviews} guestName={guestName} />)}</Section>}
              {/* Loud, bounded loading state — never a silent blank screen */}
              {isLoading && !bookingsError && (
                <div className="space-y-3">
                  {[0, 1].map((i) => (
                    <div key={i} className="rounded-md border border-border p-4 space-y-3">
                      <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
                      <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
                      <div className="h-3 w-2/3 rounded bg-muted animate-pulse" />
                    </div>
                  ))}
                  <p className="text-center text-xs text-muted-foreground">
                    Loading your bookings…
                  </p>
                </div>
              )}

              {/* Failure is visible and recoverable, not a permanent shimmer */}
              {!!bookingsError && (
                <div className="text-center py-12 space-y-3">
                  <p className="text-sm font-medium text-foreground">
                    We couldn't load your bookings.
                  </p>
                  <p className="text-sm text-muted-foreground">
                    This is usually a connection hiccup. Try again — if it keeps happening, message
                    the front desk and we'll sort it out manually.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => refetchBookings()}>
                    Try again
                  </Button>
                </div>
              )}

              {!isLoading && !bookingsError && !bookings?.length && (
                <div className="text-center py-16">
                  <CalendarDays className="h-12 w-12 mx-auto text-muted-foreground/40 mb-4" />
                  <p className="text-muted-foreground">{t("guestPortal.noBookings")}</p>
                  <p className="text-sm text-muted-foreground mt-1">{t("guestPortal.browseListings")}</p>
                  <p className="text-xs text-muted-foreground mt-3 max-w-sm mx-auto">
                    Already booked with us but nothing shows here? Your booking may be under a
                    different email — message the front desk and we'll link it to this account.
                  </p>
                  <Button onClick={() => openBookingForm()} variant="outline" className="mt-4">
                    <CalendarPlus className="h-4 w-4 mr-1.5" />
                    {t("guestBooking.requestBooking")}
                  </Button>
                </div>
              )}

            </div>
          </TabsContent>

          {/* ── Listings Tab ── */}
          <TabsContent value="listings">
            <div className="space-y-4">
              {roomTypeCards.map((room) => (
                <Card key={room.groupId} className="overflow-hidden">
                  {room.photos && room.photos.length > 0 && (
                    <RoomPhotoCarousel photos={room.photos} name={room.name} />
                  )}
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg flex items-center gap-2"><Home className="h-4 w-4 text-primary" />{room.name}</CardTitle>
                    {room.unitCount > 1 && <p className="text-xs text-muted-foreground">{room.unitCount} {t("guestPortal.roomsAvailable", { defaultValue: "rooms available" })}</p>}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {room.description && <p className="text-sm text-muted-foreground">{room.description}</p>}
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Badge variant="outline">{t("units.upToGuests", { count: room.capacity })}</Badge>
                      <Badge variant="outline">{t("units.minNightsLabel", { count: room.min_nights })}</Badge>
                    </div>
                    <AmenityList amenities={room.amenities} max={8} />
                    <Separator />
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">{t("common.from")}</span>
                      <span className="text-lg font-bold text-foreground">{formatPrice(room.base_price, policies, { decimals: 0 })}<span className="text-sm font-normal text-muted-foreground">{t("common.perNight")}</span></span>
                    </div>
                    <Button onClick={() => openBookingForm()} size="sm" className="w-full mt-2">
                      <CalendarPlus className="h-4 w-4 mr-1.5" />
                      {t("guestBooking.requestBooking")}
                    </Button>
                  </CardContent>
                </Card>
              ))}
              {!roomTypeCards.length && <p className="text-sm text-muted-foreground text-center py-8">{t("guestPortal.noListings")}</p>}
            </div>
          </TabsContent>

          {/* ── Stay Support Tab ── */}
          {(activeBookings.length > 0 || confirmedBookings.length > 0) && (
            <TabsContent value="stay-support">
              {/* Journey-adaptive: before arrival, getting here + front desk first;
                  once checked in, the binder + in-stay actions. Same data either way. */}
              {activeBookings.length === 0 ? (
                <div className="space-y-6">
                  {confirmedBookings.map((b: any) => <GuestArrivedSignal key={b.id} booking={b} />)}
                  <MessagingConnectCard />
                  <IslandGuideCard arrivalMode />
                  <WelcomeSheetCard unitId={confirmedBookings[0]?.unit_id} />
                </div>
              ) : (
              <div className="space-y-6">
                <WelcomeSheetCard unitId={activeBookings[0]?.unit_id} />
                <MessagingConnectCard />
                <GuestStaySupport
                  focusSection={focusSection}
                  onSectionFocused={() => setFocusSection(null)}
                  bookings={activeBookings.map((b) => ({
                    id: b.id,
                    unit_id: b.unit_id,
                    units: b.units ? { name: b.units.name } : null,
                  }))}
                />
              </div>
              )}
            </TabsContent>
          )}

          {/* ── Pre-Arrival Tab ── */}
          {confirmedBookings.length > 0 && (
            <TabsContent value="pre-arrival">
              <div className="space-y-4">
                {confirmedBookings.map((b) => (
                  <div key={b.id} className="space-y-2">
                    {confirmedBookings.length > 1 && (
                      <h3 className="text-sm font-semibold text-muted-foreground">{b.units?.name ?? "—"}</h3>
                    )}
                    <PreArrivalChecklist bookingId={b.id} />
                  </div>
                ))}
              </div>
            </TabsContent>
          )}

          {/* ── Messages Tab ── */}
          <TabsContent value="messages">
            <div className="space-y-4">
              {selectedThread ? (
                <GuestThreadView
                  bookingId={selectedThread}
                  booking={bookings?.find((b) => b.id === selectedThread)}
                  messages={messagesByBooking.get(selectedThread) ?? []}
                  userId={user?.id}
                  onBack={() => setSelectedThread(null)}
                />
              ) : (
                <>
                  {inboxThreads.length === 0 ? (
                    <div className="text-center py-16 text-muted-foreground">
                      <MessageSquare className="h-10 w-10 mx-auto mb-3 opacity-40" />
                      <p className="text-sm">{t("messages.noConversations")}</p>
                    </div>
                  ) : (
                    <ScrollArea className="max-h-[calc(100vh-16rem)]">
                      <div className="space-y-2">
                        {inboxThreads.map((thread) => (
                          <Card key={thread.booking_id} className="p-4 cursor-pointer hover:bg-accent/40 transition-colors" onClick={() => handleOpenThread(thread.booking_id)}>
                            <div className="flex items-start gap-3">
                              <div className="pt-1.5 shrink-0">
                                {thread.unread_count > 0 ? <Circle className="h-2.5 w-2.5 fill-primary text-primary" /> : <Circle className="h-2.5 w-2.5 text-transparent" />}
                              </div>
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-semibold text-sm truncate">{thread.unit_name}</span>
                                    <Badge className={`text-[10px] shrink-0 ${STATE_VARIANTS[thread.state]}`}>{t(`states.${thread.state}`)}</Badge>
                                  </div>
                                  {thread.last_message_content && (
                                    <span className="text-xs text-muted-foreground shrink-0">{formatDistanceToNow(new Date(thread.last_message_at), { addSuffix: true })}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                                  <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />{format(new Date(thread.check_in), "MMM d")} – {format(new Date(thread.check_out), "MMM d")}</span>
                                </div>
                                {thread.last_message_content && (
                                  <p className="text-sm text-muted-foreground truncate">{thread.last_message_content}</p>
                                )}
                                {thread.total_messages > 0 && (
                                  <span className="text-xs text-muted-foreground">{t("messages.messageCount", { count: thread.total_messages })}</span>
                                )}
                              </div>
                            </div>
                          </Card>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </>
              )}
            </div>
          </TabsContent>

          {/* ── Calendar Tab ── */}
          <TabsContent value="calendar">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                  {format(calMonth, "MMMM yyyy")}
                </h3>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setCalMonth((m) => subMonths(m, 1))}>
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setCalMonth(startOfMonth(new Date()))}>
                    {t("common.today")}
                  </Button>
                  <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setCalMonth((m) => addMonths(m, 1))}>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <CalendarMonthView
                currentMonth={calMonth}
                bookings={bookings ?? []}
                readOnly
                guestId={isPreview && !isViewingAsGuest ? undefined : effectiveGuestId}
              />
              {!bookings?.length && (
                <p className="text-sm text-muted-foreground text-center py-4">
                  {t("guestPortal.noBookings")}
                </p>
              )}
            </div>
          </TabsContent>

          {/* ── Camp Info Tab (only for guests with training links) ── */}
          {hasTrainingAssociation && (
            <TabsContent value="camp-info">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2"><Info className="h-4 w-4 text-primary" />{t("guestPortal.campInfo")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <CampInfoAccordion policies={policies ?? []} />
                  <Separator />
                  <div className="space-y-2">
                    <h4 className="font-semibold text-foreground">{t("guestPortal.checkInOut")}</h4>
                    <ul className="space-y-1.5 text-muted-foreground list-disc pl-5">
                      <li>{t("guestPortal.checkInFrom")} <span className="font-medium text-foreground">{String(policies?.find((p) => p.key === "earliest_checkin_time")?.value ?? "14:00").replace(/^"|"$/g, "")}</span></li>
                      <li>{t("guestPortal.checkOutBy")} <span className="font-medium text-foreground">{String(policies?.find((p) => p.key === "checkout_time")?.value ?? "12:00").replace(/^"|"$/g, "")}</span></li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {/* ── Island Guide Tab ── */}
          <TabsContent value="island-guide" className="space-y-8">
            <TheRockReader />
            <GuestPlaybook locations={guestLocations} />
          </TabsContent>

          {/* ── While You Wait: island conditions, sea state, camp basics ── */}
          <TabsContent value="while-you-wait">
            <WhileYouWaitTab />
          </TabsContent>


          {/* ── Policies Tab ── */}
          <TabsContent value="policies">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2"><Info className="h-4 w-4 text-primary" />{t("guestPortal.cancellationTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {cancellationSummary && (
                  <>
                    <div className="space-y-2">
                      <h4 className="font-semibold text-foreground">{t("guestPortal.cancellationPolicy")}</h4>
                      <ul className="space-y-1.5 text-muted-foreground list-disc pl-5">
                        <li><span className="font-medium text-foreground">{t("guestPortal.freeCancellation")}</span> {t("guestPortal.freeCancellationDesc", { days: cancellationSummary.free })}</li>
                        <li><span className="font-medium text-foreground">{t("guestPortal.partialRefund")}</span> {t("guestPortal.partialRefundDesc", { min: cancellationSummary.partial, max: cancellationSummary.free })}</li>
                        <li><span className="font-medium text-foreground">{t("guestPortal.noRefundPolicy")}</span> {t("guestPortal.noRefundDesc", { hours: cancellationSummary.noRefund })}</li>
                      </ul>
                    </div>
                    <Separator />
                  </>
                )}
                <div className="space-y-2">
                  <h4 className="font-semibold text-foreground">{t("guestPortal.checkInOut")}</h4>
                  <ul className="space-y-1.5 text-muted-foreground list-disc pl-5">
                    <li>{t("guestPortal.checkInFrom")} <span className="font-medium text-foreground">{policies?.find((p) => p.key === "earliest_checkin_time")?.value as string ?? "2:00 PM"}</span></li>
                    <li>{t("guestPortal.checkOutBy")} <span className="font-medium text-foreground">{policies?.find((p) => p.key === "checkout_time")?.value as string ?? "12:00 PM"}</span></li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Profile Tab ── */}
          <TabsContent value="profile">
            <ProfileEditor />
          </TabsContent>
        </Tabs>
      <GuestBookingRequestForm
        open={bookingFormOpen}
        onOpenChange={setBookingFormOpen}
        defaultUnitId={bookingFormUnitId}
      />
        </fieldset>
      </div>
    </GuestLayout>
  );
};

/* ── Helper Components ── */

function DepositBanner({ policies, depositAmount, bookingId }: { policies?: any[] | undefined; depositAmount: number | null; bookingId: string }) {
  return (
    <GuestDepositSection
      policies={policies}
      depositAmount={depositAmount}
      bookingId={bookingId}
    />
  );
}

/**
 * Guest-facing "what's happening / what's next" strip.
 *
 * Guests should never have to rely on an email to understand their booking.
 * Purely presentational — reads the booking state, changes nothing.
 */
function BookingNextStep({ state, bookingId }: { state: BookingState; bookingId: string }) {
  const copy: Record<string, { status: string; next: string }> = {
    inquiry: {
      status: "Booking request received.",
      next: "Our team is reviewing your dates. We'll confirm availability shortly.",
    },
    soft_hold: {
      status: "Dates held for you.",
      next: "We're holding these dates while your request is reviewed.",
    },
    pending_approval: {
      status: "Awaiting staff confirmation.",
      next: "Nothing to do right now — we'll let you know as soon as it's approved.",
    },
    pending_deposit: {
      status: "Deposit required to confirm your booking.",
      next: "Use the payment section below. If you didn't get an email, you can still pay right here.",
    },
    confirmed: {
      status: "Booking confirmed.",
      next: "Add your ID document below and check your arrival details before you travel.",
    },
    checked_in: {
      status: "You're checked in.",
      next: "Need anything? Use Stay Support or message the front desk.",
    },
    completed: { status: "Stay completed.", next: "Thanks for staying with us." },
    cancelled: { status: "Booking cancelled.", next: "Contact the front desk if this looks wrong." },
    no_show: { status: "Marked as no-show.", next: "Contact the front desk if this looks wrong." },
  };

  const entry = copy[state];
  if (!entry) return null;

  return (
    <div
      id={`status-${bookingId}`}
      className="rounded-md border border-border bg-muted/40 p-3 space-y-1"
    >
      <p className="text-sm font-medium text-foreground">{entry.status}</p>
      <p className="text-xs text-muted-foreground">{entry.next}</p>
      <p className="text-xs text-muted-foreground">
        Haven't received an email from us? Everything you need is on this page — and you can always
        message the front desk here.
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">{title}</h3>
      <div className="space-y-3">{children}</div>
    </div>
  );
}


/** `hidePickup` is set when the welcome flow already shows this booking's pickup card, so it never appears twice. */
function GuestBookingCard({ booking, messages, userId, policies, guestReviews, guestName, hidePickup = false }: { booking: any; messages: any[]; userId?: string | undefined; policies?: any[] | undefined; guestReviews?: any[] | undefined; guestName?: string | null | undefined; hidePickup?: boolean }) {
  const { t } = useTranslation();
  const { profile: cardProfile } = useProfile();
  const [showMessages, setShowMessages] = useState(false);
  const [reply, setReply] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);


  // Training association check
  const { data: bookingTrainingLinks } = useQuery({
    queryKey: ["booking_training_links", booking.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("booking_training_links")
        .select("*, training_packages(name, duration_days, price)")
        .eq("booking_id", booking.id);
      if (error) throw error;
      return data;
    },
  });
  const queryClient = useQueryClient();
  const state = booking.state as BookingState;
  const showDocUpload = ["confirmed", "pending_deposit", "pending_approval"].includes(state);
  const cancellableStates: BookingState[] = ["inquiry", "soft_hold", "pending_approval", "pending_deposit", "confirmed"];
  const canCancel = cancellableStates.includes(state);
  const existingReview = guestReviews?.find((r: any) => r.booking_id === booking.id);
  const stayNights = useMemo(() => {
    const ci = new Date(booking.check_in);
    const co = new Date(booking.check_out);
    return Math.round((co.getTime() - ci.getTime()) / (1000 * 60 * 60 * 24));
  }, [booking.check_in, booking.check_out]);
  const unitReviewsEnabled = (booking.units as any)?.reviews_enabled !== false;
  const canReview = state === "completed" && !existingReview && !!userId && unitReviewsEnabled;

  // Deposit info for pending_deposit state
  const depositPercentage = useMemo(() => {
    const setting = policies?.find((p: any) => p.key === "deposit_percentage");
    return setting ? Number(setting.value) : 100;
  }, [policies]);

  const depositAmount = useMemo(() => {
    if (!booking.total_price) return null;
    return (Number(booking.total_price) * depositPercentage) / 100;
  }, [booking.total_price, depositPercentage]);

  const refundInfo = useMemo(() => {
    if (!canCancel || !policies) return null;
    return calculateRefund(booking.check_in, booking.total_price, policies);
  }, [canCancel, policies, booking.check_in, booking.total_price]);

  const cancelBooking = useMutation({
    mutationFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("bookings").update({ state: "cancelled" }).eq("id", booking.id);
      if (error) throw error;
      await supabase.from("booking_state_log").insert({
        booking_id: booking.id,
        from_state: state,
        to_state: "cancelled",
        changed_by: user?.id ?? null,
        reason: "Cancelled by guest",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["guest-bookings"] });
      toast.success(t("guestPortal.bookingCancelled"));
    },
    onError: () => toast.error(t("common.error")),
  });

  const sendMessage = useMutation({
    mutationFn: async (content: string) => {
      const sanitized = sanitizeMessageContent(content);
      if (!sanitized) throw new Error("Message is empty");
      const { error } = await supabase.from("messages").insert({ booking_id: booking.id, content: sanitized, sender_id: userId!, is_internal: false });
      if (error) throw error;

      // Notify staff about new guest message
      try {
        const { data: staffRoles } = await supabase
          .from("user_roles")
          .select("user_id")
          .in("role", ["admin", "manager", "front_desk", "front_desk_supervisor"]);
        if (staffRoles && staffRoles.length > 0) {
          const unitName = booking.units?.name || "";
          await supabase.functions.invoke("create-notification", {
            body: {
              notifications: staffRoles
                .filter((s) => s.user_id !== userId)
                .map((s) => ({
                  user_id: s.user_id,
                  type: "message",
                  reference_id: booking.id,
                  message: `New message from guest${unitName ? ` (${unitName})` : ""}: "${sanitized.slice(0, 60)}${sanitized.length > 60 ? "…" : ""}"`,
                })),
            },
          });
        }
      } catch {
        // Non-critical
      }
    },
    onSuccess: () => { setReply(""); queryClient.invalidateQueries({ queryKey: ["guest-messages"] }); toast.success(t("messages.messageSent")); },
    onError: () => toast.error(t("messages.messageFailed")),
  });

  const handleSend = () => { const trimmed = reply.trim(); if (!trimmed || !userId) return; sendMessage.mutate(trimmed); };

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground">{booking.units?.name ?? "—"}</span>
              <Badge className={STATE_VARIANTS[state]}>{t(`states.${state}`)}</Badge>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" />
              <span>{format(new Date(booking.check_in), "MMM d, yyyy")}</span>
              <ArrowRight className="h-3 w-3" />
              <span>{format(new Date(booking.check_out), "MMM d, yyyy")}</span>
            </div>
            <p className="text-sm text-muted-foreground">{t("bookings.guestCount", { count: booking.num_guests })}</p>
          </div>
          {booking.total_price != null && (
            <div className="text-right shrink-0">
              <p className="text-sm font-semibold text-foreground">{formatPrice(booking.total_price, policies)}</p>
              <p className="text-xs text-muted-foreground">{t("common.total")}</p>
            </div>
          )}
        </div>
        {booking.notes && <p className="text-sm text-muted-foreground italic">"{booking.notes}"</p>}

        {/* Plain-English "where you stand / what's next" strip. Email delivery
            can lag, so the portal must always answer this without an inbox. */}
        <BookingNextStep state={state} bookingId={booking.id} />



        {/* Deposit info banner for pending_deposit */}
        {state === "pending_deposit" && (
          <DepositBanner policies={policies} depositAmount={depositAmount} bookingId={booking.id} />
        )}

        {/* Payment summary for all non-inquiry bookings */}
        {!["inquiry", "soft_hold"].includes(state) && booking.total_price != null && (
          <>
            <BookingAdjustmentsCard bookingId={booking.id} canManage={false} policies={policies} />
            <GuestPaymentSummary bookingId={booking.id} totalPrice={booking.total_price} policies={policies} booking={booking} />
            <PaymentGuideLink />
          </>
        )}

        {/* Airport Pickup info — skipped when the welcome flow already shows it */}
        {!hidePickup && !["completed", "cancelled", "no_show"].includes(state) && (
          <GuestPickupCard bookingId={booking.id} guestName={guestName} />
        )}

        {/* How they're getting here — guest-owned, enrich-only, never changes the booking */}
        {!["completed", "cancelled", "no_show"].includes(state) && (
          <GuestJourneyIntake bookingId={booking.id} />
        )}

        {/* Live flight tracker — guest owns flight details, staff own the pickup */}
        {!["completed", "cancelled", "no_show"].includes(state) && (
          <GuestFlightTracker bookingId={booking.id} guestName={guestName} />
        )}

        {/* Transit vs. Arrival FAQ — clarifies BKK/DMK/URT vs USM, with stage awareness */}
        {!["completed", "cancelled", "no_show"].includes(state) && (
          <ArrivalRouteFAQ bookingId={booking.id} />
        )}

        {/* Training Program info (only shown if booking has training links) */}
        {(bookingTrainingLinks ?? []).length > 0 && !["cancelled", "no_show"].includes(state) && (
          <div className="border rounded-md p-3 space-y-2 bg-accent/30">
            <div className="flex items-center gap-2">
              <Badge className="gap-1 bg-fight-gold text-fight-dark hover:bg-fight-gold/90 text-[10px]">
                🥊 {t("training.programLinked", { defaultValue: "Training Program" })}
              </Badge>
            </div>
            {(bookingTrainingLinks ?? []).map((link: any) => (
              <div key={link.id} className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{link.training_packages?.name}</span>
                {" · "}{link.training_packages?.duration_days} {t("common.days", { defaultValue: "days" })}
                {link.trainer_name && ` · Trainer: ${link.trainer_name}`}
                {link.start_date && ` · Starts ${link.start_date}`}
              </div>
            ))}
          </div>
        )}

        <BookingConfirmationDocument
          bookingId={booking.id}
          bookingState={state}
          variant="compact"
          preferredLanguage={cardProfile.data?.preferred_language ?? null}
        />


        {showDocUpload && (
          <div
            id={`documents-${booking.id}`}
            data-documents-section={booking.id}
            className="border rounded-md p-3 scroll-mt-24"
          >
            <GuestDocumentUpload bookingId={booking.id} showRequirement />
          </div>
        )}


        {/* Cancel booking */}
        {canCancel && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="text-destructive border-destructive/30 hover:bg-destructive/10">
                <XCircle className="h-3.5 w-3.5 mr-1.5" />
                {t("guestPortal.cancelBooking")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("guestPortal.cancelBookingTitle")}</AlertDialogTitle>
                <AlertDialogDescription className="space-y-2">
                  <span>{t("guestPortal.cancelBookingDesc")}</span>
                  {refundInfo && (
                    <span className="block mt-2 font-medium">
                      {refundInfo.tier === "free" && t("refund.fullRefund", { days: refundInfo.daysUntilCheckIn })}
                      {refundInfo.tier === "partial" && t("refund.partialRefund", { pct: refundInfo.refundPercentage, days: refundInfo.daysUntilCheckIn })}
                      {refundInfo.tier === "none" && t("refund.noRefund", { days: refundInfo.daysUntilCheckIn })}
                      {refundInfo.refundAmount != null && booking.total_price != null && (
                        <span className="block text-sm mt-1">
                          {t("refund.refundAmount")}: {formatPrice(refundInfo.refundAmount, policies)} {t("refund.ofTotal", { total: formatPrice(booking.total_price, policies) })}
                        </span>
                      )}
                    </span>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => cancelBooking.mutate()}
                  disabled={cancelBooking.isPending}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {cancelBooking.isPending ? t("common.pleaseWait") : t("guestPortal.confirmCancel")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        {/* Departure card for completed bookings */}
        {state === "completed" && (
          <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Heart className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">
                  {t("guestPortal.thankYou", "Thank you for staying with us!")}
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t("guestPortal.departureMessage", "We hope you had a wonderful stay. Safe travels, and we'd love to welcome you back anytime!")}
              </p>
              {canReview && (
                <Button variant="outline" size="sm" onClick={() => setReviewOpen(true)} className="gap-1.5">
                  <Star className="h-3.5 w-3.5" />
                  {t("reviews.leaveReview")}
                </Button>
              )}
              {existingReview && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <StarRating rating={existingReview.rating} size="sm" />
                  <span>{existingReview.status === "pending" ? t("reviews.pendingApproval") : t(`reviews.${existingReview.status}`)}</span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Review dialog */}
        {canReview && (
          <ReviewFormDialog open={reviewOpen} onOpenChange={setReviewOpen} bookingId={booking.id} guestId={userId!} guestName={guestName ?? null} checkOut={booking.check_out} checkIn={booking.check_in} unitName={booking.units?.name} stayNights={stayNights} />
        )}

        {/* Inline messages */}
        <div>
          <button onClick={() => setShowMessages((v) => !v)} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <MessageCircle className="h-3.5 w-3.5" />
            {t("messages.title")} {messages.length > 0 && `(${messages.length})`}
          </button>
          {showMessages && (
            <div className="mt-2 space-y-2">
              {messages.length === 0 && <p className="text-xs text-muted-foreground">{t("messages.noMessages")}</p>}
              {messages.map((m) => (
                <div key={m.id} className={`text-sm p-2 rounded-md max-w-full ${m.sender_id === userId ? "bg-primary/10 text-foreground ml-6" : !m.sender_id ? "border border-primary/30 bg-card text-foreground mr-6" : "bg-muted text-foreground mr-6"}`}>
                  <p className="whitespace-pre-line break-words">{m.content}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {format(new Date(m.created_at), "MMM d, h:mm a")}
                    {m.sender_id === userId ? ` · ${t("common.you")}` : !m.sender_id ? ` · ${t("messages.campNotice", "Camp notice")}` : ` · ${t("common.staff")}`}
                  </p>
                </div>
              ))}
              {!["completed", "cancelled", "no_show"].includes(booking.state) && userId && (
                <div className="flex gap-2 mt-2">
                  <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t("messages.typeMessage")} className="min-h-[60px] text-sm"
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }} />
                  <Button size="icon" variant="outline" onClick={handleSend} disabled={!reply.trim() || sendMessage.isPending} className="shrink-0 self-end">
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function GuestThreadView({ bookingId, booking, messages, userId, onBack }: {
  bookingId: string;
  booking: any;
  messages: any[];
  userId?: string | undefined;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const [reply, setReply] = useState("");
  const queryClient = useQueryClient();

  const sendMessage = useMutation({
    mutationFn: async (content: string) => {
      const sanitized = sanitizeMessageContent(content);
      if (!sanitized) throw new Error("Message is empty");
      const { error } = await supabase.from("messages").insert({ booking_id: bookingId, content: sanitized, sender_id: userId!, is_internal: false });
      if (error) throw error;

      // Notify staff about new guest message
      try {
        const { data: staffRoles } = await supabase
          .from("user_roles")
          .select("user_id")
          .in("role", ["admin", "manager", "front_desk", "front_desk_supervisor"]);
        if (staffRoles && staffRoles.length > 0) {
          await supabase.functions.invoke("create-notification", {
            body: {
              notifications: staffRoles
                .filter((s) => s.user_id !== userId)
                .map((s) => ({
                  user_id: s.user_id,
                  type: "message",
                  reference_id: bookingId,
                  message: `New guest message: "${sanitized.slice(0, 60)}${sanitized.length > 60 ? "…" : ""}"`,
                })),
            },
          });
        }
      } catch {
        // Non-critical
      }
    },
    onSuccess: () => { setReply(""); queryClient.invalidateQueries({ queryKey: ["guest-messages"] }); toast.success(t("messages.messageSent")); },
    onError: () => toast.error(t("messages.messageFailed")),
  });

  const handleSend = () => { const trimmed = reply.trim(); if (!trimmed || !userId) return; sendMessage.mutate(trimmed); };

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ChevronLeft className="h-4 w-4 mr-1" />
        {t("guestPortal.backToInbox")}
      </Button>

      {booking && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{booking.units?.name ?? "—"}</span>
          <Badge className={STATE_VARIANTS[booking.state as BookingState]}>{t(`states.${booking.state}`)}</Badge>
          <span>·</span>
          <CalendarDays className="h-3.5 w-3.5" />
          <span>{format(new Date(booking.check_in), "MMM d")} – {format(new Date(booking.check_out), "MMM d")}</span>
        </div>
      )}

      <ScrollArea className="max-h-[calc(100vh-22rem)]">
        <div className="space-y-2">
          {messages.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">{t("messages.noMessages")}</p>}
          {messages.map((m) => (
            <div key={m.id} className={`text-sm p-3 rounded-lg max-w-full ${m.sender_id === userId ? "bg-primary/10 text-foreground ml-8" : !m.sender_id ? "border border-primary/30 bg-card text-foreground mr-8" : "bg-muted text-foreground mr-8"}`}>
              <p className="whitespace-pre-line break-words">{m.content}</p>
              <p className="text-[10px] text-muted-foreground mt-1">
                {format(new Date(m.created_at), "MMM d, h:mm a")}
                {m.sender_id === userId ? ` · ${t("common.you")}` : !m.sender_id ? ` · ${t("messages.campNotice", "Camp notice")}` : ` · ${t("common.staff")}`}
              </p>
            </div>
          ))}
        </div>
      </ScrollArea>

      {userId && !["completed", "cancelled", "no_show"].includes(booking?.state ?? "") && (
        <div className="flex gap-2">
          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t("messages.typeMessage")} className="min-h-[60px] text-sm"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }} />
          <Button size="icon" onClick={handleSend} disabled={!reply.trim() || sendMessage.isPending} className="shrink-0 self-end">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

/* ── Camp Info Accordion ── */
interface CampInfoSection {
  key: string;
  icon: React.ReactNode;
  labelKey: string;
}

const CAMP_SECTIONS: CampInfoSection[] = [
  { key: "training_schedule", icon: <Clock className="h-4 w-4 text-primary" />, labelKey: "campInfo.trainingSchedule" },
  { key: "what_to_bring", icon: <ListChecks className="h-4 w-4 text-primary" />, labelKey: "campInfo.whatToBring" },
  { key: "gym_rules", icon: <Shield className="h-4 w-4 text-primary" />, labelKey: "campInfo.gymRules" },
  { key: "airport_directions", icon: <MapPin className="h-4 w-4 text-primary" />, labelKey: "campInfo.airportDirections" },
];

function CampInfoAccordion({ policies }: { policies: Array<{ key: string; value: any }> }) {
  const { t } = useTranslation();
  const raw = policies.find((p) => p.key === "camp_info")?.value;

  if (!raw) {
    return <p className="text-muted-foreground">{t("guestPortal.noCampInfo")}</p>;
  }

  // Detect structured vs legacy plain text
  const parsed = typeof raw === "object" && raw !== null ? raw : null;

  if (!parsed) {
    // Legacy flat text fallback
    return (
      <div className="prose prose-sm max-w-none text-foreground whitespace-pre-wrap">
        {String(raw).replace(/^"|"$/g, "")}
      </div>
    );
  }

  return (
    <Accordion type="multiple" defaultValue={["training_schedule"]} className="w-full">
      {CAMP_SECTIONS.map((section) => {
        const content = parsed[section.key];
        if (!content) return null;
        return (
          <AccordionItem key={section.key} value={section.key}>
            <AccordionTrigger className="text-sm font-medium">
              <span className="flex items-center gap-2">
                {section.icon}
                {t(section.labelKey)}
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap pl-6">
                {String(content)}
              </p>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}

export default GuestPortal;
