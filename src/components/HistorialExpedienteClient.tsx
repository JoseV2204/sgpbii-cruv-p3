"use client";

import {
  ArrowLeft,
  Calendar,
  Filter,
  Lock,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  PlusCircle,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import {
  EstadoExpedienteBadge,
  EstadoMedidaBadge,
  TipoAtencionBadge,
} from "@/components/EstadoBadge";
import { formatearFechaDDMMYYYY } from "@/components/utils/fechas";
import type {
  AtencionHistorialItem,
  HistorialExpedienteResult,
} from "@/lib/repositories/expedientes.repo";
import { MENSAJES_ERROR, TIPOS_ATENCION } from "@/lib/validation/sgpbii";

interface HistorialExpedienteClientProps {
  initialData: HistorialExpedienteResult;
}

export function HistorialExpedienteClient({
  initialData,
}: HistorialExpedienteClientProps) {
  const { beneficiario, expediente } = initialData;
  const [atenciones, setAtenciones] = useState<AtencionHistorialItem[]>(
    initialData.atenciones,
  );
  const [tipoAtencion, setTipoAtencion] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [filtrosAplicados, setFiltrosAplicados] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorFiltro, setErrorFiltro] = useState<string | null>(null);

  const estaCerrado = expediente.estado === "cerrado";

  async function aplicarFiltros(
    tipo: string,
    desde: string,
    hasta: string,
    hayFiltros: boolean,
  ) {
    if (desde && hasta && hasta < desde) {
      setErrorFiltro(
        "La fecha final debe ser igual o posterior a la fecha inicial",
      );
      return;
    }

    setCargando(true);
    setErrorFiltro(null);

    try {
      const params = new URLSearchParams();
      if (tipo) params.set("tipo_atencion", tipo);
      if (desde) params.set("fecha_desde", desde);
      if (hasta) params.set("fecha_hasta", hasta);

      const qs = params.toString();
      const url = `/api/expedientes/${encodeURIComponent(expediente.num_expediente)}${qs ? `?${qs}` : ""}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        atenciones?: AtencionHistorialItem[];
        error?: string;
      } | null;

      if (!res.ok) {
        setErrorFiltro(
          data?.error || "Ocurrió un error al filtrar el historial",
        );
        return;
      }

      setAtenciones(data?.atenciones ?? []);
      setFiltrosAplicados(hayFiltros);
    } catch {
      setErrorFiltro(
        "No se pudo conectar con el servidor para filtrar el historial",
      );
    } finally {
      setCargando(false);
    }
  }

  function manejarSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const hay = Boolean(tipoAtencion || fechaDesde || fechaHasta);
    void aplicarFiltros(tipoAtencion, fechaDesde, fechaHasta, hay);
  }

  function manejarLimpiar() {
    setTipoAtencion("");
    setFechaDesde("");
    setFechaHasta("");
    setErrorFiltro(null);
    void aplicarFiltros("", "", "", false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-muted"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Volver</span>
        </Link>

        {estaCerrado ? (
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="inline-flex min-h-[44px] cursor-not-allowed items-center gap-2 rounded-md bg-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 opacity-80"
          >
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nueva Atención</span>
          </button>
        ) : (
          <Link
            href={`/expedientes/${encodeURIComponent(expediente.num_expediente)}/atenciones/nueva`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-up-navy-hover"
          >
            <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nueva Atención</span>
          </Link>
        )}
      </div>

      {estaCerrado && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-md border border-danger-border bg-danger-bg px-4 py-3 text-sm font-semibold text-danger-fg"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{MENSAJES_ERROR.EXPEDIENTE_CERRADO}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Ficha del Beneficiario */}
        <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2 border-b border-slate-200 pb-3">
            <User className="h-5 w-5 text-up-navy" aria-hidden="true" />
            <h1 className="text-lg font-bold text-ink sm:text-xl">
              {beneficiario.primer_nombre} {beneficiario.primer_apellido}
            </h1>
          </div>

          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Cédula
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink">
                {beneficiario.cedula}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Tipo de población
              </dt>
              <dd className="mt-0.5 font-medium text-ink">
                {beneficiario.tipo_poblacion}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Edad (calculada en SQL)
              </dt>
              <dd className="mt-0.5 font-medium text-ink">
                {beneficiario.edad} años
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Correo electrónico
              </dt>
              <dd className="mt-0.5 flex items-center gap-1.5 break-all text-ink-secondary">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{beneficiario.correo}</span>
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Dirección
              </dt>
              <dd className="mt-0.5 flex items-start gap-1.5 text-ink-secondary">
                <MapPin
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{beneficiario.direccion}</span>
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Teléfonos registrados
              </dt>
              <dd className="mt-1">
                {beneficiario.telefonos.length === 0 ? (
                  <span className="text-ink-muted">Sin teléfonos registrados</span>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {beneficiario.telefonos.map((tel) => (
                      <li
                        key={tel}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface-muted px-2.5 py-1 font-mono text-xs font-medium text-ink"
                      >
                        <Phone
                          className="h-3.5 w-3.5 text-up-navy"
                          aria-hidden="true"
                        />
                        <span>{tel}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
        </section>

        {/* Datos del Expediente */}
        <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Expediente Institucional
              </p>
              <h2 className="font-mono text-lg font-bold text-up-navy sm:text-xl">
                {expediente.num_expediente}
              </h2>
            </div>
            <EstadoExpedienteBadge estado={expediente.estado} />
          </div>

          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Fecha de apertura
              </dt>
              <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-ink">
                <Calendar
                  className="h-3.5 w-3.5 text-ink-muted"
                  aria-hidden="true"
                />
                <span>{formatearFechaDDMMYYYY(expediente.fecha_apertura)}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Días activo (calculado en SQL)
              </dt>
              <dd className="mt-0.5 font-semibold text-ink">
                {expediente.dias_activo} días
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Vía de ingreso
              </dt>
              <dd className="mt-0.5 capitalize text-ink">
                {expediente.via_ingreso}
              </dd>
            </div>
            {expediente.motivo_cierre && (
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Motivo de cierre
                </dt>
                <dd className="mt-0.5 font-semibold text-danger-fg">
                  {expediente.motivo_cierre}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {/* Filtros Dinámicos (solo tipo_atencion y fecha) */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h2 className="text-base font-bold text-ink">
          Filtrar historial de atenciones
        </h2>

        <search
          aria-label="Filtrar atenciones por tipo y fecha"
          className="mt-4"
        >
          <form
            onSubmit={manejarSubmit}
            noValidate
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
          >
            <div>
              <label
                htmlFor="filtro-tipo-atencion"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Tipo de atención
              </label>
              <select
                id="filtro-tipo-atencion"
                name="tipo_atencion"
                value={tipoAtencion}
                onChange={(e) => setTipoAtencion(e.target.value)}
                className="min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink"
              >
                <option value="">Todos</option>
                {TIPOS_ATENCION.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {tipo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filtro-fecha-desde"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Fecha desde
              </label>
              <input
                id="filtro-fecha-desde"
                name="fecha_desde"
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div>
              <label
                htmlFor="filtro-fecha-hasta"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Fecha hasta
              </label>
              <input
                id="filtro-fecha-hasta"
                name="fecha_hasta"
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                aria-invalid={errorFiltro ? "true" : "false"}
                className="min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={cargando}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-up-navy-hover disabled:opacity-70"
              >
                <Filter className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{cargando ? "Filtrando..." : "Filtrar"}</span>
              </button>

              {(filtrosAplicados ||
                tipoAtencion !== "" ||
                fechaDesde !== "" ||
                fechaHasta !== "") && (
                <button
                  type="button"
                  onClick={manejarLimpiar}
                  disabled={cargando}
                  className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-muted disabled:opacity-60"
                >
                  <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Limpiar</span>
                </button>
              )}
            </div>
          </form>
        </search>

        {errorFiltro && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-danger-border bg-danger-bg px-4 py-3 text-sm font-medium text-danger-fg"
          >
            {errorFiltro}
          </div>
        )}
      </section>

      {/* Tabla Cronológica de Atenciones */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="titulo-historial-atenciones"
            className="text-base font-bold text-ink sm:text-lg"
          >
            Historial cronológico de atenciones
          </h2>
          <p className="text-xs font-medium text-ink-muted" aria-live="polite">
            {cargando
              ? "Actualizando historial..."
              : `${atenciones.length} ${atenciones.length === 1 ? "atención registrada" : "atenciones registradas"}`}
          </p>
        </div>

        {atenciones.length === 0 ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center gap-3 rounded-md border border-border-subtle bg-surface-muted px-4 py-10 text-center"
          >
            <p className="text-sm font-semibold text-ink">
              {filtrosAplicados
                ? "No se encontraron atenciones con los filtros seleccionados"
                : MENSAJES_ERROR.EXPEDIENTE_SIN_ATENCIONES}
            </p>
            {filtrosAplicados ? (
              <button
                type="button"
                onClick={manejarLimpiar}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-border-input bg-surface px-4 py-2 text-sm font-semibold text-ink-secondary hover:bg-slate-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            ) : (
              !estaCerrado && (
                <Link
                  href={`/expedientes/${encodeURIComponent(expediente.num_expediente)}/atenciones/nueva`}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Nueva Atención</span>
                </Link>
              )
            )}
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="titulo-historial-atenciones"
            className="table-wrapper"
          >
            <table className="responsive-table text-left text-sm">
              <thead className="bg-surface-muted text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    N.º Atención
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Fecha
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Tipo de Atención
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Observaciones
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Medidas Aplicadas
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Documentos
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3 text-right"
                  >
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {atenciones.map((atencion) => (
                  <tr
                    key={atencion.num_atencion}
                    className="align-top transition-colors hover:bg-slate-50"
                  >
                    <th
                      scope="row"
                      className="px-3 py-3 font-mono text-xs font-bold text-up-navy sm:text-sm"
                    >
                      {atencion.num_atencion}
                    </th>
                    <td
                      data-label="Fecha"
                      className="px-3 py-3 font-mono text-xs whitespace-nowrap text-ink-secondary sm:text-sm"
                    >
                      {formatearFechaDDMMYYYY(atencion.fecha_atencion)}
                    </td>
                    <td data-label="Tipo de Atención" className="px-3 py-3">
                      <TipoAtencionBadge tipo={atencion.tipo_atencion} />
                    </td>
                    <td
                      data-label="Observaciones"
                      className="max-w-xs px-3 py-3 text-ink-secondary"
                    >
                      <p className="line-clamp-3">{atencion.observaciones}</p>
                    </td>
                    <td
                      data-label="Medidas Aplicadas"
                      className="px-3 py-3"
                    >
                      {atencion.medidas.length === 0 ? (
                        <span className="text-xs text-ink-muted">
                          Sin medidas
                        </span>
                      ) : (
                        <ul className="space-y-1.5">
                          {atencion.medidas.map((m) => (
                            <li
                              key={`${atencion.num_atencion}-${m.cod_medida}`}
                              className="flex flex-wrap items-center gap-1.5 text-xs"
                            >
                              <span className="font-mono font-semibold text-up-navy">
                                {m.cod_medida}
                              </span>
                              <span className="text-ink">
                                {m.nombre_medida}
                              </span>
                              <span className="text-ink-muted">
                                ({m.horas_otorgadas} h)
                              </span>
                              <EstadoMedidaBadge estado={m.estado_medida} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td
                      data-label="Documentos"
                      className="px-3 py-3 whitespace-nowrap"
                    >
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-secondary">
                        <Paperclip
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{atencion.total_documentos}</span>
                      </span>
                    </td>
                    <td data-label="Acción" className="px-3 py-3 sm:text-right">
                      <Link
                        href={`/atenciones/${encodeURIComponent(atencion.num_atencion)}`}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-up-navy bg-surface px-3.5 py-2 text-xs font-semibold text-up-navy whitespace-nowrap transition-colors hover:bg-up-tint sm:text-sm"
                      >
                        Ver Detalle
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
