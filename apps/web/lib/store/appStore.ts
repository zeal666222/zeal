import {create} from 'zustand';
import {persist, devtools, createJSONStorage} from 'zustand/middleware';
import {immer} from 'zustand/middleware/immer';
import {shallow} from 'zustand/shallow';
import {playNotificationChime} from '@/lib/sound';
export interface User {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatar: string | null;
  bio: string | null;
  sparks: number;
  role: 'USER' | 'HEALER' | 'ADMIN' | 'SUPER_ADMIN';
  isVerified: boolean;
  consultantId?: string;
}

export interface Wallet {
  id: string;
  userId: string;
  balance: number;
  escrow: number;
  pendingIn: number;
  pendingOut: number;
  blocked: number;
}

export interface Notification {
  id: string;
  type:
    | "chat"
    | "call"
    | "booking"
    | "system"
    | "referral"
    | "quest"
    | "new_post"
    | "payment"
    | "verification"
    | "reminder";
  message: string;
  redirectUrl: string | null;
  read: boolean;
  actorId: string;
  actorName?: string;
  actorAvatar?: string;
  createdAt: string;
}

interface AppState {
  user: User | null;
  wallet: Wallet | null;
  notifications: Notification[];
  isSocketConnected: boolean;
  isOnline: boolean;
  activeCallSession: string | null;
  lastActivity: string | null;

  get unreadCount(): number;
  get totalBalance(): number;
  get isAuthenticated(): boolean;
  get isConsultant(): boolean;
  get isAdmin(): boolean;

  setUser: (user: User | null) => void;
  updateUser: (updates: Partial<User>) => void;
  setWallet: (wallet: Wallet | null) => void;
  updateWallet: (updates: Partial<Wallet>) => void;
  addNotification: (notif: Omit<Notification, 'createdAt'>) => void;
  markAllRead: () => void;
  markNotificationRead: (id: string) => void;
  setSocketConnected: (connected: boolean) => void;
  setOnline: (online: boolean) => void;
  setActiveCall: (sessionId: string | null) => void;
  updateLastActivity: () => void;
  logout: () => void;
  reset: () => void;
}

const initialState = {
  user: null,
  wallet: null,
  notifications: [],
  isSocketConnected: false,
  isOnline: false,
  activeCallSession: null,
  lastActivity: null,
};

export const useAppStore = create<AppState>()(
  persist(
    devtools(
      immer((set, get) => ({
        ...initialState,

        get unreadCount() {
          return get().notifications.filter((n) => !n.read).length;
        },
        get totalBalance() {
          const wallet = get().wallet;
          return wallet ? wallet.balance + wallet.escrow + wallet.pendingIn : 0;
        },
        get isAuthenticated() {
          return !!get().user;
        },
        get isConsultant() {
          return get().user?.role === 'HEALER';
        },
        get isAdmin() {
          const role = get().user?.role;
          return role === 'ADMIN' || role === 'SUPER_ADMIN';
        },

        setUser: (user) => {
          if (!shallow(get().user, user)) set({ user });
        },
        updateUser: (updates) => {
          const { user } = get();
          if (user) get().setUser({ ...user, ...updates });
        },
        setWallet: (wallet) => {
          if (!shallow(get().wallet, wallet)) set({ wallet });
        },
        updateWallet: (updates) => {
          const { wallet } = get();
          if (wallet) get().setWallet({ ...wallet, ...updates });
        },

        addNotification: (notif) => {
          let added = false;
          set((state) => {
            // Realtime can re-deliver the same row after a reconnect; dedupe by
            // id so a repeat broadcast can't double-ring or double-count unread.
            if (notif.id && state.notifications.some((n) => n.id === notif.id)) return;
            added = true;
            const createdAt = new Date().toISOString();
            state.notifications.unshift({ ...notif, createdAt } as Notification);
            if (state.notifications.length > 100) state.notifications = state.notifications.slice(0, 100);
          });
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            new Notification('Zeal', { body: notif.message, icon: '/favicon.ico' });
          }
          // Ring only for genuinely new notifications — re-delivered rows stay silent.
          if (added) playNotificationChime();
        },

        markAllRead: () => set((state) => { state.notifications.forEach((n) => n.read = true); }),
        markNotificationRead: (id) => set((state) => {
          const notif = state.notifications.find((n) => n.id === id);
          if (notif) notif.read = true;
        }),

        setSocketConnected: (connected) => set((state) => { state.isSocketConnected = connected; }),
        setOnline: (online) => set((state) => { state.isOnline = online; }),
        setActiveCall: (sessionId) => set((state) => { state.activeCallSession = sessionId; }),
        updateLastActivity: () => set((state) => { state.lastActivity = new Date().toISOString(); }),

        logout: () => {
          localStorage.removeItem('zeal-storage');
          set(() => ({ ...initialState }));
          if (typeof window !== 'undefined') window.location.href = '/auth/login';
        },

        reset: () => set(() => ({ ...initialState })),
      })),
      { name: 'app-store', enabled: process.env.NODE_ENV === 'development' }
    ),
    {
      name: 'zeal-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state: AppState) => ({
        user: state.user,
        wallet: state.wallet,
        notifications: state.notifications.slice(0, 50),
        isOnline: state.isOnline,
      }),
      version: 2,
      skipHydration: true,
      migrate: (persistedState: unknown, version: number) => {
        if (version === 0 || version === 1) {
          return { ...(persistedState as Record<string, unknown>), activeCallSession: null, lastActivity: null };
        }
        return persistedState;
      },
    }
  )
);

