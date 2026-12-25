// Resumen corto de la última corrida: qué falló y por qué.
import { readFileSync } from "node:fs"
const r = JSON.parse(readFileSync(process.argv[2] ?? new URL(".estado/resultado.json", import.meta.url)))
const limpio = (s) => s.replace(/\u001b\[[0-9;]*m/g, "")
const ver = (s) => { s.suites?.forEach(ver); s.specs?.forEach((sp) => { if (sp.ok) return
  const e = sp.tests[0].results[0]?.errors ?? []
  console.log(`✗ ${sp.title}`)
  for (const x of e.slice(0, 2)) console.log("   " + limpio(x.message).split("\n").filter((l) => l.trim() && !/^\s*(Call log|- waiting|at )/.test(l)).slice(0, 9).join("\n   ") + (x.location ? `\n   (${x.location.file.split(/[\\/]/).pop()}:${x.location.line})` : "")) }) }
r.suites.forEach(ver)
const { expected, unexpected, skipped } = r.stats
console.log(`\n${expected} bien, ${unexpected} mal, ${skipped} salteadas, ${Math.round(r.stats.duration / 1000)} s`)
