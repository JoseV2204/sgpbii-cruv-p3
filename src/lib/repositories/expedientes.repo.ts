import type { RowDataPacket } from "mysql2/promise";
import { getPool, query, type SqlParam } from "@/lib/db";
import type {
  EstadoExpediente,
  EstadoMedida,
  MotivoCierre,
  TipoAtencion,
  TipoPoblacion,
  ViaIngreso,
  ExpedienteGestionInput,
} from "@/lib/validation/sgpbii";

export interface ExpedienteBusquedaItem {
  primer_nombre: string;
  primer_apellido: string;
  cedula: string;
  tipo_poblacion: TipoPoblacion;
  num_expediente: string;
  estado: EstadoExpediente;
}

export interface BeneficiarioDetalle {
  cedula: string;
  primer_nombre: string;
  primer_apellido: string;
  tipo_poblacion: TipoPoblacion;
  correo: string;
  direccion: string;
  fecha_nac: string;
  edad: number;
  telefonos: string[];
}

export interface ExpedienteDetalle {
  num_expediente: string;
  fecha_apertura: string;
  estado: EstadoExpediente;
  motivo_cierre: MotivoCierre | null;
  via_ingreso: ViaIngreso;
  cedula: string;
  dias_activo: number;
}

export interface MedidaAtencionDetalle {
  cod_medida: string;
  nombre_medida: string;
  duracion_dias_estandar: number;
  fecha_inicio: string;
  fecha_vencimiento: string;
  horas_otorgadas: number;
  estado_medida: EstadoMedida;
  dias_vigencia: number;
}

export interface AtencionHistorialItem {
  num_atencion: string;
  fecha_atencion: string;
  tipo_atencion: TipoAtencion;
  observaciones: string;
  requiere_certificacion: number;
  num_expediente: string;
  medidas: MedidaAtencionDetalle[];
  total_documentos: number;
}

export interface FiltroHistorialExpediente {
  tipo_atencion?: TipoAtencion;
  fecha_desde?: string;
  fecha_hasta?: string;
  fecha?: string;
}

export interface HistorialExpedienteResult {
  beneficiario: BeneficiarioDetalle;
  expediente: ExpedienteDetalle;
  atenciones: AtencionHistorialItem[];
}

export interface ExpedienteGestionItem extends ExpedienteDetalle {
  primer_nombre: string;
  primer_apellido: string;
  tipo_poblacion: TipoPoblacion;
  correo: string;
  direccion: string;
  fecha_nac: string;
  telefonos: string[];
  atenciones: number;
  informes: number;
}

type GestionRow = RowDataPacket & Omit<ExpedienteGestionItem, "telefonos"> & { telefonos: string | null };

export class ExpedienteConHistorialError extends Error {
  constructor() {
    super("No se puede eliminar un expediente que ya contiene atenciones o informes sociales");
    this.name = "ExpedienteConHistorialError";
  }
}

type BusquedaRow = RowDataPacket & {
  primer_nombre: string;
  primer_apellido: string;
  cedula: string;
  tipo_poblacion: TipoPoblacion;
  num_expediente: string;
  estado: EstadoExpediente;
};

type CabeceraExpedienteRow = RowDataPacket & {
  cedula: string;
  primer_nombre: string;
  primer_apellido: string;
  tipo_poblacion: TipoPoblacion;
  correo: string;
  direccion: string;
  fecha_nac: string;
  edad: number;
  num_expediente: string;
  fecha_apertura: string;
  estado: EstadoExpediente;
  motivo_cierre: MotivoCierre | null;
  via_ingreso: ViaIngreso;
  dias_activo: number;
};

type TelefonoRow = RowDataPacket & {
  telefono: string;
};

type AtencionRow = RowDataPacket & {
  num_atencion: string;
  fecha_atencion: string;
  tipo_atencion: TipoAtencion;
  observaciones: string;
  requiere_certificacion: number;
  num_expediente: string;
  total_documentos: number;
};

