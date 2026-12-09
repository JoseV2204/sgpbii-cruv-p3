import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getExpedienteDetalle } from "../../src/app/api/expedientes/[numExpediente]/route";
import { GET as getExpedientes } from "../../src/app/api/expedientes/route";
import { GET as getMedidas } from "../../src/app/api/medidas/route";
import { closePool } from "../../src/lib/db";
import { MENSAJES_ERROR } from "../../src/lib/validation/sgpbii";
import { loadTestEnv } from "../unit/helpers/env";

before(() => {
  loadTestEnv();
});

after(async () => {
  await closePool();
});

describe("Integración API Expedientes y Catálogo de Medidas (MySQL real)", () => {
  it("GET /api/expedientes busca por cédula, nombre, apellido y nombre completo en < 2 s", async () => {
    const consultas = [
      { q: "", minEsperado: 6 },
      { q: "9-745-1120", esperado: "EXP-2026-045" },
      { q: "María", esperado: "EXP-2026-045" },
      { q: "Rodríguez", esperado: "EXP-2026-045" },
      { q: "María Rodríguez", esperado: "EXP-2026-045" },
      { q: "Rodríguez María", esperado: "EXP-2026-045" },
    ];

    for (const caso of consultas) {
      const url = `http://localhost:3000/api/expedientes?q=${encodeURIComponent(caso.q)}`;
      const inicio = performance.now();
      const res = await getExpedientes(new NextRequest(url));
      const duracionMs = performance.now() - inicio;

      assert.equal(res.status, 200);
      assert.ok(
        duracionMs < 2000,
        `Búsqueda '${caso.q}' tardó ${duracionMs.toFixed(1)} ms (>= 2000 ms)`,
      );

      const data = (await res.json()) as {
        expedientes: Array<{ num_expediente: string; cedula: string }>;
      };

      if (caso.minEsperado !== undefined) {
        assert.ok(data.expedientes.length >= caso.minEsperado);
      }
      if (caso.esperado) {
        assert.ok(
          data.expedientes.some((e) => e.num_expediente === caso.esperado),
          `Se esperaba encontrar ${caso.esperado} para q='${caso.q}'`,
        );
      }
    }
  });

  it("GET /api/expedientes escapa wildcards SQL (% y _) y cumple CP-06 en < 2 s", async () => {
    for (const criterio of ["%", "_", "9-999-9999"]) {
      const url = `http://localhost:3000/api/expedientes?q=${encodeURIComponent(criterio)}`;
      const inicio = performance.now();
      const res = await getExpedientes(new NextRequest(url));
      const duracionMs = performance.now() - inicio;

      assert.equal(res.status, 200);
      assert.ok(duracionMs < 2000);
      const data = (await res.json()) as {
        expedientes: unknown[];
        message?: string;
      };
      assert.equal(data.expedientes.length, 0);
      assert.equal(data.message, MENSAJES_ERROR.SIN_RESULTADOS_BUSQUEDA);
    }

    const largo = "a".repeat(101);
    const resLargo = await getExpedientes(
      new NextRequest(`http://localhost:3000/api/expedientes?q=${largo}`),
    );
    assert.equal(resLargo.status, 400);
  });

  it("GET /api/expedientes/[numExpediente] retorna derivados SQL, teléfonos múltiples, atenciones DESC y filtros P-02", async () => {
    const inicio = performance.now();
    const res = await getExpedienteDetalle(
      new NextRequest("http://localhost:3000/api/expedientes/EXP-2026-045"),
      { params: Promise.resolve({ numExpediente: "EXP-2026-045" }) },
    );
    const duracionMs = performance.now() - inicio;

    assert.equal(res.status, 200);
    assert.ok(duracionMs < 2000);

    const data = (await res.json()) as {
      beneficiario: { edad: number; telefonos: string[]; cedula: string };
      expediente: { dias_activo: number; estado: string; num_expediente: string };
      atenciones: Array<{
        num_atencion: string;
        fecha_atencion: string;
        tipo_atencion: string;
        total_documentos: number;
        medidas: Array<{ cod_medida: string; dias_vigencia: number }>;
      }>;
    };

    assert.equal(data.beneficiario.cedula, "9-745-1120");
    assert.equal(typeof data.beneficiario.edad, "number");
    assert.ok(data.beneficiario.edad >= 18);
    assert.deepEqual(data.beneficiario.telefonos, ["6412-8834", "998-4120"]);
    assert.equal(data.expediente.num_expediente, "EXP-2026-045");
    assert.equal(typeof data.expediente.dias_activo, "number");
    assert.ok(data.expediente.dias_activo >= 0);

    const atencion101 = data.atenciones.find((atencion) => atencion.num_atencion === "AT-101");
    const atencion102 = data.atenciones.find((atencion) => atencion.num_atencion === "AT-102");
    assert.ok(atencion101, "se conserva la atención semilla AT-101 aunque existan altas de pruebas previas");
    assert.ok(atencion102, "se conserva la atención semilla AT-102 aunque existan altas de pruebas previas");
    assert.ok(data.atenciones.length >= 2);
    assert.ok(data.atenciones.every((atencion, indice, lista) => indice === 0 || lista[indice - 1].fecha_atencion >= atencion.fecha_atencion));
    assert.equal(atencion101.total_documentos, 1);
    assert.equal(atencion102.total_documentos, 1);
    assert.ok(atencion102.medidas.length >= 2);
    assert.ok(atencion102.medidas[0].dias_vigencia > 0);

    // Filtro por tipo_atencion
    const resTipo = await getExpedienteDetalle(
      new NextRequest(
        "http://localhost:3000/api/expedientes/EXP-2026-045?tipo_atencion=primera%20vez",
      ),
      { params: Promise.resolve({ numExpediente: "EXP-2026-045" }) },
    );
    assert.equal(resTipo.status, 200);
    const dataTipo = (await resTipo.json()) as {
      atenciones: Array<{ num_atencion: string }>;
    };
    assert.ok(dataTipo.atenciones.some((atencion) => atencion.num_atencion === "AT-101"));

    // Filtro por rango de fecha
    const resRango = await getExpedienteDetalle(
      new NextRequest(
        "http://localhost:3000/api/expedientes/EXP-2026-045?fecha_desde=2026-11-01&fecha_hasta=2026-11-30",
      ),
      { params: Promise.resolve({ numExpediente: "EXP-2026-045" }) },
    );
    assert.equal(resRango.status, 200);
    const dataRango = (await resRango.json()) as {
      atenciones: Array<{ num_atencion: string }>;
    };
    assert.equal(dataRango.atenciones.length, 1);
    assert.equal(dataRango.atenciones[0].num_atencion, "AT-102");

    // Filtro por fecha exacta
    const resFechaExacta = await getExpedienteDetalle(
      new NextRequest(
        "http://localhost:3000/api/expedientes/EXP-2026-045?fecha=2026-10-12",
      ),
      { params: Promise.resolve({ numExpediente: "EXP-2026-045" }) },
    );
    assert.equal(resFechaExacta.status, 200);
    const dataExacta = (await resFechaExacta.json()) as {
      atenciones: Array<{ num_atencion: string }>;
    };
    assert.equal(dataExacta.atenciones.length, 1);
    assert.equal(dataExacta.atenciones[0].num_atencion, "AT-101");
  });

  it("GET /api/expedientes/[numExpediente] maneja estado vacío P-02, 404 y rechazo de filtros inventados", async () => {
    const resSinAtenciones = await getExpedienteDetalle(
      new NextRequest("http://localhost:3000/api/expedientes/EXP-2026-102"),
      { params: Promise.resolve({ numExpediente: "EXP-2026-102" }) },
    );
    assert.equal(resSinAtenciones.status, 200);
    const dataVacio = (await resSinAtenciones.json()) as {
      atenciones: unknown[];
      message?: string;
    };
    assert.equal(dataVacio.atenciones.length, 0);
    assert.equal(dataVacio.message, MENSAJES_ERROR.EXPEDIENTE_SIN_ATENCIONES);

    const res404 = await getExpedienteDetalle(
      new NextRequest("http://localhost:3000/api/expedientes/EXP-NO-EXISTE"),
      { params: Promise.resolve({ numExpediente: "EXP-NO-EXISTE" }) },
    );
    assert.equal(res404.status, 404);

    const resFiltroInventado = await getExpedienteDetalle(
      new NextRequest(
        "http://localhost:3000/api/expedientes/EXP-2026-045?estado=activo",
      ),
      { params: Promise.resolve({ numExpediente: "EXP-2026-045" }) },
    );
    assert.equal(resFiltroInventado.status, 400);

    const resRangoInvalido = await getExpedienteDetalle(
      new NextRequest(
        "http://localhost:3000/api/expedientes/EXP-2026-045?fecha_desde=2026-12-05&fecha_hasta=2026-11-01",
      ),
      { params: Promise.resolve({ numExpediente: "EXP-2026-045" }) },
    );
    assert.equal(resRangoInvalido.status, 400);
  });

  it("GET /api/medidas devuelve el catálogo completo ordenado", async () => {
    const res = await getMedidas();
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      medidas: Array<{
        cod_medida: string;
        nombre_medida: string;
        duracion_dias_estandar: number;
      }>;
    };
    assert.ok(data.medidas.length >= 5);
    assert.deepEqual(
      data.medidas.slice(0, 5).map((m) => m.cod_medida),
      ["MED-01", "MED-02", "MED-03", "MED-04", "MED-05"],
    );
    assert.ok(data.medidas.every((m) => m.duracion_dias_estandar > 0));
  });
});
