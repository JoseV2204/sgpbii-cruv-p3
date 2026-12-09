import fs from "fs";
import path from "path";

export function loadTestEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const contenido = fs.readFileSync(envPath, "utf8");
    for (const lineaRaw of contenido.split(/\r?\n/)) {
      const linea = lineaRaw.trim();
      if (!linea || linea.startsWith("#")) {
        continue;
      }
      const idx = linea.indexOf("=");
      if (idx <= 0) {
        continue;
      }
      const clave = linea.slice(0, idx).trim();
      let valor = linea.slice(idx + 1).trim();
      if (
        (valor.startsWith('"') && valor.endsWith('"')) ||
        (valor.startsWith("'") && valor.endsWith("'"))
      ) {
        valor = valor.slice(1, -1);
      }
      if (process.env[clave] === undefined) {
        process.env[clave] = valor;
      }
    }
  }

  const nodeEnv = (process.env.NODE_ENV || "").toLowerCase();
  const ambiente = (process.env.ENVIRONMENT || "").toLowerCase();
  const dbHost = (process.env.DB_HOST || "127.0.0.1").toLowerCase();
  const dbUrl = (process.env.DATABASE_URL || "").toLowerCase();

  if (nodeEnv === "production" || ambiente === "production") {
    throw new Error(
      "Ejecución abortada: prohibido correr pruebas automatizadas en entorno de producción.",
    );
  }

  if (dbHost !== "127.0.0.1" && dbHost !== "localhost") {
    throw new Error(
      `Ejecución abortada: DB_HOST (${dbHost}) no corresponde a un servidor local seguro.`,
    );
  }

  if (
    dbUrl.length > 0 &&
    !dbUrl.includes("127.0.0.1") &&
    !dbUrl.includes("localhost")
  ) {
    throw new Error(
      "Ejecución abortada: DATABASE_URL apunta fuera de entorno local.",
    );
  }
}
