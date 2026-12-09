import fs from 'node:fs';
import path from 'node:path';
import mysql, { Pool, RowDataPacket } from 'mysql2/promise';

/**
 * Configuracion de conexion MySQL resuelta desde .env.local y process.env.
 */
export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

/**
 * Registro de artefactos creados durante un test para limpieza quirurgica.
 */
export interface CleanupTracker {
  atenciones: string[];
  documentos: string[];
}

export interface BeneficiarioRow extends RowDataPacket {
  cedula: string;
  primer_nombre: string;
  primer_apellido: string;
  tipo_poblacion: 'Estudiante' | 'Administrativo' | 'Docente';
  correo: string;
  direccion: string;
  fecha_nac: string;
  edad: number;
}

export interface ExpedienteRow extends RowDataPacket {
  num_expediente: string;
  fecha_apertura: string;
  estado: 'activo' | 'en seguimiento' | 'cerrado';
  motivo_cierre: string | null;
  via_ingreso: 'admision' | 'demanda espontanea' | 'docente' | 'administrativo';
  cedula: string;
  dias_activo: number;
}

export interface AtencionRow extends RowDataPacket {
  num_atencion: string;
  fecha_atencion: string;
  tipo_atencion: string;
  observaciones: string;
  requiere_certificacion: number;
  num_expediente: string;
}

export interface DetalleMedidaRow extends RowDataPacket {
  num_atencion: string;
  cod_medida: string;
  nombre_medida: string;
  duracion_dias_estandar: number;
  fecha_inicio: string;
  fecha_vencimiento: string;
  horas_otorgadas: number;
  estado_medida: 'vigente' | 'prorrogada' | 'vencida' | 'finalizada';
  dias_vigencia: number;
}

export interface DocumentoMedicoRow extends RowDataPacket {
  num_documento: string;
  institucion_emisora: string;
  tipo_documento: string;
  fecha_emision: string;
  archivo_adjunto: string;
  diagnostico_certificado: string;
  num_atencion: string;
}

export interface MedidaCatalogoRow extends RowDataPacket {
  cod_medida: string;
  nombre_medida: string;
  descripcion: string;
  duracion_dias_estandar: number;
}

export interface SeedContext {
  exp045: ExpedienteRow & {
    beneficiario: BeneficiarioRow;
    telefonos: string[];
  };
  exp088: ExpedienteRow & {
    beneficiario: BeneficiarioRow;
    telefonos: string[];
  };
  expCerrado: ExpedienteRow & {
    beneficiario: BeneficiarioRow;
  };
  expSinAtenciones: ExpedienteRow & {
    beneficiario: BeneficiarioRow;
  };
  expMultiTelefono: {
    num_expediente: string;
    beneficiario: BeneficiarioRow;
    telefonos: string[];
  };
  expMultiAtencion: {
    num_expediente: string;
    total_atenciones: number;
    tipos_disponibles: string[];
    fechas_distintas: string[];
  };
  expEstudianteActivo: {
    num_expediente: string;
    beneficiario: BeneficiarioRow;
    telefonos: string[];
  };
  atencionesSeed: Record<'AT-101' | 'AT-102' | 'AT-103', AtencionRow>;
  documentoSeed: DocumentoMedicoRow;
  medidasCatalogo: MedidaCatalogoRow[];
  expedientesPorPoblacion: Partial<
    Record<'Estudiante' | 'Administrativo' | 'Docente', { num_expediente: string; num_atencion: string }>
  >;
}

const TABLAS_ESPERADAS = [
  'BENEFICIARIO',
  'TELEFONO_BENEFICIARIO',
  'EXPEDIENTE',
  'INFORME_SOCIAL',
  'ATENCION',
  'MEDIDA_BIENESTAR',
  'DETALLE_ATENCION_MEDIDA',
  'DOCUMENTO_MEDICO',
] as const;

const HOSTS_LOCALES_PERMITIDOS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Resuelve la raiz del proyecto buscando package.json o sql/ hacia arriba.
 */
export function resolveProjectRoot(): string {
  const cwd = process.cwd();
  if (
    fs.existsSync(path.join(cwd, 'sql')) ||
    fs.existsSync(path.join(cwd, 'package.json')) ||
    fs.existsSync(path.join(cwd, 'tests', 'e2e'))
  ) {
    return cwd;
  }
  return path.resolve(__dirname, '..', '..', '..');
}

/**
 * Parsea manualmente el archivo .env.local sin depender de librerias externas.
 */
