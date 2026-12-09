import { ArrowLeft, FileWarning } from "lucide-react";
import Link from "next/link";
import { WizardAtencionClient } from "@/components/WizardAtencionClient";
import { listarMedidasBienestar } from "@/lib/repositories/atenciones.repo";
import { obtenerDetalleExpediente } from "@/lib/repositories/expedientes.repo";

export const dynamic = "force-dynamic";

export default async function NuevaAtencionPage({
  params,
}: {
  params: Promise<{ num_expediente: string }>;
}) {
  const { num_expediente } = await params;
  const numExpediente = decodeURIComponent(num_expediente);

  const [expedienteDetalle, catalogoMedidas] = await Promise.all([
    obtenerDetalleExpediente(numExpediente),
    listarMedidasBienestar(),
  ]);

  if (!expedienteDetalle) {
    return (
      <section className="rounded-lg border border-border-subtle bg-surface p-6 text-center">
        <div className="mx-auto flex max-w-md flex-col items-center gap-3">
          <FileWarning
            className="h-10 w-10 text-danger-fg"
            aria-hidden="true"
          />
          <h1 className="text-xl font-bold text-ink">
            Expediente no encontrado
          </h1>
          <p className="text-sm text-ink-secondary">
            No se encontró el expediente{" "}
            <span className="font-mono font-semibold">{numExpediente}</span>{" "}
            para registrar una atención.
          </p>
          <Link
            href="/"
            className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver</span>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <WizardAtencionClient
      expedienteDetalle={expedienteDetalle}
      catalogoMedidas={catalogoMedidas}
    />
  );
}
