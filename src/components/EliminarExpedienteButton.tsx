"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

export function EliminarExpedienteButton({ numExpediente, tieneHistorial }: { numExpediente: string; tieneHistorial: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState("");

  async function eliminar() {
    setEliminando(true);
    setError("");
    try {
      const response = await fetch(`/api/expedientes/${encodeURIComponent(numExpediente)}`, { method: "DELETE" });
      const body = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) { setError(body?.error ?? "No se pudo eliminar el expediente."); return; }
      dialogRef.current?.close();
      router.refresh();
    } catch {
      setError("No se pudo conectar con el sistema. Inténtelo de nuevo.");
    } finally {
      setEliminando(false);
    }
  }

  return <>
    {tieneHistorial ? <span className="text-xs text-ink-muted">Con historial, protegido</span> : <button type="button" className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-danger-border px-3 py-2 text-sm font-semibold text-danger-fg hover:bg-danger-bg" onClick={() => { setError(""); dialogRef.current?.showModal(); }}> <Trash2 className="h-4 w-4" aria-hidden="true" />Eliminar</button>}
    <dialog ref={dialogRef} aria-labelledby={`titulo-eliminar-${numExpediente}`} aria-describedby={`detalle-eliminar-${numExpediente}`} className="m-auto w-[min(92vw,32rem)] rounded-lg border border-border-subtle bg-surface p-0 text-ink shadow-2xl backdrop:bg-slate-950/50">
      <div className="p-6"><h2 id={`titulo-eliminar-${numExpediente}`} className="text-lg font-bold">¿Eliminar el expediente {numExpediente}?</h2><p id={`detalle-eliminar-${numExpediente}`} className="mt-2 text-sm text-ink-secondary">Esta acción no se puede deshacer. Solo se permite para expedientes sin atenciones ni informes sociales; la aplicación protege cualquier historial registrado.</p>
        {error && <p role="alert" className="error-msg mt-3">{error}</p>}
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><button type="button" disabled={eliminando} onClick={() => dialogRef.current?.close()} className="min-h-11 rounded-md border border-border-subtle px-4 py-2 text-sm font-semibold hover:bg-surface-muted">Cancelar</button><button type="button" disabled={eliminando} onClick={() => void eliminar()} className="min-h-11 rounded-md bg-danger-fg px-4 py-2 text-sm font-semibold text-white hover:bg-red-900 disabled:opacity-70">{eliminando ? "Eliminando…" : "Sí, eliminar expediente"}</button></div>
      </div>
    </dialog>
  </>;
}
