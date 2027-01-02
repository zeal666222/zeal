"use client";
// ZEAL_FIX_APPSHELL_NAV

// ═══════════════════════════════════════════════════════════════════════════════
// ZEAL — Consultant AppShell
// Enterprise-grade, mobile-first navigation for consultants.
//
// Features:
//   • Mobile: Bottom nav (5 primary tabs) + drawer overflow
//   • Desktop: Persistent sidebar (72px wide)
//   • Realtime: Live presence indicator + unread badge
//   • Subdomain chip with one-tap copy
//   • Ambient glass-morphism backdrop
// ═══════════════════════════════════════════════════════════════════════════════

import { signOutAndRedirect } from "@/lib/auth/browser-signout";
import { useState } from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {motion, AnimatePresence} from "framer-motion";
import { Calendar, Check, Clock, Copy, DollarSign, LayoutDashboard, LogOut, type LucideIcon, Menu, MessageCircle, Settings, Users, Wifi, X, Zap, Eye, Sparkles } from "lucide-react";
import {useConnection} from "@zeal/realtime";

interface NavItem {
  icon: LucideIcon;
  label: string;
  href: string;
  mobile: boolean;
}

const NAV: NavItem[] = [
  { icon: LayoutDashboard, label: "Pulse",    href: "/admin/consultant/dashboard",    mobile: true },
  { icon: MessageCircle,   label: "Chat",     href: "/admin/consultant/chat",         mobile: true },
  { icon: Calendar,        label: "Bookings", href: "/admin/consultant/bookings",     mobile: true },
  { icon: Users,           label: "Clients",  href: "/admin/consultant/clients",      mobile: true },
  { icon: DollarSign,      label: "Earnings", href: "/admin/consultant/earnings",     mobile: true },
  { icon: Sparkles, label: "Services",   href: "/admin/consultant/services",   mobile: false },
  { icon: Eye,      label: "Visibility", href: "/admin/consultant/visibility", mobile: false },
  { icon: Clock,           label: "Schedule", href: "/admin/consultant/availability", mobile: false },
  { icon: Settings,        label: "Settings", href: "/admin/consultant/settings",     mobile: false },
  { icon: DollarSign,      label: "Pricing",  href: "/admin/consultant/pricing",  mobile: false },
];

interface AppShellProps {
  user: { name: string | null; email: string; avatar: string | null };
  role: string;
  subdomain: string | null;
  completeness: number;
  isLive: boolean;
  pendingBookings: number;
  online: boolean;
  children: React.ReactNode;
}

