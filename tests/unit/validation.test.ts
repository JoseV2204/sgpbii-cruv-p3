import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_UPLOAD_BYTES,
  MENSAJES_ERROR,
  documentoMedicoMetaSchema,
  filtroHistorialSchema,
  obtenerFechaHoyPanama,
  paso1AtencionSchema,
  paso2MedidasSchema,
  validarArchivoMetadata,
} from "../../src/lib/validation/sgpbii";

describe("Validaciones Zod y reglas de negocio (src/lib/validation/sgpbii.ts)", () => {
  it("preserva literalmente los mensajes exactos de CP-01 a CP-06 y P-02", () => {
    assert.equal(
      MENSAJES_ERROR.SIN_RESULTADOS_BUSQUEDA,
      "No se encontraron beneficiarios o expedientes que coincidan con la búsqueda",
    );
    assert.equal(
      MENSAJES_ERROR.EXPEDIENTE_SIN_ATENCIONES,
      "Este expediente aún no registra atenciones",
    );
    assert.equal(
      MENSAJES_ERROR.EXPEDIENTE_CERRADO,
      "No se pueden registrar atenciones en un expediente cerrado",
    );
    assert.equal(
      MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA,
      "La fecha de vencimiento debe ser posterior a la fecha de inicio",
    );
    assert.equal(
      MENSAJES_ERROR.ARCHIVO_INVALIDO,
      "Solo se permiten archivos PDF, JPG o PNG con un tamaño máximo de 5 MB",
    );
  });

  it("paso1AtencionSchema valida fecha no futura, tipo de atención y certificación", () => {
    const hoy = obtenerFechaHoyPanama();
    const valido = paso1AtencionSchema.safeParse({
      fecha_atencion: hoy,
      tipo_atencion: "seguimiento",
      observaciones: "Seguimiento de adecuación académica.",
      requiere_certificacion: "1",
    });
    assert.equal(valido.success, true);
    if (valido.success) {
      assert.equal(valido.data.requiere_certificacion, 1);
    }

    const futuro = paso1AtencionSchema.safeParse({
      fecha_atencion: "2099-12-31",
      tipo_atencion: "seguimiento",
      observaciones: "Fecha futura inválida.",
      requiere_certificacion: 0,
    });
    assert.equal(futuro.success, false);

    const calendarioInvalido = paso1AtencionSchema.safeParse({
      fecha_atencion: "2026-02-30",
      tipo_atencion: "primera vez",
      observaciones: "Fecha inexistente.",
      requiere_certificacion: 0,
    });
    assert.equal(calendarioInvalido.success, false);

    const tipoInvalido = paso1AtencionSchema.safeParse({
      fecha_atencion: hoy,
      tipo_atencion: "urgencia",
      observaciones: "Tipo fuera de ENUM.",
      requiere_certificacion: 0,
    });
    assert.equal(tipoInvalido.success, false);
  });

  it("paso2MedidasSchema rechaza arreglo vacío, medidas duplicadas, horas negativas y fecha_vencimiento <= fecha_inicio (CP-04)", () => {
    const vacio = paso2MedidasSchema.safeParse({ medidas: [] });
    assert.equal(vacio.success, false);

    const duplicado = paso2MedidasSchema.safeParse({
      medidas: [
        {
          cod_medida: "MED-01",
          fecha_inicio: "2026-12-01",
          fecha_vencimiento: "2026-12-20",
          horas_otorgadas: 4,
          estado_medida: "vigente",
        },
        {
          cod_medida: "MED-01",
          fecha_inicio: "2026-12-01",
          fecha_vencimiento: "2026-12-30",
          horas_otorgadas: 2,
          estado_medida: "vigente",
        },
      ],
    });
    assert.equal(duplicado.success, false);

    const cp04 = paso2MedidasSchema.safeParse({
      medidas: [
        {
          cod_medida: "MED-02",
          fecha_inicio: "2026-12-08",
          fecha_vencimiento: "2026-12-01",
          horas_otorgadas: 4,
          estado_medida: "vigente",
        },
      ],
    });
    assert.equal(cp04.success, false);
    if (!cp04.success) {
      assert.ok(
        cp04.error.issues.some(
          (i) => i.message === MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA,
        ),
      );
    }

    const horasNegativas = paso2MedidasSchema.safeParse({
      medidas: [
        {
          cod_medida: "MED-04",
          fecha_inicio: "2026-12-01",
          fecha_vencimiento: "2026-12-15",
          horas_otorgadas: -1,
          estado_medida: "vigente",
        },
      ],
    });
    assert.equal(horasNegativas.success, false);

    for (const valorInvalido of ["", "   ", null, undefined, false, true, -1, 1.5, "abc"]) {
      const res = paso2MedidasSchema.safeParse({
        medidas: [
          {
            cod_medida: "MED-04",
            fecha_inicio: "2026-12-01",
            fecha_vencimiento: "2026-12-15",
            horas_otorgadas: valorInvalido,
            estado_medida: "vigente",
          },
        ],
      });
      assert.equal(
        res.success,
        false,
        `horas_otorgadas debería rechazar ${String(valorInvalido)}`,
      );
    }

    for (const [valorValido, esperado] of [
      [0, 0],
      [4, 4],
      ["8", 8],
    ] as const) {
      const res = paso2MedidasSchema.safeParse({
        medidas: [
          {
            cod_medida: "MED-04",
            fecha_inicio: "2026-12-01",
            fecha_vencimiento: "2026-12-15",
            horas_otorgadas: valorValido,
            estado_medida: "vigente",
          },
        ],
      });
      assert.equal(res.success, true);
      if (res.success) {
        assert.equal(res.data.medidas[0].horas_otorgadas, esperado);
      }
    }
  });

  it("documentoMedicoMetaSchema y validarArchivoMetadata aplican reglas de CP-02 y CP-03", () => {
    const hoy = obtenerFechaHoyPanama();
    const metaValida = documentoMedicoMetaSchema.safeParse({
      institucion_emisora: "CSS",
      tipo_documento: "certificado médico",
      fecha_emision: hoy,
      diagnostico_certificado: "Rehabilitación física semanal",
    });
    assert.equal(metaValida.success, true);

    const pdfValido = validarArchivoMetadata({
      name: "certificado.pdf",
      type: "application/pdf",
      size: 1_200_000,
    });
    assert.equal(pdfValido.ok, true);

    const jpgValido = validarArchivoMetadata({
      name: "constancia.jpg",
      type: "image/jpeg",
      size: 400_000,
    });
    assert.equal(jpgValido.ok, true);

    const pngValido = validarArchivoMetadata({
      name: "carne.png",
      type: "image/png",
      size: 250_000,
    });
    assert.equal(pngValido.ok, true);

    const docxInvalido = validarArchivoMetadata({
      name: "constancia.docx",
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 120_000,
    });
    assert.deepEqual(docxInvalido, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });

    const excede5Mb = validarArchivoMetadata({
      name: "pesado.pdf",
      type: "application/pdf",
      size: MAX_UPLOAD_BYTES + 1,
    });
    assert.deepEqual(excede5Mb, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });

    const vacio = validarArchivoMetadata({
      name: "vacio.pdf",
      type: "application/pdf",
      size: 0,
    });
    assert.deepEqual(vacio, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });

    const nullByte = validarArchivoMetadata({
      name: "evil.docx\0.pdf",
      type: "application/pdf",
      size: 1024,
    });
    assert.deepEqual(nullByte, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });

    const sinNombreBase = validarArchivoMetadata({
      name: ".pdf",
      type: "application/pdf",
      size: 1024,
    });
    assert.deepEqual(sinNombreBase, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });
  });

  it("filtroHistorialSchema valida únicamente tipo_atencion y rango de fechas", () => {
    assert.equal(
      filtroHistorialSchema.safeParse({
        tipo_atencion: "crisis",
        fecha_desde: "2026-10-01",
        fecha_hasta: "2026-12-06",
      }).success,
      true,
    );

    assert.equal(
      filtroHistorialSchema.safeParse({
        fecha_desde: "2026-12-05",
        fecha_hasta: "2026-11-01",
      }).success,
      false,
    );
  });
});
