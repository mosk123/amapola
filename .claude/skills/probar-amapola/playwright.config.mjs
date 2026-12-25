import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "casos",
  outputDir: ".estado/fallas",
  fullyParallel: true,
  workers: 4,
  retries: 0, // una prueba que anda "a veces" es una falla
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [["list"], ["json", { outputFile: ".estado/resultado.json" }]],
  use: {
    baseURL: process.env.APP,
    channel: "msedge", // ya viene con Windows
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
    viewport: { width: 1280, height: 900 },
    screenshot: "only-on-failure",
    actionTimeout: 10_000,
  },
})
