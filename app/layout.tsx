import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Verba — Turn Messy Client Chats Into Quote-Backed Project Briefs",
  description:
    "Paste a WhatsApp message or email. Verba extracts confirmed scope, flags vague details, blocks AI hallucinations locally in Rust/WASM, and seals tamper-proof briefs.",
  openGraph: {
    type: "website",
    title: "Verba — Turn Messy Client Chats Into Quote-Backed Project Briefs",
    description:
      "Paste a WhatsApp message or email. Verba extracts confirmed scope, flags vague details, blocks AI hallucinations locally in Rust/WASM, and seals tamper-proof briefs.",
    siteName: "Verba",
  },
  twitter: {
    card: "summary_large_image",
    title: "Verba — Turn Messy Client Chats Into Quote-Backed Project Briefs",
    description:
      "Paste a WhatsApp message or email. Verba extracts confirmed scope, flags vague details, blocks AI hallucinations locally in Rust/WASM, and seals tamper-proof briefs.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
      </head>
      <body className="min-h-screen bg-[var(--canvas)] text-[var(--ink)] antialiased selection:bg-[#11131D]/12 selection:text-[#11131D] dark:selection:bg-white/20 dark:selection:text-white">
        {children}
      </body>
    </html>
  );
}
