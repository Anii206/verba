import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en">
      <body className="min-h-screen bg-[#F6F1E9] text-[#1F1B18] antialiased selection:bg-[#5B1A24]/15 selection:text-[#3E1018]">
        {children}
      </body>
    </html>
  );
}
