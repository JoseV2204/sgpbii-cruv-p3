import { z } from "zod";

export const MENSAJES_ERROR = {
  SIN_RESULTADOS_BUSQUEDA:
    "No se encontraron beneficiarios o expedientes que coincidan con la búsqueda",
  EXPEDIENTE_SIN_ATENCIONES: "Este expediente aún no registra atenciones",
  EXPEDIENTE_CERRADO: "No se pueden registrar atenciones en un expediente cerrado",
  FECHA_VENCIMIENTO_INVALIDA:
    "La fecha de vencimiento debe ser posterior a la fecha de inicio",
  ARCHIVO_INVALIDO:
    "Solo se permiten archivos PDF, JPG o PNG con un tamaño máximo de 5 MB",
} as const;

export const TIPOS_POBLACION = ["Estudiante", "Administrativo", "Docente"] as const;
export const ESTADOS_EXPEDIENTE = ["activo", "en seguimiento", "cerrado"] as const;
export const MOTIVOS_CIERRE = [
  "desistimiento",
  "cese de labores",
  "fallecimiento",
] as const;
export const VIAS_INGRESO = [
  "admision",
  "demanda espontanea",
  "docente",
  "administrativo",
] as const;
export const TIPOS_ATENCION = ["primera vez", "seguimiento", "crisis"] as const;
export const ESTADOS_MEDIDA = [
  "vigente",
  "prorrogada",
  "vencida",
  "finalizada",
] as const;
export const TIPOS_DOCUMENTO = [
  "certificado médico",
  "epicrisis",
  "carné SENADIS",
] as const;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const EXTENSIONES_PERMITIDAS = [".pdf", ".jpg", ".jpeg", ".png"] as const;
export const MIME_PERMITIDOS = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

export function obtenerFechaHoyPanama(): string {
  const zona =
    (typeof process !== "undefined" && process.env?.APP_TIMEZONE) ||
    "America/Panama";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function esFechaValidaYYYYMMDD(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return false;
  }
  const [anio, mes, dia] = valor.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

export function esFechaNoFutura(valor: string): boolean {
  return esFechaValidaYYYYMMDD(valor) && valor <= obtenerFechaHoyPanama();
}

export const fechaIsoSchema = z
  .string({ required_error: "La fecha es obligatoria" })
  .trim()
  .refine(
    esFechaValidaYYYYMMDD,
    "Ingrese una fecha válida en formato AAAA-MM-DD",
  );

export const busquedaExpedienteSchema = z.object({
  q: z
    .string()
    .trim()
    .max(100, "El criterio de búsqueda no debe exceder 100 caracteres")
    .default(""),
});

export const filtroHistorialSchema = z
  .object({
    tipo_atencion: z
      .enum(TIPOS_ATENCION, {
        errorMap: () => ({
          message:
            "El tipo de atención debe ser primera vez, seguimiento o crisis",
        }),
      })
      .optional(),
    fecha: fechaIsoSchema.optional(),
    fecha_desde: fechaIsoSchema.optional(),
    fecha_hasta: fechaIsoSchema.optional(),
  })
  .refine(
    (datos) =>
      !datos.fecha_desde ||
      !datos.fecha_hasta ||
      datos.fecha_hasta >= datos.fecha_desde,
    {
      message: "La fecha final debe ser igual o posterior a la fecha inicial",
      path: ["fecha_hasta"],
    },
  );

export const expedienteGestionSchema = z
  .object({
    cedula: z
      .string()
      .trim()
      .min(5, "La cédula es obligatoria")
      .max(20, "La cédula no debe exceder 20 caracteres")
      .regex(/^\d{1,2}-\d{3,4}-\d{3,4}$/, "Use el formato de cédula 9-745-1120"),
    primer_nombre: z.string().trim().min(1, "El nombre es obligatorio").max(50),
    primer_apellido: z.string().trim().min(1, "El apellido es obligatorio").max(50),
    tipo_poblacion: z.enum(TIPOS_POBLACION),
    correo: z.string().trim().email("Ingrese un correo válido").max(100),
    direccion: z.string().trim().min(1, "La dirección es obligatoria").max(150),
    fecha_nac: fechaIsoSchema.refine((fecha) => fecha < obtenerFechaHoyPanama(), "La fecha de nacimiento debe ser anterior a hoy"),
    telefonos: z.array(z.string().trim().min(7, "Cada teléfono debe tener al menos 7 caracteres").max(20)).min(1, "Ingrese al menos un teléfono").max(5).superRefine((telefonos, ctx) => {
      const unicos = new Set(telefonos.map((telefono) => telefono.replace(/\D/g, "")));
      if (unicos.size !== telefonos.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "No repita el mismo teléfono" });
    }),
    fecha_apertura: fechaIsoSchema.refine((fecha) => fecha <= obtenerFechaHoyPanama(), "La fecha de apertura no puede ser futura"),
    estado: z.enum(ESTADOS_EXPEDIENTE),
    motivo_cierre: z.enum(MOTIVOS_CIERRE).nullable().optional(),
    via_ingreso: z.enum(VIAS_INGRESO),
  })
  .superRefine((datos, ctx) => {
    if (datos.estado === "cerrado" && !datos.motivo_cierre) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Seleccione el motivo de cierre", path: ["motivo_cierre"] });
    }
    if (datos.estado !== "cerrado" && datos.motivo_cierre) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Quite el motivo de cierre mientras el expediente no esté cerrado", path: ["motivo_cierre"] });
    }
  });

