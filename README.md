# Bienestar Integral Institucional (SGPBII)

Prototipo web full-stack del **Sistema de Gestión y Seguimiento de las Políticas de Bienestar Integral Institucional (SGPBII) — Módulo P3.0 (Gestión de Atenciones, Medidas de Bienestar y Documentos Médicos)** para el Departamento de Trabajo Social de la **Universidad de Panamá — Centro Regional Universitario de Veraguas (CRUV)**, desarrollado para la asignatura **INF223 (Análisis y Diseño de Sistemas)**.

---

## Alcance del Módulo P3.0

El prototipo implementa exclusivamente el flujo operativo del actor primario **Trabajadora Social**:

- **Pantallas (`P-01` a `P-05`):**
  1. **`P-01` (`/`):** Buscador de expedientes por cédula o nombre del beneficiario (`< 2 s`).
  2. **`P-02` (`/expedientes/[num_expediente]`):** Ficha del beneficiario (`edad` calculada en SQL), datos del expediente (`dias_activo` en SQL), filtros dinámicos por `tipo_atencion` y fecha, e historial cronológico de atenciones.
  3. **`P-03` (`/expedientes/[num_expediente]/atenciones/nueva`):** Formulario guiado de 3 pasos para registrar atención, asignar medidas de bienestar (relación M:N) y adjuntar respaldo médico opcional (`PDF`, `JPG`, `PNG <= 5 MB`) con vista previa inmediata.
  4. **`P-04` (`/atenciones/[num_atencion]/certificacion`):** Confirmación post-registro y formato oficial imprimible/exportable a PDF (`@media print`) de **Certificación de Atención / Constancia de Asistencia** UP-CRUV.
  5. **`P-05` (`/atenciones/[num_atencion]`):** Detalle completo de la atención, tabla de medidas aplicadas con `dias_vigencia` SQL, visor y descarga de documentos médicos y formulario para adjuntar respaldos médicos adicionales.
- **Acceso a datos sin ORM:** Consultas parametrizadas (`?`) y transacciones reales (`BEGIN / COMMIT / ROLLBACK`) mediante `mysql2/promise` sobre esquema 3FN de 8 tablas.
- **Validación dual:** Esquemas **Zod** compartidos entre cliente y servidor (`src/lib/validation/sgpbii.ts`) y verificación binaria de archivos (`PDF`, `JPG`, `PNG <= 5 MB`) en `src/lib/storage/documentos.ts`.

---

## Requisitos Previos

- **Node.js:** `20.x` o superior (con `npm.cmd`).
- **MySQL Community Server:** `8.4.x` o superior en ejecución local (`127.0.0.1:3306`).
- **MySQL Workbench:** `8.0+` (opcional, para importación gráfica del esquema SQL).
- **Navegador web moderno:** Google Chrome, Mozilla Firefox o Microsoft Edge.

---

## 1. Importación de Base de Datos (`sql/sgpbii_schema_seed.sql`)

El script `sql/sgpbii_schema_seed.sql` crea la base de datos dedicada `sgpbii_cruv` con las 8 tablas en 3FN (`BENEFICIARIO`, `TELEFONO_BENEFICIARIO`, `EXPEDIENTE`, `INFORME_SOCIAL`, `ATENCION`, `MEDIDA_BIENESTAR`, `DETALLE_ATENCION_MEDIDA`, `DOCUMENTO_MEDICO`), sus índices, triggers de integridad y los datos semilla.

### Opción A: Mediante MySQL Workbench

1. Abra **MySQL Workbench** y conéctese a su instancia local de MySQL (`127.0.0.1:3306`).
2. En el menú superior seleccione **File > Open SQL Script...** y elija el archivo `sql/sgpbii_schema_seed.sql`.
3. Ejecute el script completo presionando el icono del rayo (**Execute the selected portion of the script or everything**).
4. Actualice el panel **Schemas** y verifique que `sgpbii_cruv` contenga las 8 tablas pobladas (`6` beneficiarios, `6` expedientes, `6` atenciones, `5` medidas de bienestar y `5` documentos médicos).

### Opción B: Mediante línea de comandos (PowerShell en Windows)

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -p --default-character-set=utf8mb4 < sql\sgpbii_schema_seed.sql
```

Si desea verificar los conteos semilla desde PowerShell:

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -p -D sgpbii_cruv -e "SELECT COUNT(*) AS expedientes FROM EXPEDIENTE; SELECT COUNT(*) AS atenciones FROM ATENCION; SELECT COUNT(*) AS documentos FROM DOCUMENTO_MEDICO;"
```