export const selectUser = (state: AppState) => state.user;
export const selectWallet = (state: AppState) => state.wallet;
export const selectNotifications = (state: AppState) => state.notifications;
export const selectUnreadCount = (state: AppState) => state.unreadCount;
export const selectIsAuthenticated = (state: AppState) => state.isAuthenticated;
export const selectIsConsultant = (state: AppState) => state.isConsultant;
export const selectIsAdmin = (state: AppState) => state.isAdmin;

import {useShallow} from 'zustand/react/shallow';
export const useAppStoreShallow = <T>(selector: (state: AppState) => T) => {
  return useAppStore(useShallow(selector));
};

const SYNC_CHANNEL = "zeal-store-sync:v2";
type SyncMessage = {
  sender: string;
  sequence: number;
  userId: string;
  user?: User;
  wallet?: Wallet | null;
};

// Owned by the auth provider so remounts and Fast Refresh clean up the old listener.
export function startAppStoreSync(userId: string) {
  const sender = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36);
  const received = new Map<string, number>();
  let sequence = 0;
  let applyingRemote = false;
  let channel: BroadcastChannel | undefined;
  const receive = (message: SyncMessage | null) => {
    const current = useAppStore.getState();
    if (!message || current.user?.id !== userId || message.userId !== userId ||
        typeof message.sender !== "string" || message.sender === sender ||
        !Number.isSafeInteger(message.sequence) ||
        message.sequence <= (received.get(message.sender) ?? 0)) return;

    received.set(message.sender, message.sequence);
    const updates: Partial<Pick<AppState, "user" | "wallet">> = {};
    if (message.user?.id === current.user.id && !shallow(message.user, current.user)) {
      updates.user = message.user;
    }
    if ((message.wallet === null || message.wallet?.userId === current.user.id) &&
        !shallow(message.wallet, current.wallet)) {
      updates.wallet = message.wallet;
    }
    if (!Object.keys(updates).length) return;

    applyingRemote = true;
    try {
      useAppStore.setState(updates);
    } finally {
      applyingRemote = false;
    }
  };

  try {
    if (typeof BroadcastChannel !== "undefined") channel = new BroadcastChannel(SYNC_CHANNEL);
  } catch {
    // Some browsers expose BroadcastChannel but deny access.
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SYNC_CHANNEL || !event.newValue) return;
    try {
      receive(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed storage events.
    }
  };
  if (channel) channel.onmessage = (event: MessageEvent<SyncMessage>) => receive(event.data);
  else window.addEventListener("storage", onStorage);

  const unsubscribe = useAppStore.subscribe((state, previous) => {
    // Authentication transitions are handled by Supabase. Only sync data
    // between tabs already displaying the same account.
    if (applyingRemote || state.user?.id !== userId || previous.user?.id !== userId) return;
    const userChanged = !shallow(state.user, previous.user);
    const walletChanged = (state.wallet === null || state.wallet.userId === state.user.id) &&
      !shallow(state.wallet, previous.wallet);
    if (!userChanged && !walletChanged) return;

    const message: SyncMessage = {
      sender,
      sequence: ++sequence,
      userId: state.user.id,
      ...(userChanged ? { user: state.user } : {}),
      ...(walletChanged ? { wallet: state.wallet } : {}),
    };
    try {
      if (channel) channel.postMessage(message);
      else localStorage.setItem(SYNC_CHANNEL, JSON.stringify(message));
    } catch {
      // Cross-tab delivery is best effort.
    }
  });

  return () => {
    unsubscribe();
    channel?.close();
    window.removeEventListener("storage", onStorage);
  };
}
