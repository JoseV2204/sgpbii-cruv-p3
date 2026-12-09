"use client";

import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Paperclip,
  Printer,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  EstadoExpedienteBadge,
  EstadoMedidaBadge,
  TipoAtencionBadge,
} from "@/components/EstadoBadge";
import { VistaPreviaDocumento } from "@/components/VistaPreviaDocumento";
import { formatearFechaDDMMYYYY } from "@/components/utils/fechas";
import type {
  AtencionDetalleCompleto,
  DocumentoMedicoRecord,
} from "@/lib/repositories/atenciones.repo";
import {
  MENSAJES_ERROR,
  TIPOS_DOCUMENTO,
  documentoMedicoMetaSchema,
  obtenerFechaHoyPanama,
  validarArchivoMetadata,
} from "@/lib/validation/sgpbii";

interface DetalleAtencionClientProps {
  initialData: AtencionDetalleCompleto;
}

export function DetalleAtencionClient({
  initialData,
}: DetalleAtencionClientProps) {
  const router = useRouter();
  const { atencion, expediente, beneficiario, medidas } = initialData;
  const hoyPanama = obtenerFechaHoyPanama();

  const [documentos, setDocumentos] = useState<DocumentoMedicoRecord[]>(
    initialData.documentos,
  );
  const [docActivo, setDocActivo] = useState<DocumentoMedicoRecord | null>(
    null,
  );
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Formulario adjunto adicional
  const [institucionEmisora, setInstitucionEmisora] = useState("");
  const [tipoDocumento, setTipoDocumento] = useState("");
  const [fechaEmision, setFechaEmision] = useState("");
  const [diagnosticoCertificado, setDiagnosticoCertificado] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const resumenErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    previewUrlRef.current = previewUrl;
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  function revocarPreviewActual() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }

  function abrirVisor(doc: DocumentoMedicoRecord) {
    setDocActivo(doc);
    requestAnimationFrame(() => {
      if (dialogRef.current && !dialogRef.current.open) {
        dialogRef.current.showModal();
      }
    });
  }

  function cerrarVisor() {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    setDocActivo(null);
  }

  function limpiarError(clave: string) {
    setErroresCampo((prev) => {
      if (!prev[clave]) return prev;
      const copia = { ...prev };
      delete copia[clave];
      return copia;
    });
  }

  function manejarSeleccionArchivo(e: ChangeEvent<HTMLInputElement>) {
    const seleccionado = e.target.files?.[0] ?? null;
    revocarPreviewActual();
    setMensajeExito(null);

    if (!seleccionado) {
      setArchivo(null);
      return;
    }

    const validacion = validarArchivoMetadata({
      name: seleccionado.name,
      type: seleccionado.type,
      size: seleccionado.size,
    });

    if (!validacion.ok) {
      setArchivo(null);
      e.target.value = "";
      setErroresCampo((prev) => ({
        ...prev,
        archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO,
      }));
      setErrorGeneral(MENSAJES_ERROR.ARCHIVO_INVALIDO);
      return;
    }

    limpiarError("archivo");
    setErrorGeneral(null);
    setArchivo(seleccionado);
    const nuevaUrl = URL.createObjectURL(seleccionado);
    previewUrlRef.current = nuevaUrl;
    setPreviewUrl(nuevaUrl);
  }

  async function manejarSubmitDocumento(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setMensajeExito(null);

    const metaRes = documentoMedicoMetaSchema.safeParse({
      institucion_emisora: institucionEmisora,
      tipo_documento: tipoDocumento,
      fecha_emision: fechaEmision,
      diagnostico_certificado: diagnosticoCertificado,
    });

    const nuevos: Record<string, string> = {};
    if (!metaRes.success) {
      for (const issue of metaRes.error.issues) {
        const clave = String(issue.path[0] || "documento");
        if (!nuevos[clave]) nuevos[clave] = issue.message;
      }
    }

    if (!archivo) {
      nuevos.archivo = MENSAJES_ERROR.ARCHIVO_INVALIDO;
    } else {
      const valArchivo = validarArchivoMetadata({
        name: archivo.name,
        type: archivo.type,
        size: archivo.size,
      });
      if (!valArchivo.ok) {
        nuevos.archivo = MENSAJES_ERROR.ARCHIVO_INVALIDO;
      }
    }

    if (Object.keys(nuevos).length > 0) {
      setErroresCampo(nuevos);
      setErrorGeneral(
        Object.values(nuevos)[0] ||
          "Revise los datos del documento médico a adjuntar",
      );
      requestAnimationFrame(() => resumenErrorRef.current?.focus());
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);

    try {
      const formData = new FormData();
      formData.set("institucion_emisora", institucionEmisora.trim());
      formData.set("tipo_documento", tipoDocumento);
      formData.set("fecha_emision", fechaEmision);
      formData.set("diagnostico_certificado", diagnosticoCertificado.trim());
      if (archivo) {
        formData.set("archivo", archivo);
      }

      const res = await fetch(
        `/api/atenciones/${encodeURIComponent(atencion.num_atencion)}/documentos`,
        {
          method: "POST",
          body: formData,
        },
      );

      const data = (await res.json().catch(() => null)) as {
        documento?: DocumentoMedicoRecord;
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (!res.ok || !data?.documento) {
        setErroresCampo(data?.fieldErrors ?? {});
        setErrorGeneral(
          data?.error || "No se pudo adjuntar el documento médico",
        );
        requestAnimationFrame(() => resumenErrorRef.current?.focus());
        return;
      }

      const nuevoDoc = data.documento;
      setDocumentos((prev) => [nuevoDoc, ...prev]);
      setInstitucionEmisora("");
      setTipoDocumento("");
      setFechaEmision("");
      setDiagnosticoCertificado("");
      setArchivo(null);
      revocarPreviewActual();
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setErroresCampo({});
      form.reset();
      setMensajeExito(
        `Documento médico ${nuevoDoc.num_documento} adjuntado correctamente.`,
      );
      router.refresh();
    } catch {
      setErrorGeneral(
        "No se pudo conectar con el servidor para adjuntar el documento",
      );
      requestAnimationFrame(() => resumenErrorRef.current?.focus());
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/expedientes/${encodeURIComponent(expediente.num_expediente)}`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-muted"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Volver</span>
        </Link>

        <Link
          href={`/atenciones/${encodeURIComponent(atencion.num_atencion)}/certificacion`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-up-navy-hover"
        >
          <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Imprimir constancia</span>
        </Link>
      </div>

      {/* Datos Completos de la Atención */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Detalle de Atención
            </p>
            <h1 className="font-mono text-xl font-bold text-up-navy sm:text-2xl">
              {atencion.num_atencion}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TipoAtencionBadge tipo={atencion.tipo_atencion} />
            <EstadoExpedienteBadge estado={expediente.estado} />
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Fecha de atención
            </dt>
            <dd className="mt-0.5 flex items-center gap-1.5 font-mono font-semibold text-ink">
              <Calendar
                className="h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <span>{formatearFechaDDMMYYYY(atencion.fecha_atencion)}</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Requiere certificación
            </dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {atencion.requiere_certificacion === 1 ? "Sí" : "No"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Expediente
            </dt>
            <dd className="mt-0.5 font-mono font-semibold text-up-navy">
              {expediente.num_expediente} ({expediente.dias_activo} días activo)
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Beneficiario(a)
            </dt>
            <dd className="mt-0.5 font-semibold text-ink">
              {beneficiario.primer_nombre} {beneficiario.primer_apellido}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Cédula y población
            </dt>
            <dd className="mt-0.5 text-ink">
              <span className="font-mono font-semibold">
                {beneficiario.cedula}
              </span>{" "}
              — {beneficiario.tipo_poblacion} ({beneficiario.edad} años)
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Teléfonos
            </dt>
            <dd className="mt-0.5 font-mono text-xs text-ink-secondary">
              {beneficiario.telefonos.length > 0
                ? beneficiario.telefonos.join(", ")
                : "Sin teléfonos registrados"}
            </dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Observaciones de la atención
            </dt>
            <dd className="mt-1 rounded-md border border-slate-200 bg-surface-muted/50 p-3 text-ink">
              {atencion.observaciones}
            </dd>
          </div>
        </dl>
      </section>

      {/* Tabla de Medidas Aplicadas con dias_vigencia SQL */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h2
          id="titulo-medidas-p05"
          className="mb-4 text-base font-bold text-ink sm:text-lg"
        >
          Medidas de bienestar aplicadas
        </h2>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="titulo-medidas-p05"
          className="table-wrapper"
        >
          <table className="responsive-table text-left text-sm">
            <thead className="bg-surface-muted text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              <tr>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Código
                </th>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Medida de Bienestar
                </th>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Inicio
                </th>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Vencimiento
                </th>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Vigencia (días)
                </th>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Horas Otorgadas
                </th>
                <th
                  scope="col"
                  className="border-b border-border-subtle px-3 py-3"
                >
                  Estado
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {medidas.map((m) => (
                <tr key={m.cod_medida} className="hover:bg-slate-50">
                  <th
                    scope="row"
                    className="px-3 py-3 font-mono text-xs font-bold text-up-navy sm:text-sm"
                  >
                    {m.cod_medida}
                  </th>
                  <td
                    data-label="Medida de Bienestar"
                    className="px-3 py-3 font-medium text-ink"
                  >
                    {m.nombre_medida}
                  </td>
                  <td
                    data-label="Inicio"
                    className="px-3 py-3 font-mono text-xs text-ink-secondary sm:text-sm"
                  >
                    {formatearFechaDDMMYYYY(m.fecha_inicio)}
                  </td>
                  <td
                    data-label="Vencimiento"
                    className="px-3 py-3 font-mono text-xs text-ink-secondary sm:text-sm"
                  >
                    {formatearFechaDDMMYYYY(m.fecha_vencimiento)}
                  </td>
                  <td
                    data-label="Vigencia (días)"
                    className="px-3 py-3 font-semibold text-ink"
                  >
                    {m.dias_vigencia} días
                  </td>
                  <td
                    data-label="Horas Otorgadas"
                    className="px-3 py-3 font-mono font-semibold text-ink"
                  >
                    {m.horas_otorgadas} h
                  </td>
                  <td data-label="Estado" className="px-3 py-3">
                    <EstadoMedidaBadge estado={m.estado_medida} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Documentos Médicos Adjuntos */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink sm:text-lg">
            <Paperclip className="h-5 w-5 text-up-navy" aria-hidden="true" />
            <span>Documentos médicos adjuntos ({documentos.length})</span>
          </h2>
        </div>

        {documentos.length === 0 ? (
          <p className="rounded-md border border-border-subtle bg-surface-muted px-4 py-6 text-center text-sm text-ink-secondary">
            Esta atención aún no tiene documentos médicos adjuntos.
          </p>
        ) : (
          <ul className="space-y-3">
            {documentos.map((doc) => (
              <li
                key={doc.num_documento}
                className="flex flex-col justify-between gap-4 rounded-md border border-border-subtle bg-surface-muted/40 p-4 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText
                      className="h-4 w-4 text-up-navy"
                      aria-hidden="true"
                    />
                    <span className="font-mono text-sm font-bold text-up-navy">
                      {doc.num_documento}
                    </span>
                    <span className="rounded-full border border-info-border bg-info-bg px-2.5 py-0.5 text-xs font-semibold text-info-fg">
                      {doc.tipo_documento}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-ink">
                    {doc.institucion_emisora} — Emisión:{" "}
                    <span className="font-mono">
                      {formatearFechaDDMMYYYY(doc.fecha_emision)}
                    </span>
                  </p>
                  <p className="text-sm text-ink-secondary">
                    Diagnóstico: {doc.diagnostico_certificado}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => abrirVisor(doc)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-up-navy bg-surface px-3.5 py-2 text-xs font-semibold text-up-navy hover:bg-up-tint sm:text-sm"
                  >
                    <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Vista previa</span>
                  </button>

                  <a
                    href={`/api/documentos/${encodeURIComponent(doc.num_documento)}/archivo?download=1`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-up-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-up-navy-hover sm:text-sm"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Descargar</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Formulario para Adjuntar Documento Médico Adicional */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h2 className="text-base font-bold text-ink sm:text-lg">
          Adjuntar documento médico de respaldo
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Agregue un certificado médico, epicrisis o carné SENADIS en formato
          PDF, JPG o PNG (máximo 5 MB). Los campos marcados con{" "}
          <span className="text-danger-fg">*</span> son obligatorios.
        </p>

        {mensajeExito && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-start gap-2.5 rounded-md border border-success-border bg-success-bg px-4 py-3 text-sm font-semibold text-success-fg"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{mensajeExito}</span>
          </div>
        )}

        {errorGeneral && (
          <div
            ref={resumenErrorRef}
            role="alert"
            tabIndex={-1}
            className="mt-4 flex items-start gap-2.5 rounded-md border border-danger-border bg-danger-bg px-4 py-3 text-sm font-semibold text-danger-fg"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{errorGeneral}</span>
          </div>
        )}

        <form
          onSubmit={manejarSubmitDocumento}
          noValidate
          className="mt-5 space-y-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="p05_institucion_emisora"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Institución emisora{" "}
                <span aria-hidden="true" className="text-danger-fg">
                  *
                </span>
              </label>
              <input
                id="p05_institucion_emisora"
                name="institucion_emisora"
                type="text"
                required
                maxLength={100}
                value={institucionEmisora}
                onChange={(e) => {
                  setInstitucionEmisora(e.target.value);
                  limpiarError("institucion_emisora");
                }}
                placeholder="Ej. Caja de Seguro Social (CSS)"
                aria-invalid={
                  erroresCampo.institucion_emisora ? "true" : "false"
                }
                aria-describedby={
                  erroresCampo.institucion_emisora
                    ? "err-p05-institucion"
                    : undefined
                }
                className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                  erroresCampo.institucion_emisora
                    ? "user-invalid-fallback"
                    : ""
                }`}
              />
              {erroresCampo.institucion_emisora && (
                <p id="err-p05-institucion" className="error-msg">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{erroresCampo.institucion_emisora}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="p05_tipo_documento"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Tipo de documento{" "}
                <span aria-hidden="true" className="text-danger-fg">
                  *
                </span>
              </label>
              <select
                id="p05_tipo_documento"
                name="tipo_documento"
                required
                value={tipoDocumento}
                onChange={(e) => {
                  setTipoDocumento(e.target.value);
                  limpiarError("tipo_documento");
                }}
                aria-invalid={erroresCampo.tipo_documento ? "true" : "false"}
                aria-describedby={
                  erroresCampo.tipo_documento ? "err-p05-tipo-doc" : undefined
                }
                className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                  erroresCampo.tipo_documento ? "user-invalid-fallback" : ""
                }`}
              >
                <option value="" disabled>
                  Seleccione tipo de documento...
                </option>
                {TIPOS_DOCUMENTO.map((td) => (
                  <option key={td} value={td}>
                    {td}
                  </option>
                ))}
              </select>
              {erroresCampo.tipo_documento && (
                <p id="err-p05-tipo-doc" className="error-msg">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{erroresCampo.tipo_documento}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="p05_fecha_emision"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Fecha de emisión{" "}
                <span aria-hidden="true" className="text-danger-fg">
                  *
                </span>
              </label>
              <input
                id="p05_fecha_emision"
                name="fecha_emision"
                type="date"
                required
                max={hoyPanama}
                value={fechaEmision}
                onChange={(e) => {
                  setFechaEmision(e.target.value);
                  limpiarError("fecha_emision");
                }}
                aria-invalid={erroresCampo.fecha_emision ? "true" : "false"}
                aria-describedby={
                  erroresCampo.fecha_emision
                    ? "err-p05-fecha-emision"
                    : undefined
                }
                className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                  erroresCampo.fecha_emision ? "user-invalid-fallback" : ""
                }`}
              />
              {erroresCampo.fecha_emision && (
                <p id="err-p05-fecha-emision" className="error-msg">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{erroresCampo.fecha_emision}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="p05_diagnostico_certificado"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Diagnóstico certificado{" "}
                <span aria-hidden="true" className="text-danger-fg">
                  *
                </span>
              </label>
              <input
                id="p05_diagnostico_certificado"
                name="diagnostico_certificado"
                type="text"
                required
                maxLength={200}
                value={diagnosticoCertificado}
                onChange={(e) => {
                  setDiagnosticoCertificado(e.target.value);
                  limpiarError("diagnostico_certificado");
                }}
                placeholder="Diagnóstico médico certificado"
                aria-invalid={
                  erroresCampo.diagnostico_certificado ? "true" : "false"
                }
                aria-describedby={
                  erroresCampo.diagnostico_certificado
                    ? "err-p05-diagnostico"
                    : undefined
                }
                className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                  erroresCampo.diagnostico_certificado
                    ? "user-invalid-fallback"
                    : ""
                }`}
              />
              {erroresCampo.diagnostico_certificado && (
                <p id="err-p05-diagnostico" className="error-msg">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{erroresCampo.diagnostico_certificado}</span>
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="p05_archivo"
              className="mb-1.5 block text-sm font-semibold text-ink"
            >
              Archivo de respaldo (PDF, JPG o PNG, máx. 5 MB){" "}
              <span aria-hidden="true" className="text-danger-fg">
                *
              </span>
            </label>
            <input
              ref={fileInputRef}
              id="p05_archivo"
              name="archivo"
              type="file"
              required
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={manejarSeleccionArchivo}
              aria-invalid={erroresCampo.archivo ? "true" : "false"}
              aria-describedby={
                erroresCampo.archivo ? "err-p05-archivo" : undefined
              }
              className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-up-tint file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-up-navy ${
                erroresCampo.archivo ? "user-invalid-fallback" : ""
              }`}
            />
            {erroresCampo.archivo && (
              <p id="err-p05-archivo" className="error-msg">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{erroresCampo.archivo}</span>
              </p>
            )}
          </div>

          {previewUrl && archivo && (
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-sm font-bold text-ink">
                Vista previa inmediata del archivo seleccionado
              </h3>
              <VistaPreviaDocumento
                url={previewUrl}
                nombreArchivo={archivo.name}
                mimeType={archivo.type}
                titulo={`Vista previa de ${archivo.name}`}
              />
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={enviando}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-up-navy px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-up-navy-hover disabled:cursor-wait disabled:opacity-70"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {enviando
                  ? "Adjuntando documento..."
                  : "Adjuntar documento médico"}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Modal nativo <dialog> para Vista Previa de Documentos */}
      <dialog
        ref={dialogRef}
        aria-labelledby="visor-doc-titulo"
        onClose={() => setDocActivo(null)}
        className="w-full"
      >
        {docActivo && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-muted px-5 py-3.5">
              <div>
                <h1 id="visor-doc-titulo" className="text-base font-bold text-ink">
                  {docActivo.num_documento} — {docActivo.tipo_documento}
                </h1>
                <p className="text-xs text-ink-muted">
                  {docActivo.institucion_emisora} (
                  {formatearFechaDDMMYYYY(docActivo.fecha_emision)})
                </p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={cerrarVisor}
                aria-label="Cerrar vista previa"
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-md border border-border-input bg-surface text-ink hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5">
              <VistaPreviaDocumento
                url={`/api/documentos/${encodeURIComponent(docActivo.num_documento)}/archivo`}
                nombreArchivo={docActivo.archivo_adjunto}
                titulo={`Vista previa de ${docActivo.num_documento}`}
                alturaClase="h-[65dvh]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface-muted px-5 py-3">
              <a
                href={`/api/documentos/${encodeURIComponent(docActivo.num_documento)}/archivo?download=1`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Descargar archivo</span>
              </a>
              <button
                type="button"
                onClick={cerrarVisor}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-slate-100"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
