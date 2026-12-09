import { NextRequest, NextResponse } from "next/server";
import { obtenerDetalleAtencion } from "@/lib/repositories/atenciones.repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonNoStore(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(
  _request: NextRequest,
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

    const detalle = await obtenerDetalleAtencion(numAtencion);
    if (!detalle) {
      return jsonNoStore({ error: "Atención no encontrada" }, 404);
    }

    return jsonNoStore(detalle, 200);
  } catch (error) {
    console.error("Error en GET /api/atenciones/[numAtencion]:", error);
    return jsonNoStore(
      { error: "Error interno al consultar el detalle de la atención" },
      500,
    );
  }
}
