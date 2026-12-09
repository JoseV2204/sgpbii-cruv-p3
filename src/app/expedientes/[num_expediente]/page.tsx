import { ArrowLeft, FileWarning } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HistorialExpedienteClient } from "@/components/HistorialExpedienteClient";
import { obtenerDetalleExpediente } from "@/lib/repositories/expedientes.repo";

export const dynamic = "force-dynamic";

export default async function ExpedienteHistorialPage({
  params,
}: {
  params: Promise<{ num_expediente: string }>;
}) {
  const { num_expediente } = await params;
  const numExpediente = decodeURIComponent(num_expediente);
  if (numExpediente.toLowerCase() === "nuevo") notFound();

  const detalle = await obtenerDetalleExpediente(numExpediente);

  if (!detalle) {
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
            No existe ningún expediente registrado con el código{" "}
            <span className="font-mono font-semibold">{numExpediente}</span>.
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

  return <HistorialExpedienteClient initialData={detalle} />;
}
