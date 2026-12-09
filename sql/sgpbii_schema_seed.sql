-- =============================================================================
-- SGPBII - Modulo P3.0 (Universidad de Panama - CRUV, Trabajo Social)
-- Esquema Relacional 3FN (8 tablas exactas), Triggers, Indices y Datos Semilla
-- Compatible con MySQL Workbench 8.0+ y MySQL Community Server 8.4.9
-- =============================================================================

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS sgpbii_cruv
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE sgpbii_cruv;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS DOCUMENTO_MEDICO;
DROP TABLE IF EXISTS DETALLE_ATENCION_MEDIDA;
DROP TABLE IF EXISTS MEDIDA_BIENESTAR;
DROP TABLE IF EXISTS ATENCION;
DROP TABLE IF EXISTS INFORME_SOCIAL;
DROP TABLE IF EXISTS EXPEDIENTE;
DROP TABLE IF EXISTS TELEFONO_BENEFICIARIO;
DROP TABLE IF EXISTS BENEFICIARIO;

SET FOREIGN_KEY_CHECKS = 1;

-- -----------------------------------------------------------------------------
-- 1. BENEFICIARIO
-- Atributo derivado en SQL (no fisico): edad = TIMESTAMPDIFF(YEAR, fecha_nac, CURDATE())
-- -----------------------------------------------------------------------------
CREATE TABLE BENEFICIARIO (
  cedula VARCHAR(20) NOT NULL,
  primer_nombre VARCHAR(50) NOT NULL,
  primer_apellido VARCHAR(50) NOT NULL,
  tipo_poblacion ENUM('Estudiante', 'Administrativo', 'Docente') NOT NULL,
  correo VARCHAR(100) NOT NULL,
  direccion VARCHAR(150) NOT NULL,
  fecha_nac DATE NOT NULL,
  PRIMARY KEY (cedula),
  CONSTRAINT chk_beneficiario_campos CHECK (
    CHAR_LENGTH(TRIM(cedula)) > 0
    AND CHAR_LENGTH(TRIM(primer_nombre)) > 0
    AND CHAR_LENGTH(TRIM(primer_apellido)) > 0
    AND correo LIKE '%@%.%'
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_beneficiario_apellido_nombre ON BENEFICIARIO (primer_apellido, primer_nombre);
CREATE INDEX idx_beneficiario_nombre ON BENEFICIARIO (primer_nombre);

-- -----------------------------------------------------------------------------
-- 2. TELEFONO_BENEFICIARIO
-- -----------------------------------------------------------------------------
CREATE TABLE TELEFONO_BENEFICIARIO (
  cedula VARCHAR(20) NOT NULL,
  telefono VARCHAR(20) NOT NULL,
  PRIMARY KEY (cedula, telefono),
  CONSTRAINT fk_telefono_beneficiario
    FOREIGN KEY (cedula) REFERENCES BENEFICIARIO (cedula)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_telefono_valido CHECK (CHAR_LENGTH(TRIM(telefono)) >= 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. EXPEDIENTE
-- Atributo derivado en SQL (no fisico): dias_activo = DATEDIFF(CURDATE(), fecha_apertura)
-- -----------------------------------------------------------------------------
CREATE TABLE EXPEDIENTE (
  num_expediente VARCHAR(20) NOT NULL,
  fecha_apertura DATE NOT NULL,
  estado ENUM('activo', 'en seguimiento', 'cerrado') NOT NULL DEFAULT 'activo',
  motivo_cierre VARCHAR(100) NULL,
  via_ingreso ENUM('admision', 'demanda espontanea', 'docente', 'administrativo') NOT NULL,
  cedula VARCHAR(20) NOT NULL,
  PRIMARY KEY (num_expediente),
  CONSTRAINT fk_expediente_beneficiario
    FOREIGN KEY (cedula) REFERENCES BENEFICIARIO (cedula)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_expediente_motivo_cierre CHECK (
    (estado <> 'cerrado' AND motivo_cierre IS NULL)
    OR (
      estado = 'cerrado'
      AND motivo_cierre IS NOT NULL
      AND motivo_cierre IN ('desistimiento', 'cese de labores', 'fallecimiento')
    )
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_expediente_cedula ON EXPEDIENTE (cedula);
CREATE INDEX idx_expediente_estado ON EXPEDIENTE (estado);

-- -----------------------------------------------------------------------------
-- 4. INFORME_SOCIAL
-- -----------------------------------------------------------------------------
CREATE TABLE INFORME_SOCIAL (
  num_informe VARCHAR(20) NOT NULL,
  fecha_elaboracion DATE NOT NULL,
  antecedentes TEXT NOT NULL,
  diagnostico_social TEXT NOT NULL,
  recomendaciones TEXT NOT NULL,
  consentimiento_firmado TINYINT(1) NOT NULL,
  num_expediente VARCHAR(20) NOT NULL,
  PRIMARY KEY (num_informe),
  CONSTRAINT fk_informe_expediente
    FOREIGN KEY (num_expediente) REFERENCES EXPEDIENTE (num_expediente)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_informe_consentimiento CHECK (consentimiento_firmado IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_informe_expediente ON INFORME_SOCIAL (num_expediente);

-- -----------------------------------------------------------------------------
-- 5. ATENCION
-- -----------------------------------------------------------------------------
CREATE TABLE ATENCION (
  num_atencion VARCHAR(20) NOT NULL,
  fecha_atencion DATE NOT NULL,
  tipo_atencion VARCHAR(50) NOT NULL,
  observaciones TEXT NOT NULL,
  requiere_certificacion TINYINT(1) NOT NULL,
  num_expediente VARCHAR(20) NOT NULL,
  PRIMARY KEY (num_atencion),
  CONSTRAINT fk_atencion_expediente
    FOREIGN KEY (num_expediente) REFERENCES EXPEDIENTE (num_expediente)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_atencion_tipo CHECK (tipo_atencion IN ('primera vez', 'seguimiento', 'crisis')),
  CONSTRAINT chk_atencion_certificacion CHECK (requiere_certificacion IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_atencion_exp_fecha ON ATENCION (num_expediente, fecha_atencion DESC, num_atencion DESC);
CREATE INDEX idx_atencion_tipo ON ATENCION (tipo_atencion);

-- -----------------------------------------------------------------------------
-- 6. MEDIDA_BIENESTAR
-- -----------------------------------------------------------------------------
CREATE TABLE MEDIDA_BIENESTAR (
  cod_medida VARCHAR(20) NOT NULL,
  nombre_medida VARCHAR(100) NOT NULL,
  descripcion TEXT NOT NULL,
  duracion_dias_estandar INT NOT NULL,
  PRIMARY KEY (cod_medida),
  UNIQUE KEY uq_medida_nombre (nombre_medida),
  CONSTRAINT chk_medida_duracion CHECK (duracion_dias_estandar > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 7. DETALLE_ATENCION_MEDIDA
-- Atributo derivado en SQL (no fisico): dias_vigencia = DATEDIFF(fecha_vencimiento, fecha_inicio)
-- -----------------------------------------------------------------------------
CREATE TABLE DETALLE_ATENCION_MEDIDA (
  num_atencion VARCHAR(20) NOT NULL,
  cod_medida VARCHAR(20) NOT NULL,
  fecha_inicio DATE NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  horas_otorgadas INT NOT NULL,
  estado_medida ENUM('vigente', 'prorrogada', 'vencida', 'finalizada') NOT NULL DEFAULT 'vigente',
  PRIMARY KEY (num_atencion, cod_medida),
  CONSTRAINT fk_dam_atencion
    FOREIGN KEY (num_atencion) REFERENCES ATENCION (num_atencion)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_dam_medida
    FOREIGN KEY (cod_medida) REFERENCES MEDIDA_BIENESTAR (cod_medida)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_dam_fechas CHECK (fecha_vencimiento > fecha_inicio),
  CONSTRAINT chk_dam_horas CHECK (horas_otorgadas >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_dam_cod_medida ON DETALLE_ATENCION_MEDIDA (cod_medida);

-- -----------------------------------------------------------------------------
-- 8. DOCUMENTO_MEDICO
-- -----------------------------------------------------------------------------
CREATE TABLE DOCUMENTO_MEDICO (
  num_documento VARCHAR(20) NOT NULL,
  institucion_emisora VARCHAR(100) NOT NULL,
  tipo_documento VARCHAR(50) NOT NULL,
  fecha_emision DATE NOT NULL,
  archivo_adjunto VARCHAR(255) NOT NULL,
  diagnostico_certificado VARCHAR(200) NOT NULL,
  num_atencion VARCHAR(20) NOT NULL,
  PRIMARY KEY (num_documento),
  CONSTRAINT fk_doc_atencion
    FOREIGN KEY (num_atencion) REFERENCES ATENCION (num_atencion)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_doc_tipo CHECK (tipo_documento IN ('certificado médico', 'epicrisis', 'carné SENADIS'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_doc_atencion ON DOCUMENTO_MEDICO (num_atencion);

-- =============================================================================
-- TRIGGERS DE REGLAS DINAMICAS CONTRA CURDATE() Y EXPEDIENTES CERRADOS
-- =============================================================================
DELIMITER $$

CREATE TRIGGER trg_beneficiario_bi
BEFORE INSERT ON BENEFICIARIO
FOR EACH ROW
BEGIN
  IF NEW.fecha_nac >= CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de nacimiento debe ser estrictamente menor a la fecha actual';
  END IF;
END$$

CREATE TRIGGER trg_beneficiario_bu
BEFORE UPDATE ON BENEFICIARIO
FOR EACH ROW
BEGIN
  IF NEW.fecha_nac >= CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de nacimiento debe ser estrictamente menor a la fecha actual';
  END IF;
END$$

CREATE TRIGGER trg_expediente_bi
BEFORE INSERT ON EXPEDIENTE
FOR EACH ROW
BEGIN
  IF NEW.fecha_apertura > CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de apertura del expediente no puede ser futura';
  END IF;
END$$

CREATE TRIGGER trg_expediente_bu
BEFORE UPDATE ON EXPEDIENTE
FOR EACH ROW
BEGIN
  IF NEW.fecha_apertura > CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de apertura del expediente no puede ser futura';
  END IF;
END$$

CREATE TRIGGER trg_atencion_bi
BEFORE INSERT ON ATENCION
FOR EACH ROW
BEGIN
  DECLARE v_estado VARCHAR(20);
  IF NEW.fecha_atencion > CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de atencion no puede ser una fecha futura';
  END IF;
  SELECT estado INTO v_estado
  FROM EXPEDIENTE
  WHERE num_expediente = NEW.num_expediente;
  IF v_estado = 'cerrado' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'No se pueden registrar atenciones en un expediente cerrado';
  END IF;
END$$

CREATE TRIGGER trg_atencion_bu
BEFORE UPDATE ON ATENCION
FOR EACH ROW
BEGIN
  DECLARE v_estado VARCHAR(20);
  IF NEW.fecha_atencion > CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de atencion no puede ser una fecha futura';
  END IF;
  SELECT estado INTO v_estado
  FROM EXPEDIENTE
  WHERE num_expediente = NEW.num_expediente;
  IF v_estado = 'cerrado' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'No se pueden registrar atenciones en un expediente cerrado';
  END IF;
END$$

CREATE TRIGGER trg_documento_bi
BEFORE INSERT ON DOCUMENTO_MEDICO
FOR EACH ROW
BEGIN
  IF NEW.fecha_emision > CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de emision del documento medico no puede ser futura';
  END IF;
END$$

CREATE TRIGGER trg_documento_bu
BEFORE UPDATE ON DOCUMENTO_MEDICO
FOR EACH ROW
BEGIN
  IF NEW.fecha_emision > CURDATE() THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'La fecha de emision del documento medico no puede ser futura';
  END IF;
END$$

DELIMITER ;

-- =============================================================================
-- DATOS SEMILLA VEROSIMILES UP - CRUV (TODAS LAS FECHAS <= '2026-12-06')
-- =============================================================================

-- 1. BENEFICIARIO (6 registros; sin 9-999-9999 reservado para CP-06)
INSERT INTO BENEFICIARIO (cedula, primer_nombre, primer_apellido, tipo_poblacion, correo, direccion, fecha_nac) VALUES
('9-745-1120', 'María', 'Rodríguez', 'Estudiante', 'maria.rodriguez@up.ac.pa', 'Barriada San Martín, Santiago, Veraguas', '2004-03-18'),
('9-752-0483', 'Carlos', 'Mendoza', 'Estudiante', 'carlos.mendoza@up.ac.pa', 'Urbanización La Primavera, Santiago, Veraguas', '2005-09-22'),
('9-731-0892', 'Elena', 'Castillo', 'Docente', 'elena.castillo@up.ac.pa', 'Calle Décima, Canto del Llano, Santiago, Veraguas', '1978-05-14'),
('9-718-2341', 'Roberto', 'Pinzón', 'Administrativo', 'roberto.pinzon@up.ac.pa', 'Barrio Jesús Nazareno, Atalaya, Veraguas', '1985-11-07'),
('9-760-1504', 'Lucía', 'Quintero', 'Estudiante', 'lucia.quintero@up.ac.pa', 'Residencial Los Robles, Soná, Veraguas', '2003-07-29'),
('9-709-0615', 'Javier', 'Batista', 'Docente', 'javier.batista@up.ac.pa', 'Avenida Central, Santiago, Veraguas', '1981-01-12');

-- 2. TELEFONO_BENEFICIARIO (9 registros; multiples telefonos para 3 beneficiarios)
INSERT INTO TELEFONO_BENEFICIARIO (cedula, telefono) VALUES
('9-745-1120', '6412-8834'),
('9-745-1120', '998-4120'),
('9-752-0483', '6721-9045'),
('9-752-0483', '998-7715'),
('9-731-0892', '6509-3312'),
('9-718-2341', '6834-5521'),
('9-718-2341', '958-2210'),
('9-760-1504', '6290-1478'),
('9-709-0615', '6618-4092');

-- 3. EXPEDIENTE (6 registros; EXP-2026-019 inicia activo para insertar AT-104 y luego pasa a cerrado)
INSERT INTO EXPEDIENTE (num_expediente, fecha_apertura, estado, motivo_cierre, via_ingreso, cedula) VALUES
('EXP-2026-045', '2026-08-18', 'activo', NULL, 'admision', '9-745-1120'),
('EXP-2026-088', '2026-09-04', 'en seguimiento', NULL, 'demanda espontanea', '9-752-0483'),
('EXP-2026-019', '2026-05-11', 'activo', NULL, 'docente', '9-731-0892'),
('EXP-2026-031', '2026-07-02', 'activo', NULL, 'administrativo', '9-718-2341'),
('EXP-2026-102', '2026-11-20', 'activo', NULL, 'admision', '9-760-1504'),
('EXP-2026-064', '2026-08-29', 'en seguimiento', NULL, 'demanda espontanea', '9-709-0615');

-- 4. INFORME_SOCIAL (5 registros)
INSERT INTO INFORME_SOCIAL (num_informe, fecha_elaboracion, antecedentes, diagnostico_social, recomendaciones, consentimiento_firmado, num_expediente) VALUES
('INF-2026-001', '2026-08-22', 'Estudiante de primer ingreso con antecedente de terapia física semanal en la Policlínica Horacio Díaz Gómez.', 'Situación académica estable con necesidad de ajustes de horario para asistir a sesiones médicas sin afectación de asistencia.', 'Otorgar adecuación de horario académico y permisos de control médico con seguimiento mensual.', 1, 'EXP-2026-045'),
('INF-2026-002', '2026-09-10', 'Estudiante refiere episodios de ansiedad académica y diagnóstico médico reciente de migraña crónica.', 'Requiere acompañamiento socioeducativo y justificación formal ante docentes por citas especializadas.', 'Gestionar justificación de inasistencias y seguimiento quincenal en Trabajo Social CRUV.', 1, 'EXP-2026-088'),
('INF-2026-003', '2026-05-15', 'Docente solicitó orientación por incapacidad temporal tras procedimiento quirúrgico ambulatorio.', 'Recuperación satisfactoria durante el semestre; manifestó desistimiento voluntario de medidas adicionales.', 'Archivar informe inicial con consentimiento firmado para constancia institucional.', 1, 'EXP-2026-019'),
('INF-2026-004', '2026-07-08', 'Personal administrativo con control periódico de rehabilitación ortopédica en CSS Santiago.', 'Condición laboral compatible con jornada ordinaria mediante autorización de permisos terapéuticos.', 'Conceder permiso especial por terapia y validar constancias médicas periódicas.', 1, 'EXP-2026-031'),
('INF-2026-005', '2026-09-03', 'Docente con condición visual certificada por SENADIS que requiere apoyo de accesibilidad en aula.', 'Integración adecuada al entorno universitario; requiere coordinación de tutoría y adecuaciones.', 'Mantener seguimiento semestral y coordinación con Coordinación de Facultad en el CRUV.', 1, 'EXP-2026-064');

-- 5. MEDIDA_BIENESTAR (5 registros: MED-01 .. MED-05)
INSERT INTO MEDIDA_BIENESTAR (cod_medida, nombre_medida, descripcion, duracion_dias_estandar) VALUES
('MED-01', 'Adecuación de Horario Académico o Laboral', 'Ajuste temporal de horarios de clases o jornada laboral para compatibilizar estudios y tratamiento médico.', 90),
('MED-02', 'Justificación de Inasistencias y Reprogramación', 'Constancia oficial ante docentes o jefaturas para justificar ausencias y reprogramar evaluaciones por motivo de salud.', 15),
('MED-03', 'Apoyo Socioeconómico y Alimentación CRUV', 'Subsidio temporal de alimentación o respaldo socioeconómico estudiantil gestionado por Bienestar Estudiantil.', 120),
('MED-04', 'Permiso Especial por Terapia o Control Médico', 'Autorización formal de horas semanales para asistencia a terapias, controles o citas especializadas.', 30),
('MED-05', 'Acompañamiento Psicopedagógico y Tutoría', 'Seguimiento individualizado y articulación con orientación educativa y tutorías académicas en el CRUV.', 60);

-- 6. ATENCION (6 registros: AT-101 .. AT-106; EXP-2026-102 queda con 0 atenciones)
INSERT INTO ATENCION (num_atencion, fecha_atencion, tipo_atencion, observaciones, requiere_certificacion, num_expediente) VALUES
('AT-101', '2026-10-12', 'primera vez', 'Entrevista inicial de Trabajo Social; beneficiaria presenta referencia médica y solicita adecuación de horario matutino.', 1, 'EXP-2026-045'),
('AT-102', '2026-11-04', 'seguimiento', 'Revisión de cumplimiento de adecuación de horario y recepción de constancia de control médico mensual.', 1, 'EXP-2026-045'),
('AT-103', '2026-11-15', 'crisis', 'Atención prioritaria por episodio agudo de migraña durante semana de parciales; se entrega constancia para reprogramación.', 1, 'EXP-2026-088'),
('AT-104', '2026-06-03', 'primera vez', 'Orientación inicial de bienestar laboral; beneficiaria decide posteriormente desistir de la solicitud de medidas.', 0, 'EXP-2026-019'),
('AT-105', '2026-10-28', 'seguimiento', 'Verificación de sesiones de fisioterapia en CSS y renovación de permiso especial por treinta días.', 1, 'EXP-2026-031'),
('AT-106', '2026-11-26', 'primera vez', 'Registro de documentación de respaldo SENADIS y coordinación inicial de acompañamiento en facultad.', 0, 'EXP-2026-064');

-- Cierre controlado del expediente EXP-2026-019 luego de registrar su atencion historica AT-104
UPDATE EXPEDIENTE
SET estado = 'cerrado', motivo_cierre = 'desistimiento'
WHERE num_expediente = 'EXP-2026-019';

-- 7. DETALLE_ATENCION_MEDIDA (8 registros cubriendo los 4 estados)
INSERT INTO DETALLE_ATENCION_MEDIDA (num_atencion, cod_medida, fecha_inicio, fecha_vencimiento, horas_otorgadas, estado_medida) VALUES
('AT-101', 'MED-01', '2026-10-12', '2027-01-10', 6, 'vigente'),
('AT-101', 'MED-04', '2026-10-12', '2026-11-11', 4, 'finalizada'),
('AT-102', 'MED-04', '2026-11-04', '2026-12-04', 4, 'vencida'),
('AT-102', 'MED-05', '2026-11-04', '2027-01-03', 3, 'vigente'),
('AT-103', 'MED-02', '2026-11-15', '2026-12-15', 8, 'prorrogada'),
('AT-104', 'MED-02', '2026-06-03', '2026-06-18', 2, 'finalizada'),
('AT-105', 'MED-04', '2026-10-28', '2026-12-27', 6, 'prorrogada'),
('AT-106', 'MED-03', '2026-11-26', '2027-03-26', 0, 'vigente');

-- 8. DOCUMENTO_MEDICO (5 registros vinculados a archivos reales en /public/uploads/documentos_medicos/)
INSERT INTO DOCUMENTO_MEDICO (num_documento, institucion_emisora, tipo_documento, fecha_emision, archivo_adjunto, diagnostico_certificado, num_atencion) VALUES
('DOC-001', 'Caja de Seguro Social (CSS) - Policlínica Horacio Díaz Gómez', 'certificado médico', '2026-10-10', '/uploads/documentos_medicos/doc_001_certificado_css.pdf', 'Tendinitis rotuliana bilateral en rehabilitación física ambulatoria', 'AT-101'),
('DOC-002', 'MINSA - Hospital Regional Dr. Luis "Chicho" Fábrega', 'epicrisis', '2026-11-14', '/uploads/documentos_medicos/doc_002_epicrisis_minsa.pdf', 'Migraña crónica con aura evaluada en servicio de urgencias', 'AT-103'),
('DOC-003', 'SENADIS - Dirección Regional de Veraguas', 'carné SENADIS', '2026-11-20', '/uploads/documentos_medicos/doc_003_carne_senadis.png', 'Baja visión moderada certificada para ajustes de accesibilidad académica', 'AT-106'),
('DOC-004', 'Caja de Seguro Social (CSS) - Santiago', 'certificado médico', '2026-10-26', '/uploads/documentos_medicos/doc_004_constancia_css.jpg', 'Lumbalgia mecánica crónica con indicación de fisioterapia semanal', 'AT-105'),
('DOC-005', 'Caja de Seguro Social (CSS) - Policlínica Horacio Díaz Gómez', 'certificado médico', '2026-11-02', '/uploads/documentos_medicos/doc_005_control_medico.pdf', 'Control evolutivo favorable en terapia física ortopédica', 'AT-102');