export const paso1AtencionSchema = z.object({
  fecha_atencion: fechaIsoSchema.refine(
    esFechaNoFutura,
    "La fecha de atención no puede ser futura",
  ),
  tipo_atencion: z.enum(TIPOS_ATENCION, {
    errorMap: () => ({ message: "Seleccione un tipo de atención válido" }),
  }),
  observaciones: z
    .string({ required_error: "Las observaciones son obligatorias" })
    .trim()
    .min(1, "Las observaciones son obligatorias")
    .max(5000, "Las observaciones no deben exceder 5000 caracteres"),
  requiere_certificacion: z
    .union([
      z.literal(0),
      z.literal(1),
      z.literal("0"),
      z.literal("1"),
      z.boolean(),
    ])
    .transform((valor) =>
      valor === true || valor === 1 || valor === "1" ? 1 : 0,
    ),
});

export const detalleMedidaSchema = z
  .object({
    cod_medida: z
      .string({ required_error: "Seleccione una medida de bienestar" })
      .trim()
      .min(1, "Seleccione una medida de bienestar")
      .max(20, "El código de medida no debe exceder 20 caracteres"),
    fecha_inicio: fechaIsoSchema,
    fecha_vencimiento: fechaIsoSchema,
    horas_otorgadas: z.preprocess(
      (valor) => {
        if (typeof valor === "number") {
          return Number.isFinite(valor) ? valor : NaN;
        }
        if (typeof valor === "string") {
          const limpio = valor.trim();
          if (limpio.length === 0) {
            return undefined;
          }
          if (!/^-?\d+(\.\d+)?$/.test(limpio)) {
            return NaN;
          }
          return Number(limpio);
        }
        return undefined;
      },
      z
        .number({
          required_error: "Las horas otorgadas son obligatorias",
          invalid_type_error: "Las horas otorgadas deben ser numéricas",
        })
        .int("Las horas otorgadas deben ser un número entero")
        .min(0, "Las horas otorgadas no pueden ser negativas")
        .max(2147483647, "Las horas otorgadas exceden el límite máximo permitido"),
    ),
    estado_medida: z.enum(ESTADOS_MEDIDA).default("vigente"),
  })
  .refine((datos) => datos.fecha_vencimiento > datos.fecha_inicio, {
    message: MENSAJES_ERROR.FECHA_VENCIMIENTO_INVALIDA,
    path: ["fecha_vencimiento"],
  });

export const paso2MedidasSchema = z.object({
  medidas: z
    .array(detalleMedidaSchema)
    .min(1, "Debe asignar al menos una medida de bienestar")
    .superRefine((medidas, ctx) => {
      const vistos = new Set<string>();
      medidas.forEach((medida, indice) => {
        const codigo = medida.cod_medida.trim().toUpperCase();
        if (vistos.has(codigo)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "No se puede repetir la misma medida de bienestar en la misma atención",
            path: [indice, "cod_medida"],
          });
        } else if (codigo.length > 0) {
          vistos.add(codigo);
        }
      });
    }),
});

export const documentoMedicoMetaSchema = z.object({
  institucion_emisora: z
    .string({ required_error: "La institución emisora es obligatoria" })
    .trim()
    .min(1, "La institución emisora es obligatoria")
    .max(100, "La institución emisora no debe exceder 100 caracteres"),
  tipo_documento: z.enum(TIPOS_DOCUMENTO, {
    errorMap: () => ({ message: "Seleccione un tipo de documento válido" }),
  }),
  fecha_emision: fechaIsoSchema.refine(
    esFechaNoFutura,
    "La fecha de emisión no puede ser futura",
  ),
  diagnostico_certificado: z
    .string({ required_error: "El diagnóstico certificado es obligatorio" })
    .trim()
    .min(1, "El diagnóstico certificado es obligatorio")
    .max(200, "El diagnóstico certificado no debe exceder 200 caracteres"),
});

