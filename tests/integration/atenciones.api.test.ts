import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import type { RowDataPacket } from "mysql2/promise";
import { NextRequest } from "next/server";
import { POST as postDocumentoAtencion } from "../../src/app/api/atenciones/[numAtencion]/documentos/route";
import { GET as getAtencionDetalle } from "../../src/app/api/atenciones/[numAtencion]/route";
import { POST as postAtencion } from "../../src/app/api/atenciones/route";
import { GET as getArchivoDocumento } from "../../src/app/api/documentos/[numDocumento]/archivo/route";
import { closePool, query, withTransaction } from "../../src/lib/db";
import {
  obtenerInfoErrorMysql,
  registrarAtencionConTransaccion,
} from "../../src/lib/repositories/atenciones.repo";
import {
  eliminarArchivoSeguro,
  getUploadRoot,
  resolverRutaArchivoPublico,
} from "../../src/lib/storage/documentos";
import {
  MAX_UPLOAD_BYTES,
  MENSAJES_ERROR,
  obtenerFechaHoyPanama,
} from "../../src/lib/validation/sgpbii";
import { loadTestEnv } from "../unit/helpers/env";

before(() => {
  loadTestEnv();
});

after(async () => {
  await closePool();
});

function crearBufferPdfValido(): Buffer {
  return Buffer.from(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n",
    "ascii",
  );
}

function crearBufferPngValido(): Buffer {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
  ]);
}

async function obtenerConteosTablas(): Promise<{
  atenciones: number;
  detalles: number;
  documentos: number;
}> {
  const [a] = await query<(RowDataPacket & { total: number })[]>(
    "SELECT COUNT(*) AS total FROM ATENCION",
  );
  const [dam] = await query<(RowDataPacket & { total: number })[]>(
    "SELECT COUNT(*) AS total FROM DETALLE_ATENCION_MEDIDA",
  );
  const [doc] = await query<(RowDataPacket & { total: number })[]>(
    "SELECT COUNT(*) AS total FROM DOCUMENTO_MEDICO",
  );
  return {
    atenciones: Number(a.total),
    detalles: Number(dam.total),
    documentos: Number(doc.total),
  };
}

async function limpiarAtencionCreada(numAtencion: string): Promise<void> {
  const docs = await query<
    (RowDataPacket & { num_documento: string; archivo_adjunto: string })[]
  >(
    "SELECT num_documento, archivo_adjunto FROM DOCUMENTO_MEDICO WHERE num_atencion = ?",
    [numAtencion],
  );

  await withTransaction(async (conn) => {
    await conn.execute("DELETE FROM DOCUMENTO_MEDICO WHERE num_atencion = ?", [
      numAtencion,
    ]);
    await conn.execute(
      "DELETE FROM DETALLE_ATENCION_MEDIDA WHERE num_atencion = ?",
      [numAtencion],
    );
    await conn.execute("DELETE FROM ATENCION WHERE num_atencion = ?", [
      numAtencion,
    ]);
  });

  for (const doc of docs) {
    await eliminarArchivoSeguro(doc.archivo_adjunto).catch(() => undefined);
  }
}

async function limpiarDocumentoCreado(numDocumento: string): Promise<void> {
  const docs = await query<
    (RowDataPacket & { archivo_adjunto: string })[]
  >(
    "SELECT archivo_adjunto FROM DOCUMENTO_MEDICO WHERE num_documento = ?",
    [numDocumento],
  );

  await withTransaction(async (conn) => {
    await conn.execute("DELETE FROM DOCUMENTO_MEDICO WHERE num_documento = ?", [
      numDocumento,
    ]);
  });

  for (const doc of docs) {
    await eliminarArchivoSeguro(doc.archivo_adjunto).catch(() => undefined);
  }
}