function parseEnvLocalFile(envPath: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!fs.existsSync(envPath)) {
    return result;
  }

  const raw = fs.readFileSync(envPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIdx = normalized.indexOf('=');
    if (eqIdx <= 0) {
      continue;
    }
    const key = normalized.slice(0, eqIdx).trim();
    let value = normalized.slice(eqIdx + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      const commentIdx = value.indexOf(' #');
      if (commentIdx >= 0) {
        value = value.slice(0, commentIdx).trim();
      }
    }

    result[key] = value;
  }

  return result;
}

/**
 * Obtiene y valida la configuracion de MySQL exigiendo entorno local seguro.
 */
export function loadSafeDbConfig(): DbConfig {
  const root = resolveProjectRoot();
  const fileEnv = parseEnvLocalFile(path.join(root, '.env.local'));

  const getVar = (name: string): string | undefined => {
    const procVal = process.env[name];
    if (procVal !== undefined && procVal !== '') {
      return procVal;
    }
    return fileEnv[name];
  };

  let host = getVar('DB_HOST') || '';
  let port = Number(getVar('DB_PORT') || '3306');
  let user = getVar('DB_USER') || '';
  let password = getVar('DB_PASSWORD') ?? '';
  let database = getVar('DB_NAME') || '';

  const databaseUrl = getVar('DATABASE_URL');
  if (databaseUrl && (!host || !database || !user)) {
    const parsed = new URL(databaseUrl);
    if (parsed.protocol !== 'mysql:') {
      throw new Error(`Protocolo DATABASE_URL no soportado para E2E: ${parsed.protocol}`);
    }
    host = host || parsed.hostname;
    port = getVar('DB_PORT') ? Number(getVar('DB_PORT')) : Number(parsed.port || '3306');
    user = user || decodeURIComponent(parsed.username);
    password = getVar('DB_PASSWORD') !== undefined ? password : decodeURIComponent(parsed.password);
    database = database || parsed.pathname.replace(/^\//, '');
  }

  host = (host || '127.0.0.1').trim().toLowerCase();
  database = database.trim();
  user = (user || 'root').trim();

  if (!HOSTS_LOCALES_PERMITIDOS.has(host)) {
    throw new Error(
      `Guarda de seguridad E2E: host MySQL rechazado ("${host}"). Solo se permite localhost, 127.0.0.1 o ::1.`
    );
  }

  if (!database || database.toLowerCase() === 'tienda_db') {
    throw new Error(
      `Guarda de seguridad E2E: base de datos prohibida o vacia ("${database}"). Nunca ejecutar contra tienda_db.`
    );
  }

  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 3306,
    user,
    password,
    database,
  };
}

/**
 * Crea un pool mysql2/promise validando primero las guardas de seguridad locales.
 */
export function createE2eDbPool(): Pool {
  const cfg = loadSafeDbConfig();
  return mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 4,
    dateStrings: true,
  });
}

/**
 * Consulta la fecha actual real del servidor MySQL (CURDATE()) en formato YYYY-MM-DD.
 */
export async function getServerToday(pool: Pool): Promise<string> {
  const [rows] = await pool.query<Array<RowDataPacket & { hoy: string }>>(
    "SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS hoy"
  );
  if (!rows[0]?.hoy) {
    throw new Error('No se pudo obtener CURDATE() desde MySQL.');
  }
  return rows[0].hoy;
}

/**
 * Desplaza una fecha ISO YYYY-MM-DD por deltaDays en UTC puro para evitar desfases de zona horaria.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Formato de fecha ISO invalido: "${isoDate}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month, day + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resuelve la fecha para CP-01 segun reloj del servidor MySQL:
 * - Si hoy >= '2026-12-08', utiliza exactamente '2026-12-08'.
 * - Si el reloj local en America/Panama aun marca '2026-12-07', utiliza hoy para
 *   respetar la restriccion del servidor fecha_atencion <= CURDATE().
 */
export function resolveCp01Date(serverToday: string): string {
  return serverToday >= '2026-12-08' ? '2026-12-08' : serverToday;
}

/**
 * Inicializa un rastreador vacio de registros creados durante un test.
 */
export function createCleanupTracker(): CleanupTracker {
  return {
    atenciones: [],
    documentos: [],
  };
}

/**
 * Verifica que existan las 8 tablas exactas en 3FN y descubre todos los registros semilla requeridos.
 */
