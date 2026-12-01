"use client";

import { useEffect, useRef } from "react";

/** Observe the decorative animation groups within a single region. */
export function useAmbientAnimations<T extends HTMLElement>(groupKey?: string | null) {
  const region = useRef<T>(null);

  useEffect(() => {
    const groups = Array.from(region.current?.querySelectorAll<HTMLElement>("[data-ambient]") ?? []);
    if (groups.length === 0) return;

    const visible = new Set<HTMLElement>();
    const update = (group: HTMLElement) => {
      const running = document.visibilityState === "visible" && visible.has(group);
      const state = running ? "running" : "paused";
      if (group.dataset.ambient !== state) group.dataset.ambient = state;
    };

    const observer = typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          for (const { target, isIntersecting } of entries) {
            const group = target as HTMLElement;
            if (isIntersecting) visible.add(group);
            else visible.delete(group);
            update(group);
          }
        });

    for (const group of groups) {
      if (observer) observer.observe(group);
      else visible.add(group);
      update(group);
    }

    const onVisibilityChange = () => groups.forEach(update);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [groupKey]);

  return region;
}
