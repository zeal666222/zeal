"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// GlobalLoader — the cinematic route-transition splash
// ═══════════════════════════════════════════════════════════════════════════════
// Shows during pending client navigation without covering the server-rendered page.
// packages/ui/src/tokens.css defines the CSS and SVG animation timing.
// ═══════════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ZealLockup } from "@zeal/ui/brand";
import { playLoaderTone } from "@/lib/sound";

const EXIT_MS = 120;
const SHOW_AFTER_MS = 150;
const NAVIGATION_TIMEOUT_MS = 30_000;

const TAGLINES = [
  "Aligning your chart…",
  "Reading the transits…",
  "Summoning the reading…",
  "Consulting the grahas…",
];

type Phase = "idle" | "showing" | "exiting";

export function GlobalLoader() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const [taglineIdx, setTaglineIdx] = useState(0);

  const lastPathRef = useRef<string>(pathname);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deadlineRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<Phase>("idle");

  function clearTimers() {
    if (showTimerRef.current !== null) clearTimeout(showTimerRef.current);
    if (deadlineRef.current !== null) clearTimeout(deadlineRef.current);
    showTimerRef.current = null;
    deadlineRef.current = null;
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (unmountTimerRef.current) {
      clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
  }

  function changePhase(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  const beginShow = () => {
    clearTimers();
    if (phaseRef.current !== "showing") {
      changePhase("idle");
      showTimerRef.current = setTimeout(() => {
        showTimerRef.current = null;
        changePhase("showing");
        playLoaderTone();
      }, SHOW_AFTER_MS);
    }
    deadlineRef.current = setTimeout(beginExit, NAVIGATION_TIMEOUT_MS);
  };

  const beginExit = () => {
    if (showTimerRef.current !== null) clearTimeout(showTimerRef.current);
    if (deadlineRef.current !== null) clearTimeout(deadlineRef.current);
    showTimerRef.current = null;
    deadlineRef.current = null;
    if (phaseRef.current !== "showing" || exitTimerRef.current !== null) return;
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      changePhase("exiting");
      unmountTimerRef.current = setTimeout(() => {
        unmountTimerRef.current = null;
        changePhase("idle");
      }, EXIT_MS);
    }, 0);
  };

  useEffect(() => {
    if (phase === "idle") return;
    const timer = setInterval(
      () => setTaglineIdx((index) => (index + 1) % TAGLINES.length),
      1500,
    );
    return () => clearInterval(timer);
  }, [phase]);

  // Intercept same-origin navigation. We listen on the capture phase so the
  // loader paints before Next's router commits the new route.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const a = target?.closest?.("a") as HTMLAnchorElement | null;
      if (!a) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href) return;
      if (href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      try {
        const u = new URL(href, window.location.origin);
        if (u.origin !== window.location.origin) return;
        if (u.pathname === window.location.pathname) return;
      } catch {
        return;
      }
      beginShow();
    };
    const onPopState = () => {
      if (window.location.pathname !== lastPathRef.current) beginShow();
    };
    const onCustomStart = () => beginShow();
    const onCustomStop = () => beginExit();

    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("zeal:navigate-start", onCustomStart as EventListener);
    window.addEventListener("zeal:navigate-end", onCustomStop as EventListener);
    return () => {
      clearTimers();
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("zeal:navigate-start", onCustomStart as EventListener);
      window.removeEventListener("zeal:navigate-end", onCustomStop as EventListener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Route committed → fade out.
  useEffect(() => {
    if (pathname === lastPathRef.current) return;
    lastPathRef.current = pathname;
    beginExit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (phase === "idle") return null;

  const exiting = phase === "exiting";

  return (
    <div
      className={`gl-root${exiting ? " gl-root--exiting" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy={!exiting}
    >
      <div className="gl-veil" aria-hidden>
        <div className="gl-aurora" />
        <div className="gl-blob gl-blob--a" />
        <div className="gl-blob gl-blob--b" />
        <div className="gl-blob gl-blob--c" />
        <div className="gl-stars" />
        <div className="gl-grid" />
      </div>

      <div className="gl-stage" aria-hidden>
        <div className="gl-halo" />
        <div className="gl-lockup">
          <ZealLockup size={104} detail="full" draw glow showWordmark showRule />
        </div>
        <div className="gl-tagline" key={taglineIdx}>
          {TAGLINES[taglineIdx]}
        </div>
      </div>

      <div className="gl-rail" aria-hidden>
        <div className="gl-rail__track" />
        <div className="gl-rail__sweep" />
        <div className="gl-rail__orbit">
          <span className="gl-rail__planet gl-rail__planet--sun" />
          <span className="gl-rail__planet gl-rail__planet--moon" />
          <span className="gl-rail__planet gl-rail__planet--venus" />
        </div>
      </div>

      <span className="sr-only">Loading</span>
    </div>
  );
}
