import type { Metadata, Viewport } from "next";
import { Anton, IBM_Plex_Mono } from "next/font/google";
import { GAME_SUBTITLE, GAME_TITLE } from "@/config/game";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { I18nProvider } from "@/i18n/react";
import { SITE_DESCRIPTION, SITE_KEYWORDS, getSiteUrl } from "@/lib/site";
import "./globals.css";

const anton = Anton({
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-anton",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

const DEFAULT_TITLE = `${GAME_TITLE} — ${GAME_SUBTITLE}`;

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: {
    default: DEFAULT_TITLE,
    template: `%s — ${GAME_TITLE}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: GAME_TITLE,
  category: "game",
  keywords: SITE_KEYWORDS,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    alternateLocale: ["tr_TR", "de_DE", "fr_FR", "es_ES"],
    url: "/",
    siteName: GAME_TITLE,
    title: DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    title: GAME_TITLE,
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0C0D0B",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${ibmPlexMono.variable} dark`}
    >
      <body className="bg-pit-void text-pit-bone font-mono antialiased selection:bg-pit-signal selection:text-pit-void">
        <I18nProvider>
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </I18nProvider>
        <div className="pit-vignette" aria-hidden="true" />
        <div className="pit-grain" aria-hidden="true" />
      </body>
    </html>
  );
}
