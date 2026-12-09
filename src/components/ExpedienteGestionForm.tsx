"use client";

import { ArrowLeft, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import type { ExpedienteGestionItem } from "@/lib/repositories/expedientes.repo";
import {
  ESTADOS_EXPEDIENTE,
  MOTIVOS_CIERRE,
  TIPOS_POBLACION,
  VIAS_INGRESO,
  type ExpedienteGestionInput,
} from "@/lib/validation/sgpbii";

const HOY_PANAMA = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Panama", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

const BASE: ExpedienteGestionInput = {
  cedula: "", primer_nombre: "", primer_apellido: "", tipo_poblacion: "Estudiante",
  correo: "", direccion: "", fecha_nac: "", telefonos: [""], fecha_apertura: HOY_PANAMA,
  estado: "activo", motivo_cierre: null, via_ingreso: "demanda espontanea",
};

const controlClass = "min-h-11 w-full rounded-md border border-border-input bg-surface px-3 py-2 text-base text-ink";
const labelClass = "mb-1 block text-sm font-semibold text-ink";

export function ExpedienteGestionForm({ initialData }: { initialData?: ExpedienteGestionItem }) {
  const router = useRouter();
  const editando = Boolean(initialData);
  const [form, setForm] = useState<ExpedienteGestionInput>(initialData ? {
    cedula: initialData.cedula, primer_nombre: initialData.primer_nombre,
    primer_apellido: initialData.primer_apellido, tipo_poblacion: initialData.tipo_poblacion,
    correo: initialData.correo, direccion: initialData.direccion, fecha_nac: initialData.fecha_nac,
    telefonos: initialData.telefonos.length ? initialData.telefonos : [""],
    fecha_apertura: initialData.fecha_apertura, estado: initialData.estado,
    motivo_cierre: initialData.motivo_cierre, via_ingreso: initialData.via_ingreso,
  } : BASE);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [telefonosTexto, setTelefonosTexto] = useState((initialData?.telefonos ?? []).join(", "));
  const errores = useMemo(() => Object.entries(fieldErrors), [fieldErrors]);

  function actualizar<K extends keyof ExpedienteGestionInput>(campo: K, valor: ExpedienteGestionInput[K]) {
    setForm((actual) => ({ ...actual, [campo]: valor }));
    setFieldErrors((actual) => ({ ...actual, [campo]: "" }));
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGuardando(true);
    setError("");
    setFieldErrors({});
    const payload = {
      ...form,
      telefonos: telefonosTexto.split(",").map((valor) => valor.trim()).filter(Boolean),
      motivo_cierre: form.estado === "cerrado" ? form.motivo_cierre : null,
    };
    try {
      const url = editando
        ? `/api/expedientes/${encodeURIComponent(initialData!.num_expediente)}`
        : "/api/expedientes";
      const response = await fetch(url, {
        method: editando ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null) as {
        error?: string; fieldErrors?: Record<string, string>; num_expediente?: string;
      } | null;
      if (!response.ok) {
        setError(body?.error ?? "No se pudo guardar el expediente. Revise los datos e inténtelo de nuevo.");
        setFieldErrors(body?.fieldErrors ?? {});
        const primero = Object.keys(body?.fieldErrors ?? {})[0];
        if (primero) document.getElementById(`campo-${primero}`)?.focus();
        return;
      }
      router.push(`/expedientes/gestion?resultado=${editando ? "actualizado" : "creado"}`);
      router.refresh();
    } catch {
      setError("No se pudo conectar con el sistema. Sus datos permanecen en el formulario; vuelva a intentar.");
    } finally {
      setGuardando(false);
    }
  }

  const fieldError = (key: string) => fieldErrors[key];

  return (
    <form noValidate onSubmit={guardar} className="space-y-6">
      {error && <div role="alert" tabIndex={-1} className="rounded-md border border-danger-border bg-danger-bg p-4 text-sm text-danger-fg"><h2 className="font-bold">No se pudo guardar el expediente</h2><p className="mt-1">{error}</p>{errores.some(([, mensaje]) => mensaje) && <ul className="mt-2 list-inside list-disc">{errores.filter(([, mensaje]) => mensaje).map(([campo, mensaje]) => <li key={campo}><a className="underline" href={`#campo-${campo}`}>{mensaje}</a></li>)}</ul>}</div>}

      <section aria-labelledby="datos-beneficiario" className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h2 id="datos-beneficiario" className="text-lg font-bold text-ink">Datos del beneficiario</h2>
        <p className="mt-1 text-sm text-ink-secondary">Los campos marcados con * son obligatorios. Los valores se validan antes de guardarse.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="campo-cedula" className={labelClass}>Cédula *</label><p id="ayuda-cedula" className="mb-1 text-xs text-ink-muted">Formato panameño, por ejemplo 9-745-1120.</p><input id="campo-cedula" name="cedula" inputMode="numeric" autoComplete="off" spellCheck={false} required readOnly={editando} aria-describedby={fieldError("cedula") ? "error-cedula" : "ayuda-cedula"} aria-invalid={Boolean(fieldError("cedula"))} className={`${controlClass} ${editando ? "bg-surface-muted" : ""}`} value={form.cedula} onChange={(e) => actualizar("cedula", e.target.value)} />{fieldError("cedula") && <p id="error-cedula" className="error-msg">{fieldError("cedula")}</p>}</div>
          <div><label htmlFor="campo-tipo_poblacion" className={labelClass}>Tipo de población *</label><select id="campo-tipo_poblacion" required className={controlClass} value={form.tipo_poblacion} onChange={(e) => actualizar("tipo_poblacion", e.target.value as ExpedienteGestionInput["tipo_poblacion"])}>{TIPOS_POBLACION.map((v) => <option key={v}>{v}</option>)}</select></div>
          <div><label htmlFor="campo-primer_nombre" className={labelClass}>Primer nombre *</label><input id="campo-primer_nombre" required maxLength={50} autoComplete="given-name" className={controlClass} value={form.primer_nombre} onChange={(e) => actualizar("primer_nombre", e.target.value)} />{fieldError("primer_nombre") && <p className="error-msg">{fieldError("primer_nombre")}</p>}</div>
          <div><label htmlFor="campo-primer_apellido" className={labelClass}>Primer apellido *</label><input id="campo-primer_apellido" required maxLength={50} autoComplete="family-name" className={controlClass} value={form.primer_apellido} onChange={(e) => actualizar("primer_apellido", e.target.value)} />{fieldError("primer_apellido") && <p className="error-msg">{fieldError("primer_apellido")}</p>}</div>
          <div><label htmlFor="campo-correo" className={labelClass}>Correo electrónico *</label><input id="campo-correo" type="email" required maxLength={100} autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={controlClass} value={form.correo} onChange={(e) => actualizar("correo", e.target.value)} />{fieldError("correo") && <p className="error-msg">{fieldError("correo")}</p>}</div>
          <div><label htmlFor="campo-telefonos" className={labelClass}>Teléfonos *</label><p id="ayuda-telefonos" className="mb-1 text-xs text-ink-muted">Separe varios números con coma.</p><input id="campo-telefonos" inputMode="tel" autoComplete="tel" required aria-describedby="ayuda-telefonos" className={controlClass} value={telefonosTexto} onChange={(e) => setTelefonosTexto(e.target.value)} />{fieldError("telefonos") && <p className="error-msg">{fieldError("telefonos")}</p>}</div>
          <div><label htmlFor="campo-fecha_nac" className={labelClass}>Fecha de nacimiento *</label><input id="campo-fecha_nac" type="date" required max={HOY_PANAMA} autoComplete="bday" className={controlClass} value={form.fecha_nac} onChange={(e) => actualizar("fecha_nac", e.target.value)} />{fieldError("fecha_nac") && <p className="error-msg">{fieldError("fecha_nac")}</p>}</div>
          <div><label htmlFor="campo-direccion" className={labelClass}>Dirección *</label><input id="campo-direccion" required maxLength={150} autoComplete="street-address" className={controlClass} value={form.direccion} onChange={(e) => actualizar("direccion", e.target.value)} />{fieldError("direccion") && <p className="error-msg">{fieldError("direccion")}</p>}</div>
        </div>
      </section>

      <section aria-labelledby="datos-expediente" className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h2 id="datos-expediente" className="text-lg font-bold text-ink">Datos del expediente</h2>
        <p className="mt-1 text-sm text-ink-secondary">El número se asigna automáticamente al crear el expediente.</p>
        {editando && <p className="mt-3 rounded-md bg-surface-muted px-3 py-2 text-sm text-ink-secondary">N.º <span className="font-mono font-semibold text-up-navy">{initialData!.num_expediente}</span> · Cédula e identificadores se conservan para proteger los vínculos del historial.</p>}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="campo-fecha_apertura" className={labelClass}>Fecha de apertura *</label><input id="campo-fecha_apertura" type="date" required max={HOY_PANAMA} className={controlClass} value={form.fecha_apertura} onChange={(e) => actualizar("fecha_apertura", e.target.value)} />{fieldError("fecha_apertura") && <p className="error-msg">{fieldError("fecha_apertura")}</p>}</div>
          <div><label htmlFor="campo-via_ingreso" className={labelClass}>Vía de ingreso *</label><select id="campo-via_ingreso" required className={controlClass} value={form.via_ingreso} onChange={(e) => actualizar("via_ingreso", e.target.value as ExpedienteGestionInput["via_ingreso"])}>{VIAS_INGRESO.map((v) => <option key={v} value={v}>{v === "admision" ? "Admisión" : v === "demanda espontanea" ? "Demanda espontánea" : v[0].toUpperCase() + v.slice(1)}</option>)}</select></div>
          <div><label htmlFor="campo-estado" className={labelClass}>Estado *</label><select id="campo-estado" required className={controlClass} value={form.estado} onChange={(e) => { const estado = e.target.value as ExpedienteGestionInput["estado"]; setForm((prev) => ({ ...prev, estado, motivo_cierre: estado === "cerrado" ? prev.motivo_cierre : null })); }}>{ESTADOS_EXPEDIENTE.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}</select></div>
          {form.estado === "cerrado" && <div><label htmlFor="campo-motivo_cierre" className={labelClass}>Motivo de cierre *</label><select id="campo-motivo_cierre" required className={controlClass} value={form.motivo_cierre ?? ""} onChange={(e) => actualizar("motivo_cierre", (e.target.value || null) as ExpedienteGestionInput["motivo_cierre"])}><option value="">Seleccione el motivo</option>{MOTIVOS_CIERRE.map((v) => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}</select>{fieldError("motivo_cierre") && <p className="error-msg">{fieldError("motivo_cierre")}</p>}</div>}
        </div>
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Link href="/expedientes/gestion" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-subtle bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Cancelar</Link>
        <button type="submit" disabled={guardando} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-up-navy px-5 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover disabled:cursor-wait disabled:opacity-70"><Save className="h-4 w-4" aria-hidden="true" />{guardando ? "Guardando…" : editando ? "Guardar cambios" : "Crear expediente"}</button>
      </div>
    </form>
  );
}
