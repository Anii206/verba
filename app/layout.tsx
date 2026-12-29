import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Newsreader,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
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
  title: "Verba — Quote-Verified Client Briefs",
  description:
    "Deterministic Rust/WASM quote verification and ambiguity detection for turning messy client messages into grounded project briefs.",
  openGraph: {
    type: "website",
    title: "Verba — Quote-Verified Client Briefs",
    description:
      "Turn messy client chats and emails into verified project briefs with Rust/WASM quote grounding and ambiguity detection.",
    siteName: "Verba",
  },
  twitter: {
    card: "summary_large_image",
    title: "Verba — Quote-Verified Client Briefs",
    description:
      "Deterministic Rust/WASM quote verification and ambiguity detection for client briefs.",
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
      className={`${newsreader.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen border-t-[2px] border-[#101B2D] bg-[#F5F7FB] text-[#101B2D] antialiased selection:bg-[#2563EB]/15 selection:text-[#101B2D]">
        {children}
      </body>
    </html>
  );
}
