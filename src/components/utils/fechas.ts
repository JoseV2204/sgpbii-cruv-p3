/**
 * Utilidades puras para manejo de fechas en formato ISO ("YYYY-MM-DD")
 * sin desfase de zona horaria UTC-5 (America/Panama).
 * Prohibido usar `new Date("YYYY-MM-DD")` directamente para formatear o sumar días.
 */

const MESES_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

export function parsearFechaISO(
  valor: string,
): { anio: number; mes: number; dia: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return null;
  }
  const [anio, mes, dia] = valor.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) {
    return null;
  }
  return { anio, mes, dia };
}

export function formatearFechaDDMMYYYY(valor: string): string {
  const partes = parsearFechaISO(valor);
  if (!partes) {
    return valor;
  }
  const dd = String(partes.dia).padStart(2, "0");
  const mm = String(partes.mes).padStart(2, "0");
  return `${dd}/${mm}/${partes.anio}`;
}

export function formatearFechaLargaEspanol(valor: string): string {
  const partes = parsearFechaISO(valor);
  if (!partes) {
    return valor;
  }
  const nombreMes = MESES_ES[partes.mes - 1];
  return `${partes.dia} de ${nombreMes} de ${partes.anio}`;
}

export function sumarDiasFechaISO(valor: string, dias: number): string {
  const partes = parsearFechaISO(valor);
  if (!partes || !Number.isFinite(dias)) {
    return "";
  }
  const ms = Date.UTC(
    partes.anio,
    partes.mes - 1,
    partes.dia + Math.trunc(dias),
  );
  const resultado = new Date(ms);
  const yyyy = resultado.getUTCFullYear();
  const mm = String(resultado.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(resultado.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function detectarTipoVistaPreviaPorNombre(
  nombreArchivo: string,
  mimeType?: string,
): "pdf" | "imagen" | "otro" {
  const mime = (mimeType || "").trim().toLowerCase();
  if (mime === "application/pdf") {
    return "pdf";
  }
  if (mime === "image/jpeg" || mime === "image/png") {
    return "imagen";
  }
  const limpio = nombreArchivo.trim().toLowerCase();
  if (limpio.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    limpio.endsWith(".jpg") ||
    limpio.endsWith(".jpeg") ||
    limpio.endsWith(".png")
  ) {
    return "imagen";
  }
  return "otro";
}
