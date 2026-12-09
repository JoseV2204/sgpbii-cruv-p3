import { ArrowLeft, CheckCircle2, FileWarning, Info } from "lucide-react";
import Link from "next/link";
import { CertificacionImprimirActions } from "@/components/CertificacionImprimirActions";
import {
  formatearFechaDDMMYYYY,
  formatearFechaLargaEspanol,
} from "@/components/utils/fechas";
import { obtenerDetalleAtencion } from "@/lib/repositories/atenciones.repo";

export const dynamic = "force-dynamic";

export default async function CertificacionAtencionPage({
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

  const { atencion, expediente, beneficiario, medidas } = detalle;
  const totalHoras = medidas.reduce(
    (acum, medida) => acum + medida.horas_otorgadas,
    0,
  );
  const requiereCert = atencion.requiere_certificacion === 1;

  return (
    <div className="space-y-6">
      <CertificacionImprimirActions
        numExpediente={expediente.num_expediente}
        numAtencion={atencion.num_atencion}
      />

      <div
        role="status"
        className={`no-print flex items-start gap-3 rounded-md border px-4 py-3 text-sm font-medium ${
          requiereCert
            ? "border-success-border bg-success-bg text-success-fg"
            : "border-info-border bg-info-bg text-info-fg"
        }`}
      >
        {requiereCert ? (
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-hidden="true"
          />
        ) : (
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <div>
          {requiereCert ? (
            <p>
              Atención{" "}
              <span className="font-mono font-bold">
                {atencion.num_atencion}
              </span>{" "}
              confirmada. La constancia oficial se encuentra lista para
              impresión o exportación a PDF.
            </p>
          ) : (
            <p>
              Atención{" "}
              <span className="font-mono font-bold">
                {atencion.num_atencion}
              </span>{" "}
              registrada sin requerimiento inicial de certificación. Puede
              igualmente imprimir o guardar en PDF esta constancia de asistencia
              si la Trabajadora Social lo requiere.
            </p>
          )}
        </div>
      </div>

      {/* Formato Oficial UP-CRUV para Impresión / PDF */}
      <article className="print-sheet rounded-lg border border-border-subtle bg-surface p-6 shadow-sm sm:p-10">
        {/* Membrete Institucional */}
        <header className="print-avoid-break border-b-2 border-up-navy pb-5 text-center">
          <p className="text-base font-bold tracking-wide text-up-navy uppercase sm:text-lg">
            Universidad de Panamá
          </p>
          <p className="mt-0.5 text-sm font-bold tracking-wide text-ink uppercase">
            Centro Regional Universitario de Veraguas (CRUV)
          </p>
          <p className="mt-0.5 text-xs font-semibold tracking-wider text-ink-secondary uppercase">
            Departamento de Trabajo Social
          </p>

          <h1 className="mt-5 text-lg font-bold tracking-tight text-ink uppercase sm:text-xl">
            Certificación de Atención / Constancia de Asistencia
          </h1>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-xs font-semibold text-ink-secondary">
            <span>
              N.º de Atención:{" "}
              <strong className="font-mono text-ink">
                {atencion.num_atencion}
              </strong>
            </span>
            <span>
              N.º de Expediente:{" "}
              <strong className="font-mono text-ink">
                {expediente.num_expediente}
              </strong>
            </span>
            <span>
              Fecha de atención:{" "}
              <strong className="font-mono text-ink">
                {formatearFechaDDMMYYYY(atencion.fecha_atencion)}
              </strong>
            </span>
          </div>
        </header>

        {/* Párrafo Declarativo */}
        <section className="mt-6 space-y-4 text-sm leading-relaxed text-ink">
          <p>
            El Departamento de Trabajo Social del Centro Regional Universitario
            de Veraguas (CRUV) de la Universidad de Panamá hace constar que
            el(la) beneficiario(a){" "}
            <strong>
              {beneficiario.primer_nombre} {beneficiario.primer_apellido}
            </strong>
            , portador(a) de la cédula de identidad{" "}
            <strong className="font-mono">{beneficiario.cedula}</strong> (
            {beneficiario.tipo_poblacion}), fue atendido(a) en fecha{" "}
            <strong>{formatearFechaLargaEspanol(atencion.fecha_atencion)}</strong>{" "}
            bajo la modalidad de atención{" "}
            <strong>{atencion.tipo_atencion}</strong> correspondiente al
            expediente{" "}
            <strong className="font-mono">{expediente.num_expediente}</strong>,
            registrándose las siguientes medidas de bienestar institucional:
          </p>
        </section>

        {/* Datos Generales */}
        <section className="print-avoid-break mt-6 rounded-md border border-slate-300 bg-slate-50/70 p-4">
          <h2 className="mb-3 text-xs font-bold tracking-wider text-up-navy uppercase">
            Resumen del Beneficiario y de la Atención
          </h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-ink-muted">
                Beneficiario(a)
              </dt>
              <dd className="font-semibold text-ink">
                {beneficiario.primer_nombre} {beneficiario.primer_apellido}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">Cédula</dt>
              <dd className="font-mono font-semibold text-ink">
                {beneficiario.cedula}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">
                Tipo de población
              </dt>
              <dd className="text-ink">{beneficiario.tipo_poblacion}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">Edad</dt>
              <dd className="text-ink">{beneficiario.edad} años</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">
                N.º de expediente
              </dt>
              <dd className="font-mono font-semibold text-ink">
                {expediente.num_expediente}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">
                Estado del expediente
              </dt>
              <dd className="text-ink">{expediente.estado}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">
                Tipo de atención
              </dt>
              <dd className="text-ink">{atencion.tipo_atencion}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">
                Fecha de atención
              </dt>
              <dd className="font-mono text-ink">
                {formatearFechaDDMMYYYY(atencion.fecha_atencion)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold text-ink-muted">
                Observaciones registradas
              </dt>
              <dd className="mt-0.5 text-ink">{atencion.observaciones}</dd>
            </div>
          </dl>
        </section>

        {/* Tabla de Medidas Aplicadas */}
        <section className="mt-6">
          <h2
            id="titulo-medidas-certificacion"
            className="mb-3 text-xs font-bold tracking-wider text-up-navy uppercase"
          >
            Medidas de Bienestar Aplicadas
          </h2>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="titulo-medidas-certificacion"
            className="table-wrapper"
          >
            <table className="responsive-table print-table w-full border border-slate-300 text-left text-sm">
              <thead className="bg-slate-100 text-xs font-bold text-ink uppercase">
                <tr>
                  <th
                    scope="col"
                    className="border-b border-slate-300 px-3 py-2.5"
                  >
                    Código
                  </th>
                  <th
                    scope="col"
                    className="border-b border-slate-300 px-3 py-2.5"
                  >
                    Medida de Bienestar
                  </th>
                  <th
                    scope="col"
                    className="border-b border-slate-300 px-3 py-2.5"
                  >
                    Fecha Inicio
                  </th>
                  <th
                    scope="col"
                    className="border-b border-slate-300 px-3 py-2.5"
                  >
                    Fecha Vencimiento
                  </th>
                  <th
                    scope="col"
                    className="border-b border-slate-300 px-3 py-2.5"
                  >
                    Estado
                  </th>
                  <th
                    scope="col"
                    className="border-b border-slate-300 px-3 py-2.5 text-right"
                  >
                    Horas Otorgadas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {medidas.map((m) => (
                  <tr key={m.cod_medida}>
                    <th
                      scope="row"
                      className="px-3 py-2.5 font-mono text-xs font-bold text-up-navy"
                    >
                      {m.cod_medida}
                    </th>
                    <td
                      data-label="Medida de Bienestar"
                      className="px-3 py-2.5 font-medium text-ink"
                    >
                      {m.nombre_medida}
                    </td>
                    <td
                      data-label="Fecha Inicio"
                      className="px-3 py-2.5 font-mono text-xs text-ink"
                    >
                      {formatearFechaDDMMYYYY(m.fecha_inicio)}
                    </td>
                    <td
                      data-label="Fecha Vencimiento"
                      className="px-3 py-2.5 font-mono text-xs text-ink"
                    >
                      {formatearFechaDDMMYYYY(m.fecha_vencimiento)}
                    </td>
                    <td data-label="Estado" className="px-3 py-2.5 text-ink">
                      {m.estado_medida}
                    </td>
                    <td
                      data-label="Horas Otorgadas"
                      className="px-3 py-2.5 text-right font-mono font-semibold text-ink"
                    >
                      {m.horas_otorgadas} h
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-bold text-ink">
                <tr>
                  <td
                    colSpan={5}
                    className="border-t border-slate-300 px-3 py-2.5 text-right text-xs uppercase"
                  >
                    Total de horas otorgadas
                  </td>
                  <td className="border-t border-slate-300 px-3 py-2.5 text-right font-mono">
                    {totalHoras} h
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Bloque de Firmas y Sello Institucional */}
        <footer className="print-avoid-break mt-12 pt-4">
          <div className="grid grid-cols-1 gap-10 sm:grid-cols-2">
            <div className="text-center">
              <div className="mx-auto mt-10 w-64 border-t border-slate-700 pt-2">
                <p className="text-xs font-bold text-ink uppercase">
                  Trabajadora Social
                </p>
                <p className="text-xs text-ink-secondary">
                  Departamento de Trabajo Social — UP-CRUV
                </p>
              </div>
            </div>

            <div className="text-center">
              <div className="mx-auto mt-10 w-64 border-t border-slate-700 pt-2">
                <p className="text-xs font-bold text-ink uppercase">
                  Recibido conforme — Beneficiario(a)
                </p>
                <p className="font-mono text-xs text-ink-secondary">
                  Cédula: {beneficiario.cedula}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 flex justify-center">
            <div className="flex h-20 w-56 items-center justify-center rounded border border-dashed border-slate-400 text-center text-xs font-medium text-ink-muted">
              Espacio para Sello Institucional — CRUV
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
}