export async function discoverSeedContext(pool: Pool): Promise<SeedContext> {
  const [tableRows] = await pool.query<Array<RowDataPacket & { TABLE_NAME: string }>>(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'
  );
  const actualTables = new Set(tableRows.map((r) => r.TABLE_NAME.toUpperCase()));
  for (const expected of TABLAS_ESPERADAS) {
    if (!actualTables.has(expected)) {
      throw new Error(`Tabla semilla obligatoria faltante en MySQL: ${expected}`);
    }
  }

  const getExpWithBenef = async (numExp: string) => {
    const [expRows] = await pool.query<ExpedienteRow[]>(
      `SELECT num_expediente, DATE_FORMAT(fecha_apertura, '%Y-%m-%d') AS fecha_apertura,
              estado, motivo_cierre, via_ingreso, cedula,
              DATEDIFF(CURDATE(), fecha_apertura) AS dias_activo
       FROM EXPEDIENTE
       WHERE num_expediente = ?`,
      [numExp]
    );
    const exp = expRows[0];
    if (!exp) {
      throw new Error(`Expediente semilla no encontrado: ${numExp}`);
    }
    const [benRows] = await pool.query<BeneficiarioRow[]>(
      `SELECT cedula, primer_nombre, primer_apellido, tipo_poblacion, correo, direccion,
              DATE_FORMAT(fecha_nac, '%Y-%m-%d') AS fecha_nac,
              TIMESTAMPDIFF(YEAR, fecha_nac, CURDATE()) AS edad
       FROM BENEFICIARIO
       WHERE cedula = ?`,
      [exp.cedula]
    );
    if (!benRows[0]) {
      throw new Error(`Beneficiario no encontrado para expediente ${numExp}`);
    }
    const [telRows] = await pool.query<Array<RowDataPacket & { telefono: string }>>(
      'SELECT telefono FROM TELEFONO_BENEFICIARIO WHERE cedula = ? ORDER BY telefono ASC',
      [exp.cedula]
    );
    return {
      ...exp,
      beneficiario: benRows[0],
      telefonos: telRows.map((t) => t.telefono),
    };
  };

  const exp045 = await getExpWithBenef('EXP-2026-045');
  const exp088 = await getExpWithBenef('EXP-2026-088');

  const [cerrados] = await pool.query<ExpedienteRow[]>(
    `SELECT num_expediente
     FROM EXPEDIENTE
     WHERE estado = 'cerrado' AND motivo_cierre IS NOT NULL
     ORDER BY num_expediente ASC
     LIMIT 1`
  );
  if (!cerrados[0]) {
    throw new Error('No existe un expediente semilla con estado = "cerrado" y motivo_cierre.');
  }
  const expCerrado = await getExpWithBenef(cerrados[0].num_expediente);

  const [sinAtencionesRows] = await pool.query<ExpedienteRow[]>(
    `SELECT e.num_expediente
     FROM EXPEDIENTE e
     LEFT JOIN ATENCION a ON a.num_expediente = e.num_expediente
     WHERE e.estado IN ('activo', 'en seguimiento')
     GROUP BY e.num_expediente
     HAVING COUNT(a.num_atencion) = 0
     ORDER BY e.num_expediente ASC
     LIMIT 1`
  );
  if (!sinAtencionesRows[0]) {
    throw new Error('No existe un expediente activo/en seguimiento sin atenciones en la semilla.');
  }
  const expSinAtenciones = await getExpWithBenef(sinAtencionesRows[0].num_expediente);

  const [multiTelRows] = await pool.query<Array<RowDataPacket & { num_expediente: string }>>(
    `SELECT e.num_expediente
     FROM EXPEDIENTE e
     JOIN TELEFONO_BENEFICIARIO tb ON tb.cedula = e.cedula
     GROUP BY e.num_expediente, e.cedula
     HAVING COUNT(tb.telefono) >= 2
     ORDER BY e.num_expediente ASC
     LIMIT 1`
  );
  if (!multiTelRows[0]) {
    throw new Error('No existe un expediente semilla cuyo beneficiario tenga >= 2 telefonos.');
  }
  const expMultiTelFull = await getExpWithBenef(multiTelRows[0].num_expediente);

  const [multiAtRows] = await pool.query<
    Array<RowDataPacket & { num_expediente: string; total: number; fechas: number }>
  >(
    `SELECT num_expediente, COUNT(*) AS total, COUNT(DISTINCT fecha_atencion) AS fechas
     FROM ATENCION
     GROUP BY num_expediente
     HAVING COUNT(*) >= 2 AND COUNT(DISTINCT fecha_atencion) >= 2
     ORDER BY COUNT(DISTINCT tipo_atencion) DESC, COUNT(*) DESC, num_expediente ASC
     LIMIT 1`
  );
  if (!multiAtRows[0]) {
    throw new Error('No existe un expediente semilla con >= 2 atenciones en fechas distintas.');
  }
  const [atDetallesMulti] = await pool.query<
    Array<RowDataPacket & { tipo_atencion: string; fecha_atencion: string }>
  >(
    `SELECT DISTINCT tipo_atencion, DATE_FORMAT(fecha_atencion, '%Y-%m-%d') AS fecha_atencion
     FROM ATENCION
     WHERE num_expediente = ?
     ORDER BY fecha_atencion DESC`,
    [multiAtRows[0].num_expediente]
  );

  const [estActivoRows] = await pool.query<Array<RowDataPacket & { num_expediente: string }>>(
    `SELECT e.num_expediente
     FROM EXPEDIENTE e
     JOIN BENEFICIARIO b ON b.cedula = e.cedula
     WHERE e.estado IN ('activo', 'en seguimiento') AND b.tipo_poblacion = 'Estudiante'
     ORDER BY (SELECT COUNT(*) FROM TELEFONO_BENEFICIARIO tb WHERE tb.cedula = b.cedula) DESC,
              e.num_expediente ASC
     LIMIT 1`
  );
  const expEstudianteActivo = await getExpWithBenef(
    estActivoRows[0]?.num_expediente || exp045.num_expediente
  );

  const [atSeedRows] = await pool.query<AtencionRow[]>(
    `SELECT num_atencion, DATE_FORMAT(fecha_atencion, '%Y-%m-%d') AS fecha_atencion,
            tipo_atencion, observaciones, requiere_certificacion, num_expediente
     FROM ATENCION
     WHERE num_atencion IN ('AT-101', 'AT-102', 'AT-103')`
  );
  const atMap: Partial<Record<'AT-101' | 'AT-102' | 'AT-103', AtencionRow>> = {};
  for (const row of atSeedRows) {
    if (row.num_atencion === 'AT-101' || row.num_atencion === 'AT-102' || row.num_atencion === 'AT-103') {
      atMap[row.num_atencion] = row;
    }
  }
  if (!atMap['AT-101'] || !atMap['AT-102'] || !atMap['AT-103']) {
    throw new Error('Faltan atenciones semilla obligatorias AT-101, AT-102 o AT-103.');
  }

  const [docRows] = await pool.query<DocumentoMedicoRow[]>(
    `SELECT num_documento, institucion_emisora, tipo_documento,
            DATE_FORMAT(fecha_emision, '%Y-%m-%d') AS fecha_emision,
            archivo_adjunto, diagnostico_certificado, num_atencion
     FROM DOCUMENTO_MEDICO
     ORDER BY num_documento ASC
     LIMIT 1`
  );
  if (!docRows[0]) {
    throw new Error('No existe ningun documento medico semilla en DOCUMENTO_MEDICO.');
  }

  const [medidasRows] = await pool.query<MedidaCatalogoRow[]>(
    `SELECT cod_medida, nombre_medida, descripcion, duracion_dias_estandar
     FROM MEDIDA_BIENESTAR
     ORDER BY cod_medida ASC`
  );
  const cods = new Set(medidasRows.map((m) => m.cod_medida));
  for (const req of ['MED-01', 'MED-02', 'MED-03', 'MED-04']) {
    if (!cods.has(req)) {
      throw new Error(`Falta medida de bienestar semilla obligatoria: ${req}`);
    }
  }
  if (medidasRows.length < 5) {
    throw new Error(`Se requieren al menos 5 medidas en MEDIDA_BIENESTAR (encontradas: ${medidasRows.length}).`);
  }

  const [pobRows] = await pool.query<
    Array<
      RowDataPacket & {
        tipo_poblacion: 'Estudiante' | 'Administrativo' | 'Docente';
        num_expediente: string;
        num_atencion: string;
      }
    >
  >(
    `SELECT b.tipo_poblacion, e.num_expediente, MIN(a.num_atencion) AS num_atencion
     FROM BENEFICIARIO b
     JOIN EXPEDIENTE e ON e.cedula = b.cedula
     JOIN ATENCION a ON a.num_expediente = e.num_expediente
     GROUP BY b.tipo_poblacion, e.num_expediente`
  );
  const expedientesPorPoblacion: SeedContext['expedientesPorPoblacion'] = {};
  for (const row of pobRows) {
    if (!expedientesPorPoblacion[row.tipo_poblacion]) {
      expedientesPorPoblacion[row.tipo_poblacion] = {
        num_expediente: row.num_expediente,
        num_atencion: row.num_atencion,
      };
    }
  }

  return {
    exp045,
    exp088,
    expCerrado,
    expSinAtenciones,
    expMultiTelefono: {
      num_expediente: expMultiTelFull.num_expediente,
      beneficiario: expMultiTelFull.beneficiario,
      telefonos: expMultiTelFull.telefonos,
    },
    expMultiAtencion: {
      num_expediente: multiAtRows[0].num_expediente,
      total_atenciones: Number(multiAtRows[0].total),
      tipos_disponibles: Array.from(new Set(atDetallesMulti.map((d) => d.tipo_atencion))),
      fechas_distintas: Array.from(new Set(atDetallesMulti.map((d) => d.fecha_atencion))),
    },
    expEstudianteActivo: {
      num_expediente: expEstudianteActivo.num_expediente,
      beneficiario: expEstudianteActivo.beneficiario,
      telefonos: expEstudianteActivo.telefonos,
    },
    atencionesSeed: {
      'AT-101': atMap['AT-101'],
      'AT-102': atMap['AT-102'],
      'AT-103': atMap['AT-103'],
    },
    documentoSeed: docRows[0],
    medidasCatalogo: medidasRows,
    expedientesPorPoblacion,
  };
}

