import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";

declare global {
  var __sgpbiiPool: Pool | undefined;
}

function crearConfiguracionPool() {
  const portParsed = Number(process.env.DB_PORT || 3306);
  const limitParsed = Number(process.env.DB_CONNECTION_LIMIT || 10);

  return {
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number.isFinite(portParsed) ? portParsed : 3306,
    user: process.env.DB_USER || "sgpbii_app",
    password: process.env.DB_PASSWORD ?? "",
    database: process.env.DB_NAME || "sgpbii_cruv",
    waitForConnections: true,
    connectionLimit: Number.isFinite(limitParsed) && limitParsed > 0 ? limitParsed : 10,
    queueLimit: 0,
    dateStrings: true,
    timezone: process.env.DB_TIMEZONE || "-05:00",
    charset: "utf8mb4",
  };
}

export function getPool(): Pool {
  if (!globalThis.__sgpbiiPool) {
    globalThis.__sgpbiiPool = mysql.createPool(crearConfiguracionPool());
  }
  return globalThis.__sgpbiiPool;
}

export type SqlParam = string | number | boolean | null;

export async function query<T extends RowDataPacket[]>(
  sql: string,
  params: SqlParam[] = [],
): Promise<T> {
  const [rows] = await getPool().execute<T>(sql, params);
  return rows;
}

export async function execute(
  sql: string,
  params: SqlParam[] = [],
): Promise<ResultSetHeader> {
  const [result] = await getPool().execute<ResultSetHeader>(sql, params);
  return result;
}

export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (error) {
    await conn.rollback().catch(() => undefined);
    throw error;
  } finally {
    conn.release();
  }
}

export interface HealthCheckResult {
  ok: number;
  fecha_mysql: string;
  base_datos: string | null;
}

export async function healthCheck(): Promise<HealthCheckResult> {
  const rows = await query<(RowDataPacket & HealthCheckResult)[]>(
    "SELECT 1 AS ok, CAST(CURDATE() AS CHAR) AS fecha_mysql, DATABASE() AS base_datos",
  );
  const fila = rows[0];
  if (!fila || fila.ok !== 1) {
    throw new Error("No se pudo verificar la conexión con la base de datos MySQL");
  }
  return fila;
}

export async function closePool(): Promise<void> {
  if (globalThis.__sgpbiiPool) {
    const pool = globalThis.__sgpbiiPool;
    globalThis.__sgpbiiPool = undefined;
    await pool.end();
  }
}
