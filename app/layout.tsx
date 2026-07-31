import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TaxHub — Anfrage-Assistent für Steuerkanzleien",
  description:
    "KI-gestützte Mandantenanfrage mit belegten Antworten aus Gesetz und Kanzleiwissen. Quellenbasiert, mit Eskalation an den Berufsträger.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