type MedidaAtencionRow = RowDataPacket & {
  num_atencion: string;
  cod_medida: string;
  nombre_medida: string;
  duracion_dias_estandar: number;
  fecha_inicio: string;
  fecha_vencimiento: string;
  horas_otorgadas: number;
  estado_medida: EstadoMedida;
  dias_vigencia: number;
};

export async function buscarExpedientes(
  criterio: string,
): Promise<ExpedienteBusquedaItem[]> {
  const q = criterio.trim();

  if (q.length === 0) {
    const rows = await query<BusquedaRow[]>(
      `SELECT
         b.primer_nombre,
         b.primer_apellido,
         b.cedula,
         b.tipo_poblacion,
         e.num_expediente,
         e.estado
       FROM EXPEDIENTE e
       INNER JOIN BENEFICIARIO b ON b.cedula = e.cedula
       ORDER BY e.fecha_apertura DESC, b.primer_apellido ASC, b.primer_nombre ASC
       LIMIT 50`,
    );

    return rows.map((row) => ({
      primer_nombre: row.primer_nombre,
      primer_apellido: row.primer_apellido,
      cedula: row.cedula,
      tipo_poblacion: row.tipo_poblacion,
      num_expediente: row.num_expediente,
      estado: row.estado,
    }));
  }

  const escapado = q.replace(/[\\%_]/g, "\\$&");
  const patron = `%${escapado}%`;

  const rows = await query<BusquedaRow[]>(
    `SELECT
       b.primer_nombre,
       b.primer_apellido,
       b.cedula,
       b.tipo_poblacion,
       e.num_expediente,
       e.estado
     FROM EXPEDIENTE e
     INNER JOIN BENEFICIARIO b ON b.cedula = e.cedula
     WHERE b.cedula LIKE ? ESCAPE '\\\\'
        OR b.primer_nombre LIKE ? ESCAPE '\\\\'
        OR b.primer_apellido LIKE ? ESCAPE '\\\\'
        OR CONCAT(b.primer_nombre, ' ', b.primer_apellido) LIKE ? ESCAPE '\\\\'
        OR CONCAT(b.primer_apellido, ' ', b.primer_nombre) LIKE ? ESCAPE '\\\\'
     ORDER BY b.primer_apellido ASC, b.primer_nombre ASC, e.num_expediente ASC
     LIMIT 50`,
    [patron, patron, patron, patron, patron],
  );

  return rows.map((row) => ({
    primer_nombre: row.primer_nombre,
    primer_apellido: row.primer_apellido,
    cedula: row.cedula,
    tipo_poblacion: row.tipo_poblacion,
    num_expediente: row.num_expediente,
    estado: row.estado,
  }));
}

