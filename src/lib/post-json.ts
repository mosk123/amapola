/**
 * POST de un formulario a la API propia. Lanza un Error con el texto para mostrar: el que
 * mandó el servidor, o uno en castellano si no hay internet o la respuesta no se entiende.
 */
export async function postJson<T>(url: string, body: unknown, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("No hay conexión. Revisá internet y probá de nuevo.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error || fallback);
  return data;
}
