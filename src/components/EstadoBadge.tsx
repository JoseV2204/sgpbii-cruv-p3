import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type {
  EstadoExpediente,
  EstadoMedida,
  TipoAtencion,
} from "@/lib/validation/sgpbii";

export function EstadoExpedienteBadge({
  estado,
}: {
  estado: EstadoExpediente;
}) {
  if (estado === "activo") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-bg px-2.5 py-0.5 text-xs font-semibold text-success-fg">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>activo</span>
      </span>
    );
  }
  if (estado === "en seguimiento") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-info-border bg-info-bg px-2.5 py-0.5 text-xs font-semibold text-info-fg">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>en seguimiento</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>cerrado</span>
    </span>
  );
}

export function TipoAtencionBadge({ tipo }: { tipo: TipoAtencion }) {
  if (tipo === "crisis") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-border bg-danger-bg px-2.5 py-0.5 text-xs font-semibold text-danger-fg">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>crisis</span>
      </span>
    );
  }
  if (tipo === "primera vez") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-info-border bg-info-bg px-2.5 py-0.5 text-xs font-semibold text-info-fg">
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>primera vez</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-border bg-warning-bg px-2.5 py-0.5 text-xs font-semibold text-warning-fg">
      <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>seguimiento</span>
    </span>
  );
}

export function EstadoMedidaBadge({ estado }: { estado: EstadoMedida }) {
  if (estado === "vigente") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-bg px-2 py-0.5 text-xs font-semibold text-success-fg">
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>vigente</span>
      </span>
    );
  }
  if (estado === "prorrogada") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-xs font-semibold text-warning-fg">
        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>prorrogada</span>
      </span>
    );
  }
  if (estado === "vencida") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-danger-border bg-danger-bg px-2 py-0.5 text-xs font-semibold text-danger-fg">
        <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>vencida</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
      <FileCheck2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>finalizada</span>
    </span>
  );
}
