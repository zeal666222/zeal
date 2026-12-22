"use client";

import { cn } from "@zeal/ui";

export type ChartTradition = "western" | "vedic";

/**
 * Western / Vedic switch for a dual-tradition room's chart panel. Each tradition is a separate verified snapshot,
 * fetched only when chosen; the parent owns the fetch. Renders nothing unless the Worker offered both traditions.
 */
export function ChartTraditionToggle({ traditions, active, pending, onChange }: {
  /** active: the tradition on screen. pending: one requested and still loading. */
  traditions?: ChartTradition[]; active: ChartTradition; pending?: ChartTradition; onChange: (tradition: ChartTradition) => void;
}) {
  if (traditions?.length !== 2) return null;
  return (
    <div className="flex gap-1.5" role="group" aria-label="Chart tradition" aria-busy={pending ? true : undefined}>
      {traditions.map(tradition => (
        <button key={tradition} type="button" aria-pressed={tradition === active}
          onClick={() => { if (tradition !== (pending ?? active)) onChange(tradition); }}
          className={cn("flex-1 px-2 py-1.5 rounded-lg text-[10px] font-bold transition-all",
            tradition === active
              ? "bg-gradient-to-r from-teal-500 to-teal-600 text-white"
              : "bg-white/5 text-amber-100/60 border border-amber-500/15 hover:bg-white/10",
            tradition === pending && "animate-pulse")}>
          {tradition === "vedic" ? "Vedic (sidereal)" : "Western (tropical)"}
        </button>
      ))}
    </div>
  );
}
