import { expect, test } from '@playwright/test';
import { Pool } from 'mysql2/promise';
import { SeedContext, createE2eDbPool, discoverSeedContext } from '../helpers/db';
import {
  MSG_SIN_RESULTADOS,
  attachErrorMonitors,
  avanzarPasoP3,
  ejecutarBusquedaP1,
  getActionControl,
  getCheckboxAdjuntarDoc,
  getFiltroFechaDesde,
  getFiltroTipoAtencion,
  getNuevaAtencionControl,
  llenarFilaMedidaP3,
  setFechaAtencionP3,
  setObservacionesP3,
  setRequiereCertificacionP3,
  setTipoAtencionP3,
} from '../helpers/selectors';

test.describe('Transversal — Rendimiento (< 2 s), Cero Invencion/Omision, Cero Emojis y Responsividad', () => {
  let pool: Pool;
  let seed: SeedContext;

  test.beforeAll(async () => {
    pool = createE2eDbPool();
    seed = await discoverSeedContext(pool);
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('T4-03: Escenario real — Verificacion de rendimiento RNF-03 (< 2 s) en P-01 y P-02 sobre MySQL real', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);

    // Warm-up inicial para evitar sesgo de primera compilacion
    await page.goto('/');
    await request.get(`/api/expedientes/${seed.expMultiAtencion.num_expediente}`);

    for (let corrida = 0; corrida < 3; corrida++) {
      // 1. P-01 busqueda por cedula exacta
      await page.goto('/');
      const tCedula = await ejecutarBusquedaP1(page, seed.exp045.beneficiario.cedula);
      await expect(page.getByRole('row', { name: /EXP-2026-045/i })).toBeVisible();
      expect(tCedula).toBeLessThan(2000);

      // 2. P-01 busqueda por primer_nombre
      const tNombre = await ejecutarBusquedaP1(page, seed.exp045.beneficiario.primer_nombre);
      await expect(page.getByRole('row', { name: /EXP-2026-045/i })).toBeVisible();
      expect(tNombre).toBeLessThan(2000);

      // 3. P-01 busqueda sin resultados (CP-06)
      const inicioSinRes = Date.now();
      await ejecutarBusquedaP1(page, '9-999-9999');
      await expect(page.getByText(MSG_SIN_RESULTADOS, { exact: false })).toBeVisible();
      expect(Date.now() - inicioSinRes).toBeLessThan(2000);

      // 4. P-02 carga completa de ficha + expediente + historial + calculo SQL
      const inicioP2 = Date.now();
      await page.goto(`/expedientes/${seed.expMultiAtencion.num_expediente}`);
      await expect(page.getByText(seed.expMultiAtencion.num_expediente).first()).toBeVisible();
      await expect(page.locator('tbody tr').first()).toBeVisible();
      expect(Date.now() - inicioP2).toBeLessThan(2000);
    }

    monitor.assertClean();
  });

  test('T4-05: Auditoria de Cero Invencion/Omision, Cero Emojis y Responsividad (375px y 1280px)', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);

    // 1. Rutas prohibidas / fuera de alcance deben responder 404
    const rutasProhibidas = [
      '/login',
      '/registro',
      '/P1',
      '/P2',
      '/P4',
      '/P5',
      '/expedientes/nuevo',
      '/informes',
      '/alertas',
      '/reportes',
      '/backups',
      '/api/login',
      '/api/informes',
      '/api/alertas',
      '/api/reportes',
    ];
    for (const ruta of rutasProhibidas) {
      const res = await request.get(ruta);
      expect(res.status(), `La ruta fuera de alcance ${ruta} debe retornar 404`).toBe(404);
    }

    // 2. Auditoria de alcance exacto en P-01, P-02 y P-03
    await page.goto('/');
    await ejecutarBusquedaP1(page, seed.exp045.beneficiario.cedula);
    await expect(page.locator('thead th')).toHaveCount(6);

    await page.goto(`/expedientes/${seed.expMultiAtencion.num_expediente}`);
    await expect(getFiltroTipoAtencion(page)).toBeVisible();
    await expect(getFiltroFechaDesde(page)).toBeVisible();
    await expect(getNuevaAtencionControl(page)).toBeVisible();
    await expect(getActionControl(page, /Ver Detalle/i).first()).toBeVisible();

    // Verificar que no exista filtro adicional de estado_medida ni buscador secundario inventado en P-02
    const selectsP2 = await page.locator('select').count();
    expect(selectsP2).toBe(1);

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    await expect(page.getByText(/Paso 1/i).first()).toBeVisible();
    await expect(page.getByText(/Paso 2/i).first()).toBeVisible();
    await expect(page.getByText(/Paso 3/i).first()).toBeVisible();
    await expect(page.getByText(/Paso 4/i)).toHaveCount(0);

    // Verificar que al llegar a Paso 3 existe exactamente la casilla especificada
    await setFechaAtencionP3(page, '2026-12-01');
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Auditoria Paso 3');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: '2026-12-01',
      fecha_vencimiento: '2026-12-15',
      horas_otorgadas: 4,
      estado_medida: 'vigente',
    });
    await avanzarPasoP3(page);
    await expect(getCheckboxAdjuntarDoc(page)).toBeVisible();

    // 3. Cero emojis, presencia de iconos SVG y responsividad en P-01..P-05
    const pantallas = [
      '/',
      '/expedientes/EXP-2026-045',
      '/expedientes/EXP-2026-045/atenciones/nueva',
      '/atenciones/AT-101/certificacion',
      '/atenciones/AT-101',
    ];

    const viewports = [
      { width: 375, height: 812 },
      { width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const ruta of pantallas) {
        await page.goto(ruta);
        const resultado = await page.evaluate(() => {
          const texto = document.body.innerText || '';
          const emojiRegex = /\p{Extended_Pictographic}/gu;
          const emojis = texto.match(emojiRegex) || [];
          const svgs = document.querySelectorAll('svg').length;
          const sinDesborde =
            document.documentElement.scrollWidth <= document.documentElement.clientWidth;
          return { emojis, svgs, sinDesborde };
        });

        expect(
          resultado.emojis,
          `Se detectaron emojis en ${ruta} (${vp.width}px): ${resultado.emojis.join(', ')}`
        ).toEqual([]);
        expect(resultado.svgs, `Debe usar iconografia SVG en ${ruta}`).toBeGreaterThan(0);
        expect(
          resultado.sinDesborde,
          `Desbordamiento horizontal detectado en ${ruta} a ${vp.width}px`
        ).toBe(true);
      }
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    monitor.assertClean();
  });
});
