import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { RowDataPacket } from "mysql2/promise";
import { closePool, healthCheck, query, withTransaction } from "../../src/lib/db";
import { loadTestEnv } from "./helpers/env";

before(() => {
  loadTestEnv();
});

after(async () => {
  await closePool();
});

describe("Capa de base de datos MySQL (src/lib/db.ts)", () => {
  it("healthCheck confirma conexión activa contra sgpbii_cruv", async () => {
    const estado = await healthCheck();
    assert.equal(estado.ok, 1);
    assert.equal(estado.base_datos, "sgpbii_cruv");
    assert.match(estado.fecha_mysql, /^\d{4}-\d{2}-\d{2}$/);
  });

  it("esquema 3FN contiene exactamente las 8 tablas y >= 5 registros semilla por tabla", async () => {
    const tablasEsperadas = [
      "ATENCION",
      "BENEFICIARIO",
      "DETALLE_ATENCION_MEDIDA",
      "DOCUMENTO_MEDICO",
      "EXPEDIENTE",
      "INFORME_SOCIAL",
      "MEDIDA_BIENESTAR",
      "TELEFONO_BENEFICIARIO",
    ];

    const tablas = await query<(RowDataPacket & { TABLE_NAME: string })[]>(
      `SELECT TABLE_NAME
       FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
       ORDER BY TABLE_NAME ASC`,
    );

    assert.deepEqual(
      tablas.map((t) => t.TABLE_NAME.toUpperCase()).sort(),
      tablasEsperadas,
    );

    for (const tabla of tablasEsperadas) {
      const conteo = await query<(RowDataPacket & { total: number })[]>(
        `SELECT COUNT(*) AS total FROM ${tabla}`,
      );
      assert.ok(
        conteo[0].total >= 5,
        `La tabla ${tabla} debe tener al menos 5 registros semilla`,
      );
    }
  });

  it("no existen columnas físicas edad, dias_activo ni dias_vigencia y los derivados SQL funcionan", async () => {
    const columnasProhibidas = await query<
      (RowDataPacket & { TABLE_NAME: string; COLUMN_NAME: string })[]
    >(
      `SELECT TABLE_NAME, COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND COLUMN_NAME IN ('edad', 'dias_activo', 'dias_vigencia')`,
    );

    assert.equal(columnasProhibidas.length, 0);

    const derivados = await query<
      (RowDataPacket & {
        edad: number;
        dias_activo: number;
        dias_vigencia: number;
      })[]
    >(
      `SELECT
         TIMESTAMPDIFF(YEAR, b.fecha_nac, CURDATE()) AS edad,
         DATEDIFF(CURDATE(), e.fecha_apertura) AS dias_activo,
         DATEDIFF(dam.fecha_vencimiento, dam.fecha_inicio) AS dias_vigencia
       FROM BENEFICIARIO b
       INNER JOIN EXPEDIENTE e ON e.cedula = b.cedula
       INNER JOIN ATENCION a ON a.num_expediente = e.num_expediente
       INNER JOIN DETALLE_ATENCION_MEDIDA dam ON dam.num_atencion = a.num_atencion
       WHERE e.num_expediente = 'EXP-2026-045'
       LIMIT 1`,
    );

    assert.equal(derivados.length, 1);
    assert.equal(typeof derivados[0].edad, "number");
    assert.ok(derivados[0].edad > 15);
    assert.ok(derivados[0].dias_activo >= 0);
    assert.ok(derivados[0].dias_vigencia > 0);
  });

  it("dateStrings: true devuelve columnas DATE como string YYYY-MM-DD", async () => {
    const filas = await query<
      (RowDataPacket & { fecha_nac: unknown; fecha_apertura: unknown })[]
    >(
      `SELECT b.fecha_nac, e.fecha_apertura
       FROM BENEFICIARIO b
       INNER JOIN EXPEDIENTE e ON e.cedula = b.cedula
       WHERE e.num_expediente = 'EXP-2026-045'`,
    );

    assert.equal(filas.length, 1);
    assert.equal(typeof filas[0].fecha_nac, "string");
    assert.equal(typeof filas[0].fecha_apertura, "string");
    assert.match(filas[0].fecha_nac as string, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(filas[0].fecha_apertura, "2026-08-18");
  });

  it("withTransaction realiza rollback completo cuando ocurre una excepción y commit cuando tiene éxito", async () => {
    const telefonoPrueba = "6000-9999";

    await assert.rejects(async () => {
      await withTransaction(async (conn) => {
        await conn.execute(
          "INSERT INTO TELEFONO_BENEFICIARIO (cedula, telefono) VALUES (?, ?)",
          ["9-745-1120", telefonoPrueba],
        );
        throw new Error("Fallo simulado para verificar rollback");
      });
    }, /Fallo simulado/);

    const trasRollback = await query<(RowDataPacket & { total: number })[]>(
      "SELECT COUNT(*) AS total FROM TELEFONO_BENEFICIARIO WHERE cedula = ? AND telefono = ?",
      ["9-745-1120", telefonoPrueba],
    );
    assert.equal(trasRollback[0].total, 0);

    try {
      await withTransaction(async (conn) => {
        await conn.execute(
          "INSERT INTO TELEFONO_BENEFICIARIO (cedula, telefono) VALUES (?, ?)",
          ["9-745-1120", telefonoPrueba],
        );
      });

      const trasCommit = await query<(RowDataPacket & { total: number })[]>(
        "SELECT COUNT(*) AS total FROM TELEFONO_BENEFICIARIO WHERE cedula = ? AND telefono = ?",
        ["9-745-1120", telefonoPrueba],
      );
      assert.equal(trasCommit[0].total, 1);
    } finally {
      await withTransaction(async (conn) => {
        await conn.execute(
          "DELETE FROM TELEFONO_BENEFICIARIO WHERE cedula = ? AND telefono = ?",
          ["9-745-1120", telefonoPrueba],
        );
      });
    }
  });

  it("triggers en MySQL bloquean atenciones en expedientes cerrados y fechas futuras", async () => {
    await assert.rejects(async () => {
      await withTransaction(async (conn) => {
        await conn.execute(
          `INSERT INTO ATENCION
            (num_atencion, fecha_atencion, tipo_atencion, observaciones, requiere_certificacion, num_expediente)
           VALUES (?, CURDATE(), 'seguimiento', 'Intento inválido', 0, 'EXP-2026-019')`,
          ["AT-TEST-CERRADO"],
        );
      });
    }, /No se pueden registrar atenciones en un expediente cerrado/);

    await assert.rejects(async () => {
      await withTransaction(async (conn) => {
        await conn.execute(
          `INSERT INTO ATENCION
            (num_atencion, fecha_atencion, tipo_atencion, observaciones, requiere_certificacion, num_expediente)
           VALUES (?, DATE_ADD(CURDATE(), INTERVAL 2 DAY), 'seguimiento', 'Fecha futura', 0, 'EXP-2026-045')`,
          ["AT-TEST-FUTURO"],
        );
      });
    }, /La fecha de atencion no puede ser una fecha futura/);

    await assert.rejects(async () => {
      await withTransaction(async (conn) => {
        await conn.execute(
          `UPDATE ATENCION
           SET num_expediente = 'EXP-2026-019'
           WHERE num_atencion = 'AT-101'`,
        );
      });
    }, /No se pueden registrar atenciones en un expediente cerrado/);
  });

  it("chk_expediente_motivo_cierre rechaza expediente cerrado con motivo_cierre NULL en MySQL", async () => {
    await assert.rejects(
      async () => {
        await withTransaction(async (conn) => {
          await conn.execute(
            `INSERT INTO EXPEDIENTE
              (num_expediente, fecha_apertura, estado, motivo_cierre, via_ingreso, cedula)
             VALUES (?, CURDATE(), 'cerrado', NULL, 'admision', '9-745-1120')`,
            ["EXP-TEST-NULL"],
          );
        });
      },
      (err: unknown) => {
        const mysqlErr = err as { code?: string; errno?: number; message?: string };
        assert.equal(mysqlErr.code, "ER_CHECK_CONSTRAINT_VIOLATED");
        assert.equal(mysqlErr.errno, 3819);
        assert.match(mysqlErr.message || "", /chk_expediente_motivo_cierre/);
        return true;
      },
    );
  });
});
