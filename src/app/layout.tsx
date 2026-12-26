import type { Metadata, Viewport } from "next";
import { Anton, IBM_Plex_Mono } from "next/font/google";
import { GAME_SUBTITLE, GAME_TITLE } from "@/config/game";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import "./globals.css";

const anton = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${GAME_TITLE} — ${GAME_SUBTITLE}`,
  description:
    "Real-time multiplayer vertical concrete prison social deduction game. 2 inmates per floor, descending ration slab, top-to-bottom starvation scarcity.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0C0D0B",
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
        <ConvexClientProvider>{children}</ConvexClientProvider>
        <div className="pit-vignette" aria-hidden="true" />
        <div className="pit-grain" aria-hidden="true" />
      </body>
    </html>
  );
}
