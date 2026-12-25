// Corre los casos de prueba de la tienda Amapola contra una base local propia y la app compilada.
//   node probar.mjs                 todo
//   node probar.mjs compra webhook    solo esos archivos de casos/
//   node probar.mjs --sin-compilar  si no cambió la app desde la última corrida
//   node probar.mjs --apagar        apaga la base de pruebas
import { execSync, spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import pg from "pg"

const AQUI = dirname(fileURLToPath(import.meta.url))
const REPO = join(AQUI, "../../..")
const ESTADO = join(AQUI, ".estado")
const PUERTO = 3130, API = 58421, DB = 58422
const APP = `http://localhost:${PUERTO}`
const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith("--")))
// Lo demás va a Playwright (por ejemplo: listas -g MES-01 --repeat-each=20)
const archivos = args.filter((a) => !["--sin-compilar", "--apagar"].includes(a))
const supabase = (cmd) => execSync(`"${join(AQUI, "node_modules/.bin/supabase")}" ${cmd} --workdir "${ESTADO}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
const paso = (t) => console.log(`\n▸ ${t}`)

if (flags.has("--apagar")) {
  supabase("stop --no-backup")
  console.log("Base de pruebas apagada.")
  process.exit(0)
}

paso("Base de datos")
try { execSync("docker info", { stdio: "ignore" }) } catch { console.error("Docker no está corriendo. Abrilo (docker desktop start) y volvé a probar."); process.exit(2) }
mkdirSync(join(ESTADO, "supabase"), { recursive: true })
writeFileSync(join(ESTADO, "supabase/config.toml"), `project_id = "amapola-pruebas"
[api]
port = ${API}
schemas = ["public"]
[db]
port = ${DB}
shadow_port = 58420
major_version = 17
[auth]
site_url = "${APP}"
minimum_password_length = 6
[auth.rate_limit]
sign_in_sign_ups = 10000
token_refresh = 10000
token_verifications = 10000
[studio]
enabled = false
[local_smtp]
enabled = false
[analytics]
enabled = false
[realtime]
enabled = false
[storage]
enabled = false
[edge_runtime]
enabled = false
`)
let st
try { st = JSON.parse(supabase("status -o json")) } catch { supabase("start"); st = JSON.parse(supabase("status -o json")) }
if (st.API_URL !== `http://127.0.0.1:${API}`) throw new Error(`La base no es la local de pruebas: ${st.API_URL}`)

// Siempre desde cero
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${DB}/postgres` })
await db.connect()
await db.query(`drop schema if exists public cascade; create schema public;
  grant usage on schema public to anon, authenticated, service_role; grant all on schema public to postgres;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role`)
await db.query(readFileSync(join(AQUI, "esquema.sql"), "utf8"))
await db.query("notify pgrst, 'reload schema'")
// El catálogo real se carga con el mismo script que se usa en producción
const envBase = { SUPABASE_URL: st.API_URL, SUPABASE_PUBLISHABLE_KEY: st.PUBLISHABLE_KEY, SUPABASE_SECRET_KEY: st.SECRET_KEY }
await new Promise((r) => setTimeout(r, 1500))
const carga = spawnSync(process.execPath, [join(REPO, "node_modules/tsx/dist/cli.mjs"), join(REPO, "scripts/seed-db.ts")], { cwd: REPO, env: { ...process.env, ...envBase }, encoding: "utf8" })
if (carga.status !== 0) { console.error(carga.stdout + carga.stderr); process.exit(1) }
console.log("  " + carga.stdout.trim().split("\n").pop())
// Más una prenda propia para cada prueba, así no se pisan. Precio cargado $10.000 → $10.500 con el recargo
await db.query(`insert into products(id,name,category,price,colors,sizes,position,short_desc) select 'prueba-'||n, 'Prenda '||n, 'remeras', 10000, '{azul,rosa}', '{"3-6 m","6-9 m"}', 100+n, 'De prueba' from generate_series(1,60) n;
  insert into product_variants(product_id,color,size) select 'prueba-'||n, 'azul', '3-6 m' from generate_series(1,60) n;
  insert into product_variants(product_id,color,size,price) select 'prueba-'||n, 'rosa', '6-9 m', 20000 from generate_series(1,60) n;
  insert into products(id,name,category,price,colors,sizes,visible) values ('oculta','Prenda oculta','remeras',10000,'{azul}','{"3-6 m"}',false);
  insert into product_variants(product_id,color,size) values ('oculta','azul','3-6 m');
  insert into products(id,name,category,price,colors,sizes) select x, x, 'remeras', 10000, '{azul}', '{"3-6 m"}' from unnest('{vencida,reservada}'::text[]) x;
  insert into product_variants(product_id,color,size,status,payment_ref,sold_at) values ('vencida','azul','3-6 m','vendida','transferencia:a',now()-interval '49 hours'), ('reservada','azul','3-6 m','vendida','transferencia:b',now()-interval '47 hours')`)
await db.end()

const SALIDAS = join(ESTADO, "salidas.jsonl")
writeFileSync(SALIDAS, "")
// Acá las pruebas dejan los pagos que "existen" en Mercado Pago
const SIMULADO = join(ESTADO, "simulado")
rmSync(SIMULADO, { recursive: true, force: true })
mkdirSync(SIMULADO)
const secreto = () => randomBytes(16).toString("hex")
const env = {
  ...process.env,
  ...envBase,
  SITE_URL: APP, MP_ACCESS_TOKEN: "TEST-prueba", MP_WEBHOOK_SECRET: secreto(), RESEND_API_KEY: "re_prueba", RESEND_FROM_EMAIL: "Amapola <tienda@prueba.test>",
  ADMIN_EMAIL: "vendedora@prueba.test", TWILIO_ACCOUNT_SID: "AC" + secreto(), TWILIO_AUTH_TOKEN: secreto(), TWILIO_WHATSAPP_FROM: "+10000000000",
  TWILIO_WHATSAPP_TO: "+10000000001", ORDER_ACTION_SECRET: secreto(),
  SALIDAS, SIMULADO, API_LOCAL: st.API_URL, DB_LOCAL: `postgresql://postgres:postgres@127.0.0.1:${DB}/postgres`, APP,
}

