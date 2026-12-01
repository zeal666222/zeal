"use client";

import {createContext, useContext, useMemo, type ReactNode} from "react";
import {useChannel, useConnection, channels, type BroadcastChange, type ConnectionState} from "@zeal/realtime";
import {useAuth} from "./SupabaseAuthProvider";
import {useAppStore} from "@/lib/store/appStore";

interface Ctx { connectionState: ConnectionState; isConnected: boolean; }
const RealtimeContext = createContext<Ctx>({ connectionState: "disconnected", isConnected: false });
export const useRealtimeContext = () => useContext(RealtimeContext);

interface WalletRow { userId?: string; balance?: number; }
interface NotificationRow {
  id?: string; type?: string; message?: string; redirectUrl?: string | null;
  actorId?: string; actorName?: string | null; actorAvatar?: string | null;
}
interface ProfileRow {
  avatar?: string | null;
  name?: string | null;
  username?: string;
  bio?: string | null;
  sparks?: number;
  isVerified?: boolean;
  role?: string;
}

function AccountRealtimeSubscriptions({ userId }: { userId: string }) {
  const setWallet = useAppStore((s) => s.setWallet);
  const updateUser = useAppStore((s) => s.updateUser);
  const addNotification = useAppStore((s) => s.addNotification);

  useChannel<BroadcastChange<WalletRow>>({
    channel: channels.userWallet(userId),
    event: "*",
    onMessage: (payload) => {
      if (useAppStore.getState().user?.id !== userId) return;
      const balance = payload?.record?.balance;
      if (typeof balance === "number") setWallet({ balance } as never);
    },
  });

  // Avatar / name / bio / sparks live-update across mounted icons when the
  // user edits their profile from any tab or from the admin panel.
  // Mirrors the trg_broadcast_user_avatar trigger fired on public."User" UPDATE.
  useChannel<BroadcastChange<ProfileRow>>({
    channel: channels.userProfile(userId),
    event: "*",
    onMessage: (payload) => {
      if (useAppStore.getState().user?.id !== userId) return;
      const rec = payload?.record;
      if (!rec) return;
      const updates: Parameters<typeof updateUser>[0] = {};
      if ("avatar" in rec) updates.avatar = rec.avatar ?? null;
      if ("name" in rec) updates.name = rec.name ?? null;
      if (typeof rec.username === "string") updates.username = rec.username;
      if ("bio" in rec) updates.bio = rec.bio ?? null;
      if (typeof rec.sparks === "number") updates.sparks = rec.sparks;
      if (typeof rec.isVerified === "boolean") updates.isVerified = rec.isVerified;
      if (Object.keys(updates).length > 0) updateUser(updates);
    },
  });

  useChannel<BroadcastChange<NotificationRow>>({
    channel: channels.userNotifications(userId),
    event: "*",
    onMessage: (payload) => {
      if (useAppStore.getState().user?.id !== userId) return;
      const row = payload?.record;
      if (!row?.message) return;
      addNotification({
        id: row.id ?? `notif-${Date.now()}`,
        type: (row.type as never) ?? "system",
        message: row.message,
        redirectUrl: row.redirectUrl ?? null,
        read: false,
        actorId: row.actorId ?? "system",
        actorName: row.actorName ?? undefined,
        actorAvatar: row.actorAvatar ?? undefined,
      });
    },
  });

  return null;
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const connectionState = useConnection();
  const { user } = useAuth();
  const connection = useMemo(() => ({ connectionState, isConnected: connectionState === "connected" }), [connectionState]);
  return (
    <RealtimeContext.Provider value={connection}>
      {user && <AccountRealtimeSubscriptions key={user.id} userId={user.id} />}
      {children}
    </RealtimeContext.Provider>
  );
}
