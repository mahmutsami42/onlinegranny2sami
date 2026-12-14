import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "HOLLOW HOUSE: SON ÇIKIŞ",
  description: "Terk edilmiş bir malikânede 4 oyunculu, birinci şahıs, asimetrik çevrimiçi korku kaçış oyunu.",
};
export const viewport: Viewport = { themeColor: "#05070b" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <body className="bg-black text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
