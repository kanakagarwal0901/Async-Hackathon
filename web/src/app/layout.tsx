import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SentinelYield: Autonomous Yield & Exploit-Defense Console",
  description:
    "Autonomous multi-pool yield allocator and 50%-in-10m exploit-defense agent backed by ENSv2 on Sepolia, ParticleCS Bloxchain guardrails, and Hedera x402.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
