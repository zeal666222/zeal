"use client";

import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuthGuard } from "@/hooks/useAuthGuard";

interface CheerState {
  cheered: boolean;
  cheerCount: number;
}

export function usePostCheer(
  postId: string,
  current: CheerState,
  confirmed: (state: CheerState) => void,
  refresh: () => Promise<unknown>,
) {
  const { guard } = useAuthGuard();
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: async (cheered: boolean): Promise<CheerState> => {
      const response = await fetch(`/api/posts/${postId}/cheer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cheered }),
      });
      if (!response.ok) throw new Error("Could not update cheer");
      const result = await response.json();
      return { cheered: result.cheered, cheerCount: result.cheers };
    },
    onSuccess: confirmed,
    onSettled: async () => {
      try {
        await refresh();
      } finally {
        inFlight.current = false;
      }
    },
  });

  const toggle = () => guard(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    mutation.mutate(!current.cheered);
  });

  const desired = mutation.isPending ? mutation.variables : undefined;
  return {
    toggle,
    pending: mutation.isPending,
    failed: mutation.isError,
    cheered: desired ?? current.cheered,
    cheerCount: Math.max(0, current.cheerCount +
      (desired === undefined ? 0 : Number(desired) - Number(current.cheered))),
  };
}
