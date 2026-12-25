---
name: probar-amapola
description: Batería completa de pruebas de la tienda Amapola (catálogo, carrito, compra por transferencia y Mercado Pago, avisos de pago, reservas y contacto). Usar SIEMPRE antes de publicar la tienda o de decir que algo anda, y después de tocar el checkout, los avisos, el catálogo o la base.
---

# Probar Amapola

```powershell
node .claude/skills/probar-amapola/probar.mjs
```

La primera vez, `npm ci` en esta carpeta. Necesita Docker abierto. Tarda unos 2 minutos.

- `compra`: solo ese archivo. `-g MP-07`: una sola prueba.
- `--sin-compilar`: si no cambió `src/`. `--apagar`: apaga la base; hacerlo al terminar.
- `node resumen.mjs`: qué falló en la última corrida.

## Es seguro
Base local propia (`esquema.sql` + `scripts/seed-db.ts`), creada de cero cada vez. `simulador.mjs` reemplaza a Mercado Pago, Resend y Twilio y bloquea cualquier otra salida: no cobra, no manda mails ni WhatsApp y no toca la base real.

El repo no tiene migraciones: si se cambia una tabla en Supabase, actualizar `esquema.sql`.

## Qué cubre
| Archivo | Qué |
|---|---|
| `01-catalogo` (CAT, NAV, SEG) | pantallas en computadora y celular, filtros, buscador, carrito, navegación, permisos de la base |
| `02-compra` (COM) | transferencia, Mercado Pago, envíos, cortes de internet, dos personas por la misma prenda, datos inventados |
| `03-avisos` (MP, RES) | avisos de Mercado Pago (firma, repetidos, doble venta) y botones "Pago recibido" / "Liberar" |
| `04-contacto` (CON) | formulario de contacto |

No cubre: un pago real, que los mails y WhatsApp lleguen, las fotos de Cloudinary ni Google Analytics.

## Reglas
- Una prueba que falla es un error de la tienda hasta demostrar lo contrario. No hay reintentos ni se afloja la prueba.
- Cada prueba usa su prenda (`prenda(n)`): no repetir el número. Hay un tope real de 20 pedidos por transferencia por hora, así que `--repeat-each` no sirve en esas.
- Error que aparezca en producción = caso nuevo. Informar los números reales.
