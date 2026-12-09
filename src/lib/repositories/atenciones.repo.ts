import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { query, withTransaction } from "@/lib/db";
import type {
  BeneficiarioDetalle,
  ExpedienteDetalle,
} from "@/lib/repositories/expedientes.repo";
import {
  type ArchivoValidadoInput,
  eliminarArchivoSeguro,
  guardarArchivoMedico,
  resolverRutaArchivoPublico,
  validarArchivoMedicoBuffer,
} from "@/lib/storage/documentos";
import {
  type CrearAtencionPayloadInput,
  type DocumentoMedicoMetaInput,
  type EstadoExpediente,
  type EstadoMedida,
  MENSAJES_ERROR,
  type MotivoCierre,
  type TipoAtencion,
  type TipoDocumentoMedico,
  type TipoPoblacion,
  type ViaIngreso,
  crearAtencionPayloadSchema,
  documentoMedicoMetaSchema,
  extraerErroresZod,
} from "@/lib/validation/sgpbii";

export class RecursoNoEncontradoError extends Error {
  readonly status = 404;

  constructor(mensaje: string) {
    super(mensaje);
    this.name = "RecursoNoEncontradoError";
  }
}

export class ReglaNegocioError extends Error {
  readonly status = 400;
  readonly fieldErrors?: Record<string, string>;

  constructor(mensaje: string, fieldErrors?: Record<string, string>) {
    super(mensaje);
    this.name = "ReglaNegocioError";
    this.fieldErrors = fieldErrors;
  }
}

export interface MysqlDriverError {
  errno?: number;
  code?: string;
  sqlState?: string;
  message?: string;
}

export function obtenerInfoErrorMysql(error: unknown): MysqlDriverError {
  if (!error || typeof error !== "object") {
    return {};
  }
  const e = error as Record<string, unknown>;
  return {
    errno: typeof e.errno === "number" ? e.errno : undefined,
    code: typeof e.code === "string" ? e.code : undefined,
    sqlState: typeof e.sqlState === "string" ? e.sqlState : undefined,
    message: typeof e.message === "string" ? e.message : undefined,
  };
}

function esErrorConcurrenciaReintentable(error: unknown): boolean {
  const { errno } = obtenerInfoErrorMysql(error);
  return errno === 1213 || errno === 1062;
}

async function conReintentoConcurrencia<T>(
  operacion: () => Promise<T>,
  maxIntentos: number = 3,
): Promise<T> {
  let ultimoError: unknown;
  for (let intento = 1; intento <= maxIntentos; intento += 1) {
    try {
      return await operacion();
    } catch (error) {
      ultimoError = error;
      if (intento < maxIntentos && esErrorConcurrenciaReintentable(error)) {
        continue;
      }
      throw error;
    }
  }
  throw ultimoError;
}

export interface MedidaCatalogoItem {
  cod_medida: string;
  nombre_medida: string;
  descripcion: string;
  duracion_dias_estandar: number;
}

export interface MedidaDetalleCompleto {
  cod_medida: string;
  nombre_medida: string;
  descripcion: string;
  duracion_dias_estandar: number;
  fecha_inicio: string;
  fecha_vencimiento: string;
  horas_otorgadas: number;
  estado_medida: EstadoMedida;
  dias_vigencia: number;
}

export interface DocumentoMedicoRecord {
  num_documento: string;
  institucion_emisora: string;
  tipo_documento: TipoDocumentoMedico;
  fecha_emision: string;
  archivo_adjunto: string;
  diagnostico_certificado: string;
  num_atencion: string;
}

export interface AtencionDetalleCompleto {
  atencion: {
    num_atencion: string;
    fecha_atencion: string;
    tipo_atencion: TipoAtencion;
    observaciones: string;
    requiere_certificacion: number;
    num_expediente: string;
  };
  expediente: Omit<ExpedienteDetalle, "cedula">;
  beneficiario: BeneficiarioDetalle;
  medidas: MedidaDetalleCompleto[];
  documentos: DocumentoMedicoRecord[];
}

export interface RegistrarAtencionInput {
  payload: CrearAtencionPayloadInput;
  archivo?: ArchivoValidadoInput;
}

export interface RegistrarAtencionOpciones {
  omitirValidacionFechaFutura?: boolean;
}

