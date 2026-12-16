"use client";

// Imágenes de un board (D-216): subir desde la galería y ver con URL firmada.
//
// Cada foto se vuelve a codificar en el navegador antes de subirla (≤ 2000 px,
// WebP o JPEG): una foto de 12 MP del iPhone pasa de ~4 MB a unos cientos de
// KB, y lo que llega al bucket siempre es una imagen limpia (nada de SVG ni
// HEIC). El bucket es privado; se ve con URLs firmadas que el servidor da al
// abrir el board y el cliente pide para lo recién subido.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { nuevoId } from "@/lib/domain/execution/board-bloques.ts";

const BUCKET = "board-images";
const LADO_MAX = 2000;
const VIGENCIA_S = 60 * 60 * 12;

interface Imagenes {
  boardId: string;
  urls: Record<string, string>;
  pedir: (ruta: string) => void;
  subir: (archivo: File) => Promise<{ ruta: string; proporcion: number }>;
}

const Ctx = createContext<Imagenes | null>(null);

export function ProveedorImagenes({ boardId, iniciales, children }: { boardId: string; iniciales: Record<string, string>; children: ReactNode }) {
  const [urls, setUrls] = useState<Record<string, string>>(iniciales);
  const pendientes = useRef(new Set<string>());
  const pedidas = useRef(new Set<string>(Object.keys(iniciales)));
  const timer = useRef<number | null>(null);

  const pedir = useCallback((ruta: string) => {
    if (pedidas.current.has(ruta)) return;
    pedidas.current.add(ruta);
    pendientes.current.add(ruta);
    if (timer.current) return;
    // Se juntan las que pidan los bloques en el mismo instante: una sola llamada.
    timer.current = window.setTimeout(async () => {
      timer.current = null;
      const rutas = [...pendientes.current];
      pendientes.current.clear();
      const { data } = await createClient().storage.from(BUCKET).createSignedUrls(rutas, VIGENCIA_S);
      const nuevas: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) nuevas[d.path] = d.signedUrl;
      setUrls((u) => ({ ...u, ...nuevas }));
    }, 30);
  }, []);

  const subir = useCallback(
    async (archivo: File) => {
      const { blob, proporcion, extension } = await comprimir(archivo);
      const ruta = `${boardId}/${nuevoId()}.${extension}`;
      const supabase = createClient();
      const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { contentType: blob.type, upsert: false });
      if (error) throw new Error(error.message.includes("row-level security") ? "No tienes permiso para subir imágenes a este board." : "No se pudo subir la imagen.");
      // Mientras llega la URL firmada, la imagen se ve desde la memoria.
      const local = URL.createObjectURL(blob);
      pedidas.current.add(ruta);
      setUrls((u) => ({ ...u, [ruta]: local }));
      void supabase.storage
        .from(BUCKET)
        .createSignedUrl(ruta, VIGENCIA_S)
        .then(({ data }) => {
          if (data?.signedUrl) setUrls((u) => ({ ...u, [ruta]: data.signedUrl }));
        });
      return { ruta, proporcion };
    },
    [boardId]
  );

  const valor = useMemo(() => ({ boardId, urls, pedir, subir }), [boardId, urls, pedir, subir]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useImagenes(): Imagenes | null {
  return useContext(Ctx);
}

/** La URL para mostrar una ruta; la pide si todavía no está. */
export function useUrlImagen(ruta: string | undefined): string | undefined {
  const ctx = useContext(Ctx);
  const url = ruta ? ctx?.urls[ruta] : undefined;
  useEffect(() => {
    if (ruta && ctx && !url) ctx.pedir(ruta);
  }, [ruta, url, ctx]);
  return url;
}

async function decodificar(archivo: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch {
    // Safari viejo: sin opciones o sin createImageBitmap para algunos tipos.
    const url = URL.createObjectURL(archivo);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error("Ese formato de imagen no se puede abrir aquí. Prueba con una foto JPEG o PNG.");
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

async function comprimir(archivo: File): Promise<{ blob: Blob; proporcion: number; extension: string }> {
  if (!archivo.type.startsWith("image/") && archivo.type !== "") throw new Error("Eso no es una imagen.");
  const fuente = await decodificar(archivo);
  const w0 = "naturalWidth" in fuente ? fuente.naturalWidth : fuente.width;
  const h0 = "naturalHeight" in fuente ? fuente.naturalHeight : fuente.height;
  if (!w0 || !h0) throw new Error("La imagen está vacía.");
  const escala = Math.min(1, LADO_MAX / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * escala));
  const h = Math.max(1, Math.round(h0 * escala));
  const lienzo = document.createElement("canvas");
  lienzo.width = w;
  lienzo.height = h;
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar la imagen.");
  ctx.drawImage(fuente, 0, 0, w, h);
  if ("close" in fuente) fuente.close();

  const aBlob = (tipo: string) => new Promise<Blob | null>((res) => lienzo.toBlob(res, tipo, 0.85));
  let blob = await aBlob("image/webp");
  if (!blob || blob.type !== "image/webp") {
    // Safari no codifica WebP: JPEG sobre blanco (JPEG no tiene transparencia).
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    blob = await aBlob("image/jpeg");
  }
  if (!blob) throw new Error("No se pudo preparar la imagen.");
  return { blob, proporcion: w / h, extension: blob.type === "image/webp" ? "webp" : "jpg" };
}
