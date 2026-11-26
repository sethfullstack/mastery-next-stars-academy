import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MASTERY | Next Stars Academy", template: "%s | MASTERY" },
  description: "A structured learning and academic progress platform by Next Stars Academy.",
  applicationName: "MASTERY",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-ZA">
      <body>{children}</body>
    </html>
  );
}
