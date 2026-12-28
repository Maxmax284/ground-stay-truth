import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notifyViaMessaging } from "@/lib/notifyMessaging";

export function useSecurityDeposit(bookingId: string | null) {
  return useQuery({
    queryKey: ["security_deposit", bookingId],
    queryFn: async () => {
      if (!bookingId) return null;
      const { data, error } = await supabase
        .from("security_deposits")
        .select("*")
        .eq("booking_id", bookingId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!bookingId,
  });
}

export function useCreateSecurityDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ booking_id, amount_held }: { booking_id: string; amount_held: number }) => {
      const { data, error } = await supabase
        .from("security_deposits")
        .insert({ booking_id, amount_held })
        .select()
        .single();
      if (error) throw error;

      // Outbound bridge: admin notified deposit held
      notifyViaMessaging({
        event_type: "security_deposit_held",
        subject_id: booking_id,
        metadata: { amount: amount_held },
      });

      return data;
    },
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["security_deposit", vars.booking_id] }),
  });
}

export function useUpdateSecurityDeposit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, booking_id, ...updates }: { id: string; booking_id: string; status?: string | undefined; amount_deducted?: number; deduction_reason?: string | undefined; notes?: string | undefined; inspected_by?: string | undefined; released_by?: string | undefined }) => {
      const payload: {
        status?: string;
        amount_deducted?: number | null;
        deduction_reason?: string | null;
        notes?: string | null;
        inspected_by?: string | null;
        released_by?: string | null;
        inspected_at?: string | null;
        released_at?: string | null;
      } = {};
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.amount_deducted !== undefined) payload.amount_deducted = updates.amount_deducted;
      if (updates.deduction_reason !== undefined) payload.deduction_reason = updates.deduction_reason;
      if (updates.notes !== undefined) payload.notes = updates.notes;
      if (updates.inspected_by !== undefined) payload.inspected_by = updates.inspected_by;
      if (updates.released_by !== undefined) payload.released_by = updates.released_by;
      if (updates.status === "inspected") payload.inspected_at = new Date().toISOString();
      if (updates.status === "released" || updates.status === "deducted") payload.released_at = new Date().toISOString();
      const { data, error } = await supabase
        .from("security_deposits")
        .update(payload)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;

      // ── Outbound bridge: only on meaningful state changes (released / deducted) ──
      if (updates.status === "deducted" || updates.status === "released") {
        const { data: booking } = await supabase
          .from("bookings")
          .select("guest_id")
          .eq("id", booking_id)
          .maybeSingle();

        const adminEvent = updates.status === "released"
          ? "security_deposit_released"
          : "security_deposit_deducted";

        notifyViaMessaging({
          event_type: adminEvent,
          subject_id: booking_id,
          metadata: {
            amount: data.amount_held,
            amount_deducted: data.amount_deducted,
            reason: updates.deduction_reason,
          },
        });

        if (booking?.guest_id) {
          notifyViaMessaging({
            event_type: "deposit_status_update",
            subject_id: booking_id,
            guest_user_id: booking.guest_id,
            metadata: {
              status: updates.status,
              amount_deducted: data.amount_deducted,
              reason: updates.deduction_reason,
            },
          });
        }
      }

      return data;
    },
    onSuccess: (_, vars) => qc.invalidateQueries({ queryKey: ["security_deposit", vars.booking_id] }),
  });
}
