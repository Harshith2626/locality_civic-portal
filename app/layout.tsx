import type { Metadata } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import TopBar from "@/components/TopBar";

export const metadata: Metadata = {
  title: "Locality Civic Portal — Yelahanka New Town, Bengaluru",
  description: "Raise civic complaints, track them transparently, and get them fixed. AI-prioritised, verified by social workers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>
          <TopBar />
          <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
          <footer className="border-t border-slate-300 bg-white py-6 text-center text-xs text-slate-500">
            <div className="gov-tricolour mx-auto mb-3 max-w-6xl" aria-hidden="true" />
            Locality Civic Portal · Government of Karnataka · Municipality Services — Yelahanka New Town, Bengaluru (Ward 4). MVP per the Final Plan (26 Nov 2026).
          </footer>
        </StoreProvider>
      </body>
    </html>
  );
}
