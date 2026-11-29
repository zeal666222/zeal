"use client";

import Image from "next/image";
import { BrandSpinner } from "@zeal/ui";
import { motion } from "framer-motion";
import {
  ArrowRight, ChevronRight, Clock, Droplets, Eye, Flame, MessageCircle,
  Mountain, RotateCcw, Sparkles, Star, Users, Wind, Zap,
} from "lucide-react";
import { ReadingMarkdown } from "@/components/astrology/ReadingMarkdown";
import {
  ELEMENT_COLORS, MAJOR_ARCANA_IMAGES, type DrawnCard, type TarotElement, type TarotReading,
} from "@/lib/tarot/deck";
import { TarotCardArt } from "./TarotCardArt";

interface CardDetail {
  position: string;
  cardName: string;
  orientation: string;
  coreMeaning: string;
  symbolism: string;
  elementalInfluence: string;
  practicalGuidance: string;
}

export interface ParsedReading {
  cardDetails: CardDetail[];
  synthesis: string;
  actionStep: string;
  overallEnergy: string;
}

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

const ELEMENT_ICONS: Record<TarotElement, typeof Flame> = {
  fire: Flame,
  water: Droplets,
  air: Wind,
  earth: Mountain,
};

export default function ReadingPhase({
  drawnCards,
  parsedReading,
  fallback,
  loading,
  error,
  question,
  consultants,
  loadingConsultants,
  onReset,
  onRetry,
}: {
  drawnCards: DrawnCard[];
  parsedReading: ParsedReading | null;
  fallback: TarotReading | null;
  loading: boolean;
  error: string | null;
  question: string;
  consultants: AvailableConsultant[];
  loadingConsultants: boolean;
  onReset: () => void;
  onRetry: () => void;
}) {
  const overallEnergy = parsedReading?.overallEnergy || fallback?.overallEnergy;
  const synthesis = parsedReading?.synthesis || fallback?.synthesis || "";
  const actionStep = parsedReading?.actionStep || fallback?.actionStep;
  const hasReading = drawnCards.length > 0;
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ type: "spring", stiffness: 180, damping: 22 }}
      className="space-y-8 py-4"
    >
      {/* Card summary strip */}
      <div className="flex flex-wrap justify-center gap-3">
        {drawnCards.map((d, i) => {
          const element = d.card.element ?? "air";
          const elColors = ELEMENT_COLORS[element];
          const imagePath = d.card.arcana === "major" ? MAJOR_ARCANA_IMAGES[d.card.id] : undefined;
          return (
            <motion.div
              key={`${d.card.id}-${i}`}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.08 }}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${elColors.bg} ${elColors.border}`}
            >
              {imagePath ? (
                <div className="w-8 h-11 rounded overflow-hidden shrink-0">
                  <TarotCardArt
                    src={imagePath}
                    alt={d.card.name}
                    sizes="32px"
                    reversed={d.isReversed}
                  />
                </div>
              ) : (
                <span className="text-lg" style={{ transform: d.isReversed ? "rotate(180deg)" : "none", display: "inline-block" }}>
                  {d.card.symbol}
                </span>
              )}
              <div>
                <p className="text-[10px] font-bold text-foreground">{d.card.name}</p>
                <p className={`text-[8px] font-black uppercase ${elColors.text}`}>
                  {d.position} {d.isReversed ? "· Rx" : ""}
                </p>
              </div>
            </motion.div>
          );
        })}
      </div>

      {question && (
        <div className="text-center">
          <p className="text-xs text-muted-foreground">Your question:</p>
          <p className="text-sm text-foreground italic">&ldquo;{question}&rdquo;</p>
        </div>
      )}

      {/* Overall Energy Badge */}
      {overallEnergy && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
          className="flex justify-center"
        >
          <div className="px-5 py-2.5 rounded-full bg-gradient-to-r from-indigo-500/15 via-purple-500/15 to-violet-500/15 border border-indigo-500/25">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mr-2">Energy</span>
            <span className="text-sm font-bold text-foreground">{overallEnergy}</span>
          </div>
        </motion.div>
      )}

      {/* Soft AI-unavailable notice (reading below stays complete) */}
      {error && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-amber-300 text-sm max-w-3xl mx-auto text-center"
        >
          <p className="mb-3">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            aria-busy={loading}
            className="px-4 py-2 bg-surface-raised border border-border/60 rounded-xl text-xs font-medium hover:bg-surface-overlay transition-colors text-foreground inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RotateCcw size={12} /> Retry AI Deep-Dive
          </button>
        </motion.div>
      )}

      {/* Reading — deterministic pre-coded always renders; AI overlays it */}
      {hasReading && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 180, damping: 22 }}
          className="relative overflow-hidden rounded-3xl bg-surface/80 backdrop-blur-xl border border-border/60 p-6 sm:p-10 max-w-3xl mx-auto"
        >
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/[0.04] blur-3xl rounded-full pointer-events-none" />
          <div className="relative">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2 text-foreground">
                <Sparkles className="text-indigo-400" /> Your Reading
              </h2>
              {loading && !parsedReading && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-[10px] font-bold uppercase tracking-wider text-indigo-300" role="status">
                  <BrandSpinner size={10} /> AI deep-dive
                </span>
              )}
            </div>

            {/* Card-by-card breakdown */}
            <div className="space-y-5 mb-6">
              {drawnCards.map((d, i) => {
                const element = d.card.element ?? "air";
                const elColors = ELEMENT_COLORS[element];
                const ElementIcon = ELEMENT_ICONS[element];
                const detail = parsedReading?.cardDetails?.[i] ?? fallback?.cardDetails?.[i] ?? null;
                const meaning = d.isReversed ? d.card.reversed : d.card.upright;
                const imagePath = d.card.arcana === "major" ? MAJOR_ARCANA_IMAGES[d.card.id] : undefined;

                return (
                  <motion.div
                    key={`meaning-${d.card.id}-${i}`}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.2 + i * 0.15 }}
                    className={`rounded-2xl border ${elColors.border} ${elColors.bg} p-5`}
                  >
                    <div className="flex items-center gap-2 mb-3">
                      {imagePath ? (
                        <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 border border-border/40">
                          <TarotCardArt
                            src={imagePath}
                            alt={d.card.name}
                            sizes="40px"
                            reversed={d.isReversed}
                            lazy
                          />
                        </div>
                      ) : (
                        <span className="text-xl" style={{ transform: d.isReversed ? "rotate(180deg)" : "none", display: "inline-block" }}>
                          {d.card.symbol}
                        </span>
                      )}
                      <span className="text-sm font-bold text-foreground">{d.card.name}</span>
                      {d.isReversed && (
                        <span className="text-[8px] font-black uppercase text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded">Reversed</span>
                      )}
                      <span className="text-[9px] font-bold text-muted-foreground ml-auto">{d.position}</span>
                    </div>

                    {detail ? (
                      <div className="space-y-3">
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-wider text-indigo-400 mb-1">Core Meaning</p>
                          <p className="text-sm text-foreground leading-relaxed">{detail.coreMeaning}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-wider text-purple-400 mb-1">Symbolism</p>
                          <p className="text-sm text-muted-foreground leading-relaxed">{detail.symbolism}</p>
                        </div>
                        <div className="flex items-start gap-2">
                          <ElementIcon size={14} className={`${elColors.text} mt-0.5 shrink-0`} />
                          <div>
                            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mb-0.5">Elemental Influence</p>
                            <p className="text-sm text-muted-foreground leading-relaxed">{detail.elementalInfluence}</p>
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/10">
                          <p className="text-[10px] font-black uppercase tracking-wider text-amber-400 mb-1">Guidance</p>
                          <p className="text-sm text-foreground leading-relaxed">{detail.practicalGuidance}</p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground leading-relaxed">{meaning}</p>
                    )}
                  </motion.div>
                );
              })}
            </div>

            {/* Synthesis — AI narrative when available, pre-coded otherwise */}
            {synthesis && (
              <div className="border-t border-border/40 pt-6">
                <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                  <Eye size={14} className="text-indigo-400" /> The Full Picture
                </h3>
                <ReadingMarkdown source={synthesis} />
              </div>
            )}

            {/* Action Step */}
            {actionStep && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8 }}
                className="mt-6 p-4 rounded-2xl bg-gradient-to-r from-indigo-500/10 to-purple-500/10 border border-indigo-500/20"
              >
                <p className="text-[10px] font-black uppercase tracking-wider text-indigo-400 mb-1.5 flex items-center gap-1.5">
                  <Zap size={10} /> Your Next Step
                </p>
                <p className="text-sm text-foreground leading-relaxed">{actionStep}</p>
              </motion.div>
            )}

            <div className="mt-6 pt-4 border-t border-border/40 flex items-center justify-between">
              <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Sparkles size={9} className="text-indigo-400" />
                  {parsedReading ? "AI interpretation" : "Traditional 78-deck meanings"}
                </span>
                <span>·</span>
                <span>78-card deck</span>
                <span>·</span>
                <span>Free</span>
              </div>
              <button
                type="button"
                onClick={onReset}
                className="px-4 py-2 bg-surface-raised border border-border/60 rounded-xl text-xs font-medium hover:bg-surface-overlay transition-colors text-foreground flex items-center gap-1.5"
              >
                <RotateCcw size={12} /> New Reading
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Go Deeper CTA */}
      {hasReading && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6, type: "spring", stiffness: 180, damping: 22 }}
          className="space-y-6 max-w-3xl mx-auto"
        >
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-500/10 via-purple-500/10 to-violet-500/10 border border-indigo-500/20 p-6 sm:p-8">
            <div className="absolute top-0 left-0 w-48 h-48 bg-indigo-500/10 blur-[100px] rounded-full pointer-events-none" />
            <div className="relative">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Zap size={18} className="text-indigo-400" /> Want to Go Deeper?
              </h3>
              <p className="text-sm text-muted-foreground mt-1 mb-5">
                Your reading is only the beginning. Keep exploring with AI, or connect with a live tarot expert.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <a
                  href="/services/tarot-consultation"
                  className="group flex items-center gap-4 p-4 rounded-2xl bg-surface/80 border border-border/60 hover:border-indigo-500/30 hover:-translate-y-0.5 transition-all hover:shadow-lg hover:shadow-indigo-500/5"
                >
                  <div className="w-12 h-12 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
                    <MessageCircle size={20} className="text-indigo-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">AI Tarot Consultant</p>
                    <p className="text-xs text-muted-foreground">Free · An instant deep-dive into your cards</p>
                  </div>
                  <ArrowRight size={14} className="text-muted-foreground group-hover:text-indigo-400 transition-colors shrink-0" />
                </a>

                <a
                  href="/explore?category=TAROT"
                  className="group flex items-center gap-4 p-4 rounded-2xl bg-surface/80 border border-border/60 hover:border-purple-500/30 hover:-translate-y-0.5 transition-all hover:shadow-lg hover:shadow-purple-500/5"
                >
                  <div className="w-12 h-12 rounded-xl bg-purple-500/15 flex items-center justify-center shrink-0">
                    <Users size={20} className="text-purple-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Live Tarot Expert</p>
                    <p className="text-xs text-muted-foreground">Connect with a verified tarot reader</p>
                  </div>
                  <ArrowRight size={14} className="text-muted-foreground group-hover:text-purple-400 transition-colors shrink-0" />
                </a>
              </div>
            </div>
          </div>

          {/* Available consultants */}
          <div className="rounded-3xl bg-surface/80 backdrop-blur-xl border border-border/60 p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Users size={14} className="text-purple-400" /> Online Tarot Experts
              </h3>
              {loadingConsultants && <BrandSpinner size={12} className="text-muted-foreground" aria-hidden />}
            </div>

            {consultants.length === 0 && !loadingConsultants ? (
              <div className="text-center py-6">
                <p className="text-sm text-muted-foreground mb-3">No tarot experts online right now</p>
                <a
                  href="/explore?category=TAROT"
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
                >
                  View all tarot consultants <ChevronRight size={10} />
                </a>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {consultants.map((c, i) => (
                  <motion.a
                    key={c.id}
                    href={`/consultant/${c.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ delay: i * 0.08 }}
                    className="flex items-center gap-3 p-3 rounded-xl border border-border/40 hover:border-purple-500/30 bg-surface-raised/30 hover:bg-surface-raised/60 transition-all group"
                  >
                    <div className="relative shrink-0">
                      <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center text-white text-sm font-bold overflow-hidden">
                        {c.avatar ? (
                          <Image src={c.avatar} alt="" fill sizes="48px" className="object-cover" />
                        ) : (
                          c.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      {c.isOnline && (
                        <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-surface" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{c.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <div className="flex items-center gap-0.5">
                          <Star size={8} className="text-amber-400 fill-amber-400" />
                          <span className="text-[9px] font-bold text-foreground">{c.rating.toFixed(1)}</span>
                        </div>
                        {c.perMinuteRate !== null && (
                          <span className="text-[9px] text-muted-foreground">₹{c.perMinuteRate}/min</span>
                        )}
                        {c.isOnline && (
                          <span className="text-[8px] font-bold text-emerald-400 flex items-center gap-0.5">
                            <Clock size={7} /> Online
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={12} className="text-muted-foreground group-hover:text-purple-400 transition-colors shrink-0" />
                  </motion.a>
                ))}
              </div>
            )}

            <div className="mt-4 pt-3 border-t border-border/30 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/5 border border-emerald-500/10 text-emerald-400 text-[10px] font-medium">
                <Star size={9} /> Reading Completely Free · No sign-up required
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