export interface RegistrarAtencionResult {
  num_atencion: string;
  num_documento?: string;
  message: string;
}

export interface DocumentoConRutaResult {
  documento: DocumentoMedicoRecord;
  rutaAbsoluta: string;
}

type MedidaCatalogoRow = RowDataPacket & {
  cod_medida: string;
  nombre_medida: string;
  descripcion: string;
  duracion_dias_estandar: number;
};

type ExpedienteEstadoRow = RowDataPacket & {
  num_expediente: string;
  estado: EstadoExpediente;
};

type MedidaCodigoRow = RowDataPacket & {
  cod_medida: string;
};

type MaxSecuenciaRow = RowDataPacket & {
  max_num: number;
};

type AtencionHeaderRow = RowDataPacket & {
  num_atencion: string;
  fecha_atencion: string;
  tipo_atencion: TipoAtencion;
  observaciones: string;
  requiere_certificacion: number;
  exp_num_expediente: string;
  exp_fecha_apertura: string;
  exp_estado: EstadoExpediente;
  exp_motivo_cierre: MotivoCierre | null;
  exp_via_ingreso: ViaIngreso;
  dias_activo: number;
  ben_cedula: string;
  ben_primer_nombre: string;
  ben_primer_apellido: string;
  ben_tipo_poblacion: TipoPoblacion;
  ben_correo: string;
  ben_direccion: string;
  ben_fecha_nac: string;
  edad: number;
};

type TelefonoRow = RowDataPacket & {
  telefono: string;
};

type MedidaDetalleRow = RowDataPacket & {
  cod_medida: string;
  nombre_medida: string;
  descripcion: string;
  duracion_dias_estandar: number;
  fecha_inicio: string;
  fecha_vencimiento: string;
  horas_otorgadas: number;
  estado_medida: EstadoMedida;
  dias_vigencia: number;
};

type DocumentoRow = RowDataPacket & {
  num_documento: string;
  institucion_emisora: string;
  tipo_documento: TipoDocumentoMedico;
  fecha_emision: string;
  archivo_adjunto: string;
  diagnostico_certificado: string;
  num_atencion: string;
};

type AtencionExisteRow = RowDataPacket & {
  num_atencion: string;
};

async function generarSiguienteNumAtencion(conn: PoolConnection): Promise<string> {
  const [rows] = await conn.execute<MaxSecuenciaRow[]>(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(num_atencion, 4) AS UNSIGNED)), 100) AS max_num
     FROM ATENCION
     WHERE num_atencion REGEXP '^AT-[0-9]+$'
     FOR UPDATE`,
  );
  const maxActual = Number(rows[0]?.max_num ?? 100);
  const siguiente = Math.max(101, maxActual + 1);
  return `AT-${siguiente}`;
}

async function generarSiguienteNumDocumento(conn: PoolConnection): Promise<string> {
  const [rows] = await conn.execute<MaxSecuenciaRow[]>(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(num_documento, 5) AS UNSIGNED)), 0) AS max_num
     FROM DOCUMENTO_MEDICO
     WHERE num_documento REGEXP '^DOC-[0-9]+$'
     FOR UPDATE`,
  );
  const maxActual = Number(rows[0]?.max_num ?? 0);
  const siguiente = Math.max(1, maxActual + 1);
  return `DOC-${String(siguiente).padStart(3, "0")}`;
}

