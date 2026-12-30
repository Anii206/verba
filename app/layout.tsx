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
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--canvas)] text-[#11131D] antialiased selection:bg-[#11131D]/12 selection:text-[#11131D]">
        {children}
      </body>
    </html>
  );
}
