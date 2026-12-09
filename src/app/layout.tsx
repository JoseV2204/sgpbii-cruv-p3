import type { Metadata } from "next";
import { Inter, Roboto_Mono } from "next/font/google";
import Link from "next/link";
import { Building2 } from "lucide-react";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-roboto-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bienestar Integral Institucional | Universidad de Panamá — CRUV",
  description:
    "Sistema de Gestión y Seguimiento de las Políticas de Bienestar Integral Institucional (SGPBII) — Módulo P3.0, Universidad de Panamá, CRUV.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${inter.variable} ${robotoMono.variable}`}>
      <body className="min-h-screen flex flex-col bg-bg-canvas text-ink antialiased">
        <a href="#contenido-principal" className="skip-link no-print">
          Ir al contenido principal
        </a>

        <header className="no-print border-b border-slate-200 bg-up-navy text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Link
              href="/"
              className="group flex items-center gap-3 rounded-md text-white no-underline transition-colors hover:text-up-gold"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-white/20 bg-white/10">
                <Building2 className="h-5 w-5 text-up-gold" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-xs font-semibold tracking-wider text-up-gold uppercase">
                  Universidad de Panamá — CRUV
                </span>
                <span className="block text-base font-bold sm:text-lg">
                  Bienestar Integral Institucional
                </span>
              </span>
            </Link>

            <nav aria-label="Navegación principal" className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100">Atenciones, Medidas y Respaldos Médicos</span>
            </nav>
          </div>
        </header>

        <main
          id="contenido-principal"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8"
        >
          {children}
        </main>

        <footer className="no-print border-t border-border-subtle bg-surface py-4 text-center text-xs text-ink-muted">
          Departamento de Trabajo Social — Centro Regional Universitario de
          Veraguas (CRUV)
        </footer>
      </body>
    </html>
  );
}