export async function obtenerDetalleExpediente(
  numExpediente: string,
  filtros?: FiltroHistorialExpediente,
): Promise<HistorialExpedienteResult | null> {
  const cabeceras = await query<CabeceraExpedienteRow[]>(
    `SELECT
       b.cedula,
       b.primer_nombre,
       b.primer_apellido,
       b.tipo_poblacion,
       b.correo,
       b.direccion,
       b.fecha_nac,
       TIMESTAMPDIFF(YEAR, b.fecha_nac, CURDATE()) AS edad,
       e.num_expediente,
       e.fecha_apertura,
       e.estado,
       e.motivo_cierre,
       e.via_ingreso,
       DATEDIFF(CURDATE(), e.fecha_apertura) AS dias_activo
     FROM EXPEDIENTE e
     INNER JOIN BENEFICIARIO b ON b.cedula = e.cedula
     WHERE e.num_expediente = ?
     LIMIT 1`,
    [numExpediente],
  );

  const cabecera = cabeceras[0];
  if (!cabecera) {
    return null;
  }

  const telefonosRows = await query<TelefonoRow[]>(
    `SELECT telefono
     FROM TELEFONO_BENEFICIARIO
     WHERE cedula = ?
     ORDER BY telefono ASC`,
    [cabecera.cedula],
  );

  const condiciones: string[] = ["a.num_expediente = ?"];
  const params: SqlParam[] = [cabecera.num_expediente];

  if (filtros?.tipo_atencion) {
    condiciones.push("a.tipo_atencion = ?");
    params.push(filtros.tipo_atencion);
  }
  if (filtros?.fecha) {
    condiciones.push("a.fecha_atencion = ?");
    params.push(filtros.fecha);
  }
  if (filtros?.fecha_desde) {
    condiciones.push("a.fecha_atencion >= ?");
    params.push(filtros.fecha_desde);
  }
  if (filtros?.fecha_hasta) {
    condiciones.push("a.fecha_atencion <= ?");
    params.push(filtros.fecha_hasta);
  }

  const atencionesRows = await query<AtencionRow[]>(
    `SELECT
       a.num_atencion,
       a.fecha_atencion,
       a.tipo_atencion,
       a.observaciones,
       a.requiere_certificacion,
       a.num_expediente,
       COALESCE(dc.total_documentos, 0) AS total_documentos
     FROM ATENCION a
     LEFT JOIN (
       SELECT num_atencion, COUNT(*) AS total_documentos
       FROM DOCUMENTO_MEDICO
       GROUP BY num_atencion
     ) dc ON dc.num_atencion = a.num_atencion
     WHERE ${condiciones.join(" AND ")}
     ORDER BY a.fecha_atencion DESC, a.num_atencion DESC`,
    params,
  );

  const medidasPorAtencion = new Map<string, MedidaAtencionDetalle[]>();

  if (atencionesRows.length > 0) {
    const idsAtencion = atencionesRows.map((a) => a.num_atencion);
    const placeholders = idsAtencion.map(() => "?").join(", ");

    const medidasRows = await query<MedidaAtencionRow[]>(
      `SELECT
         dam.num_atencion,
         dam.cod_medida,
         mb.nombre_medida,
         mb.duracion_dias_estandar,
         dam.fecha_inicio,
         dam.fecha_vencimiento,
         dam.horas_otorgadas,
         dam.estado_medida,
         DATEDIFF(dam.fecha_vencimiento, dam.fecha_inicio) AS dias_vigencia
       FROM DETALLE_ATENCION_MEDIDA dam
       INNER JOIN MEDIDA_BIENESTAR mb ON mb.cod_medida = dam.cod_medida
       WHERE dam.num_atencion IN (${placeholders})
       ORDER BY dam.num_atencion DESC, dam.cod_medida ASC`,
      idsAtencion,
    );

    for (const fila of medidasRows) {
      const lista = medidasPorAtencion.get(fila.num_atencion) ?? [];
      lista.push({
        cod_medida: fila.cod_medida,
        nombre_medida: fila.nombre_medida,
        duracion_dias_estandar: Number(fila.duracion_dias_estandar),
        fecha_inicio: fila.fecha_inicio,
        fecha_vencimiento: fila.fecha_vencimiento,
        horas_otorgadas: Number(fila.horas_otorgadas),
        estado_medida: fila.estado_medida,
        dias_vigencia: Number(fila.dias_vigencia),
      });
      medidasPorAtencion.set(fila.num_atencion, lista);
    }
  }

  return {
    beneficiario: {
      cedula: cabecera.cedula,
      primer_nombre: cabecera.primer_nombre,
      primer_apellido: cabecera.primer_apellido,
      tipo_poblacion: cabecera.tipo_poblacion,
      correo: cabecera.correo,
      direccion: cabecera.direccion,
      fecha_nac: cabecera.fecha_nac,
      edad: Number(cabecera.edad),
      telefonos: telefonosRows.map((t) => t.telefono),
    },
    expediente: {
      num_expediente: cabecera.num_expediente,
      fecha_apertura: cabecera.fecha_apertura,
      estado: cabecera.estado,
      motivo_cierre: cabecera.motivo_cierre,
      via_ingreso: cabecera.via_ingreso,
      cedula: cabecera.cedula,
      dias_activo: Number(cabecera.dias_activo),
    },
    atenciones: atencionesRows.map((a) => ({
      num_atencion: a.num_atencion,
      fecha_atencion: a.fecha_atencion,
      tipo_atencion: a.tipo_atencion,
      observaciones: a.observaciones,
      requiere_certificacion: Number(a.requiere_certificacion) === 1 ? 1 : 0,
      num_expediente: a.num_expediente,
      medidas: medidasPorAtencion.get(a.num_atencion) ?? [],
      total_documentos: Number(a.total_documentos),
    })),
  };
}