---

## 2. Configuración de Variables de Entorno (`.env.local`)

Copie el archivo `.env.example` a `.env.local` en la raíz del proyecto:

```powershell
Copy-Item .env.example .env.local
```

Edite `.env.local` con sus credenciales locales de MySQL:

```env
# Base de datos MySQL 8.4 (SGPBII - CRUV)
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=sgpbii_app
DB_PASSWORD=SU_CONTRASENA_LOCAL
DB_NAME=sgpbii_cruv
DB_CONNECTION_LIMIT=10
DB_TIMEZONE=-05:00
APP_TIMEZONE=America/Panama

# Almacenamiento local de documentos medicos
UPLOAD_DIR=public/uploads/documentos_medicos
MAX_UPLOAD_BYTES=5242880

# URL local para entorno y pruebas
NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000
```

> Nota: Asegúrese de que el usuario configurado en `DB_USER` tenga permisos `SELECT`, `INSERT`, `UPDATE`, `DELETE` sobre el esquema `sgpbii_cruv`.

---

## 3. Instalación, Pruebas y Arranque de la Aplicación

En Windows PowerShell, utilice `npm.cmd` para ejecutar los scripts del proyecto:

```powershell
# 1. Instalar dependencias
npm.cmd install

# 2. Verificar tipos TypeScript
npm.cmd run typecheck

# 3. Ejecutar análisis de estilo y reglas ESLint
npm.cmd run lint

# 4. Ejecutar pruebas unitarias
npm.cmd run test:unit

# 5. Ejecutar pruebas de integración contra MySQL real
npm.cmd run test:integration

# 6. Compilar la aplicación para producción
npm.cmd run build

# 7. Iniciar servidor de producción local
npm.cmd run start
```

Para ejecutar en modo desarrollo con recarga en caliente:

```powershell
npm.cmd run dev
```

Una vez iniciado, abra `http://127.0.0.1:3000` en su navegador.

---

## 4. Guía Paso a Paso de Casos de Prueba (`CP-01` a `CP-06`)

Los datos semilla incluidos en `sql/sgpbii_schema_seed.sql` permiten verificar de inmediato los 6 casos de prueba oficiales del sistema:

| Caso | Expediente / Dato Semilla | Resultado Esperado |
|---|---|---|
| `CP-01` | `EXP-2026-045` (María Rodríguez, cédula `9-745-1120`, estado `activo`) | Registro exitoso en 3 pasos de atención `seguimiento` con `MED-01` (4 h) y `MED-04` (8 h) y redirección a `P-04`. |
| `CP-02` | `EXP-2026-088` (Carlos Mendoza, cédula `9-752-0483`, estado `en seguimiento`) | Registro con documento `certificado médico` (`CSS`, diagnóstico válido, archivo PDF/JPG/PNG `<= 5 MB`) guardado en `public/uploads/documentos_medicos/` y vista previa funcional en `P-05`. |
| `CP-03` | Paso 3 de `P-03` o formulario en `P-05` | Rechazo inmediato en cliente y servidor al subir archivo `.docx` o mayor a `5 MB`, mostrando: `"Solo se permiten archivos PDF, JPG o PNG con un tamaño máximo de 5 MB"`. |
| `CP-04` | Paso 2 de `P-03` con `MED-02` | Al ingresar `fecha_inicio = 2026-12-08` y `fecha_vencimiento = 2026-12-01`, bloquea avance/envío mostrando: `"La fecha de vencimiento debe ser posterior a la fecha de inicio"`. |
| `CP-05` | `EXP-2026-019` (Elena Castillo, cédula `9-731-0892`, estado `cerrado`) | Botón `"Nueva Atención"` deshabilitado en `P-02`, acceso a `P-03` bloqueado y mensaje exacto: `"No se pueden registrar atenciones en un expediente cerrado"`. |
| `CP-06` | Cédula `9-999-9999` en `P-01` | Respuesta en `< 2 s` mostrando exactamente: `"No se encontraron beneficiarios o expedientes que coincidan con la búsqueda"`. |

### Pasos Detallados de Ejecución Manual

