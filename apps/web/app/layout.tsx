import type { Metadata, Viewport } from "next";
import dynamic from "next/dynamic";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "@zeal/ui/tokens.css";
import { ThemeProvider } from "@zeal/ui/theme";
import { GlobalLoader } from "@/components/global/GlobalLoader";
import { VisitorPresence } from "@/components/global/VisitorPresence";
import { AppLayout, type Profile } from "@/components/navigation/AppLayout";
import { SiteFooter } from "@/components/navigation/SiteFooter";
import { SupabaseAuthProvider } from "@/components/providers/SupabaseAuthProvider";
import { RealtimeProvider } from "@/components/providers/RealtimeProvider";
import { QueryProvider } from "@/lib/query/provider";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ThemeScript } from "@zeal/ui/theme-script";
import { Toaster } from "@/components/ui/toaster";
import { OrganizationSchema, WebSiteSchema, SoftwareApplicationSchema } from "@/components/seo/StructuredData";
import { ImpersonationProvider } from "@/components/providers/ImpersonationProvider";
import { env, hasSupabaseEnv } from "@/lib/env";

const GlobalCallListener = dynamic(() =>
  import("@/components/global/GlobalCallListener").then((m) => m.GlobalCallListener),
);
const PWAInstallBanner = dynamic(() =>
  import("@/components/global/PWAInstallBanner").then((m) => m.PWAInstallBanner),
);

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  preload: false,
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains",
  preload: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
});

export const metadata: Metadata = {
  title: {
    default: "Zeal — Free Astrology, Tarot & Spiritual Services",
    template: "%s | Zeal",
  },
  description:
    "Free astrology, tarot, kundali & spiritual guidance. Connect with 37+ verified astrologers, therapists & healers. AI-powered readings 24/7.",
  metadataBase: new URL("https://zealer.co.in"),
  alternates: {
    canonical: "https://zealer.co.in",
  },
  openGraph: {
    type: "website",
    siteName: "Zeal",
    title: "Zeal — Free Astrology, Tarot, Therapy & 37+ Spiritual Services",
    description:
      "37+ spiritual services: astrology, tarot, kundali, numerology, therapy, reiki, meditation & more. Free AI readings 24/7 or connect with verified experts.",
    locale: "en_US",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Zeal — Free Astrology, Tarot & Spiritual Consultations",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Zeal — Free Astrology, Tarot & Spiritual Consultations",
    description:
      "Free online astrology, tarot, kundali, numerology & more. Connect with verified astrologers and AI consultants.",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  },
  category: "spirituality",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Zeal",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

async function loadLayoutProfile() {
  const cookieStore = await cookies();
  if (!hasSupabaseEnv()) return { user: null, profile: null };

  const supabase = createServerClient(
    env.supabaseUrl,
    env.supabaseAnonKey,
    { cookies: { getAll() { return cookieStore.getAll(); }, setAll() {} } },
  );

  const { data: { user } } = await supabase.auth.getUser();

  let profile: Profile = null;
  if (user) {
    const { data } = await supabase
      .from("User")
      .select("id, role, name, avatar, wallet:Wallet!userId(balance)")
      .eq("id", user.id)
      .maybeSingle();

    if (data) {
      const wallet = (data as { wallet?: { balance?: number } | { balance?: number }[] }).wallet;
      const walletBalance = Array.isArray(wallet)
        ? Number(wallet[0]?.balance ?? 0)
        : Number(wallet?.balance ?? 0);

      profile = {
        id: data.id,
        role: data.role as string,
        wallet_balance: walletBalance,
        full_name: (data.name as string | null) ?? "",
        avatar_url: (data.avatar as string | null) ?? null,
      };
    }
  }

  return { user, profile };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await loadLayoutProfile();

  return (
    <html
      lang="en"
      className={`${inter.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <OrganizationSchema />
        <WebSiteSchema />
        <SoftwareApplicationSchema />
      </head>
      <body className="antialiased">
        <a href="#main-content" className="skip-link">Skip to main content</a>
        <GlobalLoader />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange={true}
          themes={["light", "dark"]}
        >
          <QueryProvider>
            <ImpersonationProvider />
            <SupabaseAuthProvider>
              <RealtimeProvider>
                {user && <GlobalCallListener userId={user.id} />}
                <VisitorPresence profile={profile} />
                <AppLayout userId={user?.id ?? null} initialBalance={profile?.wallet_balance || 0} footer={<SiteFooter />}>
                  {children}
                </AppLayout>
              </RealtimeProvider>
            </SupabaseAuthProvider>
          </QueryProvider>
        </ThemeProvider>
        <Toaster />
        <PWAInstallBanner />
      </body>
    </html>
  );
}
