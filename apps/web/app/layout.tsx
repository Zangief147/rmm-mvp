import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RMM Console",
  description: "Multi-tenant remote monitoring console",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
