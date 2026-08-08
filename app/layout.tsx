import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import {
  IBM_Plex_Mono,
  Instrument_Sans,
  Noto_Sans_SC,
} from "next/font/google";
import { CourtroomExperience } from "@/app/components/CourtroomExperience";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const notoSansSC = Noto_Sans_SC({
  variable: "--font-noto-sans-sc",
  weight: "variable",
  display: "swap",
  preload: false,
  fallback: ["PingFang SC", "Microsoft YaHei", "sans-serif"],
});

export const viewport: Viewport = {
  themeColor: "#070706",
};

const SITE_URL = "https://pitchslayer.vercel.app";
const SITE_TITLE = "PitchSlayer | Pitch pressure test";
const SITE_DESCRIPTION =
  "Stress-test a startup pitch with source-linked E0–E4 evidence gates. Get a BUILD, TEST, PIVOT, or KILL next action for the current hypothesis, then rehearse six AI defense rounds.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: "PitchSlayer",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "PitchSlayer evidence-gated pitch review and AI defense rehearsal",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${ibmPlexMono.variable} ${notoSansSC.variable}`}
    >
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <CourtroomExperience>{children}</CourtroomExperience>
        <Analytics />
      </body>
    </html>
  );
}
