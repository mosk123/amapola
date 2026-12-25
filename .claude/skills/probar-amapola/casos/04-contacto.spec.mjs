import { test, expect, mailsVendedora, correo, sinInternet } from "../base.mjs"

const llenar = async (page, d) => { await page.goto("/contacto"); await page.getByPlaceholder("Tu nombre").fill(d.nombre); await page.getByPlaceholder("tu@email.com").fill(d.email); await page.locator("textarea").fill(d.mensaje) }
const enviar = (page) => page.getByRole("button", { name: "Enviar mensaje" }).click()

test("CON-01 la consulta llega y se puede responder", async ({ page }) => {
  const d = { nombre: "Ana <i>", email: correo(), mensaje: "Hola\n¿Tienen talle 3?" }
  await llenar(page, d); await enviar(page)
  await expect(page.getByText("¡Mensaje enviado!")).toBeVisible()
  const [m] = mailsVendedora(d.email)
  expect(m.responder).toContain(d.email); expect(m.html).toContain("Ana &lt;i&gt;")
})
test("CON-02 sin internet avisa en castellano y no borra lo escrito", async ({ page }) => {
  await llenar(page, { nombre: "Ana", email: correo(), mensaje: "Hola" })
  await sinInternet(page); await enviar(page)
  await expect(page.locator("main").getByRole("alert")).toContainText(/conexión|internet/i)
  await expect(page.locator("textarea")).toHaveValue("Hola")
})
test("CON-03 si el mail falla no dice que se envió", async ({ page, errores }) => {
  await llenar(page, { nombre: "Ana", email: "x@mailcaido.test", mensaje: "Hola" }); await enviar(page)
  await expect(page.getByRole("alert").filter({ hasText: "No pudimos enviar el mensaje" })).toBeVisible()
  await expect(page.locator("textarea")).toHaveValue("Hola")
  expect(errores.splice(0)).toHaveLength(1)
})
test("CON-04 datos inválidos, robots y límite de consultas", async ({ request }) => {
  const post = (data) => request.post("/api/contacto", { data })
  const ok = { nombre: "Ana", email: correo(), mensaje: "Hola" }
  for (const d of [null, {}, { ...ok, email: "mal" }, { ...ok, nombre: 3 }, { ...ok, mensaje: "x".repeat(3001) }]) expect((await post(d)).status(), JSON.stringify(d)?.slice(0, 80)).toBe(400)
  expect((await post({ ...ok, empresa: "bot" })).status()).toBe(200)
  expect(mailsVendedora(ok.email)).toHaveLength(0)
  const r = []; for (let i = 0; i < 4; i++) r.push((await post(ok)).status())
  expect(r).toEqual([200, 200, 200, 429])
})
