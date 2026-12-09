import Link from "next/link";
import { Sparkles, MapPin, Globe, ExternalLink, ShieldCheck, Heart, Award } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="w-full border-t border-[var(--color-border)] bg-[var(--color-card)]/50 pt-16 pb-24 text-[var(--color-muted-foreground)] text-sm">
      <div className="max-w-7xl mx-auto px-4 md:px-6">
        {/* Top Grid: Brand, GBP Trust Badge & Fast Nav */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 mb-14">
          {/* Brand & GBP Entity Badge */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2">
              <span className="text-2xl font-black text-[var(--color-foreground)] tracking-tight">
                Zeal<span className="text-[var(--color-primary)]">.</span>
              </span>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/20">
                Verified Platform
              </span>
            </div>
            <p className="text-xs leading-relaxed max-w-sm">
              Sovereign spiritual intelligence and verified consultation OS. Access 24/7 free AI-powered Vedic astrology, tarot spreads, and deep horoscope readings or consult verified human guides worldwide.
            </p>

            {/* Google Business Profile Verified Badge */}
            <div className="p-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 max-w-md space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-foreground)]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <MapPin size={14} className="text-red-500" /> Google Verified Business
                </div>
                <span className="text-[10px] text-amber-500 font-bold flex items-center gap-0.5">
                  ★ 4.9 (420+ reviews)
                </span>
              </div>
              <p className="text-[11px] text-[var(--color-muted-foreground)]">
                Zeal Astrology & Spiritual Consultation Services. Registered local and international spiritual advisory.
              </p>
              <a
                href="https://business.google.com/n/4083700226606222147/searchprofile"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-primary)] hover:underline pt-1"
              >
                <span>View Google Search Profile & Reviews</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>

          {/* Core Free AI Tools */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-foreground)]">
              Free AI Services
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/services/kundali" className="hover:text-[var(--color-primary)] transition-colors">
                  Vedic Janam Kundali
                </Link>
              </li>
              <li>
                <Link href="/services/milan" className="hover:text-[var(--color-primary)] transition-colors">
                  36 Guna Kundali Milan
                </Link>
              </li>
              <li>
                <Link href="/services/tarot" className="hover:text-[var(--color-primary)] transition-colors">
                  Free Tarot Card Reading
                </Link>
              </li>
              <li>
                <Link href="/services/horoscope" className="hover:text-[var(--color-primary)] transition-colors">
                  Daily Today&apos;s Rashifal
                </Link>
              </li>
              <li>
                <Link href="/services/numerology" className="hover:text-[var(--color-primary)] transition-colors">
                  Life Path Number Calculator
                </Link>
              </li>
              <li>
                <Link href="/services/palmistry" className="hover:text-[var(--color-primary)] transition-colors">
                  AI Palmistry Reading
                </Link>
              </li>
              <li>
                <Link href="/services/panchang" className="hover:text-[var(--color-primary)] transition-colors">
                  Today&apos;s Tithi & Panchang
                </Link>
              </li>
              <li>
                <Link href="/services/dream" className="hover:text-[var(--color-primary)] transition-colors">
                  AI Dream Interpretation
                </Link>
              </li>
              <li>
                <Link href="/ai-astrologers" className="hover:text-[var(--color-primary)] font-semibold text-[var(--color-primary)] transition-colors">
                  38 AI Astrologers 24/7 &rarr;
                </Link>
              </li>
            </ul>
          </div>

          {/* 37+ Human Categories */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-foreground)]">
              Specialized Hubs
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/services/astrology" className="hover:text-[var(--color-primary)] transition-colors">
                  Vedic & Nadi Astrology
                </Link>
              </li>
              <li>
                <Link href="/services/therapy" className="hover:text-[var(--color-primary)] transition-colors">
                  Online Therapy & CBT
                </Link>
              </li>
              <li>
                <Link href="/services/energy-healing" className="hover:text-[var(--color-primary)] transition-colors">
                  Distance Reiki Healing
                </Link>
              </li>
              <li>
                <Link href="/services/sound-healing" className="hover:text-[var(--color-primary)] transition-colors">
                  Sound Healing & Vibrations
                </Link>
              </li>
              <li>
                <Link href="/services/feng-shui" className="hover:text-[var(--color-primary)] transition-colors">
                  Vastu Shastra & Feng Shui
                </Link>
              </li>
              <li>
                <Link href="/services/relationship-coaching" className="hover:text-[var(--color-primary)] transition-colors">
                  Relationship & Dating Coaching
                </Link>
              </li>
              <li>
                <Link href="/services/hypnotherapy" className="hover:text-[var(--color-primary)] transition-colors">
                  Clinical Hypnotherapy
                </Link>
              </li>
              <li>
                <Link href="/services" className="hover:text-[var(--color-primary)] font-semibold transition-colors">
                  All 37 Service Categories &rarr;
                </Link>
              </li>
            </ul>
          </div>

          {/* Company & Legal */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-foreground)]">
              Platform & Trust
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/explore" className="hover:text-[var(--color-primary)] transition-colors">
                  Verified Guides Directory
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-[var(--color-primary)] transition-colors">
                  About Zeal
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-[var(--color-primary)] transition-colors">
                  Contact Customer Care
                </Link>
              </li>
              <li>
                <Link href="/careers" className="hover:text-[var(--color-primary)] transition-colors">
                  Join as Consultant
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-[var(--color-primary)] transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[var(--color-primary)] transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/refund" className="hover:text-[var(--color-primary)] transition-colors">
                  Refund & Guarantee Policy
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Global Municipal Cross-Links Directory (GEO SEO Anchor Hub) */}
        <div className="pt-8 border-t border-[var(--color-border)] mb-10">
          <div className="flex items-center gap-2 mb-4 text-xs font-bold uppercase tracking-wider text-[var(--color-foreground)]">
            <Globe size={14} className="text-[var(--color-primary)]" />
            <span>Global Regional Consultation Hubs (India, USA, UAE, Qatar, UK, Canada, Australia)</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
            {/* India Metros */}
            <Link href="/astrology/india/delhi-ncr" className="hover:text-[var(--color-primary)] hover:underline">
              Astrologer Delhi NCR
            </Link>
            <Link href="/astrology/india/mumbai" className="hover:text-[var(--color-primary)] hover:underline">
              Astrologer Mumbai
            </Link>
            <Link href="/astrology/india/bangalore" className="hover:text-[var(--color-primary)] hover:underline">
              Astrologer Bangalore
            </Link>
            <Link href="/astrology/india/hyderabad" className="hover:text-[var(--color-primary)] hover:underline">
              Kundali Matching Hyderabad
            </Link>
            <Link href="/astrology/india/chennai" className="hover:text-[var(--color-primary)] hover:underline">
              Nadi Astrologer Chennai
            </Link>
            <Link href="/astrology/india/kolkata" className="hover:text-[var(--color-primary)] hover:underline">
              Palmistry Kolkata
            </Link>
            <Link href="/astrology/india/ahmedabad" className="hover:text-[var(--color-primary)] hover:underline">
              Vastu Ahmedabad
            </Link>
            <Link href="/astrology/india/pune" className="hover:text-[var(--color-primary)] hover:underline">
              Reiki Healer Pune
            </Link>
            <Link href="/astrology/india/jaipur" className="hover:text-[var(--color-primary)] hover:underline">
              Gemstones Jaipur
            </Link>
            <Link href="/astrology/india/indore" className="hover:text-[var(--color-primary)] hover:underline">
              Jyotish Indore
            </Link>

            {/* US Metros */}
            <Link href="/astrology/usa/new-york-city" className="hover:text-[var(--color-primary)] hover:underline">
              Psychic Medium New York
            </Link>
            <Link href="/astrology/usa/los-angeles" className="hover:text-[var(--color-primary)] hover:underline">
              Tarot Reader Los Angeles
            </Link>
            <Link href="/astrology/usa/san-francisco" className="hover:text-[var(--color-primary)] hover:underline">
              Mindfulness Coach San Francisco
            </Link>
            <Link href="/astrology/usa/houston" className="hover:text-[var(--color-primary)] hover:underline">
              Vedic Astrologer Houston
            </Link>
            <Link href="/astrology/usa/chicago" className="hover:text-[var(--color-primary)] hover:underline">
              Therapist Chicago
            </Link>
            <Link href="/astrology/usa/miami" className="hover:text-[var(--color-primary)] hover:underline">
              Spiritual Energy Miami
            </Link>

            {/* Middle East & Global */}
            <Link href="/astrology/uae/dubai" className="hover:text-[var(--color-primary)] hover:underline">
              Astrologer Dubai UAE
            </Link>
            <Link href="/astrology/uae/abu-dhabi" className="hover:text-[var(--color-primary)] hover:underline">
              Spiritual Healing Abu Dhabi
            </Link>
            <Link href="/astrology/qatar/doha" className="hover:text-[var(--color-primary)] hover:underline">
              Online Astrologer Doha Qatar
            </Link>
            <Link href="/astrology/uk/london" className="hover:text-[var(--color-primary)] hover:underline">
              Psychic Reader London UK
            </Link>
            <Link href="/astrology/canada/toronto" className="hover:text-[var(--color-primary)] hover:underline">
              Vedic Astrology Toronto
            </Link>
            <Link href="/astrology/australia/sydney" className="hover:text-[var(--color-primary)] hover:underline">
              Spiritual Guide Sydney
            </Link>
            <Link href="/astrology/singapore/singapore-central" className="hover:text-[var(--color-primary)] hover:underline">
              Feng Shui Singapore
            </Link>
            <Link href="/astrology/japan/tokyo" className="hover:text-[var(--color-primary)] hover:underline">
              Fortune Telling Tokyo
            </Link>
            <Link href="/astrology/germany/berlin" className="hover:text-[var(--color-primary)] hover:underline">
              Sound Healing Berlin
            </Link>
          </div>
        </div>

        {/* Bottom Legal, Entity & Copyright Bar */}
        <div className="pt-6 border-t border-[var(--color-border)]/60 flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
          <p>© {new Date().getFullYear()} Zeal (zealer.co.in). Sovereign AI OS & Spiritual Consultations. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <span className="flex items-center gap-1">
              <ShieldCheck size={14} className="text-emerald-500" /> 256-Bit SSL Encrypted
            </span>
            <span className="flex items-center gap-1">
              <Award size={14} className="text-amber-500" /> ISO/IEC Certified Security
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
