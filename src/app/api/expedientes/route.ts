import { NextRequest, NextResponse } from "next/server";
import { buscarExpedientes, crearExpediente } from "@/lib/repositories/expedientes.repo";
import {
  MENSAJES_ERROR,
  busquedaExpedienteSchema,
  expedienteGestionSchema,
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

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const qRaw = request.nextUrl.searchParams.get("q") ?? "";
    const parsed = busquedaExpedienteSchema.safeParse({ q: qRaw });

    if (!parsed.success) {
      return jsonNoStore(extraerErroresZod(parsed.error), 400);
    }

    const expedientes = await buscarExpedientes(parsed.data.q);

    if (expedientes.length === 0) {
      return jsonNoStore(
        {
          expedientes: [],
          message: MENSAJES_ERROR.SIN_RESULTADOS_BUSQUEDA,
        },
        200,
      );
    }

    return jsonNoStore({ expedientes }, 200);
  } catch (error) {
    console.error("Error en GET /api/expedientes:", error);
    return jsonNoStore(
      { error: "Error interno al consultar los expedientes" },
      500,
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!origenPermitido(request)) return jsonNoStore({ error: "Solicitud de origen no permitido" }, 403);
  try {
    const body: unknown = await request.json();
    const parsed = expedienteGestionSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore(extraerErroresZod(parsed.error), 400);
    const num_expediente = await crearExpediente(parsed.data);
    return jsonNoStore({ num_expediente }, 201);
  } catch (error) {
    if (esDuplicado(error)) return jsonNoStore({ error: "Ya existe un beneficiario con esa cédula" }, 409);
    console.error("Error en POST /api/expedientes:", error);
    return jsonNoStore({ error: "No se pudo crear el expediente" }, 500);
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
