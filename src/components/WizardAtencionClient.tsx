"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  Plus,
  Save,
  Trash2,
  Upload,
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
import { VistaPreviaDocumento } from "@/components/VistaPreviaDocumento";
import { sumarDiasFechaISO } from "@/components/utils/fechas";
import type { MedidaCatalogoItem } from "@/lib/repositories/atenciones.repo";
import type { HistorialExpedienteResult } from "@/lib/repositories/expedientes.repo";
import {
  ESTADOS_MEDIDA,
  type EstadoMedida,
  MENSAJES_ERROR,
  TIPOS_ATENCION,
  TIPOS_DOCUMENTO,
  documentoMedicoMetaSchema,
  obtenerFechaHoyPanama,
  paso1AtencionSchema,
  paso2MedidasSchema,
  validarArchivoMetadata,
} from "@/lib/validation/sgpbii";

interface FilaMedidaForm {
  id: string;
  cod_medida: string;
  fecha_inicio: string;
  fecha_vencimiento: string;
  horas_otorgadas: string;
  estado_medida: EstadoMedida;
}

interface WizardAtencionClientProps {
  expedienteDetalle: HistorialExpedienteResult;
  catalogoMedidas: MedidaCatalogoItem[];
}

export function WizardAtencionClient({
  expedienteDetalle,
  catalogoMedidas,
}: WizardAtencionClientProps) {
  const router = useRouter();
  const { beneficiario, expediente } = expedienteDetalle;
  const hoyPanama = obtenerFechaHoyPanama();

  const [pasoActual, setPasoActual] = useState<1 | 2 | 3>(1);

  // Paso 1
  const [fechaAtencion, setFechaAtencion] = useState(hoyPanama);
  const [tipoAtencion, setTipoAtencion] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [requiereCertificacion, setRequiereCertificacion] = useState<"1" | "0">(
    "1",
  );

  // Paso 2
  const contadorFilasRef = useRef(1);
  const [medidas, setMedidas] = useState<FilaMedidaForm[]>([
    {
      id: "fila-1",
      cod_medida: "",
      fecha_inicio: hoyPanama,
      fecha_vencimiento: "",
      horas_otorgadas: "0",
      estado_medida: "vigente",
    },
  ]);

  // Paso 3
  const [adjuntarDocumento, setAdjuntarDocumento] = useState(false);
  const [institucionEmisora, setInstitucionEmisora] = useState("");
  const [tipoDocumento, setTipoDocumento] = useState("");
  const [fechaEmision, setFechaEmision] = useState("");
  const [diagnosticoCertificado, setDiagnosticoCertificado] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Errores y envío
  const [erroresCampo, setErroresCampo] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [anuncioVivo, setAnuncioVivo] = useState("");
  const [enviando, setEnviando] = useState(false);

  const headingPaso1Ref = useRef<HTMLHeadingElement>(null);
  const headingPaso2Ref = useRef<HTMLHeadingElement>(null);
  const headingPaso3Ref = useRef<HTMLHeadingElement>(null);
  const resumenErrorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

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

  function limpiarError(clave: string) {
    setErroresCampo((prev) => {
      if (!prev[clave]) return prev;
      const copia = { ...prev };
      delete copia[clave];
      return copia;
    });
  }

  function enfocarPaso(paso: 1 | 2 | 3) {
    requestAnimationFrame(() => {
      if (paso === 1) headingPaso1Ref.current?.focus();
      if (paso === 2) headingPaso2Ref.current?.focus();
      if (paso === 3) headingPaso3Ref.current?.focus();
    });
  }

  function enfocarResumenError() {
    requestAnimationFrame(() => {
      resumenErrorRef.current?.focus();
    });
  }

  if (expediente.estado === "cerrado") {
    return (
      <div className="space-y-6">
        <Link
          href={`/expedientes/${encodeURIComponent(expediente.num_expediente)}`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-surface-muted"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Volver</span>
        </Link>

        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-danger-border bg-danger-bg p-6 text-danger-fg"
        >
          <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-bold">
              {MENSAJES_ERROR.EXPEDIENTE_CERRADO}
            </h1>
            <p className="mt-1 text-sm">
              El expediente{" "}
              <span className="font-mono font-semibold">
                {expediente.num_expediente}
              </span>{" "}
              se encuentra en estado cerrado y no admite nuevos registros de
              atención.
            </p>
          </div>
        </div>
      </div>
    );
  }

  function validarPaso1(): boolean {
    const res = paso1AtencionSchema.safeParse({
      fecha_atencion: fechaAtencion,
      tipo_atencion: tipoAtencion,
      observaciones,
      requiere_certificacion: requiereCertificacion,
    });

    if (res.success) {
      setErroresCampo((prev) => {
        const copia = { ...prev };
        delete copia.fecha_atencion;
        delete copia.tipo_atencion;
        delete copia.observaciones;
        delete copia.requiere_certificacion;
        return copia;
      });
      setErrorGeneral(null);
      return true;
    }

    const nuevos: Record<string, string> = {};
    for (const issue of res.error.issues) {
      const clave = String(issue.path[0] || "paso1");
      if (!nuevos[clave]) nuevos[clave] = issue.message;
    }
    setErroresCampo((prev) => ({ ...prev, ...nuevos }));
    const primerMensaje =
      res.error.issues[0]?.message ||
      "Complete los campos obligatorios del Paso 1";
    setErrorGeneral(primerMensaje);
    setAnuncioVivo(primerMensaje);
    enfocarResumenError();
    return false;
  }

  function validarPaso2(): boolean {
    const payload = {
      medidas: medidas.map((m) => ({
        cod_medida: m.cod_medida,
        fecha_inicio: m.fecha_inicio,
        fecha_vencimiento: m.fecha_vencimiento,
        horas_otorgadas: m.horas_otorgadas,
        estado_medida: m.estado_medida,
      })),
    };

    const res = paso2MedidasSchema.safeParse(payload);
    if (res.success) {
      setErroresCampo((prev) => {
        const copia = { ...prev };
        for (const k of Object.keys(copia)) {
          if (k.startsWith("medidas")) delete copia[k];
        }
        return copia;
      });
      setErrorGeneral(null);
      return true;
    }

    const nuevos: Record<string, string> = {};
    for (const issue of res.error.issues) {
      const clave = issue.path.join(".");
      if (!nuevos[clave]) nuevos[clave] = issue.message;
    }

    setErroresCampo((prev) => {
      const copia = { ...prev };
      for (const k of Object.keys(copia)) {
        if (k.startsWith("medidas")) delete copia[k];
      }
      return { ...copia, ...nuevos };
    });

    const primerMensaje =
      res.error.issues[0]?.message ||
      "Revise las medidas de bienestar asignadas en el Paso 2";
    setErrorGeneral(primerMensaje);
    setAnuncioVivo(primerMensaje);
    enfocarResumenError();
    return false;
  }

  function validarPaso3(): boolean {
    if (!adjuntarDocumento) {
      setErroresCampo((prev) => {
        const copia = { ...prev };
        delete copia.institucion_emisora;
        delete copia.tipo_documento;
        delete copia.fecha_emision;
        delete copia.diagnostico_certificado;
        delete copia.archivo;
        return copia;
      });
      setErrorGeneral(null);
      return true;
    }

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

    if (Object.keys(nuevos).length === 0) {
      setErroresCampo((prev) => {
        const copia = { ...prev };
        delete copia.institucion_emisora;
        delete copia.tipo_documento;
        delete copia.fecha_emision;
        delete copia.diagnostico_certificado;
        delete copia.archivo;
        return copia;
      });
      setErrorGeneral(null);
      return true;
    }

    setErroresCampo((prev) => ({ ...prev, ...nuevos }));
    const primerMensaje =
      Object.values(nuevos)[0] ||
      "Revise los datos del documento médico en el Paso 3";
    setErrorGeneral(primerMensaje);
    setAnuncioVivo(primerMensaje);
    enfocarResumenError();
    return false;
  }

  function avanzarAPaso2() {
    if (!validarPaso1()) return;
    setPasoActual(2);
    enfocarPaso(2);
  }

  function avanzarAPaso3() {
    if (!validarPaso2()) return;
    setPasoActual(3);
    enfocarPaso(3);
  }

  function irAPasoAnterior(destino: 1 | 2) {
    setErrorGeneral(null);
    setPasoActual(destino);
    enfocarPaso(destino);
  }

  function agregarFilaMedida() {
    contadorFilasRef.current += 1;
    setMedidas((prev) => [
      ...prev,
      {
        id: `fila-${contadorFilasRef.current}`,
        cod_medida: "",
        fecha_inicio: fechaAtencion || hoyPanama,
        fecha_vencimiento: "",
        horas_otorgadas: "0",
        estado_medida: "vigente",
      },
    ]);
  }

  function eliminarFilaMedida(indice: number) {
    if (medidas.length <= 1) return;
    setMedidas((prev) => prev.filter((_, idx) => idx !== indice));
    setErroresCampo((prev) => {
      const copia = { ...prev };
      for (const k of Object.keys(copia)) {
        if (k.startsWith("medidas")) delete copia[k];
      }
      return copia;
    });
  }

  function actualizarFilaMedida(
    indice: number,
    campo: keyof Omit<FilaMedidaForm, "id">,
    valor: string,
  ) {
    setMedidas((prev) =>
      prev.map((fila, idx) => {
        if (idx !== indice) return fila;

        const siguiente = { ...fila, [campo]: valor };

        if (campo === "cod_medida") {
          const infoMedida = catalogoMedidas.find(
            (m) => m.cod_medida === valor,
          );
          if (infoMedida) {
            const inicioBase = siguiente.fecha_inicio || fechaAtencion || hoyPanama;
            if (!siguiente.fecha_inicio) {
              siguiente.fecha_inicio = inicioBase;
            }
            if (!siguiente.fecha_vencimiento && inicioBase) {
              siguiente.fecha_vencimiento = sumarDiasFechaISO(
                inicioBase,
                infoMedida.duracion_dias_estandar,
              );
            }
          }
        }

        return siguiente;
      }),
    );

    limpiarError(`medidas.${indice}.${campo}`);
    if (campo === "fecha_inicio" || campo === "fecha_vencimiento") {
      limpiarError(`medidas.${indice}.fecha_vencimiento`);
    }
  }

  function validarVencimientoEnBlur(indice: number) {
    const fila = medidas[indice];
    if (!fila) return;
    if (
      fila.fecha_inicio &&
      fila.fecha_vencimiento &&
      !(fila.fecha_vencimiento > fila.fecha_inicio)
    ) {
      setErroresCampo((prev) => ({
        ...prev,
        [`medidas.${indice}.fecha_vencimiento`]:
          MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA,
      }));
      setAnuncioVivo(MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA);
    }
  }

  function manejarCambioCheckboxDocumento(checked: boolean) {
    setAdjuntarDocumento(checked);
    if (!checked) {
      revocarPreviewActual();
      setArchivo(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setErroresCampo((prev) => {
        const copia = { ...prev };
        delete copia.institucion_emisora;
        delete copia.tipo_documento;
        delete copia.fecha_emision;
        delete copia.diagnostico_certificado;
        delete copia.archivo;
        return copia;
      });
      setErrorGeneral(null);
    }
  }

  function manejarSeleccionArchivo(e: ChangeEvent<HTMLInputElement>) {
    const seleccionado = e.target.files?.[0] ?? null;
    revocarPreviewActual();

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
      setAnuncioVivo(MENSAJES_ERROR.ARCHIVO_INVALIDO);
      return;
    }

    limpiarError("archivo");
    setErrorGeneral(null);
    setArchivo(seleccionado);
    const nuevaUrl = URL.createObjectURL(seleccionado);
    previewUrlRef.current = nuevaUrl;
    setPreviewUrl(nuevaUrl);
  }

  async function manejarSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!validarPaso1()) {
      setPasoActual(1);
      enfocarPaso(1);
      return;
    }
    if (!validarPaso2()) {
      setPasoActual(2);
      enfocarPaso(2);
      return;
    }
    if (!validarPaso3()) {
      setPasoActual(3);
      enfocarPaso(3);
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);

    try {
      const formData = new FormData();
      formData.set("num_expediente", expediente.num_expediente);
      formData.set("fecha_atencion", fechaAtencion);
      formData.set("tipo_atencion", tipoAtencion);
      formData.set("observaciones", observaciones.trim());
      formData.set("requiere_certificacion", requiereCertificacion);
      formData.set(
        "medidas",
        JSON.stringify(
          medidas.map((m) => ({
            cod_medida: m.cod_medida,
            fecha_inicio: m.fecha_inicio,
            fecha_vencimiento: m.fecha_vencimiento,
            horas_otorgadas: Number(m.horas_otorgadas),
            estado_medida: m.estado_medida,
          })),
        ),
      );
      formData.set("adjuntar_documento", adjuntarDocumento ? "true" : "false");

      if (adjuntarDocumento && archivo) {
        formData.set("institucion_emisora", institucionEmisora.trim());
        formData.set("tipo_documento", tipoDocumento);
        formData.set("fecha_emision", fechaEmision);
        formData.set("diagnostico_certificado", diagnosticoCertificado.trim());
        formData.set("archivo", archivo);
      }

      const res = await fetch("/api/atenciones", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json().catch(() => null)) as {
        num_atencion?: string;
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (!res.ok || !data?.num_atencion) {
        const erroresServidor = data?.fieldErrors ?? {};
        const normalizados: Record<string, string> = {};
        let pasoDestino: 1 | 2 | 3 = pasoActual;

        for (const [clave, msg] of Object.entries(erroresServidor)) {
          if (clave.startsWith("documento.")) {
            normalizados[clave.replace("documento.", "")] = msg;
            pasoDestino = 3;
          } else {
            normalizados[clave] = msg;
            if (
              clave === "fecha_atencion" ||
              clave === "tipo_atencion" ||
              clave === "observaciones" ||
              clave === "requiere_certificacion"
            ) {
              pasoDestino = 1;
            } else if (clave.startsWith("medidas")) {
              pasoDestino = 2;
            } else if (clave === "archivo") {
              pasoDestino = 3;
            }
          }
        }

        setErroresCampo(normalizados);
        const mensaje =
          data?.error || "No se pudo registrar la atención. Revise los datos.";
        setErrorGeneral(mensaje);
        setAnuncioVivo(mensaje);
        setPasoActual(pasoDestino);
        enfocarResumenError();
        return;
      }

      revocarPreviewActual();
      router.push(
        `/atenciones/${encodeURIComponent(data.num_atencion)}/certificacion`,
      );
    } catch {
      const msg =
        "No se pudo conectar con el servidor para registrar la atención";
      setErrorGeneral(msg);
      setAnuncioVivo(msg);
      enfocarResumenError();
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
          <span>Cancelar y volver</span>
        </Link>

        <div className="text-right text-sm">
          <p className="font-semibold text-ink">
            {beneficiario.primer_nombre} {beneficiario.primer_apellido}
          </p>
          <p className="font-mono text-xs text-ink-muted">
            {expediente.num_expediente} — Cédula {beneficiario.cedula}
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">
          Registrar Nueva Atención
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Complete los 3 pasos para registrar la atención, asignar medidas de
          bienestar y adjuntar respaldo médico si corresponde.
        </p>

        {/* Indicador visual de exactamente 3 pasos */}
        <nav
          aria-label="Progreso de registro de atención"
          className="mt-5 border-y border-slate-200 py-4"
        >
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { numero: 1 as const, titulo: "Paso 1: Datos de la atención" },
              { numero: 2 as const, titulo: "Paso 2: Medidas de bienestar" },
              { numero: 3 as const, titulo: "Paso 3: Documento médico" },
            ].map((paso) => {
              const activo = pasoActual === paso.numero;
              const completado = pasoActual > paso.numero;
              return (
                <li
                  key={paso.numero}
                  aria-current={activo ? "step" : undefined}
                  className={`flex items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-sm font-semibold ${
                    activo
                      ? "border-up-navy bg-up-tint text-up-navy"
                      : completado
                        ? "border-success-border bg-success-bg text-success-fg"
                        : "border-border-subtle bg-surface-muted text-ink-muted"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      activo
                        ? "bg-up-navy text-white"
                        : completado
                          ? "bg-success-fg text-white"
                          : "bg-slate-300 text-slate-700"
                    }`}
                  >
                    {completado ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      paso.numero
                    )}
                  </span>
                  <span>{paso.titulo}</span>
                </li>
              );
            })}
          </ol>
        </nav>

        <p className="mt-4 text-xs font-medium text-ink-muted">
          Los campos marcados con <span className="text-danger-fg">*</span> son
          obligatorios.
        </p>

        <div aria-live="polite" className="visually-hidden">
          {anuncioVivo}
        </div>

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

        <form onSubmit={manejarSubmit} noValidate className="mt-6 space-y-6">
          {/* PASO 1 */}
          <div
            hidden={pasoActual !== 1}
            inert={pasoActual !== 1}
            className="space-y-5"
          >
            <h2
              ref={headingPaso1Ref}
              tabIndex={-1}
              className="text-lg font-bold text-ink"
            >
              Paso 1: Datos de la atención
            </h2>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="fecha_atencion"
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Fecha de atención{" "}
                  <span aria-hidden="true" className="text-danger-fg">
                    *
                  </span>
                </label>
                <input
                  id="fecha_atencion"
                  name="fecha_atencion"
                  type="date"
                  required
                  max={hoyPanama}
                  value={fechaAtencion}
                  onChange={(e) => {
                    setFechaAtencion(e.target.value);
                    limpiarError("fecha_atencion");
                  }}
                  aria-invalid={erroresCampo.fecha_atencion ? "true" : "false"}
                  aria-describedby={
                    erroresCampo.fecha_atencion
                      ? "err-fecha-atencion"
                      : undefined
                  }
                  className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-base text-ink ${
                    erroresCampo.fecha_atencion ? "user-invalid-fallback" : ""
                  }`}
                />
                {erroresCampo.fecha_atencion && (
                  <p id="err-fecha-atencion" className="error-msg">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{erroresCampo.fecha_atencion}</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="tipo_atencion"
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  Tipo de atención{" "}
                  <span aria-hidden="true" className="text-danger-fg">
                    *
                  </span>
                </label>
                <select
                  id="tipo_atencion"
                  name="tipo_atencion"
                  required
                  value={tipoAtencion}
                  onChange={(e) => {
                    setTipoAtencion(e.target.value);
                    limpiarError("tipo_atencion");
                  }}
                  aria-invalid={erroresCampo.tipo_atencion ? "true" : "false"}
                  aria-describedby={
                    erroresCampo.tipo_atencion ? "err-tipo-atencion" : undefined
                  }
                  className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-base text-ink ${
                    erroresCampo.tipo_atencion ? "user-invalid-fallback" : ""
                  }`}
                >
                  <option value="" disabled>
                    Seleccione el tipo de atención...
                  </option>
                  {TIPOS_ATENCION.map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {tipo}
                    </option>
                  ))}
                </select>
                {erroresCampo.tipo_atencion && (
                  <p id="err-tipo-atencion" className="error-msg">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{erroresCampo.tipo_atencion}</span>
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="observaciones"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Observaciones de la atención{" "}
                <span aria-hidden="true" className="text-danger-fg">
                  *
                </span>
              </label>
              <textarea
                id="observaciones"
                name="observaciones"
                required
                rows={4}
                maxLength={5000}
                value={observaciones}
                onChange={(e) => {
                  setObservaciones(e.target.value);
                  limpiarError("observaciones");
                }}
                placeholder="Describa el motivo de consulta, situación evaluada y acuerdos de seguimiento..."
                aria-invalid={erroresCampo.observaciones ? "true" : "false"}
                aria-describedby={
                  erroresCampo.observaciones ? "err-observaciones" : undefined
                }
                className={`w-full rounded-md border border-border-input bg-surface px-3 py-2.5 text-base text-ink ${
                  erroresCampo.observaciones ? "user-invalid-fallback" : ""
                }`}
              />
              {erroresCampo.observaciones && (
                <p id="err-observaciones" className="error-msg">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{erroresCampo.observaciones}</span>
                </p>
              )}
            </div>

            <fieldset className="rounded-md border border-border-subtle p-4">
              <legend className="px-1 text-sm font-semibold text-ink">
                ¿Requiere certificación oficial?{" "}
                <span aria-hidden="true" className="text-danger-fg">
                  *
                </span>
              </legend>
              <div className="mt-2 flex flex-wrap gap-6">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="radio"
                    name="requiere_certificacion"
                    value="1"
                    checked={requiereCertificacion === "1"}
                    onChange={() => setRequiereCertificacion("1")}
                    className="h-4 w-4 accent-up-navy"
                  />
                  <span>Sí (generar constancia oficial)</span>
                </label>
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="radio"
                    name="requiere_certificacion"
                    value="0"
                    checked={requiereCertificacion === "0"}
                    onChange={() => setRequiereCertificacion("0")}
                    className="h-4 w-4 accent-up-navy"
                  />
                  <span>No</span>
                </label>
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <Link
                href={`/expedientes/${encodeURIComponent(expediente.num_expediente)}`}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-surface-muted"
              >
                Cancelar
              </Link>
              <button
                type="button"
                onClick={avanzarAPaso2}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-up-navy px-5 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover"
              >
                <span>Siguiente: Medidas de bienestar</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* PASO 2 */}
          <div
            hidden={pasoActual !== 2}
            inert={pasoActual !== 2}
            className="space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                ref={headingPaso2Ref}
                tabIndex={-1}
                className="text-lg font-bold text-ink"
              >
                Paso 2: Medidas de bienestar asignadas
              </h2>
              <button
                type="button"
                onClick={agregarFilaMedida}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-up-navy bg-surface px-4 py-2 text-sm font-semibold text-up-navy hover:bg-up-tint"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Agregar medida</span>
              </button>
            </div>

            <div className="space-y-4">
              {medidas.map((fila, indice) => {
                const errCod = erroresCampo[`medidas.${indice}.cod_medida`];
                const errInicio =
                  erroresCampo[`medidas.${indice}.fecha_inicio`];
                const errVenc =
                  erroresCampo[`medidas.${indice}.fecha_vencimiento`];
                const errHoras =
                  erroresCampo[`medidas.${indice}.horas_otorgadas`];
                const errEstado =
                  erroresCampo[`medidas.${indice}.estado_medida`];

                return (
                  <fieldset
                    key={fila.id}
                    className="rounded-md border border-border-subtle bg-surface-muted/40 p-4"
                  >
                    <legend className="px-1.5 text-sm font-bold text-up-navy">
                      Medida de bienestar #{indice + 1}
                    </legend>

                    <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label
                          htmlFor={`medida-cod-${indice}`}
                          className="mb-1.5 block text-sm font-semibold text-ink"
                        >
                          Medida de bienestar{" "}
                          <span aria-hidden="true" className="text-danger-fg">
                            *
                          </span>
                        </label>
                        <select
                          id={`medida-cod-${indice}`}
                          name={`medidas[${indice}].cod_medida`}
                          required
                          value={fila.cod_medida}
                          onChange={(e) =>
                            actualizarFilaMedida(
                              indice,
                              "cod_medida",
                              e.target.value,
                            )
                          }
                          aria-invalid={errCod ? "true" : "false"}
                          aria-describedby={
                            errCod ? `err-medida-cod-${indice}` : undefined
                          }
                          className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                            errCod ? "user-invalid-fallback" : ""
                          }`}
                        >
                          <option value="" disabled>
                            Seleccione una medida...
                          </option>
                          {catalogoMedidas.map((m) => (
                            <option key={m.cod_medida} value={m.cod_medida}>
                              {m.cod_medida} — {m.nombre_medida} (
                              {m.duracion_dias_estandar} días estándar)
                            </option>
                          ))}
                        </select>
                        {errCod && (
                          <p
                            id={`err-medida-cod-${indice}`}
                            className="error-msg"
                          >
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{errCod}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`medida-inicio-${indice}`}
                          className="mb-1.5 block text-sm font-semibold text-ink"
                        >
                          Fecha de inicio{" "}
                          <span aria-hidden="true" className="text-danger-fg">
                            *
                          </span>
                        </label>
                        <input
                          id={`medida-inicio-${indice}`}
                          name={`medidas[${indice}].fecha_inicio`}
                          type="date"
                          required
                          value={fila.fecha_inicio}
                          onChange={(e) =>
                            actualizarFilaMedida(
                              indice,
                              "fecha_inicio",
                              e.target.value,
                            )
                          }
                          onBlur={() => validarVencimientoEnBlur(indice)}
                          aria-invalid={errInicio ? "true" : "false"}
                          aria-describedby={
                            errInicio
                              ? `err-medida-inicio-${indice}`
                              : undefined
                          }
                          className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                            errInicio ? "user-invalid-fallback" : ""
                          }`}
                        />
                        {errInicio && (
                          <p
                            id={`err-medida-inicio-${indice}`}
                            className="error-msg"
                          >
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{errInicio}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`medida-vencimiento-${indice}`}
                          className="mb-1.5 block text-sm font-semibold text-ink"
                        >
                          Fecha de vencimiento{" "}
                          <span aria-hidden="true" className="text-danger-fg">
                            *
                          </span>
                        </label>
                        <input
                          id={`medida-vencimiento-${indice}`}
                          name={`medidas[${indice}].fecha_vencimiento`}
                          type="date"
                          required
                          value={fila.fecha_vencimiento}
                          onChange={(e) =>
                            actualizarFilaMedida(
                              indice,
                              "fecha_vencimiento",
                              e.target.value,
                            )
                          }
                          onBlur={() => validarVencimientoEnBlur(indice)}
                          aria-invalid={errVenc ? "true" : "false"}
                          aria-describedby={
                            errVenc ? `err-medida-venc-${indice}` : undefined
                          }
                          className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                            errVenc ? "user-invalid-fallback" : ""
                          }`}
                        />
                        {errVenc && (
                          <p
                            id={`err-medida-venc-${indice}`}
                            className="error-msg"
                          >
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{errVenc}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`medida-horas-${indice}`}
                          className="mb-1.5 block text-sm font-semibold text-ink"
                        >
                          Horas otorgadas{" "}
                          <span aria-hidden="true" className="text-danger-fg">
                            *
                          </span>
                        </label>
                        <input
                          id={`medida-horas-${indice}`}
                          name={`medidas[${indice}].horas_otorgadas`}
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          required
                          value={fila.horas_otorgadas}
                          onChange={(e) =>
                            actualizarFilaMedida(
                              indice,
                              "horas_otorgadas",
                              e.target.value,
                            )
                          }
                          aria-invalid={errHoras ? "true" : "false"}
                          aria-describedby={
                            errHoras ? `err-medida-horas-${indice}` : undefined
                          }
                          className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                            errHoras ? "user-invalid-fallback" : ""
                          }`}
                        />
                        {errHoras && (
                          <p
                            id={`err-medida-horas-${indice}`}
                            className="error-msg"
                          >
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{errHoras}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`medida-estado-${indice}`}
                          className="mb-1.5 block text-sm font-semibold text-ink"
                        >
                          Estado de la medida{" "}
                          <span aria-hidden="true" className="text-danger-fg">
                            *
                          </span>
                        </label>
                        <select
                          id={`medida-estado-${indice}`}
                          name={`medidas[${indice}].estado_medida`}
                          required
                          value={fila.estado_medida}
                          onChange={(e) =>
                            actualizarFilaMedida(
                              indice,
                              "estado_medida",
                              e.target.value,
                            )
                          }
                          aria-invalid={errEstado ? "true" : "false"}
                          aria-describedby={
                            errEstado
                              ? `err-medida-estado-${indice}`
                              : undefined
                          }
                          className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                            errEstado ? "user-invalid-fallback" : ""
                          }`}
                        >
                          {ESTADOS_MEDIDA.map((est) => (
                            <option key={est} value={est}>
                              {est}
                            </option>
                          ))}
                        </select>
                        {errEstado && (
                          <p
                            id={`err-medida-estado-${indice}`}
                            className="error-msg"
                          >
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{errEstado}</span>
                          </p>
                        )}
                      </div>

                      {medidas.length > 1 && (
                        <div className="flex items-end">
                          <button
                            type="button"
                            onClick={() => eliminarFilaMedida(indice)}
                            className="inline-flex min-h-[48px] cursor-pointer items-center gap-1.5 rounded-md border border-danger-border bg-danger-bg px-3.5 py-2 text-sm font-semibold text-danger-fg hover:bg-red-100"
                          >
                            <Trash2
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Eliminar medida #{indice + 1}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </fieldset>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => irAPasoAnterior(1)}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-surface-muted"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                onClick={avanzarAPaso3}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-up-navy px-5 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover"
              >
                <span>Siguiente: Documento médico</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* PASO 3 */}
          <div
            hidden={pasoActual !== 3}
            inert={pasoActual !== 3}
            className="space-y-5"
          >
            <h2
              ref={headingPaso3Ref}
              tabIndex={-1}
              className="text-lg font-bold text-ink"
            >
              Paso 3: Documento médico de respaldo (opcional)
            </h2>

            <div className="rounded-md border border-border-subtle bg-surface-muted/50 p-4">
              <label
                htmlFor="adjuntar_documento"
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink"
              >
                <input
                  id="adjuntar_documento"
                  name="adjuntar_documento"
                  type="checkbox"
                  checked={adjuntarDocumento}
                  onChange={(e) =>
                    manejarCambioCheckboxDocumento(e.target.checked)
                  }
                  className="h-4 w-4 accent-up-navy"
                />
                <span>Adjuntar documento médico de respaldo</span>
              </label>
            </div>

            {adjuntarDocumento && (
              <div className="space-y-5 rounded-md border border-border-subtle p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="institucion_emisora"
                      className="mb-1.5 block text-sm font-semibold text-ink"
                    >
                      Institución emisora{" "}
                      <span aria-hidden="true" className="text-danger-fg">
                        *
                      </span>
                    </label>
                    <input
                      id="institucion_emisora"
                      name="institucion_emisora"
                      type="text"
                      required={adjuntarDocumento}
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
                          ? "err-institucion-emisora"
                          : undefined
                      }
                      className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                        erroresCampo.institucion_emisora
                          ? "user-invalid-fallback"
                          : ""
                      }`}
                    />
                    {erroresCampo.institucion_emisora && (
                      <p id="err-institucion-emisora" className="error-msg">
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
                      htmlFor="tipo_documento"
                      className="mb-1.5 block text-sm font-semibold text-ink"
                    >
                      Tipo de documento{" "}
                      <span aria-hidden="true" className="text-danger-fg">
                        *
                      </span>
                    </label>
                    <select
                      id="tipo_documento"
                      name="tipo_documento"
                      required={adjuntarDocumento}
                      value={tipoDocumento}
                      onChange={(e) => {
                        setTipoDocumento(e.target.value);
                        limpiarError("tipo_documento");
                      }}
                      aria-invalid={
                        erroresCampo.tipo_documento ? "true" : "false"
                      }
                      aria-describedby={
                        erroresCampo.tipo_documento
                          ? "err-tipo-documento"
                          : undefined
                      }
                      className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                        erroresCampo.tipo_documento
                          ? "user-invalid-fallback"
                          : ""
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
                      <p id="err-tipo-documento" className="error-msg">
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
                      htmlFor="fecha_emision"
                      className="mb-1.5 block text-sm font-semibold text-ink"
                    >
                      Fecha de emisión{" "}
                      <span aria-hidden="true" className="text-danger-fg">
                        *
                      </span>
                    </label>
                    <input
                      id="fecha_emision"
                      name="fecha_emision"
                      type="date"
                      required={adjuntarDocumento}
                      max={hoyPanama}
                      value={fechaEmision}
                      onChange={(e) => {
                        setFechaEmision(e.target.value);
                        limpiarError("fecha_emision");
                      }}
                      aria-invalid={
                        erroresCampo.fecha_emision ? "true" : "false"
                      }
                      aria-describedby={
                        erroresCampo.fecha_emision
                          ? "err-fecha-emision"
                          : undefined
                      }
                      className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                        erroresCampo.fecha_emision
                          ? "user-invalid-fallback"
                          : ""
                      }`}
                    />
                    {erroresCampo.fecha_emision && (
                      <p id="err-fecha-emision" className="error-msg">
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
                      htmlFor="diagnostico_certificado"
                      className="mb-1.5 block text-sm font-semibold text-ink"
                    >
                      Diagnóstico certificado{" "}
                      <span aria-hidden="true" className="text-danger-fg">
                        *
                      </span>
                    </label>
                    <input
                      id="diagnostico_certificado"
                      name="diagnostico_certificado"
                      type="text"
                      required={adjuntarDocumento}
                      maxLength={200}
                      value={diagnosticoCertificado}
                      onChange={(e) => {
                        setDiagnosticoCertificado(e.target.value);
                        limpiarError("diagnostico_certificado");
                      }}
                      placeholder="Indique el diagnóstico registrado en el documento"
                      aria-invalid={
                        erroresCampo.diagnostico_certificado ? "true" : "false"
                      }
                      aria-describedby={
                        erroresCampo.diagnostico_certificado
                          ? "err-diagnostico-certificado"
                          : undefined
                      }
                      className={`min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink ${
                        erroresCampo.diagnostico_certificado
                          ? "user-invalid-fallback"
                          : ""
                      }`}
                    />
                    {erroresCampo.diagnostico_certificado && (
                      <p id="err-diagnostico-certificado" className="error-msg">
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
                    htmlFor="archivo_documento"
                    className="mb-1.5 block text-sm font-semibold text-ink"
                  >
                    Archivo de respaldo (PDF, JPG o PNG, máx. 5 MB){" "}
                    <span aria-hidden="true" className="text-danger-fg">
                      *
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <Upload
                      className="h-5 w-5 text-up-navy"
                      aria-hidden="true"
                    />
                    <input
                      ref={fileInputRef}
                      id="archivo_documento"
                      name="archivo"
                      type="file"
                      required={adjuntarDocumento}
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={manejarSeleccionArchivo}
                      aria-invalid={erroresCampo.archivo ? "true" : "false"}
                      aria-describedby={
                        erroresCampo.archivo ? "err-archivo-doc" : undefined
                      }
                      className={`min-h-[48px] flex-1 rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-up-tint file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-up-navy ${
                        erroresCampo.archivo ? "user-invalid-fallback" : ""
                      }`}
                    />
                  </div>
                  {erroresCampo.archivo && (
                    <p id="err-archivo-doc" className="error-msg">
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
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => irAPasoAnterior(2)}
                disabled={enviando}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-surface-muted disabled:opacity-60"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Anterior</span>
              </button>

              <button
                type="submit"
                disabled={enviando}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-up-navy px-5 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover disabled:cursor-wait disabled:opacity-70"
              >
                <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {enviando ? "Guardando atención..." : "Guardar Atención"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
