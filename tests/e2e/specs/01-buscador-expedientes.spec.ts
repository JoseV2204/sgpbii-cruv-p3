import { expect, test } from '@playwright/test';
import { Pool } from 'mysql2/promise';
import { SeedContext, createE2eDbPool, discoverSeedContext } from '../helpers/db';
import {
  MSG_SIN_RESULTADOS,
  attachErrorMonitors,
  ejecutarBusquedaP1,
  getBuscadorInput,
} from '../helpers/selectors';

test.describe('F1 — Buscador de Expedientes (P-01)', () => {
  let pool: Pool;
  let seed: SeedContext;

  test.beforeAll(async () => {
    pool = createE2eDbPool();
    seed = await discoverSeedContext(pool);
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('T1-F1-01: Busqueda por cedula exacta de EXP-2026-045 en menos de 2 segundos', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const cedula = seed.exp045.beneficiario.cedula;
    const elapsedMs = await ejecutarBusquedaP1(page, cedula);
    expect(elapsedMs).toBeLessThan(2000);

    const fila = page.getByRole('row', { name: new RegExp(seed.exp045.num_expediente, 'i') });
    await expect(fila).toBeVisible();
    await expect(fila).toContainText(cedula);
    await expect(fila).toContainText(seed.exp045.beneficiario.primer_nombre);
    await expect(fila).toContainText(seed.exp045.beneficiario.primer_apellido);

    const apiRes = await request.get(`/api/expedientes?q=${encodeURIComponent(cedula)}`);
    expect(apiRes.status()).toBe(200);
    const body = await apiRes.json();
    expect(Array.isArray(body.expedientes)).toBe(true);
    expect(
      body.expedientes.some(
        (e: { num_expediente: string; cedula: string }) =>
          e.num_expediente === 'EXP-2026-045' && e.cedula === cedula
      )
    ).toBe(true);

    monitor.assertClean();
  });

  test('T1-F1-02: Busqueda por cedula parcial encuentra EXP-2026-088', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const cedula088 = seed.exp088.beneficiario.cedula;
    const parcial = cedula088.slice(0, Math.min(5, cedula088.length));
    await ejecutarBusquedaP1(page, parcial);

    const fila = page.getByRole('row', { name: new RegExp(seed.exp088.num_expediente, 'i') });
    await expect(fila).toBeVisible();
    await expect(fila).toContainText(seed.exp088.beneficiario.primer_apellido);

    monitor.assertClean();
  });

  test('T1-F1-03: Busqueda por primer_nombre del titular de EXP-2026-045', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const nombre = seed.exp045.beneficiario.primer_nombre;
    await ejecutarBusquedaP1(page, nombre);

    await expect(
      page.getByRole('row', { name: new RegExp(seed.exp045.num_expediente, 'i') })
    ).toBeVisible();
    const filas = page.locator('tbody tr');
    const count = await filas.count();
    expect(count).toBeGreaterThanOrEqual(1);

    for (let i = 0; i < count; i++) {
      const texto = await filas.nth(i).innerText();
      expect(texto.toLowerCase()).toContain(nombre.toLowerCase());
    }

    monitor.assertClean();
  });

  test('T1-F1-04: Busqueda por primer_apellido del titular de EXP-2026-088', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const apellido = seed.exp088.beneficiario.primer_apellido;
    await ejecutarBusquedaP1(page, apellido);

    await expect(
      page.getByRole('row', { name: new RegExp(seed.exp088.num_expediente, 'i') })
    ).toBeVisible();

    const apiRes = await request.get(`/api/expedientes?q=${encodeURIComponent(apellido)}`);
    expect(apiRes.status()).toBe(200);
    const body = await apiRes.json();
    expect(
      body.expedientes.some(
        (e: { num_expediente: string; primer_apellido: string }) =>
          e.num_expediente === 'EXP-2026-088' &&
          e.primer_apellido.toLowerCase() === apellido.toLowerCase()
      )
    ).toBe(true);

    monitor.assertClean();
  });

  test('T1-F1-05: Verificacion de exactamente 6 columnas especificadas en tabla P-01', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    await ejecutarBusquedaP1(page, seed.exp045.beneficiario.cedula);
    const headers = page.locator('thead th');
    await expect(headers).toHaveCount(6);

    const headerTexts = (await headers.allInnerTexts()).map((h) => h.trim().toLowerCase());
    const joined = headerTexts.join(' | ');
    expect(joined).toMatch(/nombre/);
    expect(joined).toMatch(/apellido/);
    expect(joined).toMatch(/c[eé]dula/);
    expect(joined).toMatch(/poblaci[oó]n/);
    expect(joined).toMatch(/expediente/);
    expect(joined).toMatch(/estado/);

    // Verificar contrato JSON exacto sin campos inventados
    const apiRes = await request.get(
      `/api/expedientes?q=${encodeURIComponent(seed.exp045.beneficiario.cedula)}`
    );
    expect(apiRes.status()).toBe(200);
    const body = await apiRes.json();
    expect(body.expedientes.length).toBeGreaterThanOrEqual(1);
    const keys = Object.keys(body.expedientes[0]).sort();
    expect(keys).toEqual(
      ['cedula', 'estado', 'num_expediente', 'primer_apellido', 'primer_nombre', 'tipo_poblacion'].sort()
    );

    monitor.assertClean();
  });

  test('T1-F1-06: Seleccion de expediente navega de P-01 a P-02', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    await ejecutarBusquedaP1(page, seed.exp045.beneficiario.cedula);
    const fila = page.getByRole('row', { name: /EXP-2026-045/i });
    await expect(fila).toBeVisible();

    const enlace = fila.getByRole('link').first();
    if ((await enlace.count()) > 0) {
      await enlace.click();
    } else {
      await fila.click();
    }

    await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045$/);
    await expect(page.getByText('EXP-2026-045').first()).toBeVisible();
    await expect(page.getByText(seed.exp045.beneficiario.cedula).first()).toBeVisible();

    monitor.assertClean();
  });

  test('T2-F1-01: CP-06 Oficial — Cedula inexistente 9-999-9999 responde en < 2 s con mensaje exacto', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const start = Date.now();
    await ejecutarBusquedaP1(page, '9-999-9999');
    await expect(page.getByText(MSG_SIN_RESULTADOS, { exact: false })).toBeVisible();
    const elapsedMs = Date.now() - start;

    expect(elapsedMs).toBeLessThan(2000);
    await expect(page.locator('tbody tr')).toHaveCount(0);

    const apiRes = await request.get('/api/expedientes?q=9-999-9999');
    expect(apiRes.status()).toBe(200);
    const body = await apiRes.json();
    expect(body.expedientes).toEqual([]);
    expect(body.message).toBe(MSG_SIN_RESULTADOS);

    monitor.assertClean();
  });

  test('T2-F1-02: Busqueda por nombre o apellido inexistente muestra mensaje exacto', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    await ejecutarBusquedaP1(page, 'XyzNoExisteNombre');
    await expect(page.getByText(MSG_SIN_RESULTADOS, { exact: false })).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(0);

    const apiRes = await request.get('/api/expedientes?q=XyzNoExisteNombre');
    expect(apiRes.status()).toBe(200);
    const body = await apiRes.json();
    expect(body.expedientes).toEqual([]);

    monitor.assertClean();
  });

  test('T2-F1-03: Espacios laterales trim y busqueda solo espacios sin errores', async ({ page }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const cedula = seed.exp045.beneficiario.cedula;
    await ejecutarBusquedaP1(page, `   ${cedula}   `);
    await expect(page.getByRole('row', { name: /EXP-2026-045/i })).toBeVisible();

    await ejecutarBusquedaP1(page, '   ');
    await expect(getBuscadorInput(page)).toBeVisible();

    monitor.assertClean();
  });

  test('T2-F1-04: Entradas especiales, comodines LIKE y payloads SQLi/XSS sin bypass ni 500', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    let dialogDisparado = false;
    page.on('dialog', async (dialog) => {
      dialogDisparado = true;
      await dialog.dismiss();
    });

    const payloads = ["' OR '1'='1", '%%%', "<script>alert('xss')</script>"];
    for (const payload of payloads) {
      await ejecutarBusquedaP1(page, payload);
      await expect(page.getByText(MSG_SIN_RESULTADOS, { exact: false })).toBeVisible();
      await expect(page.locator('tbody tr')).toHaveCount(0);

      const apiRes = await request.get(`/api/expedientes?q=${encodeURIComponent(payload)}`);
      expect(apiRes.status()).toBe(200);
      const body = await apiRes.json();
      expect(body.expedientes).toEqual([]);
    }

    expect(dialogDisparado).toBe(false);
    monitor.assertClean();
  });

  test('T2-F1-05: Busqueda insensible a mayusculas/minusculas y cadena larga > 100 chars', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/');

    const nombre = seed.exp045.beneficiario.primer_nombre;
    await ejecutarBusquedaP1(page, nombre.toLowerCase());
    await expect(page.getByRole('row', { name: /EXP-2026-045/i })).toBeVisible();

    await ejecutarBusquedaP1(page, nombre.toUpperCase());
    await expect(page.getByRole('row', { name: /EXP-2026-045/i })).toBeVisible();

    const cadenaLarga = 'A'.repeat(150);
    await ejecutarBusquedaP1(page, cadenaLarga);
    await expect(page.getByText(MSG_SIN_RESULTADOS, { exact: false })).toBeVisible();

    const sinDesbordamiento = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
    );
    expect(sinDesbordamiento).toBe(true);

    monitor.assertClean();
  });
});
