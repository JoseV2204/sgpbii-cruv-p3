import { NextRequest, NextResponse } from "next/server";
import {
  actualizarExpediente,
  eliminarExpedienteVacio,
  ExpedienteConHistorialError,
  obtenerDetalleExpediente,
} from "@/lib/repositories/expedientes.repo";
import {
  MENSAJES_ERROR,
  extraerErroresZod,
  filtroHistorialSchema,
  expedienteGestionSchema,
  normalizarQueryOpcional,
} from "@/lib/validation/sgpbii";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FILTROS_PERMITIDOS = new Set([
  "tipo_atencion",
  "fecha",
  "fecha_desde",
  "fecha_hasta",
]);

function jsonNoStore(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ numExpediente: string }> },
): Promise<NextResponse> {
  try {
    const { numExpediente: rawNum } = await context.params;
    const numExpediente = rawNum.trim();

    if (numExpediente.length === 0) {
      return jsonNoStore(
        { error: "El número de expediente es obligatorio" },
        400,
      );
    }
    if (numExpediente.length > 20) {
      return jsonNoStore({ error: "Expediente no encontrado" }, 404);
    }

    const searchParams = request.nextUrl.searchParams;
    for (const clave of searchParams.keys()) {
      if (!FILTROS_PERMITIDOS.has(clave)) {
        return jsonNoStore(
          { error: `Parámetro de filtro no permitido: ${clave}` },
          400,
        );
      }
    }

    const parsed = filtroHistorialSchema.safeParse({
      tipo_atencion: normalizarQueryOpcional(searchParams.get("tipo_atencion")),
      fecha: normalizarQueryOpcional(searchParams.get("fecha")),
      fecha_desde: normalizarQueryOpcional(searchParams.get("fecha_desde")),
      fecha_hasta: normalizarQueryOpcional(searchParams.get("fecha_hasta")),
    });

    if (!parsed.success) {
      return jsonNoStore(extraerErroresZod(parsed.error), 400);
    }

    const detalle = await obtenerDetalleExpediente(numExpediente, parsed.data);
    if (!detalle) {
      return jsonNoStore({ error: "Expediente no encontrado" }, 404);
    }

    if (detalle.atenciones.length === 0) {
      return jsonNoStore(
        {
          ...detalle,
          message: MENSAJES_ERROR.EXPEDIENTE_SIN_ATENCIONES,
        },
        200,
      );
    }

    return jsonNoStore(detalle, 200);
  } catch (error) {
    console.error("Error en GET /api/expedientes/[numExpediente]:", error);
    return jsonNoStore(
      { error: "Error interno al obtener el historial del expediente" },
      500,
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ numExpediente: string }> },
): Promise<NextResponse> {
  if (!origenPermitido(request)) return jsonNoStore({ error: "Solicitud de origen no permitido" }, 403);
  try {
    const { numExpediente } = await context.params;
    const body: unknown = await request.json();
    const parsed = expedienteGestionSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore(extraerErroresZod(parsed.error), 400);
    const actualizado = await actualizarExpediente(numExpediente, parsed.data);
    return actualizado
      ? jsonNoStore({ num_expediente: numExpediente, message: "Expediente actualizado" }, 200)
      : jsonNoStore({ error: "Expediente no encontrado o la cédula no coincide" }, 404);
  } catch (error) {
    if (esDuplicado(error)) return jsonNoStore({ error: "No se pudo guardar porque ya existe ese dato único" }, 409);
    console.error("Error en PATCH /api/expedientes/[numExpediente]:", error);
    return jsonNoStore({ error: "No se pudo actualizar el expediente" }, 500);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ numExpediente: string }> },
): Promise<NextResponse> {
  if (!origenPermitido(request)) return jsonNoStore({ error: "Solicitud de origen no permitido" }, 403);
  try {
    const { numExpediente } = await context.params;
    const eliminado = await eliminarExpedienteVacio(numExpediente);
    return eliminado
      ? jsonNoStore({ message: "Expediente eliminado" }, 200)
      : jsonNoStore({ error: "Expediente no encontrado" }, 404);
  } catch (error) {
    if (error instanceof ExpedienteConHistorialError) return jsonNoStore({ error: error.message }, 409);
    console.error("Error en DELETE /api/expedientes/[numExpediente]:", error);
    return jsonNoStore({ error: "No se pudo eliminar el expediente" }, 500);
  }
}

function origenPermitido(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = request.headers.get("host");
    const appHost = process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL).host : null;
    const urlHost = new URL(request.url).host;
    return [forwardedHost, host, appHost, urlHost].filter(Boolean).includes(originHost);
  } catch {
    return false;
  }
}

function esDuplicado(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ER_DUP_ENTRY";
}
