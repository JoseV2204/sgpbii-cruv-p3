import { expect, test } from '@playwright/test';
import { Pool } from 'mysql2/promise';
import {
  SeedContext,
  cleanupCreatedRecords,
  createCleanupTracker,
  createE2eDbPool,
  discoverSeedContext,
  getAtencionConMedidasSql,
  getServerToday,
  shiftIsoDate,
} from '../helpers/db';
import {
  attachErrorMonitors,
  avanzarPasoP3,
  getActionControl,
  getSubmitAtencionButton,
  llenarFilaMedidaP3,
  setFechaAtencionP3,
  setObservacionesP3,
  setRequiereCertificacionP3,
  setTipoAtencionP3,
} from '../helpers/selectors';

function extraerNumAtencionDeUrl(url: string): string {
  const match = /\/atenciones\/([^/?#]+)/.exec(url);
  if (!match) {
    throw new Error(`No se pudo extraer num_atencion de la URL: ${url}`);
  }
  return decodeURIComponent(match[1]);
}

test.describe('F4 — Confirmacion y Certificacion Oficial UP-CRUV (P-04)', () => {
  let pool: Pool;
  let seed: SeedContext;
  let hoySql: string;

  test.beforeAll(async () => {
    pool = createE2eDbPool();
    seed = await discoverSeedContext(pool);
    hoySql = await getServerToday(pool);
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('T1-F4-01: Confirmacion inmediata post-registro desde P-03 con requiere_certificacion = 1', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'seguimiento');
      await setObservacionesP3(page, 'Verificacion T1-F4-01 confirmacion post-registro');
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 20),
        horas_otorgadas: 4,
      });
      await avanzarPasoP3(page);

      const postPromise = page.waitForResponse(
        (res) => res.url().endsWith('/api/atenciones') && res.request().method() === 'POST'
      );
      await getSubmitAtencionButton(page).click();
      const postRes = await postPromise;
      expect(postRes.status()).toBe(201);
      const postJson = await postRes.json().catch(() => null);
      if (postJson?.num_atencion) {
        tracker.atenciones.push(postJson.num_atencion);
      }

      await expect(page).toHaveURL(/\/atenciones\/[^/]+\/certificacion$/);

      const numAt = extraerNumAtencionDeUrl(page.url());
      if (!tracker.atenciones.includes(numAt)) {
        tracker.atenciones.push(numAt);
      }

      await expect(page.getByText(numAt).first()).toBeVisible();
      await expect(page.getByText(/Certificaci[oó]n|Constancia/i).first()).toBeVisible();
      await expect(
        page.getByRole('button', { name: /Imprimir.*PDF|Imprimir/i }).first()
      ).toBeVisible();

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T1-F4-02: Membrete oficial Universidad de Panama — CRUV y Departamento de Trabajo Social', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/atenciones/AT-101/certificacion');

    await expect(page.getByText(/Universidad de Panam[aá]/i).first()).toBeVisible();
    await expect(
      page.getByText(/Centro Regional Universitario de Veraguas|CRUV/i).first()
    ).toBeVisible();
    await expect(page.getByText(/Departamento de Trabajo Social/i).first()).toBeVisible();
    await expect(
      page.getByText(/Certificaci[oó]n de Atenci[oó]n|Constancia de Asistencia/i).first()
    ).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F4-03: Datos de beneficiario, expediente y atencion en constancia coinciden con API', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const apiRes = await request.get('/api/atenciones/AT-101');
    expect(apiRes.status()).toBe(200);
    const data = await apiRes.json();

    await page.goto('/atenciones/AT-101/certificacion');

    await expect(page.getByText(data.beneficiario.primer_nombre).first()).toBeVisible();
    await expect(page.getByText(data.beneficiario.primer_apellido).first()).toBeVisible();
    await expect(page.getByText(data.beneficiario.cedula).first()).toBeVisible();
    await expect(page.getByText(data.beneficiario.tipo_poblacion).first()).toBeVisible();
    await expect(page.getByText(data.expediente.num_expediente).first()).toBeVisible();
    await expect(page.getByText('AT-101').first()).toBeVisible();
    await expect(page.getByText(new RegExp(data.atencion.tipo_atencion, 'i')).first()).toBeVisible();
    await expect(page.getByText(data.atencion.observaciones).first()).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F4-04: Tabla de medidas con horas_otorgadas y bloque de firmas institucionales', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const dbData = await getAtencionConMedidasSql(pool, 'AT-101');
    expect(dbData.medidas.length).toBeGreaterThanOrEqual(1);

    await page.goto('/atenciones/AT-101/certificacion');

    for (const m of dbData.medidas) {
      await expect(page.getByText(m.nombre_medida).first()).toBeVisible();
      await expect(page.getByText(new RegExp(`\\b${m.horas_otorgadas}\\b`)).first()).toBeVisible();
      await expect(page.getByText(new RegExp(m.estado_medida, 'i')).first()).toBeVisible();
    }

    await expect(page.getByText(/Trabajadora Social/i).first()).toBeVisible();
    await expect(
      page
        .locator('p, span, small, div, footer')
        .filter({ hasNot: page.locator('h1, h2') })
        .getByText(/\b(Sello|Firma|Firmas|Recibido)\b|Vo\.?\s*Bo\.?/i)
        .first()
    ).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F4-05: Boton Imprimir / Guardar PDF invoca window.print() y Volver retorna a P-02', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.atencionesSeed['AT-101'].num_expediente;

    await page.addInitScript(() => {
      (window as unknown as { __printCalls: number }).__printCalls = 0;
      window.print = () => {
        (window as unknown as { __printCalls: number }).__printCalls += 1;
      };
    });

    await page.goto('/atenciones/AT-101/certificacion');
    const printBtn = page
      .getByRole('button', { name: /Imprimir \/ Guardar PDF|Imprimir/i })
      .first();
    await expect(printBtn).toBeVisible();
    await printBtn.click();

    const calls = await page.evaluate(
      () => (window as unknown as { __printCalls: number }).__printCalls
    );
    expect(calls).toBe(1);

    await getActionControl(page, /^Volver/i).first().click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}$`));

    monitor.assertClean();
  });

  test('T2-F4-01: Atencion con requiere_certificacion = 0 permite confirmacion y constancia desde P-05', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      const postRes = await request.post('/api/atenciones', {
        multipart: {
          num_expediente: 'EXP-2026-045',
          fecha_atencion: hoySql,
          tipo_atencion: 'seguimiento',
          observaciones: 'T2-F4-01 Atencion sin certificacion obligatoria',
          requiere_certificacion: '0',
          medidas: JSON.stringify([
            {
              cod_medida: 'MED-01',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 15),
              horas_otorgadas: 3,
              estado_medida: 'vigente',
            },
          ]),
          adjuntar_documento: 'false',
        },
      });
      expect(postRes.status()).toBe(201);
      const { num_atencion } = await postRes.json();
      tracker.atenciones.push(num_atencion);

      await page.goto(`/atenciones/${num_atencion}/certificacion`);
      await expect(page.getByText(num_atencion).first()).toBeVisible();
      await expect(page.getByText(/Universidad de Panam[aá]/i).first()).toBeVisible();

      await page.goto(`/atenciones/${num_atencion}`);
      await getActionControl(page, /Imprimir constancia/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${num_atencion}/certificacion$`));
      await expect(page.getByText(num_atencion).first()).toBeVisible();

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T2-F4-02: num_atencion inexistente AT-99999 en P-04 muestra error controlado y retorno seguro', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/atenciones/AT-99999/certificacion');

    await expect(page.getByText(/no encontrada|no existe/i).first()).toBeVisible();
    await expect(getActionControl(page, /volver|inicio/i).first()).toBeVisible();

    monitor.assertClean();
  });

  test('T2-F4-03: Medida con horas_otorgadas = 0 se muestra fielmente como 0 sin NaN ni null', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      const postRes = await request.post('/api/atenciones', {
        multipart: {
          num_expediente: 'EXP-2026-045',
          fecha_atencion: hoySql,
          tipo_atencion: 'primera vez',
          observaciones: 'T2-F4-03 Medida con cero horas otorgadas',
          requiere_certificacion: '1',
          medidas: JSON.stringify([
            {
              cod_medida: 'MED-01',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 10),
              horas_otorgadas: 0,
              estado_medida: 'vigente',
            },
          ]),
          adjuntar_documento: 'false',
        },
      });
      expect(postRes.status()).toBe(201);
      const { num_atencion } = await postRes.json();
      tracker.atenciones.push(num_atencion);

      await page.goto(`/atenciones/${num_atencion}/certificacion`);
      const filaMedida = page.locator('tbody tr').first();
      await expect(filaMedida).toBeVisible();
      const filaTexto = await filaMedida.innerText();
      expect(filaTexto).toMatch(/\b0\b/);
      expect(filaTexto).not.toMatch(/NaN|null|undefined/i);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T2-F4-04: Texto extenso (~500 chars) en observaciones y 4 medidas sin desbordar ni en print', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();
    const obsExtensa =
      'Seguimiento integral de caso social en el Centro Regional Universitario de Veraguas. '.repeat(6) +
      'Cierre de valoracion.';

    try {
      const postRes = await request.post('/api/atenciones', {
        multipart: {
          num_expediente: 'EXP-2026-045',
          fecha_atencion: hoySql,
          tipo_atencion: 'seguimiento',
          observaciones: obsExtensa,
          requiere_certificacion: '1',
          medidas: JSON.stringify([
            {
              cod_medida: 'MED-01',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 15),
              horas_otorgadas: 4,
              estado_medida: 'vigente',
            },
            {
              cod_medida: 'MED-02',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 20),
              horas_otorgadas: 6,
              estado_medida: 'vigente',
            },
            {
              cod_medida: 'MED-03',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 25),
              horas_otorgadas: 8,
              estado_medida: 'prorrogada',
            },
            {
              cod_medida: 'MED-04',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 30),
              horas_otorgadas: 10,
              estado_medida: 'vigente',
            },
          ]),
          adjuntar_documento: 'false',
        },
      });
      expect(postRes.status()).toBe(201);
      const { num_atencion } = await postRes.json();
      tracker.atenciones.push(num_atencion);

      await page.goto(`/atenciones/${num_atencion}/certificacion`);
      await expect(page.locator('tbody tr')).toHaveCount(4);
      await expect(page.getByText('Cierre de valoracion.').first()).toBeVisible();

      const sinDesbordeScreen = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      );
      expect(sinDesbordeScreen).toBe(true);

      await page.emulateMedia({ media: 'print' });
      const sinDesbordePrint = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      );
      expect(sinDesbordePrint).toBe(true);
      await expect(page.getByText(/Trabajadora Social/i).first()).toBeVisible();
      await page.emulateMedia({ media: 'screen' });

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T2-F4-05: Beneficiarios con distintos valores ENUM (Estudiante, Administrativo, Docente) en P-04', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const entradas = Object.entries(seed.expedientesPorPoblacion) as Array<
      ['Estudiante' | 'Administrativo' | 'Docente', { num_expediente: string; num_atencion: string }]
    >;
    expect(entradas.length).toBeGreaterThanOrEqual(1);

    for (const [tipoPoblacion, info] of entradas) {
      await page.goto(`/atenciones/${info.num_atencion}/certificacion`);
      await expect(page.getByText(tipoPoblacion).first()).toBeVisible();
    }

    monitor.assertClean();
  });

  test('T4-04: Escenario real — Verificacion exhaustiva @media print en P-04 y generacion de PDF', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/atenciones/AT-101/certificacion');

    const btnImprimir = page
      .getByRole('button', { name: /Imprimir \/ Guardar PDF|Imprimir/i })
      .first();
    const btnVolver = getActionControl(page, /^Volver/i).first();

    await expect(btnImprimir).toBeVisible();
    await expect(btnVolver).toBeVisible();

    await page.emulateMedia({ media: 'print' });

    // Membrete, datos, tabla y firmas deben mantenerse visibles en print
    await expect(
      page.locator('.print-sheet').getByText(/Universidad de Panam[aá]/i).first()
    ).toBeVisible();
    await expect(
      page
        .locator('.print-sheet')
        .getByText(/Centro Regional Universitario de Veraguas|CRUV/i)
        .first()
    ).toBeVisible();
    await expect(
      page.locator('.print-sheet').getByText(/Departamento de Trabajo Social/i).first()
    ).toBeVisible();
    await expect(page.locator('.print-sheet').getByText('AT-101').first()).toBeVisible();
    await expect(page.locator('table').first()).toBeVisible();
    await expect(
      page.locator('.print-sheet').getByText(/Trabajadora Social/i).first()
    ).toBeVisible();

    // Controles interactivos web deben ocultarse en @media print
    await expect(btnImprimir).toBeHidden();
    await expect(btnVolver).toBeHidden();

    // Generar PDF en memoria sin escribir archivos residuales en el repo
    const pdfBuf = await page.pdf({ format: 'Letter' });
    expect(pdfBuf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdfBuf.length).toBeGreaterThan(1024);

    await page.emulateMedia({ media: 'screen' });
    monitor.assertClean();
  });
});
