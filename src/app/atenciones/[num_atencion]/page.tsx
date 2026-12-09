import { ArrowLeft, FileWarning } from "lucide-react";
import Link from "next/link";
import { DetalleAtencionClient } from "@/components/DetalleAtencionClient";
import { obtenerDetalleAtencion } from "@/lib/repositories/atenciones.repo";

export const dynamic = "force-dynamic";

export default async function DetalleAtencionPage({
  params,
}: {
  params: Promise<{ num_atencion: string }>;
}) {
  const { num_atencion } = await params;
  const numAtencion = decodeURIComponent(num_atencion);
  const detalle = await obtenerDetalleAtencion(numAtencion);

  if (!detalle) {
    return (
      <section className="rounded-lg border border-border-subtle bg-surface p-6 text-center">
        <div className="mx-auto flex max-w-md flex-col items-center gap-3">
          <FileWarning
            className="h-10 w-10 text-danger-fg"
            aria-hidden="true"
          />
          <h1 className="text-xl font-bold text-ink">Atención no encontrada</h1>
          <p className="text-sm text-ink-secondary">
            No existe ninguna atención registrada con el código{" "}
            <span className="font-mono font-semibold">{numAtencion}</span>.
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

  return <DetalleAtencionClient initialData={detalle} />;
}
