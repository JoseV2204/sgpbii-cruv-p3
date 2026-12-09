import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { obtenerDocumentoPorNumero } from "@/lib/repositories/atenciones.repo";
import { detectarFormatoPorMagicBytes } from "@/lib/storage/documentos";
import { MENSAJES_ERROR } from "@/lib/validation/sgpbii";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME_SEGURO = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
} as const;

function jsonNoStore(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ numDocumento: string }> },
): Promise<NextResponse> {
  try {
    const { numDocumento: rawNum } = await context.params;
    const numDocumento = rawNum.trim();

    if (numDocumento.length === 0) {
      return jsonNoStore(
        { error: "El número de documento es obligatorio" },
        400,
      );
    }
    if (numDocumento.length > 20) {
      return jsonNoStore({ error: "Documento médico no encontrado" }, 404);
    }

    const encontrado = await obtenerDocumentoPorNumero(numDocumento);
    if (!encontrado) {
      return jsonNoStore({ error: "Documento médico no encontrado" }, 404);
    }

    let buffer: Buffer;
    try {
      buffer = await fs.readFile(encontrado.rutaAbsoluta);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        return jsonNoStore(
          { error: "Archivo médico no encontrado en almacenamiento" },
          404,
        );
      }
      throw error;
    }

    const formatoReal = detectarFormatoPorMagicBytes(buffer);
    if (!formatoReal) {
      return jsonNoStore({ error: MENSAJES_ERROR.ARCHIVO_INVALIDO }, 400);
    }

    const downloadParam = (request.nextUrl.searchParams.get("download") ?? "")
      .trim()
      .toLowerCase();
    const esDescarga = downloadParam === "1" || downloadParam === "true";

    const nombreBase = path.basename(encontrado.rutaAbsoluta);
    const nombreSeguro = nombreBase.replace(/[^a-zA-Z0-9._-]/g, "_") || `${numDocumento}.${formatoReal}`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": MIME_SEGURO[formatoReal],
        "Content-Length": String(buffer.byteLength),
        "Content-Disposition": `${esDescarga ? "attachment" : "inline"}; filename="${nombreSeguro}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Error en GET /api/documentos/[numDocumento]/archivo:", error);
    return jsonNoStore(
      { error: "Error interno al recuperar el documento médico" },
      500,
    );
  }
}
