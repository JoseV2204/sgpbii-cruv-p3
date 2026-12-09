import fs from 'node:fs';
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
  resolveStoredUploadPath,
  shiftIsoDate,
} from '../helpers/db';
import {
  buildDocxFixture,
  buildJpgFixture,
  buildOversizedPdfFixture,
  buildPdfFixture,
  buildPngFixture,
  buildSpoofedPdfFixture,
} from '../helpers/fixtures';
import {
  MSG_ARCHIVO_INVALIDO,
  abrirFormularioDocumentoP5,
  attachErrorMonitors,
  agregarFilaMedidaP3,
  avanzarPasoP3,
  ejecutarBusquedaP1,
  expectRealValidationError,
  expectRowDocumentCount,
  getActionControl,
  getCheckboxAdjuntarDoc,
  getFiltroTipoAtencion,
  getNuevaAtencionControl,
  getSubmitAtencionButton,
  llenarCamposDocumentoMedico,
  llenarFilaMedidaP3,
  selectOptionMatching,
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

test.describe('F5 — Detalle de Atencion y Documentos Medicos (P-03 / P-05)', () => {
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

  test('T1-F3-04: Paso 3 en P-03 — Activacion de casilla y vista previa inmediata de JPG y PNG', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');

    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Prueba vista previa JPG y PNG en Paso 3');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: hoySql,
      fecha_vencimiento: shiftIsoDate(hoySql, 15),
      horas_otorgadas: 4,
    });
    await avanzarPasoP3(page);

    // Antes de activar casilla, campos medicos estan ocultos o deshabilitados
    const instInput = page
      .getByLabel(/instituci[oó]n.*emisora/i)
      .or(page.locator('input[name="institucion_emisora"], input[name="institucionEmisora"]'));
    if ((await instInput.count()) > 0) {
      await expect(instInput.first()).toBeHidden();
    }

    await getCheckboxAdjuntarDoc(page).check();
    await expect(instInput.first()).toBeVisible();

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(buildJpgFixture('evidencia.jpg'));
    const previewImg = page.locator('img[src^="blob:"], img[src^="data:"]').first();
    await expect(previewImg).toBeVisible();

    await fileInput.setInputFiles(buildPngFixture('carne_senadis.png'));
    await expect(previewImg).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F3-05: Paso 3 en P-03 — Vista previa inmediata de documento PDF valido (~1.2 MB)', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');

    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await setObservacionesP3(page, 'Prueba vista previa PDF en Paso 3');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);

    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: hoySql,
      fecha_vencimiento: shiftIsoDate(hoySql, 15),
      horas_otorgadas: 4,
    });
    await avanzarPasoP3(page);

    await getCheckboxAdjuntarDoc(page).check();
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(buildPdfFixture('certificado_valido.pdf'));

    const pdfPreview = page
      .locator(
        'iframe[src^="blob:"], iframe[src^="data:application/pdf"], embed[src^="blob:"], embed[src^="data:application/pdf"], object[data^="blob:"], object[data^="data:application/pdf"]'
      )
      .first();
    await expect(pdfPreview).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F5-01: Detalle completo de atenciones semilla AT-101, AT-102 y AT-103', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    for (const numAt of ['AT-101', 'AT-102', 'AT-103'] as const) {
      const esperado = seed.atencionesSeed[numAt];
      const res = await page.goto(`/atenciones/${numAt}`);
      expect(res?.status()).toBe(200);

      await expect(page.getByText(numAt).first()).toBeVisible();
      await expect(page.getByText(esperado.num_expediente).first()).toBeVisible();
      await expect(page.getByText(esperado.observaciones).first()).toBeVisible();
      await expect(page.getByText(new RegExp(esperado.tipo_atencion, 'i')).first()).toBeVisible();
    }

    monitor.assertClean();
  });

  test('T1-F5-02: Tabla de medidas en P-05 muestra dias_vigencia calculado en SQL', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const dbData = await getAtencionConMedidasSql(pool, 'AT-101');
    expect(dbData.medidas.length).toBeGreaterThanOrEqual(1);

    const apiRes = await request.get('/api/atenciones/AT-101');
    expect(apiRes.status()).toBe(200);
    const apiJson = await apiRes.json();

    await page.goto('/atenciones/AT-101');
    for (const m of dbData.medidas) {
      const mApi = apiJson.medidas.find(
        (x: { cod_medida: string; dias_vigencia: number }) => x.cod_medida === m.cod_medida
      );
      expect(mApi.dias_vigencia).toBe(Number(m.dias_vigencia));
      await expect(page.getByText(m.nombre_medida).first()).toBeVisible();
      await expect(page.getByText(new RegExp(`\\b${m.dias_vigencia}\\b`)).first()).toBeVisible();
    }

    monitor.assertClean();
  });

  test('T1-F5-03: Vista previa funcional de documento medico semilla existente en P-05', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const doc = seed.documentoSeed;

    await page.goto(`/atenciones/${doc.num_atencion}`);
    await expect(page.getByText(doc.institucion_emisora).first()).toBeVisible();
    await expect(page.getByText(doc.diagnostico_certificado).first()).toBeVisible();

    const previewEl = page
      .locator(
        'iframe[src*="/api/documentos/"], iframe[src*="/uploads/"], embed[src*="/uploads/"], object[data*="/uploads/"], img[src*="/api/documentos/"], img[src*="/uploads/"]'
      )
      .first();
    if ((await previewEl.count()) === 0) {
      const verBtn = page.getByRole('button', { name: /vista previa|ver documento/i }).first();
      if ((await verBtn.count()) > 0) {
        await verBtn.click();
      }
    }
    await expect(previewEl).toBeVisible();

    monitor.assertClean();
  });

  test('T1-F5-04: Descarga real de documento medico con Content-Disposition attachment y bytes identicos', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const doc = seed.documentoSeed;

    const apiRes = await request.get(`/api/documentos/${doc.num_documento}/archivo?download=1`);
    expect(apiRes.status()).toBe(200);
    const contentType = apiRes.headers()['content-type'] || '';
    const contentDisp = apiRes.headers()['content-disposition'] || '';
    expect(contentType).toMatch(/application\/pdf|image\/jpeg|image\/png/);
    expect(contentDisp.toLowerCase()).toContain('attachment');

    const apiBytes = await apiRes.body();
    expect(apiBytes.length).toBeGreaterThan(0);

    const diskPath = resolveStoredUploadPath(doc.archivo_adjunto);
    if (diskPath && fs.existsSync(diskPath)) {
      const diskBytes = fs.readFileSync(diskPath);
      expect(apiBytes.equals(diskBytes)).toBe(true);
    }

    await page.goto(`/atenciones/${doc.num_atencion}`);
    const downloadControl = getActionControl(page, /descargar/i).first();
    await expect(downloadControl).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await downloadControl.click();
    const download = await downloadPromise;
    const savedPath = await download.path();
    expect(savedPath).not.toBeNull();
    if (savedPath) {
      expect(fs.statSync(savedPath).size).toBeGreaterThan(0);
    }

    monitor.assertClean();
  });

  test('T1-F5-05: Carga adicional de documento medico sobre atencion existente (AT-102) en P-05', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      await page.goto('/atenciones/AT-102');
      await abrirFormularioDocumentoP5(page);

      await llenarCamposDocumentoMedico(page, {
        institucion_emisora: 'MINSA',
        tipo_documento: 'epicrisis',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Control médico ambulatorio',
      });

      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles(buildPdfFixture('epicrisis_extra.pdf', 150_000));
      await expect(
        page
          .locator(
            'iframe[src^="blob:"], iframe[src^="data:application/pdf"], embed[src^="blob:"], embed[src^="data:application/pdf"], object[data^="blob:"], object[data^="data:application/pdf"]'
          )
          .first()
      ).toBeVisible();

      const postPromise = page.waitForResponse(
        (res) =>
          res.url().includes('/api/atenciones/AT-102/documentos') &&
          res.request().method() === 'POST'
      );
      await page.getByRole('button', { name: /adjuntar|guardar documento|subir/i }).first().click();
      const postRes = await postPromise;
      expect(postRes.status()).toBe(201);
      const postJson = await postRes.json();
      const numDocumento = postJson.documento?.num_documento;
      expect(numDocumento).toBeTruthy();
      tracker.documentos.push(numDocumento);

      await expect(page.getByText('Control médico ambulatorio').first()).toBeVisible();

      const dbData = await getAtencionConMedidasSql(pool, 'AT-102');
      const nuevoDoc = dbData.documentos.find((d) => d.num_documento === numDocumento);
      expect(nuevoDoc).toBeDefined();
      const absPath = nuevoDoc ? resolveStoredUploadPath(nuevoDoc.archivo_adjunto) : null;
      expect(absPath && fs.existsSync(absPath)).toBe(true);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T1-F5-06: Botones Imprimir constancia -> P-04 y Volver -> P-02 desde P-05', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const numExp = seed.atencionesSeed['AT-101'].num_expediente;

    await page.goto('/atenciones/AT-101');
    await getActionControl(page, /Imprimir constancia/i).first().click();
    await expect(page).toHaveURL(/\/atenciones\/AT-101\/certificacion$/);

    await page.goto('/atenciones/AT-101');
    await getActionControl(page, /^Volver/i).first().click();
    await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}$`));

    monitor.assertClean();
  });

  test('T2-F3-08: CP-03 Oficial en P-03 — .docx, PDF > 5 MB y campos requeridos vacios', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antesCounts = await getMutableTableCounts(pool);
    const antesFiles = listUploadedFilenames();

    await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
    // Paso 1 con observaciones vacio debe bloquear avance
    await setFechaAtencionP3(page, hoySql);
    await setTipoAtencionP3(page, 'seguimiento');
    await avanzarPasoP3(page);
    await expectRealValidationError(
      page,
      /es obligatori|campo obligatori|debe ingresar|debe completar|no puede estar vac[ií]o|campo requerido|inv[aá]lid/i,
      'textarea[name="observaciones"]'
    );
    await expect(
      page.locator('select[name*="cod_medida"], select[name*="codMedida"]')
    ).toBeHidden();

    // Completar Paso 1 y Paso 2
    await setObservacionesP3(page, 'Prueba CP-03 en P-03');
    await setRequiereCertificacionP3(page, 1);
    await avanzarPasoP3(page);
    await llenarFilaMedidaP3(page, 0, {
      cod_medida: 'MED-01',
      fecha_inicio: hoySql,
      fecha_vencimiento: shiftIsoDate(hoySql, 15),
      horas_otorgadas: 4,
    });
    await avanzarPasoP3(page);

    await getCheckboxAdjuntarDoc(page).check();
    const fileInput = page.locator('input[type="file"]').first();

    // 1. Subir .docx en UI (rechazo al seleccionar o al intentar guardar)
    await fileInput.setInputFiles(buildDocxFixture('informe.docx'));
    const msgDocx = page.getByText(MSG_ARCHIVO_INVALIDO, { exact: false }).first();
    if (!(await msgDocx.isVisible().catch(() => false))) {
      await getSubmitAtencionButton(page).click();
    }
    await expect(msgDocx).toBeVisible();

    // 2. Subir PDF > 5 MB en UI (rechazo al seleccionar o al intentar guardar)
    await fileInput.setInputFiles(buildOversizedPdfFixture('pesado_6mb.pdf'));
    const msgPdf = page.getByText(MSG_ARCHIVO_INVALIDO, { exact: false }).first();
    if (!(await msgPdf.isVisible().catch(() => false))) {
      await getSubmitAtencionButton(page).click();
    }
    await expect(msgPdf).toBeVisible();

    // 3. Campos de texto vacios en Paso 3
    await fileInput.setInputFiles(buildPngFixture('valido.png'));
    await getSubmitAtencionButton(page).click();
    await expectRealValidationError(
      page,
      /es obligatori|campo obligatori|debe ingresar|debe completar|no puede estar vac[ií]o|campo requerido|inv[aá]lid/i,
      'input[name="institucion_emisora"], input[name="institucionEmisora"], input[name="diagnostico_certificado"], textarea[name="diagnostico_certificado"]'
    );
    await expect(page).toHaveURL(/\/expedientes\/EXP-2026-045\/atenciones\/nueva$/);

    // 4. Validacion espejo en API para .docx y PDF > 5 MB
    const medidasValidas = JSON.stringify([
      {
        cod_medida: 'MED-01',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 15),
        horas_otorgadas: 4,
        estado_medida: 'vigente',
      },
    ]);

    for (const fixture of [buildDocxFixture('informe.docx'), buildOversizedPdfFixture('pesado_6mb.pdf')]) {
      const apiRes = await request.post('/api/atenciones', {
        multipart: {
          num_expediente: 'EXP-2026-045',
          fecha_atencion: hoySql,
          tipo_atencion: 'seguimiento',
          observaciones: 'CP-03 API directo',
          requiere_certificacion: '1',
          medidas: medidasValidas,
          adjuntar_documento: 'true',
          institucion_emisora: 'CSS',
          tipo_documento: 'certificado médico',
          fecha_emision: hoySql,
          diagnostico_certificado: 'Prueba rechazo archivo',
          archivo: fixture,
        },
      });
      expect(apiRes.status()).toBe(400);
      expect(JSON.stringify(await apiRes.json())).toContain(MSG_ARCHIVO_INVALIDO);
    }

    expect(await getMutableTableCounts(pool)).toEqual(antesCounts);
    expect(listUploadedFilenames()).toEqual(antesFiles);
    monitor.assertClean();
  });

  test('T2-F5-01: CP-03 Oficial en P-05 — .docx y PDF > 5 MB rechazados en cliente y servidor', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antesCounts = await getMutableTableCounts(pool);
    const antesFiles = listUploadedFilenames();

    await page.goto('/atenciones/AT-101');
    await abrirFormularioDocumentoP5(page);
    await llenarCamposDocumentoMedico(page, {
      institucion_emisora: 'CSS',
      tipo_documento: 'certificado médico',
      fecha_emision: hoySql,
      diagnostico_certificado: 'Intento archivo invalido en P-05',
    });

    const btnAdjuntarP5 = page.getByRole('button', { name: /adjuntar|guardar documento|subir/i }).first();
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(buildDocxFixture('informe.docx'));
    const msgDocx = page.getByText(MSG_ARCHIVO_INVALIDO, { exact: false }).first();
    if (!(await msgDocx.isVisible().catch(() => false))) {
      await btnAdjuntarP5.click();
    }
    await expect(msgDocx).toBeVisible();

    await fileInput.setInputFiles(buildOversizedPdfFixture('pesado_6mb.pdf'));
    const msgPdf = page.getByText(MSG_ARCHIVO_INVALIDO, { exact: false }).first();
    if (!(await msgPdf.isVisible().catch(() => false))) {
      await btnAdjuntarP5.click();
    }
    await expect(msgPdf).toBeVisible();

    for (const fixture of [buildDocxFixture('informe.docx'), buildOversizedPdfFixture('pesado_6mb.pdf')]) {
      const apiRes = await request.post('/api/atenciones/AT-101/documentos', {
        multipart: {
          institucion_emisora: 'CSS',
          tipo_documento: 'certificado médico',
          fecha_emision: hoySql,
          diagnostico_certificado: 'Rechazo API P-05',
          archivo: fixture,
        },
      });
      expect(apiRes.status()).toBe(400);
      expect(JSON.stringify(await apiRes.json())).toContain(MSG_ARCHIVO_INVALIDO);
    }

    expect(await getMutableTableCounts(pool)).toEqual(antesCounts);
    expect(listUploadedFilenames()).toEqual(antesFiles);
    monitor.assertClean();
  });

  test('T2-F5-02: Archivo con extension falsa (magic bytes MZ renombrado a .pdf) rechazado HTTP 400', async ({
    request,
  }) => {
    const antesCounts = await getMutableTableCounts(pool);
    const antesFiles = listUploadedFilenames();

    const apiRes = await request.post('/api/atenciones/AT-101/documentos', {
      multipart: {
        institucion_emisora: 'CSS',
        tipo_documento: 'certificado médico',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Prueba magic bytes',
        archivo: buildSpoofedPdfFixture('falso.pdf'),
      },
    });
    expect(apiRes.status()).toBe(400);
    expect(JSON.stringify(await apiRes.json())).toContain(MSG_ARCHIVO_INVALIDO);

    expect(await getMutableTableCounts(pool)).toEqual(antesCounts);
    expect(listUploadedFilenames()).toEqual(antesFiles);
  });

  test('T2-F5-03: Campos obligatorios vacios o fecha_emision futura en P-05 rechazados', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const antesCounts = await getMutableTableCounts(pool);
    const fechaFutura = shiftIsoDate(hoySql, 3);

    await page.goto('/atenciones/AT-101');
    await abrirFormularioDocumentoP5(page);
    const btnAdjuntarP5 = page.getByRole('button', { name: /adjuntar|guardar documento|subir/i }).first();
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(buildPngFixture('valido.png'));

    let post201Disparado = false;
    const onPostDoc = (res: import('@playwright/test').Response) => {
      if (
        res.url().includes('/api/atenciones/AT-101/documentos') &&
        res.request().method() === 'POST' &&
        res.status() === 201
      ) {
        post201Disparado = true;
      }
    };
    page.on('response', onPostDoc);
    try {
      await btnAdjuntarP5.click();
      await expectRealValidationError(
        page,
        /es obligatori|campo obligatori|debe ingresar|debe completar|no puede estar vac[ií]o|campo requerido|inv[aá]lid/i,
        'input[name="institucion_emisora"], input[name="institucionEmisora"], input[name="diagnostico_certificado"], textarea[name="diagnostico_certificado"]'
      );

      await llenarCamposDocumentoMedico(page, {
        institucion_emisora: 'MINSA',
        tipo_documento: 'epicrisis',
        fecha_emision: fechaFutura,
        diagnostico_certificado: 'Fecha futura P-05',
      });
      await btnAdjuntarP5.click();
      await expectRealValidationError(
        page,
        /futura|posterior a la fecha actual|no puede ser posterior|mayor a hoy|inv[aá]lid/i,
        'input[name="fecha_emision"], input[name="fechaEmision"]'
      );
      expect(post201Disparado).toBe(false);
    } finally {
      page.off('response', onPostDoc);
    }

    const apiRes = await request.post('/api/atenciones/AT-101/documentos', {
      multipart: {
        institucion_emisora: 'MINSA',
        tipo_documento: 'epicrisis',
        fecha_emision: fechaFutura,
        diagnostico_certificado: 'Fecha futura API P-05',
        archivo: buildPngFixture('valido.png'),
      },
    });
    expect(apiRes.status()).toBe(400);

    expect(await getMutableTableCounts(pool)).toEqual(antesCounts);
    monitor.assertClean();
  });

  test('T2-F5-04: Atencion inexistente AT-99999 en P-05 retorna HTTP 404 y error controlado', async ({
    page,
    request,
  }) => {
    const monitor = attachErrorMonitors(page);
    const getRes = await request.get('/api/atenciones/AT-99999');
    expect(getRes.status()).toBe(404);
    expect((await getRes.json()).error).toMatch(/no encontrada/i);

    const postRes = await request.post('/api/atenciones/AT-99999/documentos', {
      multipart: {
        institucion_emisora: 'CSS',
        tipo_documento: 'certificado médico',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Atencion inexistente',
        archivo: buildPngFixture('valido.png'),
      },
    });
    expect(postRes.status()).toBe(404);

    await page.goto('/atenciones/AT-99999');
    await expect(page.getByText(/no encontrada|no existe/i).first()).toBeVisible();
    await expect(getActionControl(page, /volver|inicio/i).first()).toBeVisible();

    monitor.assertClean();
  });

  test('T2-F5-05: Descarga de num_documento inexistente DOC-99999 retorna HTTP 404 controlado', async ({
    request,
  }) => {
    const res = await request.get('/api/documentos/DOC-99999/archivo?download=1');
    expect(res.status()).toBe(404);
    const texto = await res.text();
    expect(texto).not.toContain('Error:');
    expect(texto).not.toContain('node_modules');
  });

  test('T3-03: CP-02 Oficial End-to-End — EXP-2026-088 + certificado.pdf (1.2 MB) en disco, MySQL y vista previa P-05', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      await page.goto('/expedientes/EXP-2026-088');
      await getNuevaAtencionControl(page).click();
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-088\/atenciones\/nueva$/);

      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'seguimiento');
      await setObservacionesP3(page, 'CP-02 Registro con certificado medico PDF 1.2 MB');
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-02',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 30),
        horas_otorgadas: 6,
        estado_medida: 'vigente',
      });
      await avanzarPasoP3(page);

      await getCheckboxAdjuntarDoc(page).check();
      await llenarCamposDocumentoMedico(page, {
        institucion_emisora: 'CSS',
        tipo_documento: 'certificado médico',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Reposo médico por cuadro agudo',
      });

      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles(buildPdfFixture('certificado.pdf', 1_258_291));
      await expect(
        page
          .locator(
            'iframe[src^="blob:"], iframe[src^="data:application/pdf"], embed[src^="blob:"], embed[src^="data:application/pdf"], object[data^="blob:"], object[data^="data:application/pdf"]'
          )
          .first()
      ).toBeVisible();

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

      // Volver a P-02 y verificar conteo = 1 y navegar a P-05
      await getActionControl(page, /^Volver/i).first().click();
      await expect(page).toHaveURL(/\/expedientes\/EXP-2026-088$/);
      const filaNueva = page.getByRole('row', { name: new RegExp(numAt, 'i') });
      await expect(filaNueva).toBeVisible();
      await expectRowDocumentCount(filaNueva, 1);

      await getActionControl(filaNueva, /Ver Detalle/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}$`));
      await expect(page.getByText('CSS').first()).toBeVisible();
      await expect(page.getByText('Reposo médico por cuadro agudo').first()).toBeVisible();
      await page.getByRole('button', { name: /vista previa|ver documento/i }).first().click();
      await expect(
        page
          .locator(
            'iframe[src*="/api/documentos/"], iframe[src*="/uploads/"], embed[src*="/uploads/"], object[data*="/uploads/"]'
          )
          .first()
      ).toBeVisible();

      // Verificacion directa en MySQL y disco
      const dbData = await getAtencionConMedidasSql(pool, numAt);
      expect(dbData.atencion).not.toBeNull();
      expect(dbData.medidas.length).toBeGreaterThanOrEqual(1);
      expect(dbData.documentos.length).toBe(1);
      const absPath = resolveStoredUploadPath(dbData.documentos[0].archivo_adjunto);
      expect(absPath && fs.existsSync(absPath)).toBe(true);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T3-05: Registro con requiere_certificacion=0 -> adjunto diferido JPG en P-05 -> constancia P-04', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();

    try {
      await page.goto('/expedientes/EXP-2026-045/atenciones/nueva');
      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'primera vez');
      await setObservacionesP3(page, 'T3-05 Sin certificacion inicial ni adjunto');
      await setRequiereCertificacionP3(page, 0);
      await avanzarPasoP3(page);

      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-03',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 20),
        horas_otorgadas: 5,
      });
      await avanzarPasoP3(page);
      const postAtPromise = page.waitForResponse(
        (res) => res.url().endsWith('/api/atenciones') && res.request().method() === 'POST'
      );
      await getSubmitAtencionButton(page).click();
      const postAtRes = await postAtPromise;
      expect(postAtRes.status()).toBe(201);
      const postAtJson = await postAtRes.json().catch(() => null);
      if (postAtJson?.num_atencion) {
        tracker.atenciones.push(postAtJson.num_atencion);
      }

      await expect(page).toHaveURL(/\/atenciones\/[^/]+\/certificacion$/);
      const numAt = extraerNumAtencionDeUrl(page.url());
      if (!tracker.atenciones.includes(numAt)) {
        tracker.atenciones.push(numAt);
      }

      await getActionControl(page, /^Volver/i).first().click();
      const fila = page.getByRole('row', { name: new RegExp(numAt, 'i') });
      await expectRowDocumentCount(fila, 0);
      const dbAntesDoc = await getAtencionConMedidasSql(pool, numAt);
      expect(dbAntesDoc.documentos.length).toBe(0);

      await getActionControl(fila, /Ver Detalle/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}$`));

      // Adjuntar JPG diferido en P-05
      await abrirFormularioDocumentoP5(page);
      await llenarCamposDocumentoMedico(page, {
        institucion_emisora: 'MINSA',
        tipo_documento: 'certificado médico',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Constancia de respaldo diferida JPG',
      });
      await page.locator('input[type="file"]').first().setInputFiles(buildJpgFixture('respaldo.jpg'));
      const postDocPromise = page.waitForResponse(
        (res) =>
          res.url().includes(`/api/atenciones/${numAt}/documentos`) &&
          res.request().method() === 'POST'
      );
      await page.getByRole('button', { name: /adjuntar|guardar documento|subir/i }).first().click();
      const postDocRes = await postDocPromise;
      expect(postDocRes.status()).toBe(201);
      const postDocJson = await postDocRes.json().catch(() => null);
      if (postDocJson?.documento?.num_documento) {
        tracker.documentos.push(postDocJson.documento.num_documento);
      }

      await expect(page.getByText('Constancia de respaldo diferida JPG').first()).toBeVisible();
      await page.getByRole('button', { name: 'Vista previa' }).first().click();
      await expect(page.locator('dialog[open]')).toBeVisible();
      await expect(
        page.locator('dialog[open] img[src*="/api/documentos/"], dialog[open] img[src*="/uploads/"]').first()
      ).toBeVisible();
      await page.locator('dialog[open]').getByRole('button', { name: /cerrar vista previa/i }).click();

      // Confirmar en MySQL y en P-02 el conteo actualizado = 1 y emision de constancia en P-04
      const dbDespuesDoc = await getAtencionConMedidasSql(pool, numAt);
      expect(dbDespuesDoc.documentos.length).toBe(1);

      await getActionControl(page, /^Volver/i).first().click();
      const filaActualizada = page.getByRole('row', { name: new RegExp(numAt, 'i') });
      await expectRowDocumentCount(filaActualizada, 1);

      await page.goto(`/atenciones/${numAt}`);
      await getActionControl(page, /Imprimir constancia/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}/certificacion$`));
      await expect(page.getByText('Universidad de Panamá').first()).toBeVisible();

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T4-01: Escenario real — Jornada de crisis estudiantil con 2 medidas y carne SENADIS PNG', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();
    const { num_expediente, beneficiario } = seed.expEstudianteActivo;

    try {
      await page.goto('/');
      const elapsed = await ejecutarBusquedaP1(page, beneficiario.primer_nombre);
      expect(elapsed).toBeLessThan(2000);

      const filaExp = page.getByRole('row', { name: new RegExp(num_expediente, 'i') });
      await expect(filaExp).toBeVisible();
      const linkExp = filaExp.getByRole('link').first();
      if ((await linkExp.count()) > 0) {
        await linkExp.click();
      } else {
        await filaExp.click();
      }
      await expect(page).toHaveURL(new RegExp(`/expedientes/${num_expediente}$`));

      await getNuevaAtencionControl(page).click();
      await setFechaAtencionP3(page, hoySql);
      await setTipoAtencionP3(page, 'crisis');
      await setObservacionesP3(
        page,
        'Intervención en crisis por situación familiar y ajuste académico'
      );
      await setRequiereCertificacionP3(page, 1);
      await avanzarPasoP3(page);

      await llenarFilaMedidaP3(page, 0, {
        cod_medida: 'MED-02',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 30),
        horas_otorgadas: 6,
      });
      await agregarFilaMedidaP3(page);
      await llenarFilaMedidaP3(page, 1, {
        cod_medida: 'MED-03',
        fecha_inicio: hoySql,
        fecha_vencimiento: shiftIsoDate(hoySql, 45),
        horas_otorgadas: 4,
      });
      await avanzarPasoP3(page);

      await getCheckboxAdjuntarDoc(page).check();
      await llenarCamposDocumentoMedico(page, {
        institucion_emisora: 'SENADIS',
        tipo_documento: 'carné SENADIS',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Condición certificada para adecuación institucional',
      });
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles(buildPngFixture('carne_senadis.png'));
      await expect(page.locator('img[src^="blob:"], img[src^="data:"]').first()).toBeVisible();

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

      await expect(page.getByText('Universidad de Panamá').first()).toBeVisible();
      await expect(page.getByText(beneficiario.cedula).first()).toBeVisible();
      const filaMed02 = page.locator('table').getByRole('row', { name: /MED-02/i }).first();
      await expect(filaMed02).toBeVisible();
      await expect(
        filaMed02.locator('td').filter({ hasText: /^\s*6(\s*(h|hrs|horas?))?\s*$/i }).first()
      ).toBeVisible();
      const filaMed03 = page.locator('table').getByRole('row', { name: /MED-03/i }).first();
      await expect(filaMed03).toBeVisible();
      await expect(
        filaMed03.locator('td').filter({ hasText: /^\s*4(\s*(h|hrs|horas?))?\s*$/i }).first()
      ).toBeVisible();

      // Verificar en MySQL y en P-02
      const dbData = await getAtencionConMedidasSql(pool, numAt);
      expect(dbData.atencion?.tipo_atencion).toBe('crisis');
      expect(dbData.medidas.length).toBe(2);
      expect(dbData.documentos.length).toBe(1);

      await getActionControl(page, /^Volver/i).first().click();
      const filaNueva = page.getByRole('row', { name: new RegExp(numAt, 'i') });
      await expect(filaNueva).toBeVisible();
      await expectRowDocumentCount(filaNueva, 1);

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });

  test('T4-02: Escenario real — Seguimiento con filtro, adjunto diferido epicrisis PDF, descarga y constancia P-04', async ({
    page,
  }) => {
    const monitor = attachErrorMonitors(page);
    const tracker = createCleanupTracker();
    const numExp = seed.expMultiAtencion.num_expediente;
    const cedula =
      numExp === seed.exp045.num_expediente
        ? seed.exp045.beneficiario.cedula
        : (
            await pool.query<Array<import('mysql2/promise').RowDataPacket & { cedula: string }>>(
              'SELECT cedula FROM EXPEDIENTE WHERE num_expediente = ?',
              [numExp]
            )
          )[0][0].cedula;

    try {
      await page.goto('/');
      await ejecutarBusquedaP1(page, cedula.slice(0, 5));
      const filaExp = page.getByRole('row', { name: new RegExp(numExp, 'i') });
      const linkExp = filaExp.getByRole('link').first();
      if ((await linkExp.count()) > 0) {
        await linkExp.click();
      } else {
        await filaExp.click();
      }
      await expect(page).toHaveURL(new RegExp(`/expedientes/${numExp}$`));

      const tipoFiltro = seed.expMultiAtencion.tipos_disponibles.includes('seguimiento')
        ? 'seguimiento'
        : seed.expMultiAtencion.tipos_disponibles[0];
      const waitFilter = page
        .waitForResponse(
          (res) =>
            res.url().includes(`/api/expedientes/${numExp}`) && res.request().method() === 'GET',
          { timeout: 3_000 }
        )
        .catch(() => null);
      await selectOptionMatching(getFiltroTipoAtencion(page), tipoFiltro);
      await waitFilter;

      const primeraFila = page.locator('tbody tr').first();
      await expect(primeraFila).toBeVisible();
      const textoFila = await primeraFila.innerText();
      const matchAt = /AT-[\w-]+/.exec(textoFila);
      const numAt = matchAt ? matchAt[0] : seed.atencionesSeed['AT-101'].num_atencion;

      await getActionControl(primeraFila, /Ver Detalle/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}$`));

      await abrirFormularioDocumentoP5(page);
      await llenarCamposDocumentoMedico(page, {
        institucion_emisora: 'Hospital Regional Dr. Luis Chicho Fábrega',
        tipo_documento: 'epicrisis',
        fecha_emision: hoySql,
        diagnostico_certificado: 'Seguimiento clinico documentado con epicrisis',
      });
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles(buildPdfFixture('epicrisis_cruv.pdf', 180_000));

      const postPromise = page.waitForResponse(
        (res) =>
          res.url().includes(`/api/atenciones/${numAt}/documentos`) &&
          res.request().method() === 'POST'
      );
      await page.getByRole('button', { name: /adjuntar|guardar documento|subir/i }).first().click();
      const postRes = await postPromise;
      expect(postRes.status()).toBe(201);
      const postJson = await postRes.json();
      const numDoc = postJson.documento.num_documento;
      tracker.documentos.push(numDoc);

      await expect(page.getByText('Hospital Regional Dr. Luis Chicho Fábrega').first()).toBeVisible();

      // Descargar el documento recien subido y verificar firma PDF real
      const dlPromise = page.waitForEvent('download');
      const docItem = page
        .locator('tr, li, article, div')
        .filter({ hasText: 'Hospital Regional Dr. Luis Chicho Fábrega' })
        .filter({
          has: page
            .getByRole('link', { name: /descargar/i })
            .or(page.getByRole('button', { name: /descargar/i })),
        })
        .last();
      await getActionControl(docItem, /descargar/i).first().click();
      const dl = await dlPromise;
      const dlPath = await dl.path();
      expect(dlPath).not.toBeNull();
      if (dlPath) {
        const bytes = fs.readFileSync(dlPath);
        expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
      }

      await getActionControl(page, /Imprimir constancia/i).first().click();
      await expect(page).toHaveURL(new RegExp(`/atenciones/${numAt}/certificacion$`));
      await expect(page.getByText('Universidad de Panamá').first()).toBeVisible();

      monitor.assertClean();
    } finally {
      await cleanupCreatedRecords(pool, tracker);
    }
  });
});
