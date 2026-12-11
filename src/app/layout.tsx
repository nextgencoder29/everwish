import type { Metadata } from "next";
import { DM_Mono, Outfit } from "next/font/google";
import { publicEnv } from "@/lib/env";
import "./globals.css";

// The owner's red-and-cream template: a round geometric sans for text, small mono capitals for labels.
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });
const dmMono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-dm-mono", display: "swap" });

export const metadata: Metadata = {
  // Absolute links for shared previews (Open Graph images, canonical URLs).
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
  title: { default: "Everwish", template: "%s · Everwish" },
  description: "Create your wish tree, share your link, and collect wishes from the people you love.",
  icons: { icon: "/assets/brand/app-icon-dark.png", apple: "/assets/brand/app-icon-dark.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} ${dmMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
