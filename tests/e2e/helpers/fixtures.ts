/**
 * Generadores en memoria de archivos de prueba con firmas binarias reales.
 * Evita escribir archivos temporales basura en disco o fuera del flujo controlado.
 */

export interface MemoryFileFixture {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Genera un PDF 1.4 valido en memoria ajustado al tamano solicitado (por defecto ~1.2 MB).
 */
export function createValidPdfBuffer(targetBytes = 1_258_291): Buffer {
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const obj2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const obj3 =
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n';
  const streamBody = 'BT /F1 12 Tf 72 720 Td (SGPBII UP-CRUV Certificado de Prueba) Tj ET\n';
  const obj4 = `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'latin1')} >>\nstream\n${streamBody}endstream\nendobj\n`;

  const off1 = Buffer.byteLength(header, 'latin1');
  const off2 = off1 + Buffer.byteLength(obj1, 'latin1');
  const off3 = off2 + Buffer.byteLength(obj2, 'latin1');
  const off4 = off3 + Buffer.byteLength(obj3, 'latin1');

  const fmtOff = (n: number) => `${String(n).padStart(10, '0')} 00000 n \n`;
  const buildTrailer = (xrefOffset: number) =>
    `xref\n0 5\n0000000000 65535 f \n${fmtOff(off1)}${fmtOff(off2)}${fmtOff(off3)}${fmtOff(off4)}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const baseBuffer = Buffer.from(header + obj1 + obj2 + obj3 + obj4, 'latin1');
  const minTrailer = Buffer.from(buildTrailer(baseBuffer.length), 'latin1');
  const minSize = baseBuffer.length + minTrailer.length;

  if (targetBytes <= minSize) {
    return Buffer.concat([baseBuffer, minTrailer]);
  }

  let trailerLength = Buffer.byteLength(buildTrailer(targetBytes), 'latin1');
  let paddingLength = Math.max(3, targetBytes - baseBuffer.length - trailerLength);
  let xrefOffset = baseBuffer.length + paddingLength;
  let trailerStr = buildTrailer(xrefOffset);

  if (Buffer.byteLength(trailerStr, 'latin1') !== trailerLength) {
    trailerLength = Buffer.byteLength(trailerStr, 'latin1');
    paddingLength = Math.max(3, targetBytes - baseBuffer.length - trailerLength);
    xrefOffset = baseBuffer.length + paddingLength;
    trailerStr = buildTrailer(xrefOffset);
  }

  const trailerBuffer = Buffer.from(trailerStr, 'latin1');
  const commentPrefix = Buffer.from('% ', 'latin1');
  const paddingBody = Buffer.alloc(Math.max(0, paddingLength - commentPrefix.length - 1), 0x41); // 'A'
  const newline = Buffer.from('\n', 'latin1');

  return Buffer.concat([baseBuffer, commentPrefix, paddingBody, newline, trailerBuffer]);
}

/**
 * Genera un PDF 1.4 valido que supera el limite permitido de 5 MB (~6.5 MB).
 */
export function createOversizedPdfBuffer(targetBytes = 6_815_744): Buffer {
  return createValidPdfBuffer(targetBytes);
}

/**
 * Genera un buffer binario con firma ZIP (PK\x03\x04) simulando un archivo .docx invalido.
 */
export function createInvalidDocxBuffer(): Buffer {
  const zipSignature = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
  const xmlHint = Buffer.from(
    '[Content_Types].xml word/document.xml Documento Word de prueba no permitido en SGPBII',
    'utf8'
  );
  const padding = Buffer.alloc(1024, 0x20);
  return Buffer.concat([zipSignature, xmlHint, padding]);
}

/**
 * Genera una imagen JPEG minima valida (1x1 pixel) con marcadores SOI (FF D8) y EOI (FF D9).
 */
export function createValidJpgBuffer(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
    0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03,
    0x03, 0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08, 0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07,
    0x07, 0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a, 0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d,
    0x0e, 0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11, 0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f,
    0x17, 0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0xff, 0xc4, 0x00, 0x14,
    0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xd2, 0xcf, 0x20, 0xff,
    0xd9,
  ]);
}

/**
 * Genera una imagen PNG minima valida (1x1 pixel transparente) con cabecera oficial y chunk IEND.
 */
export function createValidPngBuffer(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
  );
}

/**
 * Genera un archivo falso con extension .pdf pero cabecera MZ / texto plano sin firma %PDF-.
 */
export function createSpoofedPdfBuffer(): Buffer {
  const mz = Buffer.from([0x4d, 0x5a, 0x90, 0x00]);
  const text = Buffer.from('Este archivo no es un PDF autentico y debe ser rechazado.', 'utf8');
  return Buffer.concat([mz, text]);
}

/**
 * Construye el descriptor listo para locator.setInputFiles() de Playwright.
 */
export function buildPdfFixture(name = 'certificado.pdf', targetBytes = 1_258_291): MemoryFileFixture {
  return {
    name,
    mimeType: 'application/pdf',
    buffer: createValidPdfBuffer(targetBytes),
  };
}

export function buildOversizedPdfFixture(name = 'pesado_6mb.pdf'): MemoryFileFixture {
  return {
    name,
    mimeType: 'application/pdf',
    buffer: createOversizedPdfBuffer(),
  };
}

export function buildDocxFixture(name = 'informe.docx'): MemoryFileFixture {
  return {
    name,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: createInvalidDocxBuffer(),
  };
}

export function buildJpgFixture(name = 'evidencia.jpg'): MemoryFileFixture {
  return {
    name,
    mimeType: 'image/jpeg',
    buffer: createValidJpgBuffer(),
  };
}

export function buildPngFixture(name = 'carne_senadis.png'): MemoryFileFixture {
  return {
    name,
    mimeType: 'image/png',
    buffer: createValidPngBuffer(),
  };
}

export function buildSpoofedPdfFixture(name = 'falso.pdf'): MemoryFileFixture {
  return {
    name,
    mimeType: 'application/pdf',
    buffer: createSpoofedPdfBuffer(),
  };
}
