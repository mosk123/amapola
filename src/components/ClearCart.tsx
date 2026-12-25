"use client";

import { useEffect } from "react";
import { useCart } from "@/context/CartContext";

/** Vacía el carrito al volver de Mercado Pago con el pago hecho. */
export default function ClearCart() {
  const { ready, clearCart } = useCart();
  useEffect(() => {
    if (ready) clearCart();
  }, [ready, clearCart]);
  return null;
}