const next = join(REPO, "node_modules/next/dist/bin/next")
// La base se crea de cero: el catálogo y las páginas guardadas por una corrida anterior mostrarían prendas ya vendidas
for (const d of ["cache/fetch-cache", "server/route-cache"]) rmSync(join(REPO, ".next", d), { recursive: true, force: true })
if (!flags.has("--sin-compilar") || !existsSync(join(REPO, ".next/BUILD_ID"))) {
  paso("Compilando la app, igual que en producción")
  const entorno = join(REPO, "next-env.d.ts"), antes = readFileSync(entorno)
  const b = spawnSync(process.execPath, ["--import", "./scripts/next-config-hook.mjs", next, "build", "--webpack"], { cwd: REPO, env, encoding: "utf8" })
  writeFileSync(entorno, antes)
  if (b.status !== 0) { console.error(b.stdout + b.stderr); process.exit(1) }
}

paso("Levantando la app")
const salida = openSync(join(ESTADO, "app.log"), "w")
// TZ=UTC: el servidor de producción no está en hora argentina
const app = spawn(process.execPath, [next, "start", "-p", String(PUERTO)], {
  cwd: REPO, stdio: ["ignore", salida, salida],
  env: { ...env, TZ: "UTC", NODE_OPTIONS: `--import ${pathToFileURL(join(AQUI, "simulador.mjs")).href}` },
})
let codigo = 1
try {
  for (let i = 0; ; i++) {
    if (app.exitCode !== null) throw new Error("La app no arrancó: ver .estado/app.log")
    if (await fetch(`${APP}/contacto`).then((r) => r.ok, () => false)) break
    if (i > 60) throw new Error("La app no responde: ver .estado/app.log")
    await new Promise((r) => setTimeout(r, 500))
  }
  paso("Casos de prueba")
  codigo = await new Promise((ok) =>
    spawn(process.execPath, [join(AQUI, "node_modules/@playwright/test/cli.js"), "test", ...archivos], { cwd: AQUI, env, stdio: "inherit" }).on("exit", ok))
} catch (e) { console.error(e.message) } finally { app.kill() }
if (codigo) spawnSync(process.execPath, [join(AQUI, "resumen.mjs")], { stdio: "inherit" })
process.exit(codigo ?? 1)
