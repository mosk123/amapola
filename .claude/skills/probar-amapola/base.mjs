// Herramientas comunes. Cada prueba usa su propia prenda (prenda(1), prenda(2)…): no se pisan entre sí.
import { test as pw, expect } from "@playwright/test"
import { createHmac, randomUUID } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import pg from "pg"

export { expect }
const { API_LOCAL, DB_LOCAL } = process.env
if (!/127\.0\.0\.1/.test(API_LOCAL ?? "")) throw new Error("Correr con: node probar.mjs")
const pool = new pg.Pool({ connectionString: DB_LOCAL, max: 4 })
export const sql = async (q, ...p) => (await pool.query(q, p)).rows
export const uno = async (q, ...p) => (await sql(q, ...p))[0]
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")

/** Toda prueba falla si la pantalla tira un error de JavaScript o el servidor responde 500. */
export const test = pw.extend({
  // Cada prueba "viene" de otra conexión: los límites de pedidos por persona no se mezclan
  extraHTTPHeaders: async ({}, use) => use({ "x-real-ip": randomUUID() }),
  errores: [async ({}, use) => { await use([]) }, { scope: "test" }],
  context: async ({ context, errores }, use) => {
    // Las fotos (Cloudinary) y Google Analytics no salen a internet
    await context.route((u) => u.hostname !== "localhost", (r) => r.request().resourceType() === "image" ? r.fulfill({ contentType: "image/png", body: PIXEL }) : r.fulfill({ contentType: "text/javascript", body: "" }))
    context.on("page", (page) => {
      page.on("pageerror", (e) => errores.push(`JavaScript: ${e.message}`))
      page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(`Consola: ${m.text().slice(0, 300)}`) })
      page.on("response", (r) => { if (r.status() >= 500 && !r.url().includes("_next/image")) errores.push(`${r.status()} en ${r.request().method()} ${r.url()}`) })
    })
    await use(context)
    expect(errores, "errores en la pantalla o el servidor").toEqual([])
  },
})

export async function prenda(n) {
  const id = `prueba-${n}`
  await sql("update product_variants set status='disponible', sold_at=null, payment_ref=null where product_id=$1", id)
  const [v] = await sql("select id from product_variants where product_id=$1 and color='azul'", id)
  return { id, nombre: `Prenda ${n}`, variante: v.id, linea: { id, color: "azul", size: "3-6 m", qty: 1 }, rosa: { id, color: "rosa", size: "6-9 m", qty: 1 } }
}
export const estado = (p) => uno("select status, payment_ref, sold_at from product_variants where id=$1", p.variante)
export const correo = (d = "prueba.test") => `c-${randomUUID().slice(0, 8)}@${d}`
export const contacto = (d = {}) => ({ name: "Rosa <b>Pérez</b>", email: correo(), phone: "2324 555555", street: "Calle 29 1234", city: "Luján", province: "Buenos Aires", postalCode: "6700", ...d })
export const pedido = (lineas, d = {}) => ({ items: lineas, contact: contacto(d.contacto), shippingMethod: "sucursal", ...d.extra })
export const salidas = () => readFileSync(process.env.SALIDAS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
export const mails = (a) => salidas().filter((s) => s.a === "mail" && s.para === a)
export const VENDEDORA = "vendedora@prueba.test"
export const mailsVendedora = (texto) => mails(VENDEDORA).filter((m) => (m.asunto + m.html).includes(texto))

let nPago = 0
/** Hace que un pago "exista" en Mercado Pago, con los datos que la tienda mandó al crear el link. */
export function pagoMP(link, d = {}) {
  const id = `${Date.now()}${String(process.pid).slice(-3)}${++nPago}`
  writeFileSync(join(process.env.SIMULADO, `pago-${id}.json`), JSON.stringify({ id: Number(id.slice(-15)), status: "approved", external_reference: link.external_reference, metadata: link.metadata, ...d }))
  return id
}
export function avisoMP(request, id, d = {}) {
  const ts = "1700000000", rid = randomUUID()
  const v1 = createHmac("sha256", d.clave ?? process.env.MP_WEBHOOK_SECRET).update(`id:${id};request-id:${rid};ts:${ts};`).digest("hex")
  return request.post(`/api/webhook/mercadopago?source_news=webhooks&data.id=${id}&type=payment`, { headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": rid }, data: { type: "payment", action: d.accion ?? "payment.created", data: { id } } })
}
/** Pide el link de pago como lo hace la tienda y devuelve lo que recibió Mercado Pago. */
export async function linkMP(request, cuerpo) {
  const r = await request.post("/api/checkout", { data: cuerpo })
  expect(r.status(), await r.text()).toBe(200)
  return salidas().find((s) => s.a === "link" && s.payer.email === cuerpo.contact.email)
}
export const campo = (page, nombre) => page.locator("main div").filter({ has: page.locator(`> label:text-is("${nombre}")`) }).locator("input").last()
export async function agregar(page, p) {
  await page.goto(`/producto/${p.id}?color=azul`)
  await page.getByRole("button", { name: "Agregar al carrito" }).click()
  await expect(page.getByRole("heading", { name: "Tu carrito" })).toBeInViewport()
}
export async function completar(page, d = {}) {
  const c = contacto(d)
  for (const [k, v] of [["Nombre y apellido", c.name], ["Email", c.email], ["Teléfono", c.phone], ["Calle y número", c.street], ["Ciudad", c.city], ["Provincia", c.province], ["Código postal", c.postalCode]]) await campo(page, k).fill(v)
  return c
}
export const sinInternet = (page) => page.route("**/api/**", (r) => r.abort("internetdisconnected"))
export const desborde = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
