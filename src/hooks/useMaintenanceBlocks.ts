import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { logOverrideEvent } from "@/lib/overrideAudit";

export interface MaintenanceBlock {
  id: string;
  unit_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  created_by: string | null;
  created_at: string;
}

export function useMaintenanceBlocks(filters?: {
  dateFrom?: string | null | undefined;
  dateTo?: string | null | undefined;
  unitId?: string | null | undefined;
}) {
  return useQuery({
    queryKey: ["maintenance_blocks", filters],
    queryFn: async () => {
      let query = supabase
        .from("maintenance_blocks")
        .select("*")
        .order("start_date", { ascending: true });

      if (filters?.unitId) query = query.eq("unit_id", filters.unitId);
      if (filters?.dateFrom) query = query.gte("end_date", filters.dateFrom);
      if (filters?.dateTo) query = query.lte("start_date", filters.dateTo);

      const { data, error } = await query;
      if (error) throw error;
      return data as MaintenanceBlock[];
    },
  });
}

export function useCreateMaintenanceBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (block: {
      unit_id: string;
      start_date: string;
      end_date: string;
      reason?: string | undefined;
    }) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("maintenance_blocks")
        .insert({
          unit_id: block.unit_id,
          start_date: block.start_date,
          end_date: block.end_date,
          reason: block.reason ?? null,
          created_by: user?.id ?? null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["maintenance_blocks"] });
    },
  });
}

export function useDeleteMaintenanceBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data: prior } = await supabase
        .from("maintenance_blocks")
        .select("unit_id, start_date, end_date, reason")
        .eq("id", id)
        .maybeSingle();

      const { error } = await supabase
        .from("maintenance_blocks")
        .delete()
        .eq("id", id);
      if (error) throw error;

      // Attribution — freeing up a room by hand is an availability override.
      await logOverrideEvent({
        actionType: "maintenance_block_removed",
        targetType: "maintenance_block",
        targetId: id,
        roomId: (prior as any)?.unit_id ?? null,
        beforeState: {
          blocked: true,
          start_date: (prior as any)?.start_date ?? null,
          end_date: (prior as any)?.end_date ?? null,
        },
        afterState: { blocked: false },
        reason: (prior as any)?.reason ?? null,
      });
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["maintenance_blocks"] });
    },
  });
}