1. **`CP-01` — Registro de Atención con Múltiples Medidas y Certificación (`P-01` -> `P-02` -> `P-03` -> `P-04`):**
   - En `P-01` (`/`), busque `EXP-2026-045` o `9-745-1120` y haga clic en **Abrir expediente**.
   - En `P-02`, presione **Nueva Atención**.
   - En el **Paso 1**, seleccione fecha `2026-12-08` (o fecha actual no futura), tipo `seguimiento`, ingrese observaciones válidas y marque **Sí** en certificación oficial. Presione **Siguiente: Medidas de bienestar**.
   - En el **Paso 2**, seleccione `MED-01` con `4` horas otorgadas y fechas válidas; haga clic en **Agregar medida** y seleccione `MED-04` con `8` horas otorgadas y fechas válidas. Presione **Siguiente: Documento médico**.
   - En el **Paso 3**, deje desmarcada la casilla de documento y haga clic en **Guardar Atención**.
   - Verifique la redirección a `P-04` (`/atenciones/[num_atencion]/certificacion`) con el membrete oficial UP-CRUV, el total de `12 h`, el bloque de firmas y el botón **Imprimir / Guardar PDF**.

2. **`CP-02` — Registro con Documento Médico Adjunto y Vista Previa (`P-03` -> `P-04` -> `P-02` -> `P-05`):**
   - Busque el expediente `EXP-2026-088` (`Carlos Mendoza`) y abra **Nueva Atención**.
   - Complete el Paso 1 y el Paso 2 con al menos una medida válida.
   - En el **Paso 3**, active la casilla **Adjuntar documento médico de respaldo**, ingrese institución emisora `CSS`, tipo `certificado médico`, fecha de emisión `<= hoy`, diagnóstico certificado y seleccione un archivo `.pdf` (o `.jpg`/`.png`) de hasta `5 MB`.
   - Compruebe la vista previa inmediata antes de enviar y presione **Guardar Atención**.
   - Desde `P-04`, haga clic en **Ver Detalle** (o regrese a `P-02` y seleccione **Ver Detalle** en la nueva atención) para abrir `P-05` y probar **Vista previa** (modal nativo) y **Descargar**.

3. **`CP-03` — Validación de Formato y Tamaño de Archivo (`P-03` y `P-05`):**
   - En el Paso 3 de `P-03` (con la casilla activada) o en el formulario inferior de `P-05` (por ejemplo en `/atenciones/AT-101`), intente seleccionar un archivo `.docx` o un `.pdf` mayor a `5 MB`.
   - Verifique el rechazo inmediato con el mensaje exacto: `Solo se permiten archivos PDF, JPG o PNG con un tamaño máximo de 5 MB`.

4. **`CP-04` — Validación de Fechas de Vigencia de Medida (`P-03`):**
   - En el Paso 2 de `P-03`, seleccione `MED-02`, ingrese `Fecha de inicio = 2026-12-08` y `Fecha de vencimiento = 2026-12-01`.
   - Al salir del campo o intentar avanzar al Paso 3, compruebe que el sistema bloquea la acción mostrando: `La fecha de vencimiento debe ser posterior a la fecha de inicio`.

5. **`CP-05` — Bloqueo en Expediente Cerrado (`P-02` y `P-03`):**
   - En `P-01`, abra el expediente `EXP-2026-019` (`Elena Castillo`, estado `cerrado`).
   - Verifique en `P-02` que el botón **Nueva Atención** está deshabilitado y que aparece el aviso `No se pueden registrar atenciones en un expediente cerrado`.
   - Si accede directamente a `/expedientes/EXP-2026-019/atenciones/nueva`, compruebe que el formulario permanece bloqueado con el mismo mensaje exacto.

6. **`CP-06` — Búsqueda Sin Coincidencias (`P-01`) y Expediente Sin Atenciones (`EXP-2026-102`):**
   - En `P-01` (`/`), busque la cédula `9-999-9999` y presione **Buscar**.
   - Verifique que responde en menos de 2 segundos mostrando exactamente: `No se encontraron beneficiarios o expedientes que coincidan con la búsqueda`.
   - Adicionalmente, al abrir el expediente activo `EXP-2026-102` (`Lucía Quintero`), verifique que `P-02` muestra `Este expediente aún no registra atenciones` manteniendo habilitado el botón **Nueva Atención**.
