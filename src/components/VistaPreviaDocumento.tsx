"use client";

import { FileText } from "lucide-react";
import { detectarTipoVistaPreviaPorNombre } from "@/components/utils/fechas";

interface VistaPreviaDocumentoProps {
  url: string;
  nombreArchivo: string;
  mimeType?: string;
  titulo?: string;
  alturaClase?: string;
}

export function VistaPreviaDocumento({
  url,
  nombreArchivo,
  mimeType,
  titulo = "Vista previa del documento médico",
  alturaClase = "h-80 sm:h-96",
}: VistaPreviaDocumentoProps) {
  const tipo = detectarTipoVistaPreviaPorNombre(nombreArchivo, mimeType);

  if (tipo === "pdf") {
    return (
      <div className="space-y-2">
        <iframe
          src={url}
          title={titulo}
          className={`${alturaClase} w-full rounded-md border border-border-subtle bg-white`}
        />
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Documento PDF: {nombreArchivo}</span>
        </p>
      </div>
    );
  }

  if (tipo === "imagen") {
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-border-subtle bg-surface-muted p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={titulo}
          className="max-h-96 w-auto max-w-full rounded border border-border-subtle bg-white object-contain"
        />
        <p className="text-xs text-ink-muted">Imagen adjunta: {nombreArchivo}</p>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border-subtle bg-surface-muted p-4 text-sm text-ink-secondary">
      No se puede generar vista previa para este formato ({nombreArchivo}).
    </div>
  );
}