function validarReglasEstructuralesAtencion(
  payload: CrearAtencionPayloadInput,
): CrearAtencionPayloadInput {
  if (!payload.num_expediente || payload.num_expediente.trim().length === 0) {
    throw new ReglaNegocioError("El número de expediente es obligatorio", {
      num_expediente: "El número de expediente es obligatorio",
    });
  }
  if (!Array.isArray(payload.medidas) || payload.medidas.length === 0) {
    throw new ReglaNegocioError("Debe asignar al menos una medida de bienestar", {
      medidas: "Debe asignar al menos una medida de bienestar",
    });
  }

  const vistos = new Set<string>();
  payload.medidas.forEach((medida, indice) => {
    const cod = medida.cod_medida.trim().toUpperCase();
    if (!cod) {
      throw new ReglaNegocioError("Seleccione una medida de bienestar", {
        [`medidas.${indice}.cod_medida`]: "Seleccione una medida de bienestar",
      });
    }
    if (vistos.has(cod)) {
      throw new ReglaNegocioError(
        "No se puede repetir la misma medida de bienestar en la misma atención",
        {
          [`medidas.${indice}.cod_medida`]:
            "No se puede repetir la misma medida de bienestar en la misma atención",
        },
      );
    }
    vistos.add(cod);

    if (!(medida.fecha_vencimiento > medida.fecha_inicio)) {
      throw new ReglaNegocioError(MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA, {
        [`medidas.${indice}.fecha_vencimiento`]:
          MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA,
      });
    }

    if (
      !Number.isInteger(medida.horas_otorgadas) ||
      medida.horas_otorgadas < 0 ||
      medida.horas_otorgadas > 2147483647
    ) {
      throw new ReglaNegocioError(
        "Las horas otorgadas deben ser un entero entre 0 y 2147483647",
        {
          [`medidas.${indice}.horas_otorgadas`]:
            "Las horas otorgadas deben ser un entero entre 0 y 2147483647",
        },
      );
    }
  });

  if (payload.adjuntar_documento && !payload.documento) {
    throw new ReglaNegocioError(
      "Debe completar los datos del documento médico de respaldo",
      { documento: "Debe completar los datos del documento médico de respaldo" },
    );
  }

  return payload;
}

export async function listarMedidasBienestar(): Promise<MedidaCatalogoItem[]> {
  const rows = await query<MedidaCatalogoRow[]>(
    `SELECT cod_medida, nombre_medida, descripcion, duracion_dias_estandar
     FROM MEDIDA_BIENESTAR
     ORDER BY cod_medida ASC`,
  );

  return rows.map((row) => ({
    cod_medida: row.cod_medida,
    nombre_medida: row.nombre_medida,
    descripcion: row.descripcion,
    duracion_dias_estandar: Number(row.duracion_dias_estandar),
  }));
}

