"use client";
import React from "react";
import { usePathname } from "next/navigation";
import { TopNavBar } from "./TopNavBar";
import { BottomNavBar } from "./BottomNavBar";
import { PwaLifecycleBanner } from "@/components/pwa/PwaLifecycleBanner";

export type Profile = {
  id: string;
  role: string;
  wallet_balance: number;
  full_name: string;
  avatar_url: string | null;
} | null;

export function AppLayout({
  children,
  userId,
  initialBalance,
  footer,
}: {
  children: React.ReactNode;
  userId: string | null;
  initialBalance: number;
  footer: React.ReactNode;
}) {
  // Pages use native document scrolling. Chat and calls scroll inside the fixed shell.
  const pathname = usePathname();
  const hideAppNav =
    pathname === "/consultant" ||
    pathname?.startsWith("/consultant/") ||
    pathname === "/admin" ||
    pathname?.startsWith("/admin/") ||
    pathname === "/profile/edit";
  const immersive =
    pathname?.startsWith("/chat") || pathname?.startsWith("/call");

  if (immersive) {
    return (
      <div className="flex flex-col h-screen-app overflow-hidden bg-[var(--color-background)] w-full relative">
        <TopNavBar userId={userId} initialBalance={initialBalance} />
        <main
          id="main-content"
          data-lenis-prevent
          className="flex-1 w-full overflow-y-auto custom-scrollbar"
        >
          {children}
        </main>
      </div>
    );
  }

  const isAdminRoute = pathname === "/admin" || pathname?.startsWith("/admin/");
  const isConsultantStudio = pathname === "/admin/consultant" || pathname?.startsWith("/admin/consultant/");
  const isAdminConsole = isAdminRoute && !isConsultantStudio && pathname !== "/admin/login" && pathname !== "/admin/register";

  if (isAdminConsole) {
    return (
      <main id="main-content" className="min-h-screen-app bg-[var(--color-background)] w-full">
        <PwaLifecycleBanner />
        {children}
      </main>
    );
  }

  const isAuthPage =
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/register" ||
    pathname === "/reset-password" ||
    pathname === "/forgot-password" ||
    pathname === "/admin/login" ||
    pathname === "/admin/register";

  if (isAuthPage) {
    return (
      <main id="main-content" className="min-h-screen-app bg-[var(--color-background)] w-full">
        <PwaLifecycleBanner />
        {children}
      </main>
    );
  }

  return (
    <div className="min-h-screen-app bg-[var(--color-background)] w-full relative flex flex-col justify-between">
      <PwaLifecycleBanner />
      {!isConsultantStudio && <TopNavBar userId={userId} initialBalance={initialBalance} />}
      <main id="main-content" className={isConsultantStudio ? "w-full flex-1" : "w-full pb-32 flex-1"}>
        {children}
      </main>
      {!isConsultantStudio && footer}
      {!hideAppNav && <BottomNavBar userId={userId} />}
    </div>
  );
}
