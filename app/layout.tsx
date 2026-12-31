import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Rwanda Tourism & Hospitality Intelligence",
  description:
    "Independent research, industry intelligence and evidence-led perspectives on tourism, hospitality and aviation in Rwanda and across Africa.",
};
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}