export async function registrarAtencionConTransaccion(
  input: RegistrarAtencionInput,
  opciones?: RegistrarAtencionOpciones,
): Promise<RegistrarAtencionResult> {
  let payloadValidado: CrearAtencionPayloadInput;

  if (opciones?.omitirValidacionFechaFutura) {
    payloadValidado = validarReglasEstructuralesAtencion(input.payload);
  } else {
    const parsed = crearAtencionPayloadSchema.safeParse(input.payload);
    if (!parsed.success) {
      const { error, fieldErrors } = extraerErroresZod(parsed.error);
      throw new ReglaNegocioError(error, fieldErrors);
    }
    payloadValidado = parsed.data;
  }

  if (payloadValidado.adjuntar_documento) {
    if (!input.archivo) {
      throw new ReglaNegocioError(MENSAJES_ERROR.ARCHIVO_INVALIDO, {
        archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO,
      });
    }
    const validacionArchivo = validarArchivoMedicoBuffer(input.archivo);
    if (!validacionArchivo.ok) {
      throw new ReglaNegocioError(MENSAJES_ERROR.ARCHIVO_INVALIDO, {
        archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO,
      });
    }
  }

  return conReintentoConcurrencia(async () => {
    let rutaPublicaGuardada: string | null = null;

    try {
      return await withTransaction(async (conn) => {
        // 1. Orden canonico FOR UPDATE: EXPEDIENTE
        const [expRows] = await conn.execute<ExpedienteEstadoRow[]>(
          `SELECT num_expediente, estado
           FROM EXPEDIENTE
           WHERE num_expediente = ?
           FOR UPDATE`,
          [payloadValidado.num_expediente],
        );

        const expediente = expRows[0];
        if (!expediente) {
          throw new RecursoNoEncontradoError("Expediente no encontrado");
        }
        if (expediente.estado === "cerrado") {
          throw new ReglaNegocioError(MENSAJES_ERROR.EXPEDIENTE_CERRADO, {
            num_expediente: MENSAJES_ERROR.EXPEDIENTE_CERRADO,
          });
        }

        // 2. Orden canonico FOR UPDATE: MEDIDA_BIENESTAR
        const codigosSolicitados = Array.from(
          new Set(payloadValidado.medidas.map((m) => m.cod_medida.trim())),
        );
        const placeholders = codigosSolicitados.map(() => "?").join(", ");
        const [medidasCatalogo] = await conn.execute<MedidaCodigoRow[]>(
          `SELECT cod_medida
           FROM MEDIDA_BIENESTAR
           WHERE cod_medida IN (${placeholders})
           ORDER BY cod_medida ASC
           FOR UPDATE`,
          codigosSolicitados,
        );

        const mapaCatalogo = new Map<string, string>();
        for (const fila of medidasCatalogo) {
          mapaCatalogo.set(fila.cod_medida.toUpperCase(), fila.cod_medida);
        }

        for (let i = 0; i < payloadValidado.medidas.length; i += 1) {
          const codigo = payloadValidado.medidas[i].cod_medida.trim();
          if (!mapaCatalogo.has(codigo.toUpperCase())) {
            throw new ReglaNegocioError(
              `La medida de bienestar ${codigo} no existe en el catálogo`,
              {
                [`medidas.${i}.cod_medida`]: `La medida de bienestar ${codigo} no existe en el catálogo`,
              },
            );
          }
        }

        // 3. Orden canonico FOR UPDATE: ATENCION
        const numAtencion = await generarSiguienteNumAtencion(conn);

        await conn.execute(
          `INSERT INTO ATENCION
             (num_atencion, fecha_atencion, tipo_atencion, observaciones, requiere_certificacion, num_expediente)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            numAtencion,
            payloadValidado.fecha_atencion,
            payloadValidado.tipo_atencion,
            payloadValidado.observaciones,
            payloadValidado.requiere_certificacion,
            expediente.num_expediente,
          ],
        );

        for (const medida of payloadValidado.medidas) {
          const codReal =
            mapaCatalogo.get(medida.cod_medida.trim().toUpperCase()) ??
            medida.cod_medida.trim();

          await conn.execute(
            `INSERT INTO DETALLE_ATENCION_MEDIDA
               (num_atencion, cod_medida, fecha_inicio, fecha_vencimiento, horas_otorgadas, estado_medida)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              numAtencion,
              codReal,
              medida.fecha_inicio,
              medida.fecha_vencimiento,
              medida.horas_otorgadas,
              medida.estado_medida,
            ],
          );
        }

        // 4. Orden canonico FOR UPDATE: DOCUMENTO_MEDICO (opcional)
        let numDocumento: string | undefined;

        if (
          payloadValidado.adjuntar_documento &&
          payloadValidado.documento &&
          input.archivo
        ) {
          numDocumento = await generarSiguienteNumDocumento(conn);
          const archivoGuardado = await guardarArchivoMedico(input.archivo);
          rutaPublicaGuardada = archivoGuardado.rutaPublica;

          await conn.execute(
            `INSERT INTO DOCUMENTO_MEDICO
               (num_documento, institucion_emisora, tipo_documento, fecha_emision, archivo_adjunto, diagnostico_certificado, num_atencion)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              numDocumento,
              payloadValidado.documento.institucion_emisora,
              payloadValidado.documento.tipo_documento,
              payloadValidado.documento.fecha_emision,
              archivoGuardado.rutaPublica,
              payloadValidado.documento.diagnostico_certificado,
              numAtencion,
            ],
          );
        }

        return {
          num_atencion: numAtencion,
          ...(numDocumento ? { num_documento: numDocumento } : {}),
          message: "Atención registrada correctamente",
        };
      });
    } catch (error) {
      if (rutaPublicaGuardada) {
        await eliminarArchivoSeguro(rutaPublicaGuardada).catch(() => undefined);
        rutaPublicaGuardada = null;
      }
      throw error;
    }
  });
}

export async function obtenerDetalleAtencion(
  numAtencion: string,
): Promise<AtencionDetalleCompleto | null> {
  const headers = await query<AtencionHeaderRow[]>(
    `SELECT
       a.num_atencion,
       a.fecha_atencion,
       a.tipo_atencion,
       a.observaciones,
       a.requiere_certificacion,
       e.num_expediente AS exp_num_expediente,
       e.fecha_apertura AS exp_fecha_apertura,
       e.estado AS exp_estado,
       e.motivo_cierre AS exp_motivo_cierre,
       e.via_ingreso AS exp_via_ingreso,
       DATEDIFF(CURDATE(), e.fecha_apertura) AS dias_activo,
       b.cedula AS ben_cedula,
       b.primer_nombre AS ben_primer_nombre,
       b.primer_apellido AS ben_primer_apellido,
       b.tipo_poblacion AS ben_tipo_poblacion,
       b.correo AS ben_correo,
       b.direccion AS ben_direccion,
       b.fecha_nac AS ben_fecha_nac,
       TIMESTAMPDIFF(YEAR, b.fecha_nac, CURDATE()) AS edad
     FROM ATENCION a
     INNER JOIN EXPEDIENTE e ON e.num_expediente = a.num_expediente
     INNER JOIN BENEFICIARIO b ON b.cedula = e.cedula
     WHERE a.num_atencion = ?
     LIMIT 1`,
    [numAtencion],
  );

  const cabecera = headers[0];
  if (!cabecera) {
    return null;
  }

  const telefonosRows = await query<TelefonoRow[]>(
    `SELECT telefono
     FROM TELEFONO_BENEFICIARIO
     WHERE cedula = ?
     ORDER BY telefono ASC`,
    [cabecera.ben_cedula],
  );

  const medidasRows = await query<MedidaDetalleRow[]>(
    `SELECT
       dam.cod_medida,
       mb.nombre_medida,
       mb.descripcion,
       mb.duracion_dias_estandar,
       dam.fecha_inicio,
       dam.fecha_vencimiento,
       dam.horas_otorgadas,
       dam.estado_medida,
       DATEDIFF(dam.fecha_vencimiento, dam.fecha_inicio) AS dias_vigencia
     FROM DETALLE_ATENCION_MEDIDA dam
     INNER JOIN MEDIDA_BIENESTAR mb ON mb.cod_medida = dam.cod_medida
     WHERE dam.num_atencion = ?
     ORDER BY dam.cod_medida ASC`,
    [cabecera.num_atencion],
  );

  const documentosRows = await query<DocumentoRow[]>(
    `SELECT
       num_documento,
       institucion_emisora,
       tipo_documento,
       fecha_emision,
       archivo_adjunto,
       diagnostico_certificado,
       num_atencion
     FROM DOCUMENTO_MEDICO
     WHERE num_atencion = ?
     ORDER BY fecha_emision DESC, num_documento DESC`,
    [cabecera.num_atencion],
  );

  return {
    atencion: {
      num_atencion: cabecera.num_atencion,
      fecha_atencion: cabecera.fecha_atencion,
      tipo_atencion: cabecera.tipo_atencion,
      observaciones: cabecera.observaciones,
      requiere_certificacion:
        Number(cabecera.requiere_certificacion) === 1 ? 1 : 0,
      num_expediente: cabecera.exp_num_expediente,
    },
    expediente: {
      num_expediente: cabecera.exp_num_expediente,
      fecha_apertura: cabecera.exp_fecha_apertura,
      estado: cabecera.exp_estado,
      motivo_cierre: cabecera.exp_motivo_cierre,
      via_ingreso: cabecera.exp_via_ingreso,
      dias_activo: Number(cabecera.dias_activo),
    },
    beneficiario: {
      cedula: cabecera.ben_cedula,
      primer_nombre: cabecera.ben_primer_nombre,
      primer_apellido: cabecera.ben_primer_apellido,
      tipo_poblacion: cabecera.ben_tipo_poblacion,
      correo: cabecera.ben_correo,
      direccion: cabecera.ben_direccion,
      fecha_nac: cabecera.ben_fecha_nac,
      edad: Number(cabecera.edad),
      telefonos: telefonosRows.map((t) => t.telefono),
    },
    medidas: medidasRows.map((m) => ({
      cod_medida: m.cod_medida,
      nombre_medida: m.nombre_medida,
      descripcion: m.descripcion,
      duracion_dias_estandar: Number(m.duracion_dias_estandar),
      fecha_inicio: m.fecha_inicio,
      fecha_vencimiento: m.fecha_vencimiento,
      horas_otorgadas: Number(m.horas_otorgadas),
      estado_medida: m.estado_medida,
      dias_vigencia: Number(m.dias_vigencia),
    })),
    documentos: documentosRows.map((d) => ({
      num_documento: d.num_documento,
      institucion_emisora: d.institucion_emisora,
      tipo_documento: d.tipo_documento,
      fecha_emision: d.fecha_emision,
      archivo_adjunto: d.archivo_adjunto,
      diagnostico_certificado: d.diagnostico_certificado,
      num_atencion: d.num_atencion,
    })),
  };
}

export async function adjuntarDocumentoAtencion(
  numAtencion: string,
  metaInput: DocumentoMedicoMetaInput,
  archivoInput: ArchivoValidadoInput,
): Promise<DocumentoMedicoRecord> {
  const parsed = documentoMedicoMetaSchema.safeParse(metaInput);
  if (!parsed.success) {
    const { error, fieldErrors } = extraerErroresZod(parsed.error);
    throw new ReglaNegocioError(error, fieldErrors);
  }

  const validacionArchivo = validarArchivoMedicoBuffer(archivoInput);
  if (!validacionArchivo.ok) {
    throw new ReglaNegocioError(MENSAJES_ERROR.ARCHIVO_INVALIDO, {
      archivo: MENSAJES_ERROR.ARCHIVO_INVALIDO,
    });
  }

  const meta = parsed.data;

  return conReintentoConcurrencia(async () => {
    let rutaPublicaGuardada: string | null = null;

    try {
      return await withTransaction(async (conn) => {
        const [atencionRows] = await conn.execute<AtencionExisteRow[]>(
          `SELECT num_atencion
           FROM ATENCION
           WHERE num_atencion = ?
           FOR UPDATE`,
          [numAtencion],
        );

        if (atencionRows.length === 0) {
          throw new RecursoNoEncontradoError("Atención no encontrada");
        }

        const numDocumento = await generarSiguienteNumDocumento(conn);
        const archivoGuardado = await guardarArchivoMedico(archivoInput);
        rutaPublicaGuardada = archivoGuardado.rutaPublica;

        await conn.execute(
          `INSERT INTO DOCUMENTO_MEDICO
             (num_documento, institucion_emisora, tipo_documento, fecha_emision, archivo_adjunto, diagnostico_certificado, num_atencion)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            numDocumento,
            meta.institucion_emisora,
            meta.tipo_documento,
            meta.fecha_emision,
            archivoGuardado.rutaPublica,
            meta.diagnostico_certificado,
            numAtencion,
          ],
        );

        return {
          num_documento: numDocumento,
          institucion_emisora: meta.institucion_emisora,
          tipo_documento: meta.tipo_documento,
          fecha_emision: meta.fecha_emision,
          archivo_adjunto: archivoGuardado.rutaPublica,
          diagnostico_certificado: meta.diagnostico_certificado,
          num_atencion: numAtencion,
        };
      });
    } catch (error) {
      if (rutaPublicaGuardada) {
        await eliminarArchivoSeguro(rutaPublicaGuardada).catch(() => undefined);
        rutaPublicaGuardada = null;
      }
      throw error;
    }
  });
}

export async function obtenerDocumentoPorNumero(
  numDocumento: string,
): Promise<DocumentoConRutaResult | null> {
  const rows = await query<DocumentoRow[]>(
    `SELECT
       num_documento,
       institucion_emisora,
       tipo_documento,
       fecha_emision,
       archivo_adjunto,
       diagnostico_certificado,
       num_atencion
     FROM DOCUMENTO_MEDICO
     WHERE num_documento = ?
     LIMIT 1`,
    [numDocumento],
  );

  const fila = rows[0];
  if (!fila) {
    return null;
  }

  const rutaAbsoluta = resolverRutaArchivoPublico(fila.archivo_adjunto);
  if (!rutaAbsoluta) {
    return null;
  }

  return {
    documento: {
      num_documento: fila.num_documento,
      institucion_emisora: fila.institucion_emisora,
      tipo_documento: fila.tipo_documento,
      fecha_emision: fila.fecha_emision,
      archivo_adjunto: fila.archivo_adjunto,
      diagnostico_certificado: fila.diagnostico_certificado,
      num_atencion: fila.num_atencion,
    },
    rutaAbsoluta,
  };
}
