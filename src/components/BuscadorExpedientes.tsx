"use client";

import { FolderOpen, Plus, Search, SearchX, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { EstadoExpedienteBadge } from "@/components/EstadoBadge";
import type { ExpedienteBusquedaItem } from "@/lib/repositories/expedientes.repo";
import { MENSAJES_ERROR } from "@/lib/validation/sgpbii";

interface BuscadorExpedientesProps {
  initialExpedientes: ExpedienteBusquedaItem[];
}

export function BuscadorExpedientes({
  initialExpedientes,
}: BuscadorExpedientesProps) {
  const [criterio, setCriterio] = useState("");
  const [expedientes, setExpedientes] =
    useState<ExpedienteBusquedaItem[]>(initialExpedientes);
  const [cargando, setCargando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ultimaBusqueda, setUltimaBusqueda] = useState("");

  async function ejecutarConsulta(valorQuery: string) {
    const limpio = valorQuery.trim();
    setCargando(true);
    setErrorMsg(null);

    try {
      const url = `/api/expedientes?q=${encodeURIComponent(limpio)}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        expedientes?: ExpedienteBusquedaItem[];
        error?: string;
        message?: string;
      } | null;

      if (!res.ok) {
        setErrorMsg(
          data?.error || "Ocurrió un error al consultar los expedientes",
        );
        return;
      }

      setExpedientes(data?.expedientes ?? []);
      setUltimaBusqueda(limpio);
    } catch {
      setErrorMsg(
        "No se pudo conectar con el servidor para buscar expedientes",
      );
    } finally {
      setCargando(false);
    }
  }

  function manejarSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void ejecutarConsulta(criterio);
  }

  function manejarLimpiar() {
    setCriterio("");
    void ejecutarConsulta("");
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
          Buscador de Expedientes
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Consulte por número de cédula o nombre del beneficiario para acceder
          al historial de Trabajo Social.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/expedientes/gestion/nuevo" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-up-navy px-4 py-2 text-sm font-semibold text-white hover:bg-up-navy-hover"><Plus className="h-4 w-4" aria-hidden="true" />Crear expediente</Link>
          <Link href="/expedientes/gestion" className="inline-flex min-h-11 items-center justify-center rounded-md border border-border-subtle bg-surface px-4 py-2 text-sm font-semibold text-up-navy hover:bg-surface-muted">Administrar expedientes</Link>
        </div>

        <search aria-label="Buscador de expedientes" className="mt-4">
          <form
            onSubmit={manejarSubmit}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <label
                htmlFor="busqueda-expediente"
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                Cédula o nombre del beneficiario
              </label>
              <input
                id="busqueda-expediente"
                name="q"
                type="search"
                value={criterio}
                onChange={(e) => setCriterio(e.target.value)}
                placeholder="Ej. 9-745-1120 o María Rodríguez"
                maxLength={100}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="min-h-[48px] w-full rounded-md border border-border-input bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={cargando}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-md bg-up-navy px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-up-navy-hover disabled:cursor-wait disabled:opacity-70"
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{cargando ? "Buscando..." : "Buscar"}</span>
              </button>

              {(criterio.length > 0 || ultimaBusqueda.length > 0) && (
                <button
                  type="button"
                  onClick={manejarLimpiar}
                  disabled={cargando}
                  className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-surface px-4 py-2.5 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-muted disabled:opacity-60"
                >
                  <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Limpiar</span>
                </button>
              )}
            </div>
          </form>
        </search>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-danger-border bg-danger-bg px-4 py-3 text-sm font-medium text-danger-fg"
          >
            {errorMsg}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="titulo-resultados-p01"
            className="text-base font-bold text-ink sm:text-lg"
          >
            Expedientes de beneficiarios
          </h2>
          <p className="text-xs font-medium text-ink-muted" aria-live="polite">
            {cargando
              ? "Consultando expedientes..."
              : `${expedientes.length} ${expedientes.length === 1 ? "expediente encontrado" : "expedientes encontrados"}`}
          </p>
        </div>

        {expedientes.length === 0 ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center gap-2 rounded-md border border-border-subtle bg-surface-muted px-4 py-10 text-center"
          >
            <SearchX
              className="h-8 w-8 text-ink-muted"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-ink">
              {MENSAJES_ERROR.SIN_RESULTADOS_BUSQUEDA}
            </p>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="titulo-resultados-p01"
            className="table-wrapper"
          >
            <table className="responsive-table text-left text-sm">
              <thead className="bg-surface-muted text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Primer Nombre
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Primer Apellido
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Cédula
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    Tipo de Población
                  </th>
                  <th
                    scope="col"
                    className="border-b border-border-subtle px-3 py-3"
                  >
                    N.º Expediente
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
                {expedientes.map((item) => (
                  <tr
                    key={item.num_expediente}
                    className="transition-colors hover:bg-slate-50"
                  >
                    <th
                      scope="row"
                      className="px-3 py-3 font-semibold text-ink"
                    >
                      {item.primer_nombre}
                    </th>
                    <td
                      data-label="Primer Apellido"
                      className="px-3 py-3 text-ink"
                    >
                      {item.primer_apellido}
                    </td>
                    <td
                      data-label="Cédula"
                      className="px-3 py-3 font-mono text-xs text-ink-secondary sm:text-sm"
                    >
                      {item.cedula}
                    </td>
                    <td
                      data-label="Tipo de Población"
                      className="px-3 py-3 text-ink-secondary"
                    >
                      {item.tipo_poblacion}
                    </td>
                    <td
                      data-label="N.º Expediente"
                      className="px-3 py-3 font-mono text-xs font-semibold text-up-navy sm:text-sm"
                    >
                      <Link
                        href={`/expedientes/${encodeURIComponent(item.num_expediente)}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md text-up-navy underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-up-navy"
                      >
                        <FolderOpen
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{item.num_expediente}</span>
                        <span className="sr-only">Abrir expediente</span>
                      </Link>
                    </td>
                    <td data-label="Estado" className="px-3 py-3">
                      <EstadoExpedienteBadge estado={item.estado} />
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
