import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ExpedienteGestionForm } from "@/components/ExpedienteGestionForm";

export default function NuevoExpedientePage() {
  return <div className="mx-auto max-w-4xl space-y-5"><div><Link href="/expedientes/gestion" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-up-navy hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Volver a la gestión</Link><h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">Crear expediente de beneficiario</h1><p className="mt-1 text-sm text-ink-secondary">Complete los datos personales y de apertura. El número de expediente se asignará al guardar.</p></div><ExpedienteGestionForm /></div>;
}