/**
 * Obtiene el detalle completo de una atencion y sus medidas directamente desde MySQL.
 */
export async function getAtencionConMedidasSql(
  pool: Pool,
  numAtencion: string
): Promise<{
  atencion: AtencionRow | null;
  medidas: DetalleMedidaRow[];
  documentos: DocumentoMedicoRow[];
}> {
  const [atRows] = await pool.query<AtencionRow[]>(
    `SELECT num_atencion, DATE_FORMAT(fecha_atencion, '%Y-%m-%d') AS fecha_atencion,
            tipo_atencion, observaciones, requiere_certificacion, num_expediente
     FROM ATENCION
     WHERE num_atencion = ?`,
    [numAtencion]
  );
  if (!atRows[0]) {
    return { atencion: null, medidas: [], documentos: [] };
  }

  const [medRows] = await pool.query<DetalleMedidaRow[]>(
    `SELECT dam.num_atencion, dam.cod_medida, mb.nombre_medida, mb.duracion_dias_estandar,
            DATE_FORMAT(dam.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
            DATE_FORMAT(dam.fecha_vencimiento, '%Y-%m-%d') AS fecha_vencimiento,
            dam.horas_otorgadas, dam.estado_medida,
            DATEDIFF(dam.fecha_vencimiento, dam.fecha_inicio) AS dias_vigencia
     FROM DETALLE_ATENCION_MEDIDA dam
     JOIN MEDIDA_BIENESTAR mb ON mb.cod_medida = dam.cod_medida
     WHERE dam.num_atencion = ?
     ORDER BY dam.cod_medida ASC`,
    [numAtencion]
  );

  const [docRows] = await pool.query<DocumentoMedicoRow[]>(
    `SELECT num_documento, institucion_emisora, tipo_documento,
            DATE_FORMAT(fecha_emision, '%Y-%m-%d') AS fecha_emision,
            archivo_adjunto, diagnostico_certificado, num_atencion
     FROM DOCUMENTO_MEDICO
     WHERE num_atencion = ?
     ORDER BY num_documento ASC`,
    [numAtencion]
  );

  return {
    atencion: atRows[0],
    medidas: medRows,
    documentos: docRows,
  };
}

