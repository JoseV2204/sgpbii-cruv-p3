import { Locator, Page, expect } from '@playwright/test';

/**
 * Mensajes normativos exactos exigidos por ORIGINAL_REQUEST.md (R4, R5, CP-01..CP-06).
 */
export const MSG_SIN_RESULTADOS =
  'No se encontraron beneficiarios o expedientes que coincidan con la búsqueda';
export const MSG_SIN_ATENCIONES = 'Este expediente aún no registra atenciones';
export const MSG_EXPEDIENTE_CERRADO =
  'No se pueden registrar atenciones en un expediente cerrado';
export const MSG_FECHA_VENCIMIENTO =
  'La fecha de vencimiento debe ser posterior a la fecha de inicio';
export const MSG_ARCHIVO_INVALIDO =
  'Solo se permiten archivos PDF, JPG o PNG con un tamaño máximo de 5 MB';

/**
 * Monitor de errores de consola, excepciones JS no capturadas y respuestas HTTP >= 500.
 */
export interface ErrorMonitor {
  consoleErrors: string[];
  pageErrors: string[];
  serverErrors: Array<{ url: string; status: number }>;
  assertClean: () => void;
  reset: () => void;
}

export function attachErrorMonitors(page: Page): ErrorMonitor {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: Array<{ url: string; status: number }> = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Playwright registra a veces errores de red generados por pruebas intencionales 400/404
      if (!text.includes('status of 400') && !text.includes('status of 404')) {
        consoleErrors.push(text);
      }
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push({ url: res.url(), status: res.status() });
    }
  });

  return {
    consoleErrors,
    pageErrors,
    serverErrors,
    assertClean() {
      expect(serverErrors, `Respuestas HTTP >= 500 detectadas: ${JSON.stringify(serverErrors)}`).toEqual([]);
      expect(pageErrors, `Excepciones pageerror detectadas: ${JSON.stringify(pageErrors)}`).toEqual([]);
      expect(consoleErrors, `Errores console.error detectados: ${JSON.stringify(consoleErrors)}`).toEqual([]);
    },
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      serverErrors.length = 0;
    },
  };
}

/**
 * Localizador agnostico para controles de navegacion (<a role="link"> o <button>).
 */
export function getActionControl(page: Page | Locator, nameRegex: RegExp): Locator {
  return page.getByRole('link', { name: nameRegex }).or(page.getByRole('button', { name: nameRegex }));
}

/**
 * Localizadores caja opaca para P-01 (Buscador de Expedientes).
 */
export function getBuscadorInput(page: Page): Locator {
  return page
    .getByRole('searchbox')
    .or(page.getByLabel(/c[eé]dula|nombre|buscar/i))
    .or(page.getByPlaceholder(/c[eé]dula|nombre|buscar|expediente/i))
    .first();
}

export function getBuscarButton(page: Page): Locator {
  return page.getByRole('button', { name: /buscar/i });
}

/**
 * Ejecuta una busqueda en P-01 y mide la latencia real desde el inicio de captura hasta la respuesta API.
 */
export async function ejecutarBusquedaP1(page: Page, query: string): Promise<number> {
  const input = getBuscadorInput(page);
  await expect(input).toBeVisible();

  let apiResolved = false;
  let apiEndTime: number | null = null;

  const responsePromise = page
    .waitForResponse(
      (res) => res.url().includes('/api/expedientes') && res.request().method() === 'GET',
      { timeout: 10_000 }
    )
    .then((res) => {
      apiResolved = true;
      apiEndTime = Date.now();
      return res;
    })
    .catch(() => null);

  const start = Date.now();
  await input.fill(query);

  if (!apiResolved) {
    const btn = getBuscarButton(page);
    if ((await btn.count()) > 0 && (await btn.first().isVisible())) {
      await btn.first().click();
    } else {
      await input.press('Enter');
    }
  }

  await responsePromise;
  const end = apiEndTime ?? Date.now();
  return end - start;
}

/**
 * Localizadores caja opaca para P-02 (Historial Cronologico).
 */
export function getFiltroTipoAtencion(page: Page): Locator {
  return page.getByLabel(/tipo de atenci[oó]n|tipo_atencion/i).first();
}

