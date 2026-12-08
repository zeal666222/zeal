"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// useAiConsultants — AI consultant list with realtime updates
// Subscribes to consultant:ai:updates via @zeal/realtime
// ═══════════════════════════════════════════════════════════════════════════════

import { useQuery } from "@tanstack/react-query";
import {useChannel, channels} from "@zeal/realtime";

export interface AiConsultant {
  id: string;
  name: string;
  username: string;
  avatar: string;
  category: string;
  isPaid: boolean;
  perMinuteRate: number;
  rating: number;
  totalConsultations: number;
  bio: string;
  specialties: string[];
  languages: string[];
  isActive: boolean;
  isFeatured: boolean;
  persona: string | null;
  gender: string | null;
  experience: number;
  sparks: number;
  model: string;
  voiceStyle: string | null;
  location: string | null;
}

export function useAiConsultants(category?: string) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["ai-consultants", category],
    queryFn: async ({ signal }): Promise<AiConsultant[]> => {
      const url = category
        ? `/api/ai/consultants?category=${encodeURIComponent(category)}`
        : "/api/ai/consultants";
      const response = await fetch(url, { cache: "no-store", signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      return Array.isArray(body) ? body : Array.isArray(body?.items) ? body.items : [];
    },
  });

  const { isLive } = useChannel({
    channel: channels.consultantAiUpdates(),
    event: "*",
    onMessage: () => { void refetch({ cancelRefetch: false }); },
  });

  return {
    consultants: data ?? [],
    isLoading,
    error: error?.message ?? null,
    refresh: async () => { await refetch(); },
    isRealtime: isLive,
  };
}
