/**
 * Hostinger renombra next.config.ts a "<hash>.next.config.ts" y agrega su propio
 * next.config.ts que lo importa SIN extensión. Su servidor tiene un glibc viejo, así
 * que Next 16.4 usa el SWC en wasm, que deja ese import como ESM, y Node no resuelve
 * imports sin extensión. Este hook completa la extensión y carga el archivo como JS
 * (por eso next.config.ts no usa sintaxis de TypeScript).
 */
import module from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const resolve = (specifier, context, next) => {
  if (/\.next\.config$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL);
    if (existsSync(fileURLToPath(url))) return { url: url.href, format: "module", shortCircuit: true };
  }
  return next(specifier, context);
};
const load = (url, context, next) => {
  if (/\.next\.config\.ts$/.test(url)) {
    return { format: "module", source: readFileSync(fileURLToPath(url), "utf8"), shortCircuit: true };
  }
  return next(url, context);
};

if (module.registerHooks) {
  module.registerHooks({ resolve, load });
} else {
  console.warn("next-config-hook: este Node no tiene module.registerHooks");
}
