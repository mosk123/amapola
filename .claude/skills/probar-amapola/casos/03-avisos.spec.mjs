import { test, expect, avisoMP, estado, linkMP, mails, mailsVendedora, pagoMP, pedido, prenda, sql } from "../base.mjs"
import { createHmac } from "node:crypto"

async function compra(request, n) { const p = await prenda(n), c = pedido([p.linea]), link = await linkMP(request, c); return { p, email: c.contact.email, link, orden: link.external_reference } }

test("MP-01 avisos repetidos y simultáneos: una sola venta y un solo mail", async ({ request }) => {
  const { p, email, link, orden } = await compra(request, 30), id = pagoMP(link)
  const r = await Promise.all([1, 2, 3].map((i) => avisoMP(request, id, { accion: i === 1 ? "payment.created" : "payment.updated" })))
  expect(r.map((x) => x.status())).toEqual([200, 200, 200])
  await avisoMP(request, id)
  expect((await estado(p)).payment_ref).toBe(`mp:${id}`)
  expect(mails(email)).toHaveLength(1)
  expect(mailsVendedora(orden)).toHaveLength(1)
})
test("MP-02 aviso sin firma o con firma falsa se rechaza", async ({ request }) => {
  const { p, link } = await compra(request, 31), id = pagoMP(link)
  expect((await avisoMP(request, id, { clave: "otra" })).status()).toBe(401)
  expect((await request.post("/api/webhook/mercadopago", { data: { type: "payment", data: { id } } })).status()).toBe(401)
  expect((await estado(p)).status).toBe("disponible")
})
for (const [cod, st, n] of [["MP-03", "rejected", 32], ["MP-04", "pending", 33], ["MP-05", "cancelled", 34]]) test(`${cod} un pago ${st} no vende la prenda`, async ({ request }) => {
  const { p, email, link } = await compra(request, n), id = pagoMP(link, { status: st })
  expect((await avisoMP(request, id)).status()).toBe(200)
  expect((await estado(p)).status).toBe("disponible")
  expect(mails(email)).toHaveLength(0)
  pagoMP(link)
})
test("MP-06 pendiente que después se aprueba", async ({ request }) => {
  const { p, email, link } = await compra(request, 35), id = pagoMP(link, { status: "pending" })
  await avisoMP(request, id)
  const fs = await import("node:fs"), f = `${process.env.SIMULADO}/pago-${id}.json`
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), status: "approved" }))
  await avisoMP(request, id)
  expect((await estado(p)).status).toBe("vendida")
  expect(mails(email)).toHaveLength(1)
})
test("MP-07 dos personas pagan la misma prenda: la vendedora se entera", async ({ request }) => {
  const a = await compra(request, 36), b = pedido([a.p.linea]), linkB = await linkMP(request, b)
  await avisoMP(request, pagoMP(a.link)); await avisoMP(request, pagoMP(linkB))
  const [m] = mailsVendedora(linkB.external_reference)
  expect(m.asunto + m.html).toMatch(/ya (estaba|figuraba)n? vendida/i)
  expect(mailsVendedora(a.orden)[0].html).not.toMatch(/ya (estaba|figuraba)n? vendida/i)
})
test("MP-08 avisos raros no rompen ni quedan reintentando", async ({ request }) => {
  const url = "/api/webhook/mercadopago"
  for (const data of ["", "null", "[]", '"x"', "{", '{"type":"merchant_order","data":{"id":"1"}}', '{"type":"payment","data":{"id":"abc"}}', '{"type":"payment","data":null}'])
    expect((await request.post(url, { headers: { "Content-Type": "application/json" }, data: Buffer.from(data) })).status(), data).toBe(200)
})
test("MP-09 si Mercado Pago no responde, pide que reintente", async ({ request }) => {
  expect((await avisoMP(request, "999500")).status()).toBe(502)
})

const firma = (a, o) => createHmac("sha256", process.env.ORDER_ACTION_SECRET).update(`${a}:${o}`).digest("hex")
const enlace = (a, o, t = firma(a, o)) => `/pedido/gestionar?a=${a}&o=${o}&t=${t}`
async function reserva(n) {
  const p = await prenda(n), o = crypto.randomUUID()
  await sql("update product_variants set status='vendida', payment_ref=$2, sold_at=now() where id=$1", p.variante, `transferencia:${o}`)
  return { p, o }
}
test("RES-01 confirmar el pago: abrir el enlace no cambia nada, el botón sí", async ({ page }) => {
  const { p, o } = await reserva(40)
  await page.goto(enlace("confirmar", o))
  await expect(page.getByText("Prenda 40")).toBeVisible()
  expect((await estado(p)).payment_ref).toBe(`transferencia:${o}`)
  await page.getByRole("button", { name: "Sí, el pago llegó" }).click()
  await expect(page.getByText("Listo: el pago quedó confirmado")).toBeVisible()
  expect(await estado(p)).toMatchObject({ status: "vendida", payment_ref: `transferencia-pagada:${o}` })
  await page.reload()
  await expect(page.getByRole("button", { name: "Sí, el pago llegó" })).toHaveCount(0)
})
test("RES-02 liberar devuelve la prenda a la tienda", async ({ page }) => {
  const { p, o } = await reserva(41)
  await page.goto(enlace("liberar", o))
  await page.getByRole("button", { name: "Sí, liberar las prendas" }).click()
  await expect(page.getByText("Listo: las prendas volvieron")).toBeVisible()
  expect(await estado(p)).toMatchObject({ status: "disponible", payment_ref: null })
  await page.goto(`/producto/${p.id}?color=azul`)
  await expect(page.getByRole("button", { name: "Agregar al carrito" })).toBeEnabled()
})
test("RES-03 liberar un pedido ya pagado no dice que lo liberó", async ({ page }) => {
  const { p, o } = await reserva(42)
  await page.goto(enlace("liberar", o))
  await sql("update product_variants set payment_ref=$2 where id=$1", p.variante, `transferencia-pagada:${o}`)
  await page.getByRole("button", { name: "Sí, liberar las prendas" }).click()
  await expect(page.getByText(/No hubo cambios/)).toBeVisible()
  await expect(page.getByText("Pago confirmado: la venta es firme.")).toBeVisible()
  expect((await estado(p)).status).toBe("vendida")
})
test("RES-04 enlaces inventados no sirven", async ({ page, request }) => {
  const { p, o } = await reserva(43)
  for (const u of [enlace("confirmar", o, "00"), enlace("liberar", o, firma("confirmar", o)), "/pedido/gestionar?a=liberar&a=confirmar&o=1&t=2", "/pedido/gestionar"]) {
    await page.goto(u)
    await expect(page.getByRole("heading", { name: "Link inválido" })).toBeVisible()
  }
  expect((await request.post("/api/pedido/gestionar", { form: { a: "liberar", o, t: firma("confirmar", o) } })).status()).toBe(403)
  expect((await request.post("/api/pedido/gestionar", { data: "x" })).status()).toBe(403)
  expect((await estado(p)).status).toBe("vendida")
})
