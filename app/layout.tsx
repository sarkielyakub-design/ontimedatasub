import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { FloatingSupport } from "@/components/Communications";
import LiveNotifications from "@/components/LiveNotifications";

export const metadata: Metadata = {
  title: "ONTIME SUBDATA LTD | Everyday Digital Services",
  description:
    "Fast, convenient digital services, airtime, data and wallet tools from ONTIME SUBDATA LTD.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}<FloatingSupport /><LiveNotifications /></body>
    </html>
  );
}