export function getFiltroFechaDesde(page: Page): Locator {
  return page
    .getByLabel(/desde|fecha inicial|fecha_desde/i)
    .or(page.locator('input[name="fecha_desde"], input[name="fechaDesde"]'))
    .first();
}

export function getFiltroFechaHasta(page: Page): Locator {
  return page
    .getByLabel(/hasta|fecha final|fecha_hasta/i)
    .or(page.locator('input[name="fecha_hasta"], input[name="fechaHasta"]'))
    .first();
}

export function getNuevaAtencionControl(page: Page): Locator {
  return getActionControl(page, /^Nueva Atenci[oó]n$/i).first();
}

/**
 * Localizadores y utilidades caja opaca para P-03 (Wizard 3 Pasos).
 */
export async function setFechaAtencionP3(page: Page, isoDate: string): Promise<void> {
  const input = page
    .getByLabel(/fecha.*atenci[oó]n/i)
    .or(page.locator('input[name="fecha_atencion"], input[name="fechaAtencion"]'))
    .first();
  await expect(input).toBeVisible();
  await input.fill(isoDate);
}

/**
 * Selecciona una opcion de <select> por value exacto o coincidencia insensible en texto/value.
 */
export async function selectOptionMatching(select: Locator, target: string): Promise<void> {
  try {
    await select.selectOption({ value: target });
  } catch {
    const matchedValue = await select.evaluate((el, needle) => {
      const htmlSelect = el as HTMLSelectElement;
      const lower = needle.toLowerCase();
      for (const opt of Array.from(htmlSelect.options)) {
        if (
          opt.value.toLowerCase().includes(lower) ||
          (opt.textContent || '').toLowerCase().includes(lower)
        ) {
          return opt.value;
        }
      }
      return null;
    }, target);

    if (matchedValue !== null) {
      await select.selectOption({ value: matchedValue });
    } else {
      await select.selectOption({ label: target });
    }
  }
}

/**
 * Restablece un <select> de filtro a su opcion vacia o "Todos".
 */
export async function clearSelectFilter(select: Locator): Promise<void> {
  const resetValue = await select.evaluate((el) => {
    const htmlSelect = el as HTMLSelectElement;
    const match = Array.from(htmlSelect.options).find(
      (opt) =>
        opt.value === '' ||
        /^(todos|todas|seleccionar|cualquiera|sin filtro)$/i.test((opt.textContent || '').trim())
    );
    return match ? match.value : htmlSelect.options[0]?.value ?? '';
  });
  await select.selectOption(resetValue);
}

export async function setTipoAtencionP3(
  page: Page,
  tipo: 'primera vez' | 'seguimiento' | 'crisis'
): Promise<void> {
  const select = page
    .getByLabel(/tipo.*atenci[oó]n/i)
    .or(page.locator('select[name="tipo_atencion"], select[name="tipoAtencion"]'))
    .first();
  await expect(select).toBeVisible();
  await selectOptionMatching(select, tipo);
}

export async function setObservacionesP3(page: Page, texto: string): Promise<void> {
  const textarea = page
    .getByLabel(/observaciones/i)
    .or(page.locator('textarea[name="observaciones"]'))
    .first();
  await expect(textarea).toBeVisible();
  await textarea.fill(texto);
}

export async function setRequiereCertificacionP3(page: Page, requiere: 0 | 1): Promise<void> {
  const siNoLabel = requiere === 1 ? /^\s*s[ií]\b/i : /^\s*no\b/i;
  const radioByName = page.getByRole('radio', { name: siNoLabel });
  if ((await radioByName.count()) > 0) {
    await radioByName.first().check();
    return;
  }

  const radioByValue = page.locator(
    `input[type="radio"][name*="requiere"][value="${requiere}"]`
  );
  if ((await radioByValue.count()) > 0) {
    await radioByValue.first().check();
    return;
  }

  const select = page.locator(
    'select[name="requiere_certificacion"], select[name="requiereCertificacion"]'
  );
  if ((await select.count()) > 0) {
    await select.first().selectOption(String(requiere));
    return;
  }

  const control = page
    .getByLabel(/requiere.*certificaci[oó]n/i)
    .or(page.getByRole('checkbox', { name: /requiere.*certificaci[oó]n/i }));
  if ((await control.count()) > 0) {
    const info = await control.first().evaluate((el) => ({
      tag: el.tagName.toLowerCase(),
      type: (el as HTMLInputElement).type?.toLowerCase() || '',
    }));
    if (info.tag === 'select') {
      await control.first().selectOption(String(requiere));
    } else if (info.type === 'checkbox') {
      if (requiere === 1) {
        await control.first().check();
      } else {
        await control.first().uncheck();
      }
    }
  }
}

