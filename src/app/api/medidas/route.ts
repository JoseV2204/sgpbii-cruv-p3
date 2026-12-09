import { NextResponse } from "next/server";
import { listarMedidasBienestar } from "@/lib/repositories/atenciones.repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const medidas = await listarMedidasBienestar();
    return NextResponse.json(
      { medidas },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Error en GET /api/medidas:", error);
    return NextResponse.json(
      { error: "Error interno al consultar las medidas de bienestar" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
