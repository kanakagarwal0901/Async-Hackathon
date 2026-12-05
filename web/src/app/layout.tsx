import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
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
  title: "SentinelYield — Autonomous Multi-Pool Yield & Exploit-Defense Agent",
  description:
    "ETHGlobal Agentic Markets project combining Hedera x402 & HCS, ENSv2 Sepolia agent identity, and ParticleCS Bloxchain on-chain guardrails.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-[#F6F7F5] text-[#0F172A] antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
