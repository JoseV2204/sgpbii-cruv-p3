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
  var __sgpbiiPgInitPromise: Promise<void> | undefined;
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
  out = out.replace(
    /GROUP_CONCAT\s*\(\s*([^)]+?)\s+ORDER\s+BY\s+([^)]+?)\s+SEPARATOR\s+'(?:\n|\\n)'\s*\)/gi,
    "STRING_AGG($1, E'\\n' ORDER BY $2)",
  );
  out = out.replace(/\bAS\s+UNSIGNED\b/gi, "AS INTEGER");
  out = out.replace(/\bSUBSTRING\s*\(/gi, "SUBSTR(");
  out = out.replace(/\bREGEXP\b/gi, "~");
  out = out.replace(/ESCAPE\s+'\\\\'/gi, "ESCAPE E'\\\\'");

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

async function ensurePostgresSchemaSeeded(): Promise<void> {
  if (!globalThis.__sgpbiiPgInitPromise) {
    globalThis.__sgpbiiPgInitPromise = (async () => {
      const pool = getPgPool();
      const ddlStatements = [
        `CREATE TABLE IF NOT EXISTS BENEFICIARIO (
          cedula VARCHAR(20) NOT NULL PRIMARY KEY,
          primer_nombre VARCHAR(50) NOT NULL,
          primer_apellido VARCHAR(50) NOT NULL,
          tipo_poblacion VARCHAR(20) NOT NULL CHECK (tipo_poblacion IN ('Estudiante', 'Administrativo', 'Docente')),
          correo VARCHAR(100) NOT NULL,
          direccion VARCHAR(150) NOT NULL,
          fecha_nac DATE NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS TELEFONO_BENEFICIARIO (
          cedula VARCHAR(20) NOT NULL REFERENCES BENEFICIARIO(cedula) ON DELETE CASCADE ON UPDATE CASCADE,
          telefono VARCHAR(20) NOT NULL,
          PRIMARY KEY (cedula, telefono)
        )`,
        `CREATE TABLE IF NOT EXISTS EXPEDIENTE (
          num_expediente VARCHAR(20) NOT NULL PRIMARY KEY,
          fecha_apertura DATE NOT NULL,
          estado VARCHAR(20) NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'en seguimiento', 'cerrado')),
          motivo_cierre VARCHAR(100) NULL,
          via_ingreso VARCHAR(25) NOT NULL CHECK (via_ingreso IN ('admision', 'demanda espontanea', 'docente', 'administrativo')),
          cedula VARCHAR(20) NOT NULL REFERENCES BENEFICIARIO(cedula) ON DELETE RESTRICT ON UPDATE CASCADE
        )`,
        `CREATE TABLE IF NOT EXISTS INFORME_SOCIAL (
          num_informe VARCHAR(20) NOT NULL PRIMARY KEY,
          fecha_elaboracion DATE NOT NULL,
          antecedentes TEXT NOT NULL,
          diagnostico_social TEXT NOT NULL,
          recomendaciones TEXT NOT NULL,
          consentimiento_firmado SMALLINT NOT NULL,
          num_expediente VARCHAR(20) NOT NULL REFERENCES EXPEDIENTE(num_expediente) ON DELETE CASCADE ON UPDATE CASCADE
        )`,
        `CREATE TABLE IF NOT EXISTS ATENCION (
          num_atencion VARCHAR(20) NOT NULL PRIMARY KEY,
          fecha_atencion DATE NOT NULL,
          tipo_atencion VARCHAR(50) NOT NULL CHECK (tipo_atencion IN ('primera vez', 'seguimiento', 'crisis')),
          observaciones TEXT NOT NULL,
          requiere_certificacion SMALLINT NOT NULL DEFAULT 0,
          num_expediente VARCHAR(20) NOT NULL REFERENCES EXPEDIENTE(num_expediente) ON DELETE RESTRICT ON UPDATE CASCADE
        )`,
        `CREATE TABLE IF NOT EXISTS MEDIDA_BIENESTAR (
          cod_medida VARCHAR(20) NOT NULL PRIMARY KEY,
          nombre_medida VARCHAR(100) NOT NULL UNIQUE,
          descripcion TEXT NOT NULL,
          duracion_dias_estandar INT NOT NULL CHECK (duracion_dias_estandar > 0)
        )`,
        `CREATE TABLE IF NOT EXISTS DETALLE_ATENCION_MEDIDA (
          num_atencion VARCHAR(20) NOT NULL REFERENCES ATENCION(num_atencion) ON DELETE CASCADE ON UPDATE CASCADE,
          cod_medida VARCHAR(20) NOT NULL REFERENCES MEDIDA_BIENESTAR(cod_medida) ON DELETE RESTRICT ON UPDATE CASCADE,
          fecha_inicio DATE NOT NULL,
          fecha_vencimiento DATE NOT NULL,
          horas_otorgadas INT NOT NULL CHECK (horas_otorgadas >= 0),
          estado_medida VARCHAR(20) NOT NULL DEFAULT 'vigente' CHECK (estado_medida IN ('vigente', 'prorrogada', 'vencida', 'finalizada')),
          PRIMARY KEY (num_atencion, cod_medida),
          CHECK (fecha_vencimiento > fecha_inicio)
        )`,
        `CREATE TABLE IF NOT EXISTS DOCUMENTO_MEDICO (
          num_documento VARCHAR(20) NOT NULL PRIMARY KEY,
          institucion_emisora VARCHAR(100) NOT NULL,
          tipo_documento VARCHAR(50) NOT NULL CHECK (tipo_documento IN ('certificado médico', 'epicrisis', 'carné SENADIS')),
          fecha_emision DATE NOT NULL,
          archivo_adjunto VARCHAR(255) NOT NULL,
          diagnostico_certificado VARCHAR(200) NOT NULL,
          num_atencion VARCHAR(20) NOT NULL REFERENCES ATENCION(num_atencion) ON DELETE CASCADE ON UPDATE CASCADE
        )`,
      ];

      for (const stmt of ddlStatements) {
        await pool.query(stmt);
      }

      const seedStatements = [
        `INSERT INTO BENEFICIARIO (cedula, primer_nombre, primer_apellido, tipo_poblacion, correo, direccion, fecha_nac) VALUES
          ('9-745-1120', 'María', 'González', 'Estudiante', 'maria.gonzalez@up.ac.pa', 'Santiago, Canto del Llano, Veraguas', '2003-04-15'),
          ('9-712-0843', 'Carlos', 'Mendoza', 'Estudiante', 'carlos.mendoza@up.ac.pa', 'Atalaya, Barrio San Antonio, Veraguas', '2002-09-22'),
          ('9-184-0512', 'Elena', 'Rodríguez', 'Administrativo', 'elena.rodriguez@up.ac.pa', 'Santiago, Urbanización San Martín, Veraguas', '1984-11-08'),
          ('9-220-0391', 'Roberto', 'Castillo', 'Docente', 'roberto.castillo@up.ac.pa', 'Soná, Calle Central, Veraguas', '1978-02-19'),
          ('9-758-2214', 'Lucía', 'Pineda', 'Estudiante', 'lucia.pineda@up.ac.pa', 'Santiago, Barriada La Primavera, Veraguas', '2004-07-03'),
          ('9-733-1905', 'Javier', 'Morales', 'Estudiante', 'javier.morales@up.ac.pa', 'San Francisco, Cabecera, Veraguas', '2001-12-11')
        ON CONFLICT (cedula) DO NOTHING`,
        `INSERT INTO TELEFONO_BENEFICIARIO (cedula, telefono) VALUES
          ('9-745-1120', '6412-8890'),
          ('9-745-1120', '998-2145'),
          ('9-712-0843', '6580-3312'),
          ('9-184-0512', '6611-4092'),
          ('9-184-0512', '958-7710'),
          ('9-220-0391', '6740-1123'),
          ('9-758-2214', '6892-5501'),
          ('9-733-1905', '6210-9940')
        ON CONFLICT (cedula, telefono) DO NOTHING`,
        `INSERT INTO EXPEDIENTE (num_expediente, fecha_apertura, estado, motivo_cierre, via_ingreso, cedula) VALUES
          ('EXP-2026-045', '2026-02-10', 'activo', NULL, 'admision', '9-745-1120'),
          ('EXP-2026-088', '2026-03-18', 'en seguimiento', NULL, 'demanda espontanea', '9-712-0843'),
          ('EXP-2026-012', '2026-01-15', 'cerrado', 'cese de labores', 'administrativo', '9-184-0512'),
          ('EXP-2026-103', '2026-05-04', 'activo', NULL, 'docente', '9-220-0391'),
          ('EXP-2026-119', '2026-06-20', 'activo', NULL, 'demanda espontanea', '9-758-2214'),
          ('EXP-2026-124', '2026-08-05', 'activo', NULL, 'admision', '9-733-1905')
        ON CONFLICT (num_expediente) DO NOTHING`,
        `INSERT INTO INFORME_SOCIAL (num_informe, fecha_elaboracion, antecedentes, diagnostico_social, recomendaciones, consentimiento_firmado, num_expediente) VALUES
          ('INF-2026-001', '2026-02-12', 'Estudiante de primer ingreso con diagnóstico de migraña crónica y traslado diario desde distrito rural.', 'Requiere adecuación de horario matutino y seguimiento psicosocial periódico.', 'Otorgar flexibilización académica y acompañamiento en Trabajo Social.', 1, 'EXP-2026-045'),
          ('INF-2026-002', '2026-03-20', 'Estudiante con recuperación postoperatoria ortopédica acreditada por la CSS.', 'Limitación temporal de movilidad dentro del campus CRUV.', 'Gestionar permiso de ausencia justificada y apoyo de tutoría.', 1, 'EXP-2026-088'),
          ('INF-2026-003', '2026-01-20', 'Personal administrativo con licencia médica prolongada por rehabilitación.', 'Caso cerrado por cese de labores institucional.', 'Archivo de expediente conforme a protocolo.', 1, 'EXP-2026-012'),
          ('INF-2026-004', '2026-05-06', 'Docente con solicitud de ajuste ergonómico por lumbalgia crónica.', 'Condición musculoesquelética estable bajo control médico.', 'Asignar aula en planta baja y seguimiento semestral.', 1, 'EXP-2026-103'),
          ('INF-2026-005', '2026-06-22', 'Estudiante con condición auditiva registrada ante SENADIS.', 'Requiere ubicación preferencial en aula y apoyo de intérprete.', 'Aplicar medida de apoyo inclusivo durante el semestre.', 1, 'EXP-2026-119')
        ON CONFLICT (num_informe) DO NOTHING`,
        `INSERT INTO MEDIDA_BIENESTAR (cod_medida, nombre_medida, descripcion, duracion_dias_estandar) VALUES
          ('MED-01', 'Justificación de Inasistencia Médica', 'Emisión de constancia oficial ante coordinación académica para justificar ausencias por motivos de salud.', 15),
          ('MED-02', 'Adecuación Curricular Temporal', 'Ajuste temporal de evaluaciones, entregas o modalidad de asistencia en coordinación con la facultad.', 30),
          ('MED-03', 'Apoyo Psicosocial y Orientación', 'Sesiones de acompañamiento y orientación individual en el Departamento de Trabajo Social del CRUV.', 45),
          ('MED-04', 'Permiso Especial de Movilidad / Accesibilidad', 'Autorización de acceso preferencial, planta baja o estacionamiento asistido dentro del campus.', 60),
          ('MED-05', 'Gestión de Beca / Exoneración de Matrícula', 'Trámite de apoyo socioeconómico y exoneración ante la Dirección de Bienestar Estudiantil.', 90)
        ON CONFLICT (cod_medida) DO NOTHING`,
        `INSERT INTO ATENCION (num_atencion, fecha_atencion, tipo_atencion, observaciones, requiere_certificacion, num_expediente) VALUES
          ('AT-101', '2026-02-15', 'primera vez', 'Entrevista inicial de acogida y revisión de documentación médica de respaldo.', 1, 'EXP-2026-045'),
          ('AT-102', '2026-03-22', 'seguimiento', 'Evaluación de evolución clínica y verificación de cumplimiento de adecuaciones.', 1, 'EXP-2026-088'),
          ('AT-103', '2026-04-10', 'crisis', 'Atención prioritaria por recaída de salud; se coordina apoyo inmediato.', 1, 'EXP-2026-045'),
          ('AT-104', '2026-05-08', 'primera vez', 'Recepción de solicitud docente y verificación de recomendaciones médicas.', 0, 'EXP-2026-103'),
          ('AT-105', '2026-06-25', 'seguimiento', 'Seguimiento semestral de apoyos inclusivos con carné SENADIS vigente.', 1, 'EXP-2026-119')
        ON CONFLICT (num_atencion) DO NOTHING`,
        `INSERT INTO DETALLE_ATENCION_MEDIDA (num_atencion, cod_medida, fecha_inicio, fecha_vencimiento, horas_otorgadas, estado_medida) VALUES
          ('AT-101', 'MED-01', '2026-02-15', '2026-03-02', 4, 'finalizada'),
          ('AT-102', 'MED-04', '2026-03-22', '2026-05-21', 8, 'vigente'),
          ('AT-103', 'MED-03', '2026-04-10', '2026-05-25', 6, 'prorrogada'),
          ('AT-104', 'MED-04', '2026-05-08', '2026-07-07', 4, 'vigente'),
          ('AT-105', 'MED-02', '2026-06-25', '2026-07-25', 10, 'vigente')
        ON CONFLICT (num_atencion, cod_medida) DO NOTHING`,
        `INSERT INTO DOCUMENTO_MEDICO (num_documento, institucion_emisora, tipo_documento, fecha_emision, archivo_adjunto, diagnostico_certificado, num_atencion) VALUES
          ('DOC-001', 'Caja de Seguro Social (CSS)', 'certificado médico', '2026-02-14', '/uploads/documentos_medicos/doc_001_certificado_css.pdf', 'Migraña crónica sin aura (G43.0)', 'AT-101'),
          ('DOC-002', 'MINSA - Hospital Dr. Luis Chicho Fábrega', 'epicrisis', '2026-03-20', '/uploads/documentos_medicos/doc_002_epicrisis_minsa.pdf', 'Recuperación postoperatoria de rodilla derecha', 'AT-102'),
          ('DOC-003', 'SENADIS', 'carné SENADIS', '2026-06-01', '/uploads/documentos_medicos/doc_003_carne_senadis.png', 'Hipoacusia neurosensorial bilateral', 'AT-105'),
          ('DOC-004', 'Caja de Seguro Social (CSS)', 'certificado médico', '2026-04-09', '/uploads/documentos_medicos/doc_004_constancia_css.jpg', 'Episodio agudo de cefalea tensional', 'AT-103'),
          ('DOC-005', 'Policlínica Horacio Díaz Gómez (CSS)', 'certificado médico', '2026-05-07', '/uploads/documentos_medicos/doc_005_control_medico.pdf', 'Lumbalgia mecánica crónica (M54.5)', 'AT-104')
        ON CONFLICT (num_documento) DO NOTHING`,
      ];

      for (const stmt of seedStatements) {
        await pool.query(stmt);
      }
    })().catch((err) => {
      globalThis.__sgpbiiPgInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__sgpbiiPgInitPromise;
}

export type SqlParam = string | number | boolean | null;

export async function query<T extends RowDataPacket[]>(
  sql: string,
  params: SqlParam[] = [],
): Promise<T> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchemaSeeded();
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
    await ensurePostgresSchemaSeeded();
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
    await ensurePostgresSchemaSeeded();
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
