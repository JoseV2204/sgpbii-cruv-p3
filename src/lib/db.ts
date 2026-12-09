import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";
import { Pool as PgPool, types as pgTypes } from "pg";

// Mantener fechas DATE como cadenas YYYY-MM-DD en PostgreSQL (igual que dateStrings: true en mysql2)
pgTypes.setTypeParser(1082, (val: string) => val);

declare global {
  var __sgpbiiPool: Pool | undefined;
  var __sgpbiiPgPool: PgPool | undefined;
}

function isPostgresEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

function traducirSqlAPostgres(sql: string): string {
  let out = sql.replace(/`/g, "");

  // Traducir funciones de fecha y utilidades MySQL -> PostgreSQL
  out = out.replace(
    /TIMESTAMPDIFF\s*\(\s*YEAR\s*,\s*([^,]+?)\s*,\s*CURDATE\(\)\s*\)/gi,
    "EXTRACT(YEAR FROM AGE(CURRENT_DATE, $1))::int",
  );
  out = out.replace(
    /DATEDIFF\s*\(\s*CURDATE\(\)\s*,\s*([^)]+?)\s*\)/gi,
    "(CURRENT_DATE - $1)::int",
  );
  out = out.replace(
    /DATEDIFF\s*\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)/gi,
    "($1 - $2)::int",
  );
  out = out.replace(/CAST\s*\(\s*CURDATE\(\)\s+AS\s+CHAR\s*\)/gi, "CURRENT_DATE::text");
  out = out.replace(/CURDATE\(\)/gi, "CURRENT_DATE");
  out = out.replace(/DATABASE\(\)/gi, "current_database()");
  out = out.replace(/DATE_FORMAT\s*\(\s*([^,]+?)\s*,\s*'%Y-%m-%d'\s*\)/gi, "TO_CHAR($1, 'YYYY-MM-DD')");

  // Reemplazar placeholders ? por $1, $2, ...
  let idx = 0;
  out = out.replace(/\?/g, () => {
    idx += 1;
    return `$${idx}`;
  });

  return out;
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

function getPgPool(): PgPool {
  if (!globalThis.__sgpbiiPgPool) {
    globalThis.__sgpbiiPgPool = new PgPool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes("render.com") || process.env.NODE_ENV === "production"
        ? { rejectUnauthorized: false }
        : undefined,
      max: Number(process.env.DB_CONNECTION_LIMIT || 10),
    });
  }
  return globalThis.__sgpbiiPgPool;
}

export type SqlParam = string | number | boolean | null;

export async function query<T extends RowDataPacket[]>(
  sql: string,
  params: SqlParam[] = [],
): Promise<T> {
  if (isPostgresEnabled()) {
    const pgSql = traducirSqlAPostgres(sql);
    const res = await getPgPool().query(pgSql, params);
    return res.rows as T;
  }
  const [rows] = await getPool().execute<T>(sql, params);
  return rows;
}

export async function execute(
  sql: string,
  params: SqlParam[] = [],
): Promise<ResultSetHeader> {
  if (isPostgresEnabled()) {
    const pgSql = traducirSqlAPostgres(sql);
    const res = await getPgPool().query(pgSql, params);
    return {
      affectedRows: res.rowCount ?? 0,
      insertId: 0,
      warningStatus: 0,
      fieldCount: 0,
      info: "",
      serverStatus: 0,
      changedRows: res.rowCount ?? 0,
    } as ResultSetHeader;
  }
  const [result] = await getPool().execute<ResultSetHeader>(sql, params);
  return result;
}

export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  if (isPostgresEnabled()) {
    const client = await getPgPool().connect();
    const pgConnAdapter = {
      execute: async (sql: string, params: SqlParam[] = []) => {
        const pgSql = traducirSqlAPostgres(sql);
        const res = await client.query(pgSql, params);
        const header = {
          affectedRows: res.rowCount ?? 0,
          insertId: 0,
          warningStatus: 0,
          fieldCount: 0,
          info: "",
          serverStatus: 0,
          changedRows: res.rowCount ?? 0,
        };
        return [res.rows.length > 0 ? res.rows : header, res.fields];
      },
      query: async (sql: string, params: SqlParam[] = []) => {
        const pgSql = traducirSqlAPostgres(sql);
        const res = await client.query(pgSql, params);
        return [res.rows, res.fields];
      },
    } as unknown as PoolConnection;

    try {
      await client.query("BEGIN");
      const resultado = await fn(pgConnAdapter);
      await client.query("COMMIT");
      return resultado;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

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
    throw new Error("No se pudo verificar la conexión con la base de datos");
  }
  return fila;
}

export async function closePool(): Promise<void> {
  if (globalThis.__sgpbiiPool) {
    const pool = globalThis.__sgpbiiPool;
    globalThis.__sgpbiiPool = undefined;
    await pool.end();
  }
  if (globalThis.__sgpbiiPgPool) {
    const pgPool = globalThis.__sgpbiiPgPool;
    globalThis.__sgpbiiPgPool = undefined;
    await pgPool.end();
  }
}
