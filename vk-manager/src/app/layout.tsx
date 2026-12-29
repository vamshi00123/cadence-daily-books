import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VK Manager — Unified AI, Agent & Colab Studio",
  description:
    "Minimalist all-in-one AI chat, agent task assignment, outputs vault, and Google Colab model router.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Newsreader:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="bg-[#FAF9F5] text-[#1A1918] font-sans antialiased selection:bg-[#C96442]/15 selection:text-[#1A1918]">
        {children}
      </body>
    </html>
  );
}
