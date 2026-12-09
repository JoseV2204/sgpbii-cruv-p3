import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  MAX_UPLOAD_BYTES,
  MENSAJES_ERROR,
  validarArchivoMetadata,
} from "@/lib/validation/sgpbii";

export type FormatoArchivoMedico = "pdf" | "jpg" | "png";

const MIME_POR_FORMATO: Record<FormatoArchivoMedico, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
};

const FORMATO_POR_EXTENSION: Record<string, FormatoArchivoMedico> = {
  ".pdf": "pdf",
  ".jpg": "jpg",
  ".jpeg": "jpg",
  ".png": "png",
};

const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class ArchivoInvalidoError extends Error {
  constructor(mensaje: string = MENSAJES_ERROR.ARCHIVO_INVALIDO) {
    super(mensaje);
    this.name = "ArchivoInvalidoError";
  }
}

export function getUploadRoot(): string {
  return path.resolve(
    process.cwd(),
    process.env.UPLOAD_DIR || "public/uploads/documentos_medicos",
  );
}

export function detectarFormatoPorMagicBytes(
  buffer: Buffer,
): FormatoArchivoMedico | null {
  if (buffer.byteLength >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "pdf";
  }
  if (
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "jpg";
  }
  if (
    buffer.byteLength >= 8 &&
    buffer.subarray(0, 8).equals(FIRMA_PNG)
  ) {
    return "png";
  }
  return null;
}

export interface ArchivoValidadoInput {
  name: string;
  mimeType?: string;
  buffer: Buffer;
}

export type ResultadoValidacionBuffer =
  | {
      ok: true;
      formato: FormatoArchivoMedico;
      extension: string;
      mimeType: string;
    }
  | { ok: false; error: string };

export function validarArchivoMedicoBuffer(
  entrada: ArchivoValidadoInput,
): ResultadoValidacionBuffer {
  const maxBytesEnv = Number(process.env.MAX_UPLOAD_BYTES || MAX_UPLOAD_BYTES);
  const limiteBytes =
    Number.isFinite(maxBytesEnv) && maxBytesEnv > 0
      ? Math.min(maxBytesEnv, MAX_UPLOAD_BYTES)
      : MAX_UPLOAD_BYTES;

  if (
    !Buffer.isBuffer(entrada.buffer) ||
    entrada.buffer.byteLength <= 0 ||
    entrada.buffer.byteLength > limiteBytes
  ) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }

  const metaValidacion = validarArchivoMetadata({
    name: entrada.name,
    type: entrada.mimeType,
    size: entrada.buffer.byteLength,
  });

  if (!metaValidacion.ok) {
    return metaValidacion;
  }

  const formatoEsperado = FORMATO_POR_EXTENSION[metaValidacion.extension];
  const formatoReal = detectarFormatoPorMagicBytes(entrada.buffer);

  if (!formatoEsperado || !formatoReal || formatoEsperado !== formatoReal) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }

  return {
    ok: true,
    formato: formatoReal,
    extension: metaValidacion.extension,
    mimeType: MIME_POR_FORMATO[formatoReal],
  };
}

function sanitizarNombreBase(nombreOriginal: string, extension: string): string {
  const baseSolo = path.basename(nombreOriginal, path.extname(nombreOriginal));
  const limpio = baseSolo
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);

  const sufijoUnico = `${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const prefijo = limpio.length > 0 ? limpio : "documento_medico";
  return `${sufijoUnico}_${prefijo}${extension}`;
}

export interface ArchivoGuardado {
  nombreArchivo: string;
  rutaPublica: string;
  rutaAbsoluta: string;
  mimeType: string;
  tamanoBytes: number;
}

export async function guardarArchivoMedico(
  entrada: ArchivoValidadoInput,
): Promise<ArchivoGuardado> {
  const validacion = validarArchivoMedicoBuffer(entrada);
  if (!validacion.ok) {
    throw new ArchivoInvalidoError(validacion.error);
  }

  const uploadRoot = getUploadRoot();
  await fs.mkdir(uploadRoot, { recursive: true });

  const nombreArchivo = sanitizarNombreBase(entrada.name, validacion.extension);
  const rutaDestino = path.resolve(uploadRoot, nombreArchivo);
  const rutaTemporal = path.resolve(
    uploadRoot,
    `.tmp_${crypto.randomUUID()}_${nombreArchivo}`,
  );

  if (
    !rutaDestino.startsWith(uploadRoot + path.sep) ||
    !rutaTemporal.startsWith(uploadRoot + path.sep)
  ) {
    throw new ArchivoInvalidoError("Ruta de almacenamiento no permitida");
  }

  try {
    await fs.writeFile(rutaTemporal, entrada.buffer, { flag: "wx" });
    await fs.rename(rutaTemporal, rutaDestino);
  } catch (error) {
    await fs.unlink(rutaTemporal).catch(() => undefined);
    throw error;
  }

  return {
    nombreArchivo,
    rutaPublica: `/uploads/documentos_medicos/${nombreArchivo}`,
    rutaAbsoluta: rutaDestino,
    mimeType: validacion.mimeType,
    tamanoBytes: entrada.buffer.byteLength,
  };
}

const PREFIJO_RUTA_PUBLICA = "/uploads/documentos_medicos/";

export function resolverRutaArchivoPublico(rutaPublica: string): string | null {
  if (typeof rutaPublica !== "string" || rutaPublica.includes("\0")) {
    return null;
  }
  const limpio = rutaPublica.trim();
  if (
    !limpio ||
    !limpio.startsWith(PREFIJO_RUTA_PUBLICA) ||
    limpio.includes("..") ||
    limpio.includes("\\")
  ) {
    return null;
  }

  const resto = limpio.slice(PREFIJO_RUTA_PUBLICA.length);
  if (!resto || resto.includes("/")) {
    return null;
  }

  const nombreArchivo = path.posix.basename(limpio);
  if (
    !nombreArchivo ||
    nombreArchivo === "." ||
    nombreArchivo === ".." ||
    nombreArchivo !== resto
  ) {
    return null;
  }

  const uploadRoot = getUploadRoot();
  const rutaAbsoluta = path.resolve(uploadRoot, nombreArchivo);
  if (!rutaAbsoluta.startsWith(uploadRoot + path.sep)) {
    return null;
  }
  return rutaAbsoluta;
}

export async function eliminarArchivoSeguro(rutaPublica: string): Promise<void> {
  const rutaAbsoluta = resolverRutaArchivoPublico(rutaPublica);
  if (!rutaAbsoluta) {
    return;
  }
  try {
    await fs.unlink(rutaAbsoluta);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") {
      throw error;
    }
  }
}
