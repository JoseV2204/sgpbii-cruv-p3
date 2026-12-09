import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const cedulaPrueba = "8-8888-8688";
const rutaEvidencia = path.join(process.cwd(), "Informe_final", "evidencias");

test("CRUD de expedientes: crear, consultar, editar y eliminar sin historial", async ({ page, request }) => {
  let creado = false;
  let numExpediente = "";
  await mkdir(rutaEvidencia, { recursive: true });
  try {
    await page.goto("/expedientes/gestion/nuevo");
    await page.getByLabel("Cédula *").fill(cedulaPrueba);
    await page.getByLabel("Primer nombre *").fill("Prueba");
    await page.getByLabel("Primer apellido *").fill("Crud");
    await page.getByLabel("Correo electrónico *").fill("prueba.crud.e2e@example.com");
    await page.getByLabel("Teléfonos *").fill("6000-0001");
    await page.getByLabel("Fecha de nacimiento *").fill("2000-05-02");
    await page.getByLabel("Dirección *").fill("Dirección sintética de pruebas");
    await page.screenshot({ path: path.join(rutaEvidencia, "crud-01-crear.png"), fullPage: true });
    await page.getByRole("button", { name: "Crear expediente" }).click();

    await expect(page.getByRole("status")).toContainText("se creó correctamente");
    const fila = page.getByRole("row").filter({ hasText: cedulaPrueba });
    await expect(fila).toBeVisible();
    numExpediente = (await fila.innerText()).match(/EXP-\d{4}-\d+/)?.[0] ?? "";
    expect(numExpediente).not.toBe("");
    creado = true;
    await page.screenshot({ path: path.join(rutaEvidencia, "crud-02-consultar.png"), fullPage: true });

    await fila.getByRole("link", { name: `Editar expediente ${numExpediente}` }).click();
    await expect(page.getByRole("heading", { name: "Editar expediente" })).toBeVisible();
    await page.getByLabel("Primer apellido *").fill("Actualizado");
    await page.screenshot({ path: path.join(rutaEvidencia, "crud-03-editar.png"), fullPage: true });
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("status")).toContainText("se guardaron correctamente");
    const filaActualizada = page.getByRole("row").filter({ hasText: cedulaPrueba });
    await expect(filaActualizada).toContainText("Actualizado");

    await filaActualizada.getByRole("button", { name: "Eliminar" }).click();
    const dialogo = page.getByRole("dialog", { name: `¿Eliminar el expediente ${numExpediente}?` });
    await expect(dialogo).toBeVisible();
    await page.screenshot({ path: path.join(rutaEvidencia, "crud-04-confirmar-eliminacion.png"), fullPage: true });
    await dialogo.getByRole("button", { name: "Sí, eliminar expediente" }).click();
    await expect(page.getByRole("row").filter({ hasText: cedulaPrueba })).toHaveCount(0);
    creado = false;

    const intentoEliminarConHistorial = await request.delete("/api/expedientes/EXP-2026-045");
    expect(intentoEliminarConHistorial.status()).toBe(409);
  } finally {
    if (creado && numExpediente) {
      await request.delete(`/api/expedientes/${encodeURIComponent(numExpediente)}`);
    }
  }
});

test("el formulario rechaza datos incompletos con mensajes accesibles", async ({ page }) => {
  await page.goto("/expedientes/gestion/nuevo");
  await page.getByRole("button", { name: "Crear expediente" }).click();
  const resumenErrores = page.locator("form > div[role='alert']");
  await expect(resumenErrores).toContainText("No se pudo guardar el expediente");
  await expect(resumenErrores).toContainText("La cédula es obligatoria");
});

test("captura evidencia de las cinco pantallas originales del prototipo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const capturas = [
    ["/", "pantalla-p01-buscador.png", "Buscador de Expedientes"],
    ["/expedientes/EXP-2026-045", "pantalla-p02-historial.png", "Historial del expediente"],
    ["/expedientes/EXP-2026-045/atenciones/nueva", "pantalla-p03-nueva-atencion.png", "Registro de atención"],
    ["/atenciones/AT-101/certificacion", "pantalla-p04-certificacion.png", "Certificación"],
    ["/atenciones/AT-101", "pantalla-p05-detalle-atencion.png", "Detalle de atención"],
  ] as const;
  for (const [ruta, archivo, etiqueta] of capturas) {
    const response = await page.goto(ruta);
    expect(response?.status(), `${etiqueta} debe responder HTTP 200`).toBe(200);
    await page.screenshot({ path: path.join(rutaEvidencia, archivo), fullPage: true });
  }
});
