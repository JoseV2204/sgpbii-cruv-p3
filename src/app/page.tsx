import { BuscadorExpedientes } from "@/components/BuscadorExpedientes";
import { buscarExpedientes } from "@/lib/repositories/expedientes.repo";

export const dynamic = "force-dynamic";

export default async function InicioPage() {
  const expedientesIniciales = await buscarExpedientes("");

  return <BuscadorExpedientes initialExpedientes={expedientesIniciales} />;
}