describe("Integración API Atenciones, Documentos Médicos y Transacciones (MySQL real)", () => {
  it("CP-01: registra atención con 2 medidas en EXP-2026-045 y consulta GET /api/atenciones/[numAtencion]", async () => {
    const hoy = obtenerFechaHoyPanama();
    const formData = new FormData();
    formData.set("num_expediente", "EXP-2026-045");
    formData.set("fecha_atencion", hoy);
    formData.set("tipo_atencion", "seguimiento");
    formData.set(
      "observaciones",
      "Seguimiento de adecuación y permiso especial (CP-01).",
    );
    formData.set("requiere_certificacion", "1");
    formData.set(
      "medidas",
      JSON.stringify([
        {
          cod_medida: "MED-01",
          fecha_inicio: hoy,
          fecha_vencimiento: "2027-03-08",
          horas_otorgadas: 4,
          estado_medida: "vigente",
        },
        {
          cod_medida: "MED-04",
          fecha_inicio: hoy,
          fecha_vencimiento: "2027-01-07",
          horas_otorgadas: 8,
          estado_medida: "vigente",
        },
      ]),
    );
    formData.set("adjuntar_documento", "false");

    let numAtencionCreado: string | null = null;

    try {
      const res = await postAtencion(
        new NextRequest("http://localhost:3000/api/atenciones", {
          method: "POST",
          body: formData,
        }),
      );
      assert.equal(res.status, 201);

      const creado = (await res.json()) as {
        num_atencion: string;
        num_documento?: string;
        message: string;
      };
      numAtencionCreado = creado.num_atencion;
      assert.match(creado.num_atencion, /^AT-\d+$/);
      assert.equal(creado.num_documento, undefined);

      const detalleRes = await getAtencionDetalle(
        new NextRequest(
          `http://localhost:3000/api/atenciones/${creado.num_atencion}`,
        ),
        { params: Promise.resolve({ numAtencion: creado.num_atencion }) },
      );
      assert.equal(detalleRes.status, 200);

      const detalle = (await detalleRes.json()) as {
        atencion: { num_atencion: string; requiere_certificacion: number };
        expediente: { num_expediente: string; dias_activo: number };
        beneficiario: { edad: number; telefonos: string[] };
        medidas: Array<{
          cod_medida: string;
          horas_otorgadas: number;
          dias_vigencia: number;
          descripcion: string;
        }>;
        documentos: unknown[];
      };

      assert.equal(detalle.atencion.num_atencion, creado.num_atencion);
      assert.equal(detalle.atencion.requiere_certificacion, 1);
      assert.equal(detalle.expediente.num_expediente, "EXP-2026-045");
      assert.ok(detalle.beneficiario.edad >= 18);
      assert.equal(detalle.medidas.length, 2);
      assert.ok(detalle.medidas.every((m) => m.dias_vigencia > 0 && m.descripcion.length > 0));
      assert.equal(detalle.documentos.length, 0);
    } finally {
      if (numAtencionCreado) {
        await limpiarAtencionCreada(numAtencionCreado);
      }
    }
  });

  it("CP-02: registra atención con documento PDF en EXP-2026-088, guarda archivo y sirve vista previa/descarga", async () => {
    const hoy = obtenerFechaHoyPanama();
    const pdfBytes = crearBufferPdfValido();
    const formData = new FormData();
    formData.set("num_expediente", "EXP-2026-088");
    formData.set("fecha_atencion", hoy);
    formData.set("tipo_atencion", "crisis");
    formData.set(
      "observaciones",
      "Atención con certificado médico adjunto (CP-02).",
    );
    formData.set("requiere_certificacion", "1");
    formData.set(
      "medidas",
      JSON.stringify([
        {
          cod_medida: "MED-02",
          fecha_inicio: hoy,
          fecha_vencimiento: "2026-12-23",
          horas_otorgadas: 6,
          estado_medida: "vigente",
        },
      ]),
    );
    formData.set("adjuntar_documento", "true");
    formData.set("institucion_emisora", "CSS");
    formData.set("tipo_documento", "certificado médico");
    formData.set("fecha_emision", hoy);
    formData.set("diagnostico_certificado", "Migraña aguda con reposo indicado");
    formData.set(
      "archivo",
      new File([new Uint8Array(pdfBytes)], "certificado.pdf", {
        type: "application/pdf",
      }),
    );

    let numAtencionCreado: string | null = null;

    try {
      const res = await postAtencion(
        new NextRequest("http://localhost:3000/api/atenciones", {
          method: "POST",
          body: formData,
        }),
      );
      assert.equal(res.status, 201);

      const creado = (await res.json()) as {
        num_atencion: string;
        num_documento?: string;
      };
      numAtencionCreado = creado.num_atencion;
      assert.ok(creado.num_documento);
      assert.match(creado.num_documento, /^DOC-\d+$/);

      const detalleRes = await getAtencionDetalle(
        new NextRequest(
          `http://localhost:3000/api/atenciones/${creado.num_atencion}`,
        ),
        { params: Promise.resolve({ numAtencion: creado.num_atencion }) },
      );
      assert.equal(detalleRes.status, 200);
      const detalle = (await detalleRes.json()) as {
        documentos: Array<{ num_documento: string; archivo_adjunto: string }>;
      };
      assert.equal(detalle.documentos.length, 1);

      const rutaFisica = resolverRutaArchivoPublico(
        detalle.documentos[0].archivo_adjunto,
      );
      assert.ok(rutaFisica);
      const stat = await fs.stat(rutaFisica);
      assert.ok(stat.isFile());

      // Vista previa inline
      const inlineRes = await getArchivoDocumento(
        new NextRequest(
          `http://localhost:3000/api/documentos/${creado.num_documento}/archivo`,
        ),
        { params: Promise.resolve({ numDocumento: creado.num_documento }) },
      );
      assert.equal(inlineRes.status, 200);
      assert.equal(inlineRes.headers.get("content-type"), "application/pdf");
      assert.equal(inlineRes.headers.get("x-content-type-options"), "nosniff");
      assert.match(
        inlineRes.headers.get("content-disposition") || "",
        /^inline;/,
      );

      // Descarga attachment
      const downloadRes = await getArchivoDocumento(
        new NextRequest(
          `http://localhost:3000/api/documentos/${creado.num_documento}/archivo?download=1`,
        ),
        { params: Promise.resolve({ numDocumento: creado.num_documento }) },
      );
      assert.equal(downloadRes.status, 200);
      assert.match(
        downloadRes.headers.get("content-disposition") || "",
        /^attachment;/,
      );
    } finally {
      if (numAtencionCreado) {
        await limpiarAtencionCreada(numAtencionCreado);
      }
    }
  });

  it("P-05: POST /api/atenciones/[numAtencion]/documentos adjunta respaldo adicional y retorna 404 si no existe atención", async () => {
    const hoy = obtenerFechaHoyPanama();
    const pngBytes = crearBufferPngValido();
    const formData = new FormData();
    formData.set("institucion_emisora", "SENADIS");
    formData.set("tipo_documento", "carné SENADIS");
    formData.set("fecha_emision", hoy);
    formData.set("diagnostico_certificado", "Control visual complementario");
    formData.set(
      "archivo",
      new File([new Uint8Array(pngBytes)], "respaldo_p05.png", {
        type: "image/png",
      }),
    );

    let numDocCreado: string | null = null;

    try {
      const res = await postDocumentoAtencion(
        new NextRequest("http://localhost:3000/api/atenciones/AT-101/documentos", {
          method: "POST",
          body: formData,
        }),
        { params: Promise.resolve({ numAtencion: "AT-101" }) },
      );
      assert.equal(res.status, 201);
      const data = (await res.json()) as {
        documento: { num_documento: string; num_atencion: string };
      };
      numDocCreado = data.documento.num_documento;
      assert.equal(data.documento.num_atencion, "AT-101");

      const archivoRes = await getArchivoDocumento(
        new NextRequest(
          `http://localhost:3000/api/documentos/${numDocCreado}/archivo`,
        ),
        { params: Promise.resolve({ numDocumento: numDocCreado }) },
      );
      assert.equal(archivoRes.status, 200);
      assert.equal(archivoRes.headers.get("content-type"), "image/png");
    } finally {
      if (numDocCreado) {
        await limpiarDocumentoCreado(numDocCreado);
      }
    }

    const res404 = await postDocumentoAtencion(
      new NextRequest(
        "http://localhost:3000/api/atenciones/AT-NO-EXISTE/documentos",
        {
          method: "POST",
          body: formData,
        },
      ),
      { params: Promise.resolve({ numAtencion: "AT-NO-EXISTE" }) },
    );
    assert.equal(res404.status, 404);
  });

  it("CP-03: rechaza .docx, PDF falsificado y > 5 MB en P-03 y P-05 sin persistir en BD ni disco", async () => {
    const hoy = obtenerFechaHoyPanama();
    const conteoAntes = await obtenerConteosTablas();
    const archivosAntes = (await fs.readdir(getUploadRoot())).sort();

    const pesado = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x41);
    Buffer.from("%PDF-1.4").copy(pesado, 0);

    const archivosInvalidos = [
      new File([Buffer.from("docx falso")], "constancia.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      new File(
        [new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])],
        "disfrazado.pdf",
        { type: "application/pdf" },
      ),
      new File([new Uint8Array(pesado)], "enorme.pdf", {
        type: "application/pdf",
      }),
    ];

    for (const archivo of archivosInvalidos) {
      const fd = new FormData();
      fd.set("num_expediente", "EXP-2026-045");
      fd.set("fecha_atencion", hoy);
      fd.set("tipo_atencion", "seguimiento");
      fd.set("observaciones", "Prueba de archivo inválido CP-03.");
      fd.set("requiere_certificacion", "0");
      fd.set(
        "medidas",
        JSON.stringify([
          {
            cod_medida: "MED-01",
            fecha_inicio: hoy,
            fecha_vencimiento: "2027-01-10",
            horas_otorgadas: 2,
            estado_medida: "vigente",
          },
        ]),
      );
      fd.set("adjuntar_documento", "true");
      fd.set("institucion_emisora", "CSS");
      fd.set("tipo_documento", "certificado médico");
      fd.set("fecha_emision", hoy);
      fd.set("diagnostico_certificado", "Diagnóstico de prueba");
      fd.set("archivo", archivo);

      const res = await postAtencion(
        new NextRequest("http://localhost:3000/api/atenciones", {
          method: "POST",
          body: fd,
        }),
      );
      assert.equal(res.status, 400);
      const body = (await res.json()) as { error: string };
      assert.equal(body.error, MENSAJES_ERROR.ARCHIVO_INVALIDO);
    }

    const fdP05 = new FormData();
    fdP05.set("institucion_emisora", "CSS");
    fdP05.set("tipo_documento", "certificado médico");
    fdP05.set("fecha_emision", hoy);
    fdP05.set("diagnostico_certificado", "Prueba CP-03 en P-05");
    fdP05.set(
      "archivo",
      new File([Buffer.from("docx")], "invalido.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    );

    const resP05 = await postDocumentoAtencion(
      new NextRequest("http://localhost:3000/api/atenciones/AT-101/documentos", {
        method: "POST",
        body: fdP05,
      }),
      { params: Promise.resolve({ numAtencion: "AT-101" }) },
    );
    assert.equal(resP05.status, 400);
    const bodyP05 = (await resP05.json()) as { error: string };
    assert.equal(bodyP05.error, MENSAJES_ERROR.ARCHIVO_INVALIDO);

    const conteoDespues = await obtenerConteosTablas();
    const archivosDespues = (await fs.readdir(getUploadRoot())).sort();
    assert.deepEqual(conteoDespues, conteoAntes);
    assert.deepEqual(archivosDespues, archivosAntes);
  });

  it("CP-04 y CP-05: rechaza fecha_vencimiento <= fecha_inicio y expediente cerrado con mensajes literales", async () => {
    const hoy = obtenerFechaHoyPanama();
    const conteoAntes = await obtenerConteosTablas();

    // CP-04
    const fdCp04 = new FormData();
    fdCp04.set("num_expediente", "EXP-2026-045");
    fdCp04.set("fecha_atencion", hoy);
    fdCp04.set("tipo_atencion", "seguimiento");
    fdCp04.set("observaciones", "Prueba CP-04 fechas invertidas.");
    fdCp04.set("requiere_certificacion", "0");
    fdCp04.set(
      "medidas",
      JSON.stringify([
        {
          cod_medida: "MED-02",
          fecha_inicio: "2026-12-08",
          fecha_vencimiento: "2026-12-01",
          horas_otorgadas: 4,
          estado_medida: "vigente",
        },
      ]),
    );
    fdCp04.set("adjuntar_documento", "false");

    const resCp04 = await postAtencion(
      new NextRequest("http://localhost:3000/api/atenciones", {
        method: "POST",
        body: fdCp04,
      }),
    );
    assert.equal(resCp04.status, 400);
    const bodyCp04 = (await resCp04.json()) as { error: string };
    assert.equal(bodyCp04.error, MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA);

    // CP-05
    const fdCp05 = new FormData();
    fdCp05.set("num_expediente", "EXP-2026-019");
    fdCp05.set("fecha_atencion", hoy);
    fdCp05.set("tipo_atencion", "seguimiento");
    fdCp05.set("observaciones", "Prueba CP-05 expediente cerrado.");
    fdCp05.set("requiere_certificacion", "0");
    fdCp05.set(
      "medidas",
      JSON.stringify([
        {
          cod_medida: "MED-01",
          fecha_inicio: hoy,
          fecha_vencimiento: "2027-01-10",
          horas_otorgadas: 4,
          estado_medida: "vigente",
        },
      ]),
    );
    fdCp05.set("adjuntar_documento", "false");

    const resCp05 = await postAtencion(
      new NextRequest("http://localhost:3000/api/atenciones", {
        method: "POST",
        body: fdCp05,
      }),
    );
    assert.equal(resCp05.status, 400);
    const bodyCp05 = (await resCp05.json()) as { error: string };
    assert.equal(bodyCp05.error, MENSAJES_ERROR.EXPEDIENTE_CERRADO);

    // Errores 404 en recursos inexistentes
    const resAt404 = await getAtencionDetalle(
      new NextRequest("http://localhost:3000/api/atenciones/AT-NO-EXISTE"),
      { params: Promise.resolve({ numAtencion: "AT-NO-EXISTE" }) },
    );
    assert.equal(resAt404.status, 404);

    const resDoc404 = await getArchivoDocumento(
      new NextRequest(
        "http://localhost:3000/api/documentos/DOC-NO-EXISTE/archivo",
      ),
      { params: Promise.resolve({ numDocumento: "DOC-NO-EXISTE" }) },
    );
    assert.equal(resDoc404.status, 404);

    // Medidas duplicadas (CU-04 5c), medida inexistente, fecha futura y horas overflow
    const casosRechazo400 = [
      {
        desc: "medidas duplicadas",
        fecha: hoy,
        medidas: [
          {
            cod_medida: "MED-01",
            fecha_inicio: hoy,
            fecha_vencimiento: "2027-01-10",
            horas_otorgadas: 2,
            estado_medida: "vigente",
          },
          {
            cod_medida: "MED-01",
            fecha_inicio: hoy,
            fecha_vencimiento: "2027-01-20",
            horas_otorgadas: 4,
            estado_medida: "vigente",
          },
        ],
      },
      {
        desc: "medida inexistente",
        fecha: hoy,
        medidas: [
          {
            cod_medida: "MED-99",
            fecha_inicio: hoy,
            fecha_vencimiento: "2027-01-10",
            horas_otorgadas: 2,
            estado_medida: "vigente",
          },
        ],
      },
      {
        desc: "fecha_atencion futura",
        fecha: "2099-01-01",
        medidas: [
          {
            cod_medida: "MED-01",
            fecha_inicio: hoy,
            fecha_vencimiento: "2027-01-10",
            horas_otorgadas: 2,
            estado_medida: "vigente",
          },
        ],
      },
      {
        desc: "horas_otorgadas overflow INT",
        fecha: hoy,
        medidas: [
          {
            cod_medida: "MED-01",
            fecha_inicio: hoy,
            fecha_vencimiento: "2027-01-10",
            horas_otorgadas: 2147483648,
            estado_medida: "vigente",
          },
        ],
      },
    ];

    for (const caso of casosRechazo400) {
      const fd = new FormData();
      fd.set("num_expediente", "EXP-2026-045");
      fd.set("fecha_atencion", caso.fecha);
      fd.set("tipo_atencion", "seguimiento");
      fd.set("observaciones", `Prueba rechazo ${caso.desc}`);
      fd.set("requiere_certificacion", "0");
      fd.set("medidas", JSON.stringify(caso.medidas));
      fd.set("adjuntar_documento", "false");

      const res = await postAtencion(
        new NextRequest("http://localhost:3000/api/atenciones", {
          method: "POST",
          body: fd,
        }),
      );
      assert.equal(
        res.status,
        400,
        `Se esperaba 400 para caso '${caso.desc}'`,
      );
    }

    const conteoDespues = await obtenerConteosTablas();
    assert.deepEqual(conteoDespues, conteoAntes);
  });

  it("Rollback real BD + limpieza compensatoria de archivo ante error de trigger trg_documento_bi", async () => {
    const hoy = obtenerFechaHoyPanama();
    const conteoAntes = await obtenerConteosTablas();
    const archivosAntes = (await fs.readdir(getUploadRoot())).sort();

    await assert.rejects(
      async () => {
        await registrarAtencionConTransaccion(
          {
            payload: {
              num_expediente: "EXP-2026-045",
              fecha_atencion: hoy,
              tipo_atencion: "seguimiento",
              observaciones: "Prueba de rollback real por trg_documento_bi.",
              requiere_certificacion: 1,
              medidas: [
                {
                  cod_medida: "MED-01",
                  fecha_inicio: hoy,
                  fecha_vencimiento: "2027-02-08",
                  horas_otorgadas: 4,
                  estado_medida: "vigente",
                },
              ],
              adjuntar_documento: true,
              documento: {
                institucion_emisora: "CSS",
                tipo_documento: "certificado médico",
                fecha_emision: "2099-01-01",
                diagnostico_certificado: "Fecha futura para disparar trigger SQL",
              },
            },
            archivo: {
              name: "rollback_trigger.pdf",
              mimeType: "application/pdf",
              buffer: crearBufferPdfValido(),
            },
          },
          { omitirValidacionFechaFutura: true },
        );
      },
      (err: unknown) => {
        const mysqlErr = obtenerInfoErrorMysql(err);
        assert.equal(mysqlErr.errno, 1644);
        assert.match(
          mysqlErr.message || "",
          /fecha de emision del documento medico no puede ser futura/,
        );
        return true;
      },
    );

    const conteoDespues = await obtenerConteosTablas();
    const archivosDespues = (await fs.readdir(getUploadRoot())).sort();
    assert.deepEqual(conteoDespues, conteoAntes);
    assert.deepEqual(archivosDespues, archivosAntes);
  });
});