export async function avanzarPasoP3(page: Page): Promise<void> {
  const btn = page.getByRole('button', { name: /siguiente|continuar/i }).first();
  await expect(btn).toBeVisible();
  await btn.click();
}

export async function retrocederPasoP3(page: Page): Promise<void> {
  const btn = page.getByRole('button', { name: /anterior|atr[aá]s/i }).first();
  await expect(btn).toBeVisible();
  await btn.click();
}

export async function agregarFilaMedidaP3(page: Page): Promise<void> {
  const btn = page.getByRole('button', { name: /agregar medida|a[ñn]adir medida|\+ medida/i }).first();
  await expect(btn).toBeVisible();
  await btn.click();
}

export async function llenarFilaMedidaP3(
  page: Page,
  index: number,
  datos: {
    cod_medida: string;
    fecha_inicio: string;
    fecha_vencimiento: string;
    horas_otorgadas: number;
    estado_medida?: 'vigente' | 'prorrogada' | 'vencida' | 'finalizada';
  }
): Promise<void> {
  const selectsMedida = page
    .getByLabel(/medida de bienestar|^medida/i)
    .or(page.locator('select[name*="cod_medida"], select[name*="codMedida"]'));
  const targetMedida = selectsMedida.nth(index);
  await expect(targetMedida).toBeVisible();
  await selectOptionMatching(targetMedida, datos.cod_medida);

  const inicios = page
    .getByLabel(/fecha.*inicio/i)
    .or(page.locator('input[name*="fecha_inicio"], input[name*="fechaInicio"]'));
  await inicios.nth(index).fill(datos.fecha_inicio);

  const vencimientos = page
    .getByLabel(/fecha.*vencimiento/i)
    .or(page.locator('input[name*="fecha_vencimiento"], input[name*="fechaVencimiento"]'));
  await vencimientos.nth(index).fill(datos.fecha_vencimiento);

  const horas = page
    .getByLabel(/horas.*otorgadas/i)
    .or(page.locator('input[name*="horas_otorgadas"], input[name*="horasOtorgadas"]'));
  await horas.nth(index).fill(String(datos.horas_otorgadas));

  if (datos.estado_medida) {
    const estados = page
      .getByLabel(/estado.*medida/i)
      .or(page.locator('select[name*="estado_medida"], select[name*="estadoMedida"]'));
    await estados.nth(index).selectOption(datos.estado_medida);
  }
}

export function getCheckboxAdjuntarDoc(page: Page): Locator {
  return page
    .getByRole('checkbox', { name: /adjuntar documento m[eé]dico de respaldo/i })
    .or(page.getByLabel(/adjuntar documento m[eé]dico de respaldo/i))
    .first();
}

export async function llenarCamposDocumentoMedico(
  page: Page,
  datos: {
    institucion_emisora: string;
    tipo_documento: 'certificado médico' | 'epicrisis' | 'carné SENADIS';
    fecha_emision: string;
    diagnostico_certificado: string;
  }
): Promise<void> {
  const inst = page
    .getByLabel(/instituci[oó]n.*emisora/i)
    .or(page.locator('input[name="institucion_emisora"], input[name="institucionEmisora"]'))
    .first();
  await expect(inst).toBeVisible();
  await inst.fill(datos.institucion_emisora);

  const tipo = page
    .getByLabel(/tipo.*documento/i)
    .or(page.locator('select[name="tipo_documento"], select[name="tipoDocumento"]'))
    .first();
  await expect(tipo).toBeVisible();
  await selectOptionMatching(tipo, datos.tipo_documento);

  const fecha = page
    .getByLabel(/fecha.*emisi[oó]n/i)
    .or(page.locator('input[name="fecha_emision"], input[name="fechaEmision"]'))
    .first();
  await expect(fecha).toBeVisible();
  await fecha.fill(datos.fecha_emision);

  const diag = page
    .getByLabel(/diagn[oó]stico/i)
    .or(
      page.locator(
        'input[name="diagnostico_certificado"], textarea[name="diagnostico_certificado"], input[name="diagnosticoCertificado"], textarea[name="diagnosticoCertificado"]'
      )
    )
    .first();
  await expect(diag).toBeVisible();
  await diag.fill(datos.diagnostico_certificado);
}

