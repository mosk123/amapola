import { test, expect, agregar, prenda, sql, desborde } from "../base.mjs"

const PANTALLAS = ["/", "/catalogo", "/catalogo/sweaters", "/catalogo/no-existe", "/producto/prueba-1", "/producto/conjunto-diseno?color=marino", "/producto/pantalon", "/contacto", "/cuidados", "/nosotras", "/checkout", "/checkout/exito?payment_id=1", "/checkout/error", "/checkout/pendiente", "/checkout/transferencia-confirmado?orderId=x", "/pedido/gestionar"]
for (const [cod, ancho] of [["CAT-01", 1280], ["CAT-02", 360]]) test(`${cod} todas las pantallas abren en ${ancho} px sin errores ni desbordes`, async ({ page }) => {
  await page.setViewportSize({ width: ancho, height: 800 })
  for (const r of PANTALLAS) {
    const resp = await page.goto(r)
    expect(resp.status(), r).toBe(200)
    await expect(page.locator("main")).not.toBeEmpty()
    expect(await desborde(page), `ancho de ${r}`).toBeLessThanOrEqual(0)
  }
})
test("CAT-03 una prenda que no existe u oculta avisa en castellano", async ({ page }) => {
  // El estado HTTP es 200 porque la página ya empezó a mandarse (loading.tsx); Next la marca noindex
  for (const id of ["no-existe", "oculta"]) {
    await page.goto(`/producto/${id}`)
    await expect(page.getByRole("heading", { name: "Esta página no está" })).toBeVisible()
    await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached()
  }
  expect((await page.goto("/nada")).status()).toBe(404)
  await page.goto("/catalogo")
  await expect(page.getByRole("heading", { name: "Prenda oculta" })).toHaveCount(0)
})
test("CAT-04 filtrar por categorías y limpiar", async ({ page }) => {
  await page.goto("/catalogo")
  const prendas = page.locator("article").filter({ visible: true })
  await expect(prendas.nth(5)).toBeVisible()
  const total = await prendas.count()
  await page.getByRole("button", { name: /^Filtrar/ }).click()
  await page.getByRole("menuitemcheckbox", { name: "Vestidos" }).click()
  await expect(prendas).toHaveCount(3)
  await page.getByRole("menuitemcheckbox", { name: "Pantalones" }).click()
  await expect(prendas).toHaveCount(5)
  await expect(page.getByText("5 prendas", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Limpiar filtros" }).click()
  await expect(prendas).toHaveCount(total)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
})
test("CAT-05 ordenar por precio, con lo agotado al final", async ({ page }) => {
  await page.goto("/catalogo/conjuntos")
  await page.getByRole("combobox", { name: "Ordenar" }).selectOption("price-desc")
  // Solo lo visible: mientras la página carga, React tiene una copia oculta de la lista
  const lista = page.locator("article").filter({ visible: true })
  await expect(lista.filter({ hasText: /agotado/i })).toHaveCount(2)
  const cards = await lista.allInnerTexts()
  const agotadas = cards.map((t) => /agotado/i.test(t))
  expect(agotadas.slice(-2)).toEqual([true, true])
  const precios = cards.slice(0, -2).map((t) => Number(t.match(/\$([\d.]+)/)[1].replace(/\./g, "")))
  expect(precios).toEqual([...precios].sort((a, b) => b - a))
})
test("CAT-06 buscar con y sin tildes, y sin resultados", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Buscar" }).click()
  const b = page.getByRole("textbox", { name: "Buscar" })
  await b.fill("PANTALÓN celeste")
  await expect(page.locator('a[href="/producto/pantalon"]')).toBeVisible()
  await b.fill("zzz")
  await expect(page.getByText(/No encontramos prendas/)).toBeVisible()
  await b.fill("vestido rosa bebe")
  await b.press("Enter")
  await page.waitForURL("**/producto/vestido-rosa")
})
test("CAT-07 cada color muestra su precio y su talle", async ({ page }) => {
  await prenda(2)
  await page.goto("/producto/prueba-2?color=azul")
  await expect(page.getByText("$10.500", { exact: true }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: "6-9 m" })).toBeDisabled()
  await page.getByTitle("Rosa bebé").first().click()
  await expect(page.getByText("$21.000", { exact: true }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: "3-6 m" })).toBeDisabled()
})
test("CAT-08 guía de talles se abre y se cierra", async ({ page }) => {
  await page.goto("/producto/vestido-ambar")
  await page.getByRole("button", { name: "Ver guía de talles" }).click()
  await expect(page.getByRole("dialog", { name: "Guía de talles" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
})
test("CAT-09 el carrito no repite prendas únicas, se guarda y permite quitar", async ({ page }) => {
  const p = await prenda(3)
  await agregar(page, p)
  const panel = page.locator("aside")
  await expect(panel.getByRole("heading", { name: p.nombre })).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole("button", { name: "Ya está en tu carrito" })).toBeDisabled()
  await page.getByRole("button", { name: "Carrito", exact: true }).click()
  await panel.getByRole("button", { name: "Quitar" }).click()
  await expect(panel.getByText("Tu carrito está vacío.")).toBeVisible()
  await page.reload()
  await expect(page.getByRole("button", { name: "Agregar al carrito" })).toBeEnabled()
})
test("CAT-10 un carrito guardado roto no rompe la tienda", async ({ page }) => {
  await page.goto("/")
  for (const v of ['{"a":1}', "no-json", '[null,{"id":"x"},{"id":"prueba-1","color":"azul"}]', '[{"id":"prueba-1","color":"constructor","size":"1"}]']) {
    await page.evaluate((x) => localStorage.setItem("amapola-cart-v1", x), v)
    await page.goto("/checkout")
    await expect(page.getByText(/Tu carrito está vacío/).first()).toBeVisible()
  }
})
test("CAT-11 una reserva vencida se vuelve a ver disponible sola", async ({ page }) => {
  // "vencida" se carga ya vencida antes de compilar: nadie compró nada desde entonces
  await page.goto("/producto/vencida?color=azul")
  await expect(page.getByRole("button", { name: "Agregar al carrito" })).toBeEnabled()
  await page.goto("/producto/reservada?color=azul")
  await expect(page.getByRole("button", { name: "Agotado" })).toBeDisabled()
})
for (const pausa of [0, 3000]) test(`NAV-01 ir y volver por la tienda con pausas de ${pausa / 1000} s no deja pantallas vacías`, async ({ page }) => {
  await page.goto("/catalogo")
  for (const [enlace, url] of [["Nosotras", "/nosotras"], ["Cuidados", "/cuidados"], ["Catálogo", "/catalogo"], ["Contacto", "/contacto"], ["Inicio", "/"], ["Catálogo", "/catalogo"]]) {
    await page.waitForTimeout(pausa)
    await page.locator("nav.nav-links").getByRole("link", { name: enlace }).click()
    await page.waitForURL((u) => u.pathname === url)
    await expect(page.locator("main h1, main h2").first()).toBeVisible()
  }
  await page.getByRole("heading", { name: "Vestido Rosa Bebé" }).click()
  await page.waitForURL("**/producto/vestido-rosa*")
  await page.waitForTimeout(pausa)
  await page.goBack()
  await expect(page.getByRole("heading", { name: "Nuestra colección" })).toBeVisible()
})
test("NAV-02 el menú del celular navega y se cierra", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto("/")
  await page.getByRole("button", { name: "Abrir menú" }).click()
  await page.locator(".nav-drawer").getByRole("link", { name: "Contacto" }).click()
  await page.waitForURL("**/contacto")
  await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible()
})
test("SEG-01 con la clave pública no se puede escribir en la base", async () => {
  const { API_LOCAL, SUPABASE_PUBLISHABLE_KEY: k } = process.env
  const h = { apikey: k, "Content-Type": "application/json", Prefer: "return=representation" }
  const leer = await (await fetch(`${API_LOCAL}/rest/v1/products?select=id`, { headers: h })).json()
  expect(leer.length).toBeGreaterThan(60)
  expect(leer.map((p) => p.id)).not.toContain("oculta")
  await fetch(`${API_LOCAL}/rest/v1/products?id=eq.prueba-60`, { method: "PATCH", headers: h, body: '{"price":1}' })
  await fetch(`${API_LOCAL}/rest/v1/product_variants?product_id=eq.prueba-60`, { method: "DELETE", headers: h })
  expect((await sql("select price from products where id='prueba-60'"))[0].price).toBe(10000)
  expect(await sql("select 1 from product_variants where product_id='prueba-60'")).toHaveLength(2)
})