const SELECT_GESTION = `SELECT e.num_expediente, e.fecha_apertura, e.estado,
  e.motivo_cierre, e.via_ingreso, e.cedula,
  b.primer_nombre, b.primer_apellido, b.tipo_poblacion, b.correo, b.direccion, b.fecha_nac,
  (SELECT GROUP_CONCAT(t.telefono ORDER BY t.telefono SEPARATOR '\n')
   FROM TELEFONO_BENEFICIARIO t WHERE t.cedula = b.cedula) AS telefonos,
  (SELECT COUNT(*) FROM ATENCION a WHERE a.num_expediente = e.num_expediente) AS atenciones,
  (SELECT COUNT(*) FROM INFORME_SOCIAL i WHERE i.num_expediente = e.num_expediente) AS informes,
  DATEDIFF(CURDATE(), e.fecha_apertura) AS dias_activo
  FROM EXPEDIENTE e INNER JOIN BENEFICIARIO b ON b.cedula = e.cedula`;

function mapGestion(row: GestionRow): ExpedienteGestionItem {
  return {
    ...row,
    fecha_apertura: String(row.fecha_apertura),
    fecha_nac: String(row.fecha_nac),
    dias_activo: Number(row.dias_activo),
    atenciones: Number(row.atenciones),
    informes: Number(row.informes),
    telefonos: row.telefonos ? row.telefonos.split("\n") : [],
  };
}

export async function listarExpedientesGestion(): Promise<ExpedienteGestionItem[]> {
  const rows = await query<GestionRow[]>(`${SELECT_GESTION} ORDER BY e.fecha_apertura DESC, e.num_expediente DESC`);
  return rows.map(mapGestion);
}

export async function obtenerExpedienteGestion(numExpediente: string): Promise<ExpedienteGestionItem | null> {
  const rows = await query<GestionRow[]>(`${SELECT_GESTION} WHERE e.num_expediente = ? LIMIT 1`, [numExpediente]);
  return rows[0] ? mapGestion(rows[0]) : null;
}