/**
 * Consulta conteos totales de tablas mutables para verificar atomicidad y ausencia de huerfanos.
 */
export async function getMutableTableCounts(
  pool: Pool
): Promise<{ atenciones: number; detallesMedida: number; documentos: number }> {
  const [[at]] = await pool.query<Array<RowDataPacket & { total: number }>>(
    'SELECT COUNT(*) AS total FROM ATENCION'
  );
  const [[det]] = await pool.query<Array<RowDataPacket & { total: number }>>(
    'SELECT COUNT(*) AS total FROM DETALLE_ATENCION_MEDIDA'
  );
  const [[doc]] = await pool.query<Array<RowDataPacket & { total: number }>>(
    'SELECT COUNT(*) AS total FROM DOCUMENTO_MEDICO'
  );
  return {
    atenciones: Number(at.total),
    detallesMedida: Number(det.total),
    documentos: Number(doc.total),
  };
}

/**
 * Resuelve la ruta absoluta del directorio de documentos medicos subidos.
 */
export function getUploadsDirectoryPath(): string {
  return path.join(resolveProjectRoot(), 'public', 'uploads', 'documentos_medicos');
}

/**
 * Resuelve de forma segura la ruta en disco de un archivo_adjunto guardado en BD.
 */
export function resolveStoredUploadPath(archivoAdjunto: string): string | null {
  const uploadsDir = path.resolve(getUploadsDirectoryPath());
  const normalized = archivoAdjunto.replace(/^\/+/, '');
  let candidate: string;

  if (normalized.startsWith('public/')) {
    candidate = path.resolve(resolveProjectRoot(), normalized);
  } else if (normalized.startsWith('uploads/')) {
    candidate = path.resolve(resolveProjectRoot(), 'public', normalized);
  } else {
    candidate = path.resolve(uploadsDir, path.basename(normalized));
  }

  const uploadsPrefix = uploadsDir.endsWith(path.sep) ? uploadsDir : uploadsDir + path.sep;
  if (!candidate.startsWith(uploadsPrefix)) {
    return null;
  }
  return candidate;
}

