import assert from "node:assert/strict";
import test from "node:test";
import {
  detectarTipoVistaPreviaPorNombre,
  formatearFechaDDMMYYYY,
  formatearFechaLargaEspanol,
  parsearFechaISO,
  sumarDiasFechaISO,
} from "../../src/components/utils/fechas";

test("parsearFechaISO valida fechas exactas y rechaza fechas inválidas", () => {
  assert.deepEqual(parsearFechaISO("2026-12-08"), {
    anio: 2026,
    mes: 12,
    dia: 8,
  });
  assert.equal(parsearFechaISO("2026-02-29"), null);
  assert.equal(parsearFechaISO("08/12/2026"), null);
});

test("formatearFechaDDMMYYYY preserva el día sin desfase UTC-5", () => {
  assert.equal(formatearFechaDDMMYYYY("2026-12-08"), "08/12/2026");
  assert.equal(formatearFechaDDMMYYYY("2026-01-01"), "01/01/2026");
  assert.equal(formatearFechaDDMMYYYY("invalida"), "invalida");
});

test("formatearFechaLargaEspanol produce formato institucional en español", () => {
  assert.equal(
    formatearFechaLargaEspanol("2026-12-08"),
    "8 de diciembre de 2026",
  );
  assert.equal(
    formatearFechaLargaEspanol("2026-03-15"),
    "15 de marzo de 2026",
  );
});

test("sumarDiasFechaISO suma días estándar cruzando meses y años en UTC", () => {
  assert.equal(sumarDiasFechaISO("2026-12-08", 30), "2027-01-07");
  assert.equal(sumarDiasFechaISO("2026-12-08", 7), "2026-12-15");
  assert.equal(sumarDiasFechaISO("2026-02-28", 1), "2026-03-01");
  assert.equal(sumarDiasFechaISO("no-es-fecha", 10), "");
});

test("detectarTipoVistaPreviaPorNombre identifica PDF, JPG/PNG y otros formatos", () => {
  assert.equal(
    detectarTipoVistaPreviaPorNombre("certificado.pdf", "application/pdf"),
    "pdf",
  );
  assert.equal(
    detectarTipoVistaPreviaPorNombre("carne.png", "image/png"),
    "imagen",
  );
  assert.equal(detectarTipoVistaPreviaPorNombre("foto.JPG"), "imagen");
  assert.equal(detectarTipoVistaPreviaPorNombre("archivo.docx"), "otro");
});
