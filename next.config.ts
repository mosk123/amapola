// Sin sintaxis de TypeScript a propósito: ver scripts/next-config-hook.mjs

const isDev = process.env.NODE_ENV !== "production";

/**
 * Política de contenido: solo se cargan recursos del propio sitio, fotos de Cloudinary y
 * Google Analytics (script de googletagmanager y envío de visitas a google-analytics).
 * 'unsafe-inline' en scripts lo necesita Next para hidratar sin nonces (los nonces obligan a
 * renderizar todo dinámico); en estilos, por los estilos inline de los componentes.
 * En desarrollo se suman eval y websockets para el recargado en caliente.
 */
const GA = "https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${GA}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://res.cloudinary.com ${GA}`,
  "font-src 'self' data:",
  `connect-src 'self' ${GA}${isDev ? " ws: wss:" : ""}`,
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // HTTPS obligatorio por 1 año (solo en producción: en localhost no aplica)
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Permite acceder al dev server a través de un túnel ngrok (para probar
  // el redirect de Mercado Pago y, después, el webhook, sobre HTTPS real).
  allowedDevOrigins: ["*.ngrok-free.app", "*.ngrok-free.dev", "*.ngrok.app", "*.ngrok.io"],
  images: {
    formats: ["image/webp", "image/avif"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

// Object.create da "any": sin anotaciones TS, así el chequeo de tipos no falla por tipos inferidos
export default Object.assign(Object.create(Object.prototype), nextConfig);
