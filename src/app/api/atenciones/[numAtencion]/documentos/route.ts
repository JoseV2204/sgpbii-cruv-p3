import { NextRequest, NextResponse } from "next/server";
import {
  RecursoNoEncontradoError,
  ReglaNegocioError,
  adjuntarDocumentoAtencion,
  obtenerInfoErrorMysql,
} from "@/lib/repositories/atenciones.repo";
import {
  type ArchivoValidadoInput,
  validarArchivoMedicoBuffer,
} from "@/lib/storage/documentos";
import {
  MENSAJES_ERROR,
  documentoMedicoMetaSchema,
  extraerErroresZod,
} from "@/lib/validation/sgpbii";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonNoStore(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function leerCampoTexto(formData: FormData, clave: string): string {
  const valor = formData.get(clave);
  return typeof valor === "string" ? valor : "";
}

function mapearErrorSql(error: unknown): NextResponse | null {
  const { errno, message } = obtenerInfoErrorMysql(error);
  if (errno === 1644) {
    if ((message || "").includes("fecha de emision")) {
      return jsonNoStore(
        {
          error: "La fecha de emisión no puede ser futura",
          fieldErrors: {
            fecha_emision: "La fecha de emisión no puede ser futura",
          },
        },
        400,
      );
    }
    return jsonNoStore({ error: "Operación rechazada por validación de negocio" }, 400);
  }
  if (errno === 1452) {
    return jsonNoStore({ error: "Atención no encontrada" }, 404);
  }
  if (errno === 1062 || errno === 3819) {
    return jsonNoStore(
      { error: "Los datos del documento médico incumplen las restricciones" },
      400,
    );
  }
  return null;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ numAtencion: string }> },
): Promise<NextResponse> {
  try {
    const { numAtencion: rawNum } = await context.params;
    const numAtencion = rawNum.trim();

    if (numAtencion.length === 0) {
      return jsonNoStore(
        { error: "El número de atención es obligatorio" },
        400,
      );
    }
    if (numAtencion.length > 20) {
      return jsonNoStore({ error: "Atención no encontrada" }, 404);
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return jsonNoStore(
        { error: "El cuerpo de la solicitud debe enviarse como multipart/form-data" },
        400,
      );
    }

    const parsedMeta = documentoMedicoMetaSchema.safeParse({
      institucion_emisora: leerCampoTexto(formData, "institucion_emisora"),
      tipo_documento: leerCampoTexto(formData, "tipo_documento"),
      fecha_emision: leerCampoTexto(formData, "fecha_emision"),
      diagnostico_certificado: leerCampoTexto(
        formData,
        "diagnostico_certificado",
      ),
    });

    if (!parsedMeta.success) {
      return jsonNoStore(extraerErroresZod(parsedMeta.error), 400);
    }

    const entradaArchivo = formData.get("archivo");
    if (
      !entradaArchivo ||
      typeof entradaArchivo === "string" ||
      typeof entradaArchivo.arrayBuffer !== "function"
    ) {
      return jsonNoStore(
        {
          error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
          fieldErrors: { archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO },
        },
        400,
      );
    }

    const buffer = Buffer.from(await entradaArchivo.arrayBuffer());
    const archivoValidado: ArchivoValidadoInput = {
      name: entradaArchivo.name || "",
      mimeType: entradaArchivo.type || undefined,
      buffer,
    };

    const validacionArchivo = validarArchivoMedicoBuffer(archivoValidado);
    if (!validacionArchivo.ok) {
      return jsonNoStore(
        {
          error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
          fieldErrors: { archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO },
        },
        400,
      );
    }

    const documento = await adjuntarDocumentoAtencion(
      numAtencion,
      parsedMeta.data,
      archivoValidado,
    );

    return jsonNoStore({ documento }, 201);
  } catch (error) {
    if (error instanceof RecursoNoEncontradoError) {
      return jsonNoStore({ error: error.message }, 404);
    }
    if (error instanceof ReglaNegocioError) {
      return jsonNoStore(
        {
          error: error.message,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        },
        400,
      );
    }

    const respuestaSql = mapearErrorSql(error);
    if (respuestaSql) {
      return respuestaSql;
    }

    console.error(
      "Error en POST /api/atenciones/[numAtencion]/documentos:",
      error,
    );
    return jsonNoStore(
      { error: "Error interno al adjuntar el documento médico" },
      500,
    );
  }
}