export function AppShell({
  user, role, subdomain, completeness, isLive,
  pendingBookings, online, children,
}: AppShellProps) {
  const pathname = usePathname();
  const connection = useConnection();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  if (drawerPath && drawerPath !== pathname) setDrawerPath(null);
  const drawerOpen = drawerPath === pathname;
  const setDrawerOpen = (open: boolean) => setDrawerPath(open ? pathname : null);
  const [copied, setCopied] = useState(false);

  const displayName = user.name || user.email.split("@")[0] || "Consultant";
  const initial = displayName.charAt(0).toUpperCase();
  const isActive = (h: string) => pathname === h || pathname.startsWith(h + "/");

  const copySubdomain = async () => {
    if (!subdomain) return;
    try {
      await navigator.clipboard.writeText(`https://${subdomain}.zealer.co.in`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const handleLogout = () => signOutAndRedirect("/admin/login");

  const sidebarContent = (onNav?: () => void) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Profile */}
      <div className="flex items-center gap-2.5 p-3 pr-14 lg:pr-3 border-b border-border shrink-0">
        <div className="relative shrink-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white text-sm font-bold overflow-hidden">
            {user.avatar
              ? <img src={user.avatar} alt="" className="w-full h-full object-cover" />
              : initial}
          </div>
          <span className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-background ${
            online ? "bg-emerald-500" : "bg-slate-600"
          }`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground truncate">{displayName}</p>
          <p className="text-xs text-muted-foreground truncate">
            {isLive ? "Accepting sessions" : `${completeness}% complete`}
          </p>
        </div>
      </div>

      {/* Subdomain chip */}
      {subdomain && (
        <button
          onClick={copySubdomain}
          className="mx-3 mt-3 shrink-0 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-purple-500/10 hover:bg-purple-500/20 transition-colors text-left"
        >
          <div className="min-w-0">
            <p className="text-[9px] uppercase tracking-widest text-purple-600 dark:text-purple-400 font-bold">Your Site</p>
            <p className="text-xs font-mono text-foreground truncate">{subdomain}.zealer.co.in</p>
          </div>
          {copied
            ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            : <Copy className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />}
        </button>
      )}

      {/* Navigation */}
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-2 px-2 space-y-0.5 custom-scrollbar">
        {NAV.map((item) => {
          const Icon = item.icon;
          const on = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNav}
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl transition-all relative ${
                on
                  ? "bg-gradient-to-r from-purple-500/20 to-indigo-500/10 text-purple-700 dark:text-purple-300"
                  : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
              }`}
            >
              {on && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-purple-500 rounded-r-full" />
              )}
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-sm font-medium flex-1">{item.label}</span>
              {item.href === "/admin/consultant/bookings" && pendingBookings > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 bg-rose-500 rounded-full text-white text-[10px] font-bold flex items-center justify-center">
                  {pendingBookings > 9 ? "9+" : pendingBookings}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="shrink-0 p-2 border-t border-border space-y-1">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-raised">
          <Zap className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          <span className="text-xs text-muted-foreground">
            Role: <span className="text-foreground font-bold">{role.replace(/_/g, " ")}</span>
          </span>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-3 py-2.5 w-full rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
        >
          <LogOut className="w-5 h-5" />
          <span className="text-sm font-medium">Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="consultant-studio-shell min-h-[100dvh] bg-background text-foreground overflow-x-hidden">
      {/* Ambient backdrop */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] bg-indigo-600/10 blur-3xl rounded-full" />
        <div className="absolute -bottom-40 right-1/4 w-[500px] h-[500px] bg-purple-600/8 blur-3xl rounded-full" />
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col fixed top-0 left-0 w-[240px] h-[100dvh] bg-background/80 backdrop-blur-md border-r border-border z-30 overflow-hidden">
        {sidebarContent()}
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-40 min-h-[3.5rem] bg-background/95 backdrop-blur-md border-b border-border flex items-center justify-between px-3 sm:px-4 pt-[max(0px,env(safe-area-inset-top))]">
        <button
          onClick={() => setDrawerOpen(true)}
          className="p-2.5 -ml-1.5 rounded-xl hover:bg-surface-raised min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Menu"
        >
          <Menu className="w-5 h-5 text-foreground" />
        </button>
        <div className="flex items-center gap-2">
          <span className="text-sm font-black text-foreground tracking-wider">Zeal Studio</span>
          {connection === "connected" && (
            <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-pulse" />
          )}
        </div>
        <div className="w-[44px]" />
      </header>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="lg:hidden fixed top-0 left-0 z-50 w-[280px] sm:w-72 h-[100dvh] bg-background border-r border-border overflow-hidden"
            >
              <button
                onClick={() => setDrawerOpen(false)}
                className="absolute top-4 right-3 p-2.5 rounded-xl hover:bg-surface-overlay min-w-[44px] min-h-[44px] flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-5 h-5 text-foreground" />
              </button>
              {sidebarContent(() => setDrawerOpen(false))}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Mobile bottom nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-background/95 backdrop-blur-md border-t border-border flex items-center justify-around pb-[max(0.25rem,env(safe-area-inset-bottom))]">
        {NAV.filter((i) => i.mobile).map((item) => {
          const Icon = item.icon;
          const on = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="relative flex flex-col items-center gap-0.5 flex-1 min-w-0 py-2 min-h-[52px] justify-center"
            >
              <span className={`absolute top-0 w-8 h-0.5 rounded-full transition-all ${
                on ? "bg-purple-500" : "opacity-0"
              }`} />
              <Icon className={`w-5 h-5 ${on ? "text-purple-600 dark:text-purple-400" : "text-slate-500"}`} />
              <span className={`text-[9px] font-bold uppercase tracking-wider ${
                on ? "text-purple-600 dark:text-purple-400" : "text-slate-600"
              }`}>{item.label}</span>
              {item.href === "/admin/consultant/bookings" && pendingBookings > 0 && (
                <span className="absolute top-1 right-2 min-w-[16px] h-4 px-1 bg-rose-500 rounded-full text-white text-[9px] font-bold flex items-center justify-center">
                  {pendingBookings > 9 ? "9+" : pendingBookings}
                </span>
              )}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open all dashboard sections"
          className="relative flex flex-col items-center gap-0.5 flex-1 min-w-0 py-2 min-h-[52px] justify-center"
        >
          <Menu className="w-5 h-5 text-slate-500" />
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-600">More</span>
        </button>
      </nav>

      {/* Main content */}
      <main className="lg:ml-[240px] relative z-10 min-w-0">
        <div className="pt-14 lg:pt-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-24 min-h-[100dvh]">
          <div className="max-w-6xl mx-auto px-4 sm:px-5 lg:px-8 py-5 sm:py-6 lg:py-8">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