/**
 * Lista los archivos existentes actualmente en /public/uploads/documentos_medicos/.
 */
export function listUploadedFilenames(): string[] {
  const dir = getUploadsDirectoryPath();
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs.readdirSync(dir).sort();
}

/**
 * Limpieza quirurgica en orden FK inverso de registros y archivos creados durante las pruebas.
 * Protege siempre los datos semilla y solo borra los IDs registrados en `tracker`.
 */
export async function cleanupCreatedRecords(pool: Pool, tracker: CleanupTracker): Promise<void> {
  const uniqueAtenciones = Array.from(new Set(tracker.atenciones.filter(Boolean)));
  const uniqueDocumentos = Array.from(new Set(tracker.documentos.filter(Boolean)));

  if (uniqueAtenciones.length === 0 && uniqueDocumentos.length === 0) {
    return;
  }

  // 1. Obtener rutas de archivos adjuntos que pertenecen estrictamente a los registros creados
  const filesToDelete: string[] = [];
  if (uniqueDocumentos.length > 0) {
    const placeholders = uniqueDocumentos.map(() => '?').join(', ');
    const [rows] = await pool.query<Array<RowDataPacket & { archivo_adjunto: string }>>(
      `SELECT archivo_adjunto FROM DOCUMENTO_MEDICO WHERE num_documento IN (${placeholders})`,
      uniqueDocumentos
    );
    for (const r of rows) {
      filesToDelete.push(r.archivo_adjunto);
    }
  }
  if (uniqueAtenciones.length > 0) {
    const placeholders = uniqueAtenciones.map(() => '?').join(', ');
    const [rows] = await pool.query<Array<RowDataPacket & { archivo_adjunto: string }>>(
      `SELECT archivo_adjunto FROM DOCUMENTO_MEDICO WHERE num_atencion IN (${placeholders})`,
      uniqueAtenciones
    );
    for (const r of rows) {
      filesToDelete.push(r.archivo_adjunto);
    }
  }

  // 2. Eliminar registros en orden FK inverso dentro de una transaccion
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    if (uniqueDocumentos.length > 0) {
      const ph = uniqueDocumentos.map(() => '?').join(', ');
      await conn.query(`DELETE FROM DOCUMENTO_MEDICO WHERE num_documento IN (${ph})`, uniqueDocumentos);
    }

    if (uniqueAtenciones.length > 0) {
      const ph = uniqueAtenciones.map(() => '?').join(', ');
      await conn.query(`DELETE FROM DOCUMENTO_MEDICO WHERE num_atencion IN (${ph})`, uniqueAtenciones);
      await conn.query(`DELETE FROM DETALLE_ATENCION_MEDIDA WHERE num_atencion IN (${ph})`, uniqueAtenciones);
      await conn.query(`DELETE FROM ATENCION WHERE num_atencion IN (${ph})`, uniqueAtenciones);
    }

    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  // 3. Eliminar del disco unicamente los archivos vinculados a los registros eliminados
  for (const relPath of Array.from(new Set(filesToDelete))) {
    const absPath = resolveStoredUploadPath(relPath);
    if (absPath && fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  }

  tracker.atenciones.length = 0;
  tracker.documentos.length = 0;
}
