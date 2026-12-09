import { expect, test } from '@playwright/test';
import { Pool } from 'mysql2/promise';
import { SeedContext, createE2eDbPool, discoverSeedContext } from '../helpers/db';
import {
  MSG_EXPEDIENTE_CERRADO,
  MSG_SIN_ATENCIONES,
  attachErrorMonitors,
  clearSelectFilter,
  expectRowDocumentCount,
  getActionControl,
  getFiltroFechaDesde,
  getFiltroFechaHasta,
  getFiltroTipoAtencion,
  getNuevaAtencionControl,
  selectOptionMatching,
} from '../helpers/selectors';

test.describe('F2 — Historial Cronologico del Expediente (P-02)', () => {
  let pool: Pool;
  let seed: SeedContext;

  test.beforeAll(async () => {
    pool = createE2eDbPool();
    seed = await discoverSeedContext(pool);
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('T1-F2-01: Ficha completa del beneficiario con edad SQL y multiples telefonos', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const { num_expediente, beneficiario, telefonos } = seed.expMultiTelefono;
    expect(telefonos.length).toBeGreaterThanOrEqual(2);

    await page.goto(`/expedientes/${num_expediente}`);

    await expect(page.getByText(beneficiario.cedula).first()).toBeVisible();
    await expect(page.getByText(beneficiario.primer_nombre).first()).toBeVisible();
    await expect(page.getByText(beneficiario.primer_apellido).first()).toBeVisible();
    await expect(page.getByText(beneficiario.tipo_poblacion).first()).toBeVisible();
    await expect(page.getByText(beneficiario.correo).first()).toBeVisible();
    await expect(page.getByText(beneficiario.direccion).first()).toBeVisible();
    await expect(page.getByText(new RegExp(`\\b${beneficiario.edad}\\b`)).first()).toBeVisible();

    for (const tel of telefonos) {
      await expect(page.getByText(tel).first()).toBeVisible();
    }

    monitor.assertClean();
  });

  test('T1-F2-02: Datos del expediente con dias_activo calculado en SQL', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/expedientes/EXP-2026-045');

    const [anioAp, mesAp, diaAp] = seed.exp045.fecha_apertura.split('-');
    await expect(page.getByText('EXP-2026-045').first()).toBeVisible();
    await expect(
      page.getByText(new RegExp(`${seed.exp045.fecha_apertura}|${diaAp}/${mesAp}/${anioAp}`)).first()
    ).toBeVisible();
    await expect(page.getByText(new RegExp(seed.exp045.estado, 'i')).first()).toBeVisible();
    await expect(page.getByText(new RegExp(seed.exp045.via_ingreso, 'i')).first()).toBeVisible();
    await expect(page.getByText(new RegExp(`\\b${seed.exp045.dias_activo}\\b`)).first()).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F2-03: Historial ordenado por fecha_atencion DESC con medidas y conteo de documentos', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expMultiAtencion.num_expediente;

    const apiRes = await request.get(`/api/expedientes/${numExp}`);
    expect(apiRes.status()).toBe(200);
    const data = await apiRes.json();
    expect(data.atenciones.length).toBeGreaterThanOrEqual(2);

    // Verificar orden DESC en respuesta API
    for (let i = 1; i < data.atenciones.length; i++) {
      expect(data.atenciones[i - 1].fecha_atencion >= data.atenciones[i].fecha_atencion).toBe(true);
    }

    await page.goto(`/expedientes/${numExp}`);
    const filas = page.locator('tbody tr');
    await expect(filas).toHaveCount(data.atenciones.length);

    for (let i = 0; i < data.atenciones.length; i++) {
      const at = data.atenciones[i];
      const filaActual = filas.nth(i);
      const filaText = await filaActual.innerText();
      expect(filaText).toContain(at.num_atencion);
      await expectRowDocumentCount(filaActual, Number(at.total_documentos));
      for (const m of at.medidas) {
        expect(filaText).toContain(m.nombre_medida);
      }
    }

    monitor.assertClean();
  });

  test('T1-F2-04: Filtro dinamico por tipo_atencion (primera vez, seguimiento, crisis)', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expMultiAtencion.num_expediente;
    await page.goto(`/expedientes/${numExp}`);

    const selectTipo = getFiltroTipoAtencion(page);
    await expect(selectTipo).toBeVisible();

    const tipos: Array<'primera vez' | 'seguimiento' | 'crisis'> = [
      'primera vez',
      'seguimiento',
      'crisis',
    ];
    for (const tipo of tipos) {
      const apiRes = await request.get(
        `/api/expedientes/${numExp}?tipo_atencion=${encodeURIComponent(tipo)}`
      );
      expect(apiRes.status()).toBe(200);
      const esperado = await apiRes.json();

      const waitFilter = page
        .waitForResponse(
          (res) =>
            res.url().includes(`/api/expedientes/${numExp}`) && res.request().method() === 'GET',
          { timeout: 10_000 }
        )
        .catch(() => null);

      await selectOptionMatching(selectTipo, tipo);
      await page.getByRole('button', { name: /^Filtrar$/i }).click();
      await waitFilter;

      const filas = page.locator('tbody tr');
      await expect(filas).toHaveCount(esperado.atenciones.length);
      for (const at of esperado.atenciones) {
        await expect(page.locator('tbody').getByText(at.num_atencion).first()).toBeVisible();
      }
    }

    // Limpiar filtro
    const waitClear = page
      .waitForResponse(
        (res) =>
          res.url().includes(`/api/expedientes/${numExp}`) && res.request().method() === 'GET',
        { timeout: 3_000 }
      )
      .catch(() => null);
    await page.getByRole('button', { name: /^Limpiar$/i }).click();
    await waitClear;
    await expect(page.locator('tbody tr')).toHaveCount(seed.expMultiAtencion.total_atenciones);

    monitor.assertClean();
  });

  test('T1-F2-05: Filtro dinamico por rango de fechas en P-02', async ({ page, request }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expMultiAtencion.num_expediente;
    const fechaObjetivo = seed.expMultiAtencion.fechas_distintas[0];

    await page.goto(`/expedientes/${numExp}`);
    const desde = getFiltroFechaDesde(page);
    const hasta = getFiltroFechaHasta(page);
    await expect(desde).toBeVisible();
    await expect(hasta).toBeVisible();

    const apiRes = await request.get(
      `/api/expedientes/${numExp}?fecha_desde=${fechaObjetivo}&fecha_hasta=${fechaObjetivo}`
    );
    expect(apiRes.status()).toBe(200);
    const esperado = await apiRes.json();
    expect(esperado.atenciones.length).toBeGreaterThanOrEqual(1);

    const waitDateFilter = page
      .waitForResponse(
        (res) =>
          res.url().includes(`/api/expedientes/${numExp}`) &&
          res.url().includes(`fecha_hasta=${fechaObjetivo}`) &&
          res.request().method() === 'GET',
        { timeout: 3_000 }
      )
      .catch(() => null);

    await desde.fill(fechaObjetivo);
    await hasta.fill(fechaObjetivo);
    await page.getByRole('button', { name: /^Filtrar$/i }).click();
    await waitDateFilter;

    const filas = page.locator('tbody tr');
    await expect(filas).toHaveCount(esperado.atenciones.length);
    for (const at of esperado.atenciones) {
      await expect(page.locator('tbody').getByText(at.num_atencion).first()).toBeVisible();
    }

    monitor.assertClean();
  });

  test('T1-F2-06: Navegaciones desde P-02 hacia P-05, P-03 y retorno a P-01', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.atencionesSeed['AT-101'].num_expediente;
    await page.goto(`/expedientes/${numExp}`);

    // 1. Ver Detalle -> P-05
    const filaAt101 = page.getByRole('row', { name: /AT-101/i });
    await expect(filaAt101).toBeVisible();
    await getActionControl(filaAt101, /Ver Detalle/i).first().click();
    await expect(page).toHaveURL(/\/atenciones\/AT-101$/);

    // Volver a P-02
    await getActionControl(page, /^Volver/i).first().click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}$`));

    // 2. Nueva Atencion -> P-03
    await getNuevaAtencionControl(page).click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}/atenciones/nueva$`));

    // Cancelar/volver a P-02
    await getActionControl(page, /volver|cancelar/i).first().click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}$`));

    // 3. Retorno P-02 -> P-01
    await getActionControl(page, /volver|inicio|buscador/i).first().click();
    await expect(page).toHaveURL(/\/$/);

    monitor.assertClean();
  });

  test('T2-F2-01: Expediente activo sin atenciones muestra mensaje exacto y habilita Nueva Atencion', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expSinAtenciones.num_expediente;
    await page.goto(`/expedientes/${numExp}`);

    await expect(page.getByText(seed.expSinAtenciones.beneficiario.cedula).first()).toBeVisible();
    await expect(page.getByText(MSG_SIN_ATENCIONES, { exact: false }).first()).toBeVisible();

    const btnNueva = getNuevaAtencionControl(page);
    await expect(btnNueva).toBeVisible();
    await expect(btnNueva).toBeEnabled();
    await btnNueva.click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}/atenciones/nueva$`));

    monitor.assertClean();
  });

  test('T2-F2-02: CP-05 Oficial en P-02 — Expediente cerrado muestra motivo y bloquea Nueva Atencion', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expCerrado.num_expediente;
    await page.goto(`/expedientes/${numExp}`);

    await expect(page.getByText(/cerrado/i).first()).toBeVisible();
    if (seed.expCerrado.motivo_cierre) {
      await expect(page.getByText(seed.expCerrado.motivo_cierre).first()).toBeVisible();
    }
    await expect(page.getByText(MSG_EXPEDIENTE_CERRADO, { exact: false }).first()).toBeVisible();

    const btnNueva = getNuevaAtencionControl(page);
    if ((await btnNueva.count()) > 0) {
      const isDisabled = await btnNueva.isDisabled().catch(() => false);
      const ariaDisabled = await btnNueva.getAttribute('aria-disabled');
      expect(isDisabled || ariaDisabled === 'true').toBe(true);
    }

    monitor.assertClean();
  });

  test('T2-F2-03: Filtros combinados sin coincidencias preservan la ficha del beneficiario', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expMultiAtencion.num_expediente;
    await page.goto(`/expedientes/${numExp}`);

    await selectOptionMatching(getFiltroTipoAtencion(page), 'crisis');
    await getFiltroFechaDesde(page).fill('2020-01-01');
    await getFiltroFechaHasta(page).fill('2020-01-02');
    await page.getByRole('button', { name: /^Filtrar$/i }).click();

    await expect(page.locator('tbody tr')).toHaveCount(0);
    await expect(page.getByText(numExp).first()).toBeVisible();

    // Limpiar filtros restaura filas
    const btnLimpiar = page.getByRole('button', { name: /limpiar/i });
    if ((await btnLimpiar.count()) > 0) {
      await btnLimpiar.first().click();
    } else {
      await clearSelectFilter(getFiltroTipoAtencion(page));
      await getFiltroFechaDesde(page).fill('');
      await getFiltroFechaHasta(page).fill('');
    }
    await expect(page.locator('tbody tr')).toHaveCount(seed.expMultiAtencion.total_atenciones);

    monitor.assertClean();
  });

  test('T2-F2-04: Parametros de filtro invalidos en API de P-02 devuelven HTTP 400', async ({
    request,
  }) => {
    const resTipo = await request.get(
      '/api/expedientes/EXP-2026-045?tipo_atencion=invalido'
    );
    expect(resTipo.status()).toBe(400);
    const bodyTipo = await resTipo.json();
    expect(typeof bodyTipo.error).toBe('string');

    const resFechas = await request.get(
      '/api/expedientes/EXP-2026-045?fecha_desde=2026-12-10&fecha_hasta=2026-12-01'
    );
    expect(resFechas.status()).toBe(400);
    const bodyFechas = await resFechas.json();
    expect(typeof bodyFechas.error).toBe('string');
  });

  test('T2-F2-05: Expediente inexistente retorna HTTP 404 y pantalla amigable con retorno a P-01', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const apiRes = await request.get('/api/expedientes/EXP-9999-999');
    expect(apiRes.status()).toBe(404);
    const body = await apiRes.json();
    expect(body.error).toMatch(/no encontrado/i);

    await page.goto('/expedientes/EXP-9999-999');
    await expect(page.getByText(/no encontrado|no existe/i).first()).toBeVisible();
    await expect(getActionControl(page, /volver|inicio/i).first()).toBeVisible();

    monitor.assertClean();
  });

  test('T3-04: Filtros en P-02 combinados con detalle en P-05 mantienen consistencia exacta', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.expMultiAtencion.num_expediente;
    const tipoObjetivo = seed.expMultiAtencion.tipos_disponibles[0] as
      | 'primera vez'
      | 'seguimiento'
      | 'crisis';

    await page.goto(`/expedientes/${numExp}`);
    const waitFilter = page
      .waitForResponse(
        (res) =>
          res.url().includes(`/api/expedientes/${numExp}`) && res.request().method() === 'GET',
        { timeout: 3_000 }
      )
      .catch(() => null);
    await selectOptionMatching(getFiltroTipoAtencion(page), tipoObjetivo);
    await waitFilter;

    const apiFiltrado = await request.get(
      `/api/expedientes/${numExp}?tipo_atencion=${encodeURIComponent(tipoObjetivo)}`
    );
    expect(apiFiltrado.status()).toBe(200);
    const dataFiltrada = await apiFiltrado.json();
    expect(dataFiltrada.atenciones.length).toBeGreaterThanOrEqual(1);
    const atObjetivo = dataFiltrada.atenciones[0];

    const fila = page.getByRole('row', { name: new RegExp(atObjetivo.num_atencion, 'i') });
    await expect(fila).toBeVisible();
    await expectRowDocumentCount(fila, Number(atObjetivo.total_documentos));

    await getActionControl(fila, /Ver Detalle/i).first().click();
    await expect(page).toHaveURL(new RegExp(`/atenciones/${atObjetivo.num_atencion}$`));

    const apiDetalle = await request.get(`/api/atenciones/${atObjetivo.num_atencion}`);
    expect(apiDetalle.status()).toBe(200);
    const detalle = await apiDetalle.json();
    expect(detalle.documentos.length).toBe(atObjetivo.total_documentos);
    expect(detalle.medidas.length).toBe(atObjetivo.medidas.length);

    await getActionControl(page, /^Volver/i).first().click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}$`));

    monitor.assertClean();
  });

  test('T3-07: Consistencia de atributos derivados SQL (edad, dias_activo, dias_vigencia) entre UI, API y MySQL', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numAt = 'AT-101';
    const numExp = seed.atencionesSeed['AT-101'].num_expediente;

    const apiExp = await request.get(`/api/expedientes/${numExp}`);
    expect(apiExp.status()).toBe(200);
    const expJson = await apiExp.json();

    const apiAt = await request.get(`/api/atenciones/${numAt}`);
    expect(apiAt.status()).toBe(200);
    const atJson = await apiAt.json();

    // Consultar MySQL directo para los mismos valores derivados
    const [sqlRows] = await pool.query<
      Array<
        import('mysql2/promise').RowDataPacket & {
          edad: number;
          dias_activo: number;
        }
      >
    >(
      `SELECT TIMESTAMPDIFF(YEAR, b.fecha_nac, CURDATE()) AS edad,
              DATEDIFF(CURDATE(), e.fecha_apertura) AS dias_activo
       FROM EXPEDIENTE e
       JOIN BENEFICIARIO b ON b.cedula = e.cedula
       WHERE e.num_expediente = ?`,
      [numExp]
    );
    expect(expJson.beneficiario.edad).toBe(Number(sqlRows[0].edad));
    expect(expJson.expediente.dias_activo).toBe(Number(sqlRows[0].dias_activo));

    const [vigRows] = await pool.query<
      Array<
        import('mysql2/promise').RowDataPacket & {
          cod_medida: string;
          dias_vigencia: number;
        }
      >
    >(
      `SELECT cod_medida, DATEDIFF(fecha_vencimiento, fecha_inicio) AS dias_vigencia
       FROM DETALLE_ATENCION_MEDIDA
       WHERE num_atencion = ?
       ORDER BY cod_medida ASC`,
      [numAt]
    );

    for (const vr of vigRows) {
      const mApi = atJson.medidas.find(
        (m: { cod_medida: string; dias_vigencia: number }) => m.cod_medida === vr.cod_medida
      );
      expect(mApi).toBeDefined();
      expect(mApi.dias_vigencia).toBe(Number(vr.dias_vigencia));
    }

    await page.goto(`/expedientes/${numExp}`);
    await expect(page.getByText(new RegExp(`\\b${sqlRows[0].edad}\\b`)).first()).toBeVisible();
    await expect(page.getByText(new RegExp(`\\b${sqlRows[0].dias_activo}\\b`)).first()).toBeVisible();

    await page.goto(`/atenciones/${numAt}`);
    for (const vr of vigRows) {
      await expect(page.getByText(new RegExp(`\\b${vr.dias_vigencia}\\b`)).first()).toBeVisible();
    }

    monitor.assertClean();
  });
});
