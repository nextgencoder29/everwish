import type { Metadata } from "next";
import { Barlow_Semi_Condensed } from "next/font/google";
import { publicEnv } from "@/lib/env";
import "./globals.css";

// Closest match to the condensed lettering on the asset-pack sheet (headings, buttons, labels).
const barlow = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

export const metadata: Metadata = {
  // Absolute links for shared previews (Open Graph images, canonical URLs).
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
  title: { default: "Everwish", template: "%s · Everwish" },
  description: "Create your wish tree, share your link, and collect wishes from the people you love.",
  icons: { icon: "/assets/brand/app-icon-dark.png", apple: "/assets/brand/app-icon-dark.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${barlow.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
