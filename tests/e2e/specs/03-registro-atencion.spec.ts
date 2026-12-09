import { expect, test } from '@playwright/test';
import { Pool } from 'mysql2/promise';
import {
  SeedContext,
  cleanupCreatedRecords,
  createCleanupTracker,
  createE2eDbPool,
  discoverSeedContext,
  getAtencionConMedidasSql,
  getMutableTableCounts,
  getServerToday,
  listUploadedFilenames,
  resolveCp01Date,
  shiftIsoDate,
} from '../helpers/db';
import { buildDocxFixture, buildPngFixture } from '../helpers/fixtures';
import {
  MSG_EXPEDIENTE_CERRADO,
  MSG_FECHA_VENCIMIENTO,
  attachErrorMonitors,
  agregarFilaMedidaP3,
  avanzarPasoP3,
  ejecutarBusquedaP1,
  expectRealValidationError,
  getActionControl,
  getCheckboxAdjuntarDoc,
  getNuevaAtencionControl,
  getSubmitAtencionButton,
  llenarCamposDocumentoMedico,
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

test.describe('F3 — Formulario de Registro en 3 Pasos y Transacciones (P-03)', () => {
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

  test('T1-F3-01: Indicador visual de 3 pasos (RNF-02), marcadores * y retorno a P-02 sin guardar', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antes = await getMutableTableCounts(pool);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');

    await expect(page.getByText(/Paso 1/i).first()).toBeVisible();
    await expect(page.getByText(/Paso 2/i).first()).toBeVisible();
    await expect(page.getByText(/Paso 3/i).first()).toBeVisible();
    await expect(page.getByText(/Paso 4/i)).toHaveCount(0);

    // Verificar marcadores * en campos requeridos
    const asteriscos = await page.locator('label, span').filter({ hasText: '*' }).count();
    expect(asteriscos).toBeGreaterThanOrEqual(3);

    await getActionControl(page, /volver|cancelar/i).first().click();
    await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045$/);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T1-F3-02: Paso 1 — Captura completa de ATENCION y avance a Paso 2', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');

    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Evaluación socioeconómica de seguimiento');
    await setRequiereCertificacionP3(page, 0);
    await setRequiereCertificacionP3(page, 1);

    await avanzarPasoP3(page);

    // En Paso 2 debe mostrarse el selector de medidas o boton agregar medida
    await expect(
      page.getByLabel(/medida de bienestar|^medida/i).or(
        page.locator('select[name*="cod_medida"], select[name*="codMedida"]')
      ).first()
    ).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F3-03: Paso 2 — Asignacion M:N de multiples medidas (MED-01..MED-05)', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');

    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Asignacion multiple de medidas institucionales');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    const selectMedida0 = page
      .getByLabel(/medida de bienestar|^medida/i)
      .or(page.locator('select[name*="cod_medida"], select[name*="codMedida"]'))
      .first();
    const opcionesTexto = await selectMedida0.locator('option').allInnerTexts();
    const unido = opcionesTexto.join(' | ');
    for (const m of seed.medidasCatalogo) {
      expect(unido).toContain(m.nombre_medida);
      expect(unido).toContain(String(m.duracion_dias_estandar));
    }

    // Verificar estado por defecto 'vigente'
    const estado0 = page
      .getByLabel(/estado.*medida/i)
      .or(page.locator('select[name*="estado_medida"], select[name*="estadoMedida"]'))
      .first();
    await expect(estado0).toHaveValue('vigente');

    const fin1 = shiftIsoDate(hoySql, 30);
    const fin2 = shiftIsoDate(hoySql, 15);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: hoySql,
      fecha_vencimiento: fin1,
      horas_otorgadas: 4,
      estado_medida: 'vigente',
    });

    await agregarFilaMedidaP3(page);
    await llenarFilaMedidaP3(page, 1, {
      cod_medida: 'MED-04',
      fecha_inicio: hoySql,
      fecha_vencimiento: fin2,
      horas_otorgadas: 8,
      estado_medida: 'prorrogada',
    });

    await avanzarPasoP3(page);
    await expect(getCheckboxAdjuntarDoc(page)).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F3-06: Guardado exitoso sin adjunto y redireccion automatica a P-04', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'seguimiento');
      await setObservacionesP3(page, 'Atencion sin documento adjunto para validar redireccion P-04');
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      const fin1 = shiftIsoDate(hoySql, 30);
      const fin2 = shiftIsoDate(hoySql, 15);
      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: fin1,
        horas_otorgadas: 4,
        estado_medida: 'vigente',
      });
      await agregarFilaMedidaP3(page);
      await llenarFilaMedidaP3(page, 1, {
        cod_medida: 'MED-04',
        fecha_inicio: hoySql,
        fecha_vencimiento: fin2,
        horas_otorgadas: 8,
        estado_medida: 'vigente',
      });
      await avanzarPasoP3(page);

      const checkbox = getCheckboxAdjuntarDoc(page);
      if (await checkbox.isChecked()) {
        await checkbox.uncheck();
      }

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
      const numAtencion = extraerNumAtencionDeUrl(page.url());
      if (!tracker.atenciones.includes(numAtencion)) {
        tracker.atenciones.push(numAtencion);
      }

      const dbData = await getAtencionConMedidasSql(pool, numAtencion);
      expect(dbData.atencion).not.toBeNull();
      expect(dbData.medidas.length).toBe(2);
      expect(dbData.documentos.length).toBe(0);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T2-F3-01: CP-05 Oficial en P-03 — Bloqueo en UI y rechazo HTTP 400 para expediente cerrado', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExpCerrado = seed.expCerrado.num_expediente;
    const antes = await getMutableTableCounts(pool);

    // 1. Verificar bloqueo en UI al abrir directamente la ruta P-03
    await page.goto(`/expedientes/${numExpCerrado}/atenciones/nueva`);
    await expect(page.getByText(MSG_EXPEDIENTE_CERRADO, { exact: false }).first()).toBeVisible();

    const submitBtn = getSubmitAtencionButton(page);
    if ((await submitBtn.count()) > 0 && (await submitBtn.isVisible())) {
      await expect(submitBtn).toBeDisabled();
    }

    // 2. Verificar rechazo en servidor via API
    const apiRes = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: numExpCerrado,
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'Intento de registro en expediente cerrado',
        requiere_certificacion: '1',
        medidas: JSON.stringify([
          {
            cod_medida: 'MED-01',
            fecha_inicio: hoySql,
            fecha_vencimiento: shiftIsoDate(hoySql, 15),
            horas_otorgadas: 4,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'false',
      },
    });

    expect(apiRes.status()).toBe(400);
    const body = await apiRes.json();
    expect(body.error).toContain(MSG_EXPEDIENTE_CERRADO);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T2-F3-02: CP-04 Oficial — MED-02 con fecha_vencimiento 01/12/2026 < fecha_inicio 08/12/2026', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antes = await getMutableTableCounts(pool);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Validacion CP-04 fecha de vencimiento anterior');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-02',
      fecha_inicio: '2026-12-08',
      fecha_vencimiento: '2026-12-01',
      horas_otorgadas: 4,
      estado_medida: 'vigente',
    });

    const siguienteBtn = page.getByRole('button', { name: /siguiente|continuar/i }).first();
    await siguienteBtn.click();
    await expect(page.getByText(MSG_FECHA_VENCIMIENTO, { exact: false }).first()).toBeVisible();

    // Verificar validacion espejo en servidor
    const apiRes = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'CP-04 API directo',
        requiere_certificacion: '1',
        medidas: JSON.stringify([
          {
            cod_medida: 'MED-02',
            fecha_inicio: '2026-12-08',
            fecha_vencimiento: '2026-12-01',
            horas_otorgadas: 4,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'false',
      },
    });
    expect(apiRes.status()).toBe(400);
    const errText = JSON.stringify(await apiRes.json());
    expect(errText).toContain(MSG_FECHA_VENCIMIENTO);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T2-F3-03: Fechas iguales en medida (fecha_vencimiento == fecha_inicio) rechazadas en cliente y servidor', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antes = await getMutableTableCounts(pool);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'primera vez');
    await setObservacionesP3(page, 'Prueba limite fechas iguales');
    await setRequiereCertificacionP3(page, 0);
    await avanzarPasoP3(page);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-02',
      fecha_inicio: '2026-12-01',
      fecha_vencimiento: '2026-12-01',
      horas_otorgadas: 2,
      estado_medida: 'vigente',
    });
    await avanzarPasoP3(page);
    await expect(page.getByText(MSG_FECHA_VENCIMIENTO, { exact: false }).first()).toBeVisible();

    const apiRes = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'primera vez',
        observaciones: 'Fechas iguales API',
        requiere_certificacion: '0',
        medidas: JSON.stringify([
          {
            cod_medida: 'MED-02',
            fecha_inicio: '2026-12-01',
            fecha_vencimiento: '2026-12-01',
            horas_otorgadas: 2,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'false',
      },
    });
    expect(apiRes.status()).toBe(400);
    expect(JSON.stringify(await apiRes.json())).toContain(MSG_FECHA_VENCIMIENTO);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T2-F3-04: Medida duplicada (cod_medida repetido) bloqueada en UI y rechazada HTTP 400', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antes = await getMutableTableCounts(pool);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Prueba medida duplicada');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: hoySql,
      fecha_vencimiento: shiftIsoDate(hoySql, 15),
      horas_otorgadas: 4,
    });
    await agregarFilaMedidaP3(page);

    const segundoSelect = page
      .getByLabel(/medida de bienestar|^medida/i)
      .or(page.locator('select[name*="cod_medida"], select[name*="codMedida"]'))
      .nth(1);
    const med01OptionDisabled = await segundoSelect
      .locator('option[value="MED-01"]')
      .isDisabled()
      .catch(() => false);

    if (!med01OptionDisabled) {
      await llenarFilaMedidaP3(page, 1, {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 20),
        horas_otorgadas: 2,
      });
      await avanzarPasoP3(page);
      await expect(page.getByText(/duplicad|repetid|misma medida/i).first()).toBeVisible();
    }

    const apiRes = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'Duplicado API',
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
            cod_medida: 'MED-01',
            fecha_inicio: hoySql,
            fecha_vencimiento: shiftIsoDate(hoySql, 20),
            horas_otorgadas: 2,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'false',
      },
    });
    expect(apiRes.status()).toBe(400);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T2-F3-05: Atencion sin medidas (0 filas en Paso 2) impedida en cliente y servidor', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antes = await getMutableTableCounts(pool);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Intento sin medidas');
    await setRequiereCertificacionP3(page, 0);
    await avanzarPasoP3(page);

    const eliminarBtn = page.getByRole('button', { name: /eliminar|quitar/i });
    if ((await eliminarBtn.count()) > 0 && (await eliminarBtn.first().isEnabled())) {
      await eliminarBtn.first().click();
    }
    await avanzarPasoP3(page);

    // Debe permanecer en Paso 2 mostrando mensaje o impidiendo pasar sin al menos 1 medida
    await expect(
      page.getByText(/al menos una medida|seleccione.*medida|obligator/i).first()
    ).toBeVisible();

    const apiRes = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'Sin medidas API',
        requiere_certificacion: '0',
        medidas: JSON.stringify([]),
        adjuntar_documento: 'false',
      },
    });
    expect(apiRes.status()).toBe(400);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T2-F3-06: Limites de horas_otorgadas (-1 rechazado vs 0 aceptado y persistido)', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      // 1. Validar rechazo -1 en API
      const badRes = await request.post('/api/atenciones', {
        multipart: {
          num_expediente: 'EXP-2026-045',
          fecha_atencion: hoySql,
          tipo_atencion: 'seguimiento',
          observaciones: 'Horas negativas',
          requiere_certificacion: '0',
          medidas: JSON.stringify([
            {
              cod_medida: 'MED-01',
              fecha_inicio: hoySql,
              fecha_vencimiento: shiftIsoDate(hoySql, 10),
              horas_otorgadas: -1,
              estado_medida: 'vigente',
            },
          ]),
          adjuntar_documento: 'false',
        },
      });
      expect(badRes.status()).toBe(400);

      // 2. Validar en UI rechazo de -1 y aceptacion de 0
      await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'seguimiento');
      await setObservacionesP3(page, 'Validacion limite horas_otorgadas = 0');
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      const fin = shiftIsoDate(hoySql, 15);
      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: fin,
        horas_otorgadas: -1,
      });
      await avanzarPasoP3(page);
      await expectRealValidationError(
        page,
        /mayor o igual a 0|negativ|no puede ser menor|inv[aá]lid/i,
        'input[name*="horas_otorgadas"], input[name*="horasOtorgadas"]'
      );
      await expect(getCheckboxAdjuntarDoc(page)).toBeHidden();

      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: fin,
        horas_otorgadas: 0,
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

      const dbData = await getAtencionConMedidasSql(pool, numAt);
      expect(dbData.medidas.length).toBe(1);
      expect(Number(dbData.medidas[0].horas_otorgadas)).toBe(0);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T2-F3-07: Fechas futuras en fecha_atencion y fecha_emision rechazadas en cliente y servidor', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const fechaFutura = shiftIsoDate(hoySql, 5);
    const antes = await getMutableTableCounts(pool);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    await setFechaAtencionP3(page, fechaFutura);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Prueba fecha futura de atencion');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    await expectRealValidationError(
      page,
      /futura|posterior a la fecha actual|no puede ser posterior|mayor a hoy|inv[aá]lid/i,
      'input[name="fecha_atencion"], input[name="fechaAtencion"]'
    );
    await expect(
      page.locator('select[name*="cod_medida"], select[name*="codMedida"]')
    ).toBeHidden();

    const apiFuturaAt = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: fechaFutura,
        tipo_atencion: 'seguimiento',
        observaciones: 'Fecha futura API',
        requiere_certificacion: '1',
        medidas: JSON.stringify([
          {
            cod_medida: 'MED-01',
            fecha_inicio: hoySql,
            fecha_vencimiento: shiftIsoDate(hoySql, 15),
            horas_otorgadas: 4,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'false',
      },
    });
    expect(apiFuturaAt.status()).toBe(400);

    // Corregir fecha_atencion a hoy y probar fecha_emision futura en Paso 3 con todos los demas campos validos
    await setFechaAtencionP3(page, hoySql);
    await avanzarPasoP3(page);
    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: hoySql,
      fecha_vencimiento: shiftIsoDate(hoySql, 15),
      horas_otorgadas: 4,
    });
    await avanzarPasoP3(page);

    const chk = getCheckboxAdjuntarDoc(page);
    await chk.check();
    await llenarCamposDocumentoMedico(page, {
      institucion_emisora: 'CSS',
      tipo_documento: 'certificado médico',
      fecha_emision: fechaFutura,
      diagnostico_certificado: 'Validacion de fecha de emision futura',
    });
    await page.locator('input[type="file"]').first().setInputFiles(buildPngFixture('valido.png'));

    let post201Disparado = false;
    const onPostResp = (res: import('@playwright/test').Response) => {
      if (
        res.url().endsWith('/api/atenciones') &&
        res.request().method() === 'POST' &&
        res.status() === 201
      ) {
        post201Disparado = true;
      }
    };
    page.on('response', onPostResp);
    try {
      await getSubmitAtencionButton(page).click();
      await expectRealValidationError(
        page,
        /futura|posterior a la fecha actual|no puede ser posterior|mayor a hoy|inv[aá]lid/i,
        'input[name="fecha_emision"], input[name="fechaEmision"]'
      );
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045\/atenciones\/nueva$/);
      expect(post201Disparado).toBe(false);
    } finally {
      page.off('response', onPostResp);
    }

    // Validacion espejo en servidor para fecha_emision futura en POST /api/atenciones
    const apiFuturaEmision = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'Fecha emision futura API',
        requiere_certificacion: '1',
        medidas: JSON.stringify([
          {
            cod_medida: 'MED-01',
            fecha_inicio: hoySql,
            fecha_vencimiento: shiftIsoDate(hoySql, 15),
            horas_otorgadas: 4,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'true',
        institucion_emisora: 'CSS',
        tipo_documento: 'certificado médico',
        fecha_emision: fechaFutura,
        diagnostico_certificado: 'Fecha emision futura API',
        archivo: buildPngFixture('valido.png'),
      },
    });
    expect(apiFuturaEmision.status()).toBe(400);

    const despues = await getMutableTableCounts(pool);
    expect(despues).toEqual(antes);

    monitor.assertClean();
  });

  test('T3-01: Circuito completo de las 4 transiciones y retornos P-01 -> P-02 -> P-03 -> P-04 -> P-02 -> P-05 -> P-04 -> P-02 -> P-01', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      // P-01 -> buscar EXP-2026-045 -> P-02
      await page.goto('/');
      await ejecutarBusquedaP1(page, seed.exp045.beneficiario.cedula);
      const filaExp = page.getByRole('row', { name: /EXP-2026-045/i });
      const linkExp = filaExp.getByRole('link').first();
      if ((await linkExp.count()) > 0) {
        await linkExp.click();
      } else {
        await filaExp.click();
      }
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045$/);

      // P-02 -> Nueva Atencion -> P-03
      await getNuevaAtencionControl(page).click();
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045\/atenciones\/nueva$/);

      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'seguimiento');
      await setObservacionesP3(page, 'Circuito completo de transiciones SGPBII');
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 30),
        horas_otorgadas: 4,
      });
      await avanzarPasoP3(page);

      // P-03 -> Guardar -> P-04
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

      // P-04 -> Volver -> P-02
      await getActionControl(page, /^Volver/i).first().click();
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045$/);
      const filaNueva = page.getByRole('row', { name: new RegExp(numAt, 'i') });
      await expect(filaNueva).toBeVisible();

      // P-02 -> Ver Detalle -> P-05
      await getActionControl(filaNueva, /Ver Detalle/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}$`));

      // P-05 -> Imprimir constancia -> P-04
      await getActionControl(page, /Imprimir constancia/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}/certificacion$`));

      // P-04 -> Volver -> P-02 -> Volver -> P-01
      await getActionControl(page, /^Volver/i).first().click();
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045$/);
      await getActionControl(page, /volver|inicio|buscador/i).first().click();
      await expect(page).toHaveURL(/\/$/);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T3-02: CP-01 Oficial End-to-End — EXP-2026-045 con MED-01 (4h) y MED-04 (8h) y verificacion MySQL', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();
    const fechaCp01 = resolveCp01Date(hoySql);

    try {
      const antes = await getMutableTableCounts(pool);

      await page.goto('/');
      await ejecutarBusquedaP1(page, seed.exp045.beneficiario.cedula);
      const filaExp = page.getByRole('row', { name: /EXP-2026-045/i });
      const linkExp = filaExp.getByRole('link').first();
      if ((await linkExp.count()) > 0) {
        await linkExp.click();
      } else {
        await filaExp.click();
      }
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045$/);

      await getNuevaAtencionControl(page).click();
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045\/atenciones\/nueva$/);

      // Paso 1: fecha CP-01, tipo seguimiento, requiere_certificacion = Si (1)
      await setFechaAtencionP3(page, fechaCp01);
      await setTipoAtencionP3(page, 'seguimiento');
      await setObservacionesP3(page, 'CP-01 Atencion de seguimiento con doble medida');
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      // Paso 2: MED-01 (4h) y MED-04 (8h)
      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-01',
        fecha_inicio: fechaCp01,
        fecha_vencimiento: shiftIsoDate(fechaCp01, 30),
        horas_otorgadas: 4,
        estado_medida: 'vigente',
      });
      await agregarFilaMedidaP3(page);
      await llenarFilaMedidaP3(page, 1, {
        cod_medida: 'MED-04',
        fecha_inicio: fechaCp01,
        fecha_vencimiento: shiftIsoDate(fechaCp01, 60),
        horas_otorgadas: 8,
        estado_medida: 'vigente',
      });
      await avanzarPasoP3(page);

      // Paso 3 sin documento -> Guardar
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

      const numAtencion = extraerNumAtencionDeUrl(page.url());
      if (!tracker.atenciones.includes(numAtencion)) {
        tracker.atenciones.push(numAtencion);
      }

      // Verificar P-04 lista con ambos codigos/horas y datos de EXP-2026-045
      await expect(page.getByText('Universidad de Panamá').first()).toBeVisible();
      await expect(page.getByText('EXP-2026-045').first()).toBeVisible();
      const filaMed01 = page.locator('table').getByRole('row', { name: /MED-01/i }).first();
      await expect(filaMed01).toBeVisible();
      await expect(
        filaMed01.locator('td').filter({ hasText: /^\s*4(\s*(h|hrs|horas?))?\s*$/i }).first()
      ).toBeVisible();
      const filaMed04 = page.locator('table').getByRole('row', { name: /MED-04/i }).first();
      await expect(filaMed04).toBeVisible();
      await expect(
        filaMed04.locator('td').filter({ hasText: /^\s*8(\s*(h|hrs|horas?))?\s*$/i }).first()
      ).toBeVisible();

      // Verificar MySQL real: +1 ATENCION, +2 DETALLE_ATENCION_MEDIDA
      const despues = await getMutableTableCounts(pool);
      expect(despues.atenciones).toBe(antes.atenciones + 1);
      expect(despues.detallesMedida).toBe(antes.detallesMedida + 2);
      expect(despues.documentos).toBe(antes.documentos);

      const detalleSql = await getAtencionConMedidasSql(pool, numAtencion);
      expect(detalleSql.atencion).not.toBeNull();
      expect(detalleSql.atencion?.num_expediente).toBe('EXP-2026-045');
      expect(detalleSql.atencion?.tipo_atencion).toBe('seguimiento');
      expect(Number(detalleSql.atencion?.requiere_certificacion)).toBe(1);
      expect(detalleSql.medidas.map((m) => [m.cod_medida, Number(m.horas_otorgadas)])).toEqual([
        ['MED-01', 4],
        ['MED-04', 8],
      ]);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T3-06: Atomicidad transaccional ROLLBACK ante fallo en Paso 3 o segunda medida', async ({
    request,
  }) => {
    const antesCounts = await getMutableTableCounts(pool);
    const antesFiles = listUploadedFilenames();

    // Caso A: Paso 1 y 2 validos, fallo en Paso 3 por archivo .docx
    const docx = buildDocxFixture('informe_rollback.docx');
    const resA = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'Rollback por fallo en archivo',
        requiere_certificacion: '1',
        medidas: JSON.stringify([
          {
            cod_medida: 'MED-01',
            fecha_inicio: hoySql,
            fecha_vencimiento: shiftIsoDate(hoySql, 15),
            horas_otorgadas: 4,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'true',
        institucion_emisora: 'CSS',
        tipo_documento: 'certificado médico',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Prueba rollback',
        archivo: docx,
      },
    });
    expect(resA.status()).toBe(400);

    // Caso B: Fila 1 valida, Fila 2 invalida (fecha_vencimiento <= fecha_inicio)
    const resB = await request.post('/api/atenciones', {
      multipart: {
        num_expediente: 'EXP-2026-045',
        fecha_atencion: hoySql,
        tipo_atencion: 'seguimiento',
        observaciones: 'Rollback por fallo en segunda medida',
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
            fecha_inicio: '2026-12-08',
            fecha_vencimiento: '2026-12-01',
            horas_otorgadas: 6,
            estado_medida: 'vigente',
          },
        ]),
        adjuntar_documento: 'false',
      },
    });
    expect(resB.status()).toBe(400);

    const despuesCounts = await getMutableTableCounts(pool);
    const despuesFiles = listUploadedFilenames();
    expect(despuesCounts).toEqual(antesCounts);
    expect(despuesFiles).toEqual(antesFiles);
  });
});
