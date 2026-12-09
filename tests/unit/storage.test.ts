import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import type { RowDataPacket } from "mysql2/promise";
import { closePool, query } from "../../src/lib/db";
import {
  eliminarArchivoSeguro,
  guardarArchivoMedico,
  resolverRutaArchivoPublico,
  validarArchivoMedicoBuffer,
} from "../../src/lib/storage/documentos";
import { MAX_UPLOAD_BYTES, MENSAJES_ERROR } from "../../src/lib/validation/sgpbii";
import { loadTestEnv } from "./helpers/env";

before(() => {
  loadTestEnv();
});

after(async () => {
  await closePool();
});

describe("Almacenamiento seguro de documentos médicos (src/lib/storage/documentos.ts)", () => {
  it("acepta firmas binarias reales PDF, JPG y PNG", () => {
    const pdf = validarArchivoMedicoBuffer({
      name: "certificado.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF", "ascii"),
    });
    assert.equal(pdf.ok, true);

    const jpg = validarArchivoMedicoBuffer({
      name: "constancia.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]),
    });
    assert.equal(jpg.ok, true);

    const png = validarArchivoMedicoBuffer({
      name: "carne.png",
      mimeType: "image/png",
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    });
    assert.equal(png.ok, true);
  });

  it("rechaza archivo falso renombrado (PK ZIP/DOCX como .pdf), 0 bytes y > 5 MB con mensaje exacto CP-03", () => {
    const docxDisfrazado = validarArchivoMedicoBuffer({
      name: "informe.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
    });
    assert.deepEqual(docxDisfrazado, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });

    const vacio = validarArchivoMedicoBuffer({
      name: "vacio.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.alloc(0),
    });
    assert.deepEqual(vacio, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });

    const grande = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x41);
    Buffer.from("%PDF-1.4").copy(grande, 0);
    const excedido = validarArchivoMedicoBuffer({
      name: "pesado.pdf",
      mimeType: "application/pdf",
      buffer: grande,
    });
    assert.deepEqual(excedido, {
      ok: false,
      error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });
  });

  it("guarda y elimina archivos de forma segura y bloquea path traversal, null bytes y rutas sin prefijo", async () => {
    assert.equal(
      resolverRutaArchivoPublico("/uploads/documentos_medicos/../../.env.local"),
      null,
    );
    assert.equal(
      resolverRutaArchivoPublico("..\\..\\package.json"),
      null,
    );
    assert.equal(
      resolverRutaArchivoPublico(
        "/uploads/documentos_medicos/doc_001_certificado_css.pdf\0.png",
      ),
      null,
    );
    assert.equal(
      resolverRutaArchivoPublico("doc_001_certificado_css.pdf"),
      null,
    );
    assert.equal(
      resolverRutaArchivoPublico("/uploads/documentos_medicos/sub/doc_001_certificado_css.pdf"),
      null,
    );
    assert.ok(
      resolverRutaArchivoPublico("/uploads/documentos_medicos/doc_001_certificado_css.pdf"),
    );

    const guardado = await guardarArchivoMedico({
      name: "prueba_unitaria_respaldo.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%%EOF\n", "ascii"),
    });

    try {
      assert.ok(guardado.rutaPublica.startsWith("/uploads/documentos_medicos/"));
      const stat = await fs.stat(guardado.rutaAbsoluta);
      assert.ok(stat.isFile());
    } finally {
      await eliminarArchivoSeguro(guardado.rutaPublica);
    }

    await assert.rejects(() => fs.stat(guardado.rutaAbsoluta));
  });

  it("todos los archivos semilla registrados en DOCUMENTO_MEDICO existen en disco y son válidos", async () => {
    const docs = await query<
      (RowDataPacket & { num_documento: string; archivo_adjunto: string })[]
    >("SELECT num_documento, archivo_adjunto FROM DOCUMENTO_MEDICO ORDER BY num_documento");

    assert.ok(docs.length >= 5);

    for (const doc of docs) {
      const rutaAbsoluta = resolverRutaArchivoPublico(doc.archivo_adjunto);
      assert.ok(
        rutaAbsoluta,
        `Ruta pública inválida para ${doc.num_documento}: ${doc.archivo_adjunto}`,
      );
      const buffer = await fs.readFile(rutaAbsoluta);
      const validacion = validarArchivoMedicoBuffer({
        name: doc.archivo_adjunto,
        buffer,
      });
      assert.equal(
        validacion.ok,
        true,
        `Archivo semilla inválido para ${doc.num_documento}: ${doc.archivo_adjunto}`,
      );
    }
  });
});
