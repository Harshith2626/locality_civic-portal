import type { Metadata } from "next";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import TopBar from "@/components/TopBar";

export const metadata: Metadata = {
  title: "Locality Civic Portal — Bengaluru",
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
            Locality Civic Portal · Government of Karnataka · Municipality Services — Bengaluru. v2: locality feeds by Assembly constituency, live location, and profile / role-change requests.
          </footer>
        </StoreProvider>
      </body>
    </html>
  );
}