export async function crearExpediente(input: ExpedienteGestionInput): Promise<string> {
  const pool = getPool();
  const connection = await pool.getConnection();
  const anio = input.fecha_apertura.slice(0, 4);
  const lockName = `sgpbii:expedientes:${anio}`;
  let lockAdquirido = false;
  try {
    const [lockRows] = await connection.execute<(RowDataPacket & { adquirido: number })[]>(
      "SELECT GET_LOCK(?, 10) AS adquirido", [lockName],
    );
    lockAdquirido = Number(lockRows[0]?.adquirido) === 1;
    if (!lockAdquirido) throw new Error("No se pudo reservar un número de expediente; inténtelo de nuevo");

    await connection.beginTransaction();
    const [maxRows] = await connection.execute<(RowDataPacket & { siguiente: number })[]>(
      "SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(num_expediente, '-', -1) AS UNSIGNED)), 0) + 1 AS siguiente FROM EXPEDIENTE WHERE num_expediente LIKE ?",
      [`EXP-${anio}-%`],
    );
    const consecutivo = Number(maxRows[0]?.siguiente ?? 1);
    const numExpediente = `EXP-${anio}-${String(consecutivo).padStart(3, "0")}`;

    await connection.execute(
      `INSERT INTO BENEFICIARIO (cedula, primer_nombre, primer_apellido, tipo_poblacion, correo, direccion, fecha_nac)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [input.cedula, input.primer_nombre, input.primer_apellido, input.tipo_poblacion, input.correo, input.direccion, input.fecha_nac],
    );
    for (const telefono of input.telefonos) {
      await connection.execute("INSERT INTO TELEFONO_BENEFICIARIO (cedula, telefono) VALUES (?, ?)", [input.cedula, telefono]);
    }
    await connection.execute(
      `INSERT INTO EXPEDIENTE (num_expediente, fecha_apertura, estado, motivo_cierre, via_ingreso, cedula)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [numExpediente, input.fecha_apertura, input.estado, input.estado === "cerrado" ? input.motivo_cierre ?? null : null, input.via_ingreso, input.cedula],
    );
    await connection.commit();
    return numExpediente;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    if (lockAdquirido) await connection.execute("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => undefined);
    connection.release();
  }
}

export async function actualizarExpediente(numExpediente: string, input: ExpedienteGestionInput): Promise<boolean> {
  const pool = getPool();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute<(RowDataPacket & { cedula: string })[]>(
      "SELECT cedula FROM EXPEDIENTE WHERE num_expediente = ? FOR UPDATE", [numExpediente],
    );
    if (!existing[0] || existing[0].cedula !== input.cedula) {
      await connection.rollback();
      return false;
    }
    await connection.execute(
      `UPDATE BENEFICIARIO SET primer_nombre = ?, primer_apellido = ?, tipo_poblacion = ?, correo = ?, direccion = ?, fecha_nac = ? WHERE cedula = ?`,
      [input.primer_nombre, input.primer_apellido, input.tipo_poblacion, input.correo, input.direccion, input.fecha_nac, input.cedula],
    );
    await connection.execute("DELETE FROM TELEFONO_BENEFICIARIO WHERE cedula = ?", [input.cedula]);
    for (const telefono of input.telefonos) {
      await connection.execute("INSERT INTO TELEFONO_BENEFICIARIO (cedula, telefono) VALUES (?, ?)", [input.cedula, telefono]);
    }
    await connection.execute(
      `UPDATE EXPEDIENTE SET fecha_apertura = ?, estado = ?, motivo_cierre = ?, via_ingreso = ? WHERE num_expediente = ?`,
      [input.fecha_apertura, input.estado, input.estado === "cerrado" ? input.motivo_cierre ?? null : null, input.via_ingreso, numExpediente],
    );
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}

export async function eliminarExpedienteVacio(numExpediente: string): Promise<boolean> {
  const pool = getPool();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute<(RowDataPacket & { cedula: string; atenciones: number; informes: number; expedientes_beneficiario: number })[]>(
      `SELECT e.cedula,
        (SELECT COUNT(*) FROM ATENCION a WHERE a.num_expediente = e.num_expediente) AS atenciones,
        (SELECT COUNT(*) FROM INFORME_SOCIAL i WHERE i.num_expediente = e.num_expediente) AS informes,
        (SELECT COUNT(*) FROM EXPEDIENTE otro WHERE otro.cedula = e.cedula) AS expedientes_beneficiario
       FROM EXPEDIENTE e WHERE e.num_expediente = ? FOR UPDATE`,
      [numExpediente],
    );
    const row = rows[0];
    if (!row) { await connection.rollback(); return false; }
    if (Number(row.atenciones) > 0 || Number(row.informes) > 0) throw new ExpedienteConHistorialError();
    await connection.execute("DELETE FROM EXPEDIENTE WHERE num_expediente = ?", [numExpediente]);
    if (Number(row.expedientes_beneficiario) === 1) {
      await connection.execute("DELETE FROM TELEFONO_BENEFICIARIO WHERE cedula = ?", [row.cedula]);
      await connection.execute("DELETE FROM BENEFICIARIO WHERE cedula = ?", [row.cedula]);
    }
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}