export const crearAtencionPayloadSchema = z
  .object({
    num_expediente: z
      .string({ required_error: "El número de expediente es obligatorio" })
      .trim()
      .min(1, "El número de expediente es obligatorio")
      .max(20),
    fecha_atencion: paso1AtencionSchema.shape.fecha_atencion,
    tipo_atencion: paso1AtencionSchema.shape.tipo_atencion,
    observaciones: paso1AtencionSchema.shape.observaciones,
    requiere_certificacion: paso1AtencionSchema.shape.requiere_certificacion,
    medidas: paso2MedidasSchema.shape.medidas,
    adjuntar_documento: z.boolean().default(false),
    documento: documentoMedicoMetaSchema.optional(),
  })
  .superRefine((datos, ctx) => {
    if (datos.adjuntar_documento && !datos.documento) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Debe completar los datos del documento médico de respaldo",
        path: ["documento"],
      });
    }
  });

export interface ArchivoMetadataInput {
  name: string;
  type?: string;
  size: number;
}

export type ResultadoValidacionArchivo =
  | { ok: true; extension: string; mimeEsperado: string }
  | { ok: false; error: string };

export function validarArchivoMetadata(
  archivo: ArchivoMetadataInput,
): ResultadoValidacionArchivo {
  const nombreRaw = archivo.name || "";
  if (nombreRaw.includes("\0")) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }
  const nombreLimpio = nombreRaw.trim();
  const ultimoPunto = nombreLimpio.lastIndexOf(".");
  if (ultimoPunto <= 0) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }
  const nombreBase = nombreLimpio.slice(0, ultimoPunto);
  const baseSegmento = nombreBase.split(/[\\/]/).pop()?.trim() || "";
  if (baseSegmento.length === 0) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }
  const extension = nombreLimpio.slice(ultimoPunto).toLowerCase();

  if (
    !EXTENSIONES_PERMITIDAS.includes(
      extension as (typeof EXTENSIONES_PERMITIDAS)[number],
    )
  ) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }

  if (
    typeof archivo.size !== "number" ||
    !Number.isFinite(archivo.size) ||
    archivo.size <= 0 ||
    archivo.size > MAX_UPLOAD_BYTES
  ) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }

  const mimeEsperado =
    extension === ".pdf"
      ? "application/pdf"
      : extension === ".png"
        ? "image/png"
        : "image/jpeg";

  const mimeRecibido = (archivo.type || "").trim().toLowerCase();
  if (
    mimeRecibido.length > 0 &&
    (!MIME_PERMITIDOS.includes(mimeRecibido as (typeof MIME_PERMITIDOS)[number]) ||
      mimeRecibido !== mimeEsperado)
  ) {
    return { ok: false, error: MENSAJES_ERROR.ARCHIVO_INVALIDO };
  }

  return { ok: true, extension, mimeEsperado };
}

export function normalizarQueryOpcional(
  valor: string | null | undefined,
): string | undefined {
  if (typeof valor !== "string") {
    return undefined;
  }
  const limpio = valor.trim();
  return limpio.length > 0 ? limpio : undefined;
}

export function extraerErroresZod(error: z.ZodError): {
  error: string;
  fieldErrors: Record<string, string>;
} {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const campo = issue.path.length > 0 ? issue.path.join(".") : "_root";
    if (!fieldErrors[campo]) {
      fieldErrors[campo] = issue.message;
    }
  }
  return {
    error: error.issues[0]?.message || "Datos de entrada inválidos",
    fieldErrors,
  };
}

export type TipoPoblacion = (typeof TIPOS_POBLACION)[number];
export type EstadoExpediente = (typeof ESTADOS_EXPEDIENTE)[number];
export type MotivoCierre = (typeof MOTIVOS_CIERRE)[number];
export type ViaIngreso = (typeof VIAS_INGRESO)[number];
export type TipoAtencion = (typeof TIPOS_ATENCION)[number];
export type EstadoMedida = (typeof ESTADOS_MEDIDA)[number];
export type TipoDocumentoMedico = (typeof TIPOS_DOCUMENTO)[number];
export type DetalleMedidaInput = z.infer<typeof detalleMedidaSchema>;
export type DocumentoMedicoMetaInput = z.infer<typeof documentoMedicoMetaSchema>;
export type CrearAtencionPayloadInput = z.infer<typeof crearAtencionPayloadSchema>;
export type ExpedienteGestionInput = z.infer<typeof expedienteGestionSchema>;
