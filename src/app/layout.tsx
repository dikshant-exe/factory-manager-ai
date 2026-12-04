import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Factory Manager AI | Clarity for every shift",
  description:
    "A clear view of production, inventory, sales, and costs for growing manufacturers.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
