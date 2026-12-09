"use client";

import { ArrowLeft, Eye, Printer } from "lucide-react";
import Link from "next/link";

interface CertificacionImprimirActionsProps {
  numExpediente: string;
  numAtencion: string;
}

export function CertificacionImprimirActions({
  numExpediente,
  numAtencion,
}: CertificacionImprimirActionsProps) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/expedientes/${encodeURIComponent(numExpediente)}`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-muted"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Volver</span>
        </Link>

        <Link
          href={`/atenciones/${encodeURIComponent(numAtencion)}`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border-subtle bg-surface px-4 py-2 text-sm font-semibold text-up-navy transition-colors hover:bg-up-tint"
        >
          <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Ver Detalle</span>
        </Link>
      </div>

      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-up-navy px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-up-navy-hover"
      >
        <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Imprimir / Guardar PDF</span>
      </button>
    </div>
  );
}