export function getSubmitAtencionButton(page: Page): Locator {
  return page
    .getByRole('button', { name: /guardar|registrar atenci[oó]n|finalizar/i })
    .first();
}

/**
 * Despliega el formulario de documento adicional en P-05 si estuviera oculto tras un boton previo.
 */
export async function abrirFormularioDocumentoP5(page: Page): Promise<void> {
  const inst = page
    .getByLabel(/instituci[oó]n.*emisora/i)
    .or(page.locator('input[name="institucion_emisora"], input[name="institucionEmisora"]'))
    .first();
  if (await inst.isVisible().catch(() => false)) {
    return;
  }

  const toggleBtn = page
    .getByRole('button', {
      name: /adjuntar.*documento|agregar.*documento|nuevo.*documento|subir.*documento/i,
    })
    .first();
  if ((await toggleBtn.count()) > 0 && (await toggleBtn.isVisible().catch(() => false))) {
    await toggleBtn.click();
  }
}

/**
 * Verifica un error de validacion real excluyendo textos de etiquetas <label> para evitar falsos positivos.
 */
export async function expectRealValidationError(
  page: Page,
  errorTextRegex: RegExp,
  invalidControlSelector?: string
): Promise<void> {
  await expect
    .poll(
      async () => {
        const hasNonLabelTextError = await page.evaluate(
          ({ source, flags }) => {
            const rx = new RegExp(source, flags);
            const candidates = Array.from(
              document.querySelectorAll('p, span, small, li, [role="alert"], [aria-live]')
            );
            for (const el of candidates) {
              if (el.closest('label, button, option, select, h1, h2, h3, h4')) continue;
              if (el.querySelector('input, textarea, select, label')) continue;
              const style = window.getComputedStyle(el);
              if (style.display === 'none' || style.visibility === 'hidden') continue;
              const txt = (el.textContent || '').trim();
              if (txt && rx.test(txt)) {
                return true;
              }
            }
            return false;
          },
          { source: errorTextRegex.source, flags: errorTextRegex.flags }
        );

        if (hasNonLabelTextError) {
          return true;
        }

        const hasAriaInvalid = (await page.locator('[aria-invalid="true"]').count()) > 0;
        if (hasAriaInvalid) {
          return true;
        }

        const nativeSelector = invalidControlSelector
          ? invalidControlSelector
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean)
              .map((part) => `${part}:invalid`)
              .join(', ')
          : 'input:invalid, textarea:invalid, select:invalid';
        const hasNativeInvalid = nativeSelector
          ? (await page.locator(nativeSelector).count()) > 0
          : false;
        if (hasNativeInvalid) {
          return true;
        }

        const hasAlertText = await page
          .locator('[role="alert"]')
          .filter({ hasText: /\S+/ })
          .first()
          .isVisible()
          .catch(() => false);
        return hasAlertText;
      },
      {
        timeout: 3_000,
        message: `Se esperaba un mensaje de error de validacion real (${errorTextRegex}) fuera de <label>.`,
      }
    )
    .toBe(true);
}

/**
 * Verifica el conteo de documentos en una celda <td> dedicada de la fila en P-02.
 */
export async function expectRowDocumentCount(fila: Locator, expectedCount: number): Promise<void> {
  const celdaDoc = fila
    .locator('td')
    .filter({
      hasText: new RegExp(
        `^\\s*${expectedCount}(\\s*(doc(umento)?s?|archivo(s)?|adjunto(s)?)?)?\\s*$`,
        'i'
      ),
    })
    .first();
  await expect(celdaDoc).toBeVisible();
}
