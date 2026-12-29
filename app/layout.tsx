import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Verba — Quote-Verified Client Briefs",
  description:
    "Deterministic Rust/WASM quote verification and ambiguity detection for turning messy client messages into grounded project briefs.",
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
