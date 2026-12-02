"use client";

import { useQuery } from "@tanstack/react-query";

export interface AvailableConsultant {
  id: string;
  name: string;
  avatar: string | null;
  category: string;
  perMinuteRate: number | null;
  rating: number;
  isOnline: boolean;
  specialties: string[];
}

interface DirectoryRow {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  avatar?: string | null;
  category?: string | null;
  perMinuteRate?: number | null;
  rating?: number | null;
  is_online?: boolean;
  isOnline?: boolean;
  specialties?: string[] | null;
}

export function useAvailableConsultants(category: string, enabled: boolean, limit = 4) {
  const { data, isLoading } = useQuery({
    queryKey: ["available-consultants", category, limit],
    enabled,
    queryFn: async ({ signal }): Promise<AvailableConsultant[]> => {
      const params = new URLSearchParams({ category, online: "true", limit: String(limit) });
      const response = await fetch(`/api/explore/consultants?${params}`, { signal });
      if (!response.ok) throw new Error("Consultant directory is temporarily unavailable.");
      const { consultants } = await response.json() as { consultants?: DirectoryRow[] };
      return (consultants ?? []).map((row) => ({
        id: row.id,
        name: row.name ?? "Consultant",
        avatar: row.avatar_url ?? row.avatar ?? null,
        category: row.category ?? category,
        perMinuteRate: row.perMinuteRate ?? null,
        rating: row.rating ?? 0,
        isOnline: row.is_online ?? row.isOnline ?? false,
        specialties: row.specialties ?? [],
      }));
    },
  });

  return { consultants: data ?? [], loadingConsultants: isLoading };
}
