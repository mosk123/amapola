import { NextRequest, NextResponse } from "next/server";
import { getLiveCatalog } from "@/lib/catalog";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * Productos del carrito leídos de la base en este momento: GET /api/carrito?id=a&id=b
 * Lo usa el carrito cuando la página (que se guarda ya armada) trae una lista vieja y no reconoce una prenda.
 */
export async function GET(request: NextRequest) {
  const { ok, retryAfter } = rateLimit(`carrito:${clientIp(request)}`, 30, 60_000);
  if (!ok) return NextResponse.json({ error: "Demasiados pedidos." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });
  const ids = new Set(request.nextUrl.searchParams.getAll("id"));
  if (ids.size === 0) return NextResponse.json([]);
  try {
    const products = (await getLiveCatalog()).filter((p) => !p.hidden && ids.has(p.id));
    return NextResponse.json(products, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[carrito] No se pudo leer el catálogo:", err);
    return NextResponse.json({ error: "No pudimos leer el catálogo." }, { status: 503 });
  }
}
