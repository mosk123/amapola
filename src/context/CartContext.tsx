"use client";

import { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import type { CartItem, ColorKey, Product } from "@/types";
import { priceOf } from "@/lib/data";
import { useCatalog } from "@/context/CatalogContext";

/**
 * El carrito se guarda en el navegador (solo qué prenda, color y talle) para que no se pierda
 * si la página se recarga entera — por ejemplo, la primera navegación después de un deploy.
 * Al cargarlo se rearma con el catálogo actual: precios al día y sin prendas que ya no estén.
 */
const STORAGE_KEY = "amapola-cart-v1";
type StoredLine = { id: string; color: string; size: string };

function readStored(): StoredLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw as StoredLine[]).filter((l) => l && typeof l.id === "string" && typeof l.size === "string") : [];
  } catch {
    return [];
  }
}

/** Arma la prenda del carrito con los datos del catálogo, o null si ese catálogo no la tiene disponible. */
function toCartItem(line: StoredLine, catalog: Product[]): CartItem | null {
  const product = catalog.find((p) => p.id === line.id);
  const color = line.color as ColorKey;
  if (!product || !product.colors.includes(color) || product.soldOut?.includes(color)) return null;
  return { ...product, price: priceOf(product, color), color, size: line.size, qty: 1 };
}

const sameLine = (a: StoredLine, b: StoredLine) => a.id === b.id && a.color === b.color && a.size === b.size;

/**
 * Rearma el carrito guardado. Las páginas se guardan ya armadas y pueden traer un catálogo viejo: antes de
 * descartar una prenda que ahí no está, se consulta al servidor. Si no se puede consultar vuelve en `unknown`.
 */
async function restoreCart(catalog: Product[]): Promise<{ items: CartItem[]; unknown: StoredLine[] }> {
  const lines = readStored();
  const isItem = (it: CartItem | null): it is CartItem => it !== null;
  const missing = lines.filter((l) => !toCartItem(l, catalog));
  if (missing.length === 0) return { items: lines.map((l) => toCartItem(l, catalog)).filter(isItem), unknown: [] };
  try {
    const query = new URLSearchParams([...new Set(missing.map((l) => l.id))].map((id) => ["id", id]));
    const res = await fetch(`/api/carrito?${query}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(String(res.status));
    const live = (await res.json()) as Product[];
    return { items: lines.map((l) => toCartItem(l, catalog) ?? toCartItem(l, live)).filter(isItem), unknown: [] };
  } catch {
    return { items: lines.map((l) => toCartItem(l, catalog)).filter(isItem), unknown: missing };
  }
}

function saveCart(items: StoredLine[]) {
  try {
    const lines: StoredLine[] = items.map((i) => ({ id: i.id, color: i.color, size: i.size }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // Navegador sin almacenamiento (modo privado estricto): el carrito sigue funcionando en memoria
  }
}

interface CartContextValue {
  items: CartItem[];
  /** false hasta leer el carrito guardado (evita mostrar "carrito vacío" por un instante) */
  ready: boolean;
  cartOpen: boolean;
  cartCount: number;
  subtotal: number;
  addToCart: (product: Product, color: ColorKey, size: string) => void;
  removeFromCart: (index: number) => void;
  updateQty: (index: number, delta: number) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const catalog = useCatalog();
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  // Prendas guardadas que no se pudieron consultar (sin conexión): no se muestran, pero tampoco se borran
  const unknown = useRef<StoredLine[]>([]);

  // Leer el carrito guardado una sola vez, al montar (en el servidor no hay localStorage)
  useEffect(() => {
    let active = true;
    restoreCart(catalog).then((restored) => {
      if (!active) return;
      unknown.current = restored.unknown;
      // Mientras se leía pudo haber agregado otra prenda: se suma a las guardadas
      setItems((prev) => [...restored.items, ...prev.filter((p) => !restored.items.some((r) => sameLine(r, p)))]);
      setReady(true);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready) saveCart([...items, ...unknown.current.filter((u) => !items.some((i) => sameLine(i, u)))]);
  }, [items, ready]);

  const cartCount = items.reduce((s, i) => s + i.qty, 0);
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);

  const addToCart = useCallback((product: Product, color: ColorKey, size: string) => {
    setItems((prev) => {
      const idx = prev.findIndex(
        (it) => it.id === product.id && it.color === color && it.size === size
      );
      // Cada prenda es única: si ya está en el carrito no se suma otra
      if (idx >= 0) return prev;
      // Precio del color elegido (algunos colores cuestan distinto)
      return [...prev, { ...product, price: priceOf(product, color), color, size, qty: 1 }];
    });
    setCartOpen(true);
  }, []);

  const removeFromCart = useCallback((index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const updateQty = useCallback((index: number, delta: number) => {
    setItems((prev) =>
      // Máximo 1 por prenda (son únicas)
      prev.map((it, i) => i === index ? { ...it, qty: Math.min(1, Math.max(1, it.qty + delta)) } : it)
    );
  }, []);

  const clearCart = useCallback(() => {
    unknown.current = [];
    setItems([]);
  }, []);

  return (
    <CartContext.Provider value={{
      items, ready, cartOpen, cartCount, subtotal,
      addToCart, removeFromCart, updateQty, clearCart,
      openCart: () => setCartOpen(true),
      closeCart: () => setCartOpen(false),
    }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
