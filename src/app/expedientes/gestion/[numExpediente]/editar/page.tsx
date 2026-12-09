import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpedienteGestionForm } from "@/components/ExpedienteGestionForm";
import { obtenerExpedienteGestion } from "@/lib/repositories/expedientes.repo";

export const dynamic = "force-dynamic";

export default async function EditarExpedientePage({ params }: { params: Promise<{ numExpediente: string }> }) {
  const { numExpediente } = await params;
  const expediente = await obtenerExpedienteGestion(decodeURIComponent(numExpediente));
  if (!expediente) notFound();
  return <div className="mx-auto max-w-4xl space-y-5"><div><Link href="/expedientes/gestion" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-up-navy hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Volver a la gestión</Link><h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">Editar expediente</h1><p className="mt-1 text-sm text-ink-secondary">Actualice los datos del beneficiario o el estado y vía de ingreso del expediente.</p></div><ExpedienteGestionForm initialData={expediente} /></div>;
}
