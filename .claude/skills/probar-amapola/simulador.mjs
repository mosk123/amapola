// Se carga antes que la app (NODE_OPTIONS=--import). Reemplaza a Mercado Pago, Resend y Twilio y bloquea
// cualquier otra salida a internet: las pruebas no pueden cobrar ni mandar nada real.
import { appendFileSync, existsSync, readFileSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import { syncBuiltinESMExports } from "node:module"
import { join } from "node:path"

const log = (o) => appendFileSync(process.env.SALIDAS, JSON.stringify(o) + "\n")
const local = (h) => ["127.0.0.1", "localhost", "::1", "[::1]"].includes(h)

/** Responde como el servicio real: [estado, cuerpo]. */
function responder(url, texto) {
  if (url.hostname === "api.mercadopago.com") {
    if (url.pathname.startsWith("/checkout/preferences")) {
      const c = JSON.parse(texto), falla = /@mpcaido\./.test(c.payer.email)
      log({ a: "link", falla, ...c })
      return falla ? [500, { message: "internal_error" }] : [201, { id: "pref", init_point: `${process.env.APP}/checkout/exito?payment_id=mp-simulado` }]
    }
    const id = url.pathname.split("/").pop(), f = join(process.env.SIMULADO, `pago-${id}.json`)
    if (id === "999500") return [500, { message: "internal_error" }]
    return existsSync(f) ? [200, JSON.parse(readFileSync(f, "utf8"))] : [404, { message: "not found" }]
  }
  if (url.hostname === "api.resend.com") {
    const c = JSON.parse(texto), para = [c.to].flat()[0], falla = /@mailcaido\./.test(para + (c.reply_to ?? ""))
    log({ a: "mail", falla, para, asunto: c.subject, html: c.html, responder: c.reply_to })
    return falla ? [403, { statusCode: 403, name: "validation_error", message: "rechazado" }] : [200, { id: "mail-de-prueba" }]
  }
  if (url.hostname === "api.twilio.com") {
    const c = new URLSearchParams(texto)
    log({ a: "whatsapp", para: c.get("To"), texto: c.get("Body") })
    return [201, { sid: "SM1", status: "queued" }]
  }
  log({ a: "BLOQUEADO", url: url.origin })
  return null
}

const real = globalThis.fetch
globalThis.fetch = async function (input, init) {
  const req = input instanceof Request ? input : null
  const url = new URL(req ? req.url : String(input))
  if (local(url.hostname)) return real(input, init)
  const r = responder(url, req ? await req.clone().text() : String(init?.body ?? ""))
  if (!r) throw new Error(`Salida bloqueada en pruebas: ${url.host}`)
  return new Response(JSON.stringify(r[1]), { status: r[0], headers: { "Content-Type": "application/json" } })
}

// Twilio usa axios, que va por https y no por fetch: esos pedidos se desvían a un servidor de mentira en esta misma PC
let doble
const servidor = () => (doble ??= new Promise((ok) => {
  const s = http.createServer(async (q, a) => {
    let t = ""; for await (const p of q) t += p
    const r = responder(new URL(q.url, `https://${q.headers["x-destino"]}`), t) ?? [503, {}]
    a.writeHead(r[0], { "Content-Type": "application/json" }).end(JSON.stringify(r[1]))
  }).listen(0, "127.0.0.1", () => { s.unref(); ok(s.address().port) })
}))
const puerto = await servidor()
https.request = function (a, b, c) {
  const o = typeof a === "string" || a instanceof URL ? { ...Object.fromEntries(["hostname", "pathname", "search"].map((k) => [k, new URL(a)[k]])), ...(typeof b === "object" ? b : {}) } : { ...a }
  const host = o.hostname ?? o.host
  return http.request({ method: o.method, path: o.path ?? `${o.pathname}${o.search ?? ""}`, host: "127.0.0.1", port: puerto, headers: { ...o.headers, "x-destino": host } }, typeof b === "function" ? b : c)
}
https.get = (...x) => { const r = https.request(...x); r.end(); return r }
const httpReal = http.request
http.request = function (...x) {
  const o = x[0], h = typeof o === "string" || o instanceof URL ? new URL(o).hostname : (o.hostname ?? o.host ?? "localhost").split(":")[0]
  if (!local(h)) { log({ a: "BLOQUEADO", url: h }); throw new Error(`Salida bloqueada en pruebas: ${h}`) }
  return httpReal.apply(http, x)
}
syncBuiltinESMExports()
