import { NextRequest, NextResponse } from "next/server";
import {
  RecursoNoEncontradoError,
  ReglaNegocioError,
  obtenerInfoErrorMysql,
  registrarAtencionConTransaccion,
} from "@/lib/repositories/atenciones.repo";
import {
  type ArchivoValidadoInput,
  validarArchivoMedicoBuffer,
} from "@/lib/storage/documentos";
import {
  MENSAJES_ERROR,
  crearAtencionPayloadSchema,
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

function parsearBooleanAdjuntar(raw: string): boolean | null {
  const limpio = raw.trim().toLowerCase();
  if (limpio === "true" || limpio === "1" || limpio === "on" || limpio === "si" || limpio === "sí") {
    return true;
  }
  if (limpio === "false" || limpio === "0" || limpio === "") {
    return false;
  }
  return null;
}

function mapearErrorSql(error: unknown): NextResponse | null {
  const { errno, message } = obtenerInfoErrorMysql(error);
  if (errno === 1644) {
    const texto = message || "Operación rechazada por regla de integridad en base de datos";
    if (texto.includes("expediente cerrado")) {
      return jsonNoStore({ error: MENSAJES_ERROR.EXPEDIENTE_CERRADO }, 400);
    }
    if (texto.includes("fecha de atencion")) {
      return jsonNoStore(
        {
          error: "La fecha de atención no puede ser futura",
          fieldErrors: { fecha_atencion: "La fecha de atención no puede ser futura" },
        },
        400,
      );
    }
    if (texto.includes("fecha de emision")) {
      return jsonNoStore(
        {
          error: "La fecha de emisión no puede ser futura",
          fieldErrors: {
            "documento.fecha_emision": "La fecha de emisión no puede ser futura",
          },
        },
        400,
      );
    }
    return jsonNoStore({ error: "Operación rechazada por validación de negocio" }, 400);
  }
  if (errno === 3819) {
    if ((message || "").includes("chk_dam_fechas")) {
      return jsonNoStore({ error: MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA }, 400);
    }
    return jsonNoStore({ error: "Los datos incumplen una restricción de validación" }, 400);
  }
  if (errno === 1452) {
    return jsonNoStore(
      { error: "Referencia inválida en expediente o medida de bienestar" },
      400,
    );
  }
  if (errno === 1062) {
    return jsonNoStore(
      { error: "Registro duplicado en atención o medida de bienestar" },
      400,
    );
  }
  return null;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return jsonNoStore(
        { error: "El cuerpo de la solicitud debe enviarse como multipart/form-data" },
        400,
      );
    }

    const medidasTexto = leerCampoTexto(formData, "medidas");
    let medidasParsed: unknown;
    try {
      medidasParsed = JSON.parse(medidasTexto);
    } catch {
      return jsonNoStore(
        {
          error: "El formato de las medidas de bienestar es inválido",
          fieldErrors: {
            medidas: "El formato de las medidas de bienestar es inválido",
          },
        },
        400,
      );
    }

    const adjuntarDocumento = parsearBooleanAdjuntar(
      leerCampoTexto(formData, "adjuntar_documento"),
    );
    if (adjuntarDocumento === null) {
      return jsonNoStore(
        {
          error: "El indicador adjuntar_documento debe ser verdadero o falso",
          fieldErrors: {
            adjuntar_documento:
              "El indicador adjuntar_documento debe ser verdadero o falso",
          },
        },
        400,
      );
    }

    const requiereCertRaw = formData.get("requiere_certificacion");
    const requiereCert =
      typeof requiereCertRaw === "string" ? requiereCertRaw.trim() : "";

    const documentoMeta = adjuntarDocumento
      ? {
          institucion_emisora: leerCampoTexto(formData, "institucion_emisora"),
          tipo_documento: leerCampoTexto(formData, "tipo_documento"),
          fecha_emision: leerCampoTexto(formData, "fecha_emision"),
          diagnostico_certificado: leerCampoTexto(
            formData,
            "diagnostico_certificado",
          ),
        }
      : undefined;

    const payloadValidado = crearAtencionPayloadSchema.safeParse({
      num_expediente: leerCampoTexto(formData, "num_expediente"),
      fecha_atencion: leerCampoTexto(formData, "fecha_atencion"),
      tipo_atencion: leerCampoTexto(formData, "tipo_atencion"),
      observaciones: leerCampoTexto(formData, "observaciones"),
      requiere_certificacion: requiereCert,
      medidas: medidasParsed,
      adjuntar_documento: adjuntarDocumento,
      documento: documentoMeta,
    });

    if (!payloadValidado.success) {
      return jsonNoStore(extraerErroresZod(payloadValidado.error), 400);
    }

    let archivoValidado: ArchivoValidadoInput | undefined;
    if (payloadValidado.data.adjuntar_documento) {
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
      archivoValidado = {
        name: entradaArchivo.name || "",
        mimeType: entradaArchivo.type || undefined,
        buffer,
      };

      const resArchivo = validarArchivoMedicoBuffer(archivoValidado);
      if (!resArchivo.ok) {
        return jsonNoStore(
          {
            error: MENSAJES_ERROR.ARCHIVO_INVALIDO,
            fieldErrors: { archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO },
          },
          400,
        );
      }
    }

    const resultado = await registrarAtencionConTransaccion({
      payload: payloadValidado.data,
      archivo: archivoValidado,
    });

    return jsonNoStore(resultado, 201);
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

    console.error("Error en POST /api/atenciones:", error);
    return jsonNoStore(
      { error: "Error interno al registrar la atención" },
      500,
    );
  }
}
