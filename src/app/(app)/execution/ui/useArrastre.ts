"use client";

// Mantener pulsada una fila del árbol y arrastrarla: arriba/abajo elige el
// hueco, a los lados elige el nivel (arrastre.ts decide qué niveles caben).
//
// - En el teléfono: mantener ~0,4 s sin mover el dedo. Si el dedo se mueve
//   antes, era un desplazamiento o un deslizamiento y no se toca nada.
// - Con ratón: mantener, o simplemente pulsar y mover.
// Mientras se arrastra, la página no se desplaza con el dedo (se cancela el
// `touchmove`); cerca de los bordes se desplaza sola.
//
// Va por el DOM y no por React a cada movimiento: la fila fantasma y la línea
// de destino se mueven a 60 fps sin volver a pintar la lista.

import { useEffect, useRef } from "react";
import { limitarNivel, rangoDeNivel, type FilaVisible } from "@/lib/domain/execution/arrastre.ts";

/** Compartido con el deslizamiento de las filas y con el toque en el título. */
export const arrastreGlobal = { activo: false, ultimo: 0 };

/** Lo que un toque recién terminado no debe hacer: abrir el detalle. */
export function acabaDeArrastrar() {
  return performance.now() - arrastreGlobal.ultimo < 400;
}

const ESPERA_TACTIL = 420;
const ESPERA_RATON = 260;
/** Píxeles a los lados por nivel. Más que la sangría (22): con el pulgar hace falta margen. */
const PASO_NIVEL = 30;
/** La sangría de cada nivel en la Lista (execution.css, `--xr-sangria`). */
const SANGRIA = 24;
const BORDE_AUTODESPLAZAR = 90;

interface FilaMedida extends FilaVisible {
  top: number;
  bottom: number;
}

interface Gesto {
  id: string;
  nivel: number;
  puntero: number;
  tipo: string;
  x0: number;
  y0: number;
  x: number;
  y: number;
  temporizador: number;
  activo: boolean;
  filas: FilaMedida[];
  rama: HTMLElement | null;
  fantasma: HTMLElement | null;
  indicador: HTMLElement | null;
  baseContenedor: number;
  /** Lo que de verdad se desplaza. En la app es <body>, no la ventana: medir con
   *  `window.scrollY` (siempre 0) dejaba la línea lejos en cuanto la página se movía. */
  desplazador: HTMLElement;
  destino: { prev: FilaVisible | null; nivel: number } | null;
  cuadro: number;
}

/** El primer antepasado que se desplaza; si ninguno, el documento. */
function desplazadorDe(el: HTMLElement): HTMLElement {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (/(auto|scroll|overlay)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

export function useArrastre({
  contenedor,
  habilitado,
  alSoltar
}: {
  contenedor: React.RefObject<HTMLElement | null>;
  habilitado: boolean;
  alSoltar: (id: string, prev: FilaVisible | null, nivel: number) => void;
}) {
  const gesto = useRef<Gesto | null>(null);
  const soltarRef = useRef(alSoltar);
  soltarRef.current = alSoltar;
  const habilitadoRef = useRef(habilitado);
  habilitadoRef.current = habilitado;
  // Las funciones se crean UNA vez: los oyentes de `window` se quitan con la
  // misma referencia con la que se pusieron, aunque la lista se vuelva a pintar.
  const piezas = useRef<ReturnType<typeof crear> | null>(null);
  if (!piezas.current) piezas.current = crear();
  const { limpiar, empezar } = piezas.current;

  // Registrado ANTES de que empiece ningún gesto y no pasivo: es la única
  // forma de que Safari deje de desplazar la página bajo el dedo.
  useEffect(() => {
    const bloquear = (e: TouchEvent) => {
      if (arrastreGlobal.activo) e.preventDefault();
    };
    const sinMenu = (e: Event) => {
      if (gesto.current) e.preventDefault();
    };
    document.addEventListener("touchmove", bloquear, { passive: false });
    document.addEventListener("contextmenu", sinMenu);
    return () => {
      document.removeEventListener("touchmove", bloquear);
      document.removeEventListener("contextmenu", sinMenu);
      limpiar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez.
  }, []);

  function crear() {
    function limpiar() {
      const g = gesto.current;
      gesto.current = null;
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alLevantar);
      window.removeEventListener("pointercancel", alCancelar);
      document.removeEventListener("scroll", alDesplazar, true);
      if (!g) return;
      window.clearTimeout(g.temporizador);
      cancelAnimationFrame(g.cuadro);
      g.fantasma?.remove();
      g.indicador?.remove();
      g.rama?.removeAttribute("data-arrastrando");
      document.documentElement.removeAttribute("data-xr-arrastrando");
      if (g.activo) {
        arrastreGlobal.activo = false;
        arrastreGlobal.ultimo = performance.now();
      }
    }

    function activar() {
      const g = gesto.current;
      const caja = contenedor.current;
      if (!g || !caja) return;
      const fila = caja.querySelector<HTMLElement>(`.xr-fila[data-tarea="${CSS.escape(g.id)}"]`);
      if (!fila) return limpiar();
      g.activo = true;
      arrastreGlobal.activo = true;
      navigator.vibrate?.(12);

      g.rama = fila.closest<HTMLElement>("li.xr-nodo");
      g.desplazador = desplazadorDe(caja);
      const scroll = g.desplazador.scrollTop;
      g.filas = [...caja.querySelectorAll<HTMLElement>(".xr-fila[data-tarea]")]
        .filter((el) => !g.rama?.contains(el))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { id: el.dataset.tarea!, nivel: Number(el.dataset.nivel ?? 0), top: r.top + scroll, bottom: r.bottom + scroll };
        });
      g.baseContenedor = caja.getBoundingClientRect().top + scroll;

      // La fila fantasma: una copia de la fila que sigue al dedo.
      const r = fila.getBoundingClientRect();
      const fantasma = document.createElement("div");
      fantasma.className = "xr-fantasma";
      fantasma.style.left = `${r.left}px`;
      fantasma.style.top = `${r.top}px`;
      fantasma.style.width = `${r.width}px`;
      const copia = fila.querySelector(".xr-fila-cuerpo")?.cloneNode(true) as HTMLElement | undefined;
      if (copia) {
        copia.removeAttribute("style");
        fantasma.appendChild(copia);
      }
      document.body.appendChild(fantasma);
      g.fantasma = fantasma;

      const indicador = document.createElement("div");
      indicador.className = "xr-indicador";
      // En <body> y fijo, por encima de la fila fantasma: si no, la copia
      // que sigue al dedo tapaba justo la línea que dice dónde cae.
      const marco = caja.getBoundingClientRect();
      indicador.style.left = `${marco.left}px`;
      indicador.style.width = `${marco.width}px`;
      document.body.appendChild(indicador);
      g.indicador = indicador;

      g.rama?.setAttribute("data-arrastrando", "");
      document.documentElement.setAttribute("data-xr-arrastrando", "");
      // Lo que la selección de texto o el menú del sistema hayan empezado.
      window.getSelection()?.removeAllRanges();

      // Si la página se mueve (rueda, inercia, desplazamiento automático), la línea la sigue.
      document.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
      mover();
      autodesplazar();
    }

    function alDesplazar() {
      if (gesto.current?.activo) mover();
    }

    function mover() {
      const g = gesto.current;
      if (!g?.activo) return;
      if (g.fantasma) g.fantasma.style.transform = `translate3d(${(g.x - g.x0) * 0.35}px, ${g.y - g.y0}px, 0) scale(1.02)`;

      const scroll = g.desplazador.scrollTop;
      const y = g.y + scroll;
      let hueco = 0;
      while (hueco < g.filas.length && (g.filas[hueco]!.top + g.filas[hueco]!.bottom) / 2 < y) hueco++;
      const prev = g.filas[hueco - 1] ?? null;
      const next = g.filas[hueco] ?? null;
      const rango = rangoDeNivel(prev, next);
      const nivel = limitarNivel(g.nivel + Math.round((g.x - g.x0) / PASO_NIVEL), rango);
      g.destino = { prev: prev ? { id: prev.id, nivel: prev.nivel } : null, nivel };

      if (g.indicador) {
        // La línea va donde caerá de verdad: pegada a la fila de abajo si queda
        // a su nivel (hermana de ella), o pegada a la de arriba si se mete en su
        // rama. Entre las dos puede haber «Añadir subtarea» o «2 hechas», y con
        // una sola regla la línea quedaba lejos del dedo.
        const conLaDeAbajo = next && (!prev || nivel <= next.nivel);
        const linea = conLaDeAbajo ? next.top : prev ? prev.bottom : g.baseContenedor;
        g.indicador.style.transform = `translate3d(0, ${linea - scroll - 1}px, 0)`;
        g.indicador.style.paddingLeft = `${26 + nivel * SANGRIA}px`;
        g.indicador.dataset.nivel = String(nivel);
      }
    }

    function autodesplazar() {
      const g = gesto.current;
      if (!g?.activo) return;
      const abajo = window.innerHeight - BORDE_AUTODESPLAZAR - 40;
      let v = 0;
      if (g.y < BORDE_AUTODESPLAZAR) v = -Math.ceil((BORDE_AUTODESPLAZAR - g.y) / 6);
      else if (g.y > abajo) v = Math.ceil((g.y - abajo) / 6);
      if (v) {
        g.desplazador.scrollBy(0, v);
        mover();
      }
      g.cuadro = requestAnimationFrame(autodesplazar);
    }

    function alMover(e: PointerEvent) {
      const g = gesto.current;
      if (!g || e.pointerId !== g.puntero) return;
      g.x = e.clientX;
      g.y = e.clientY;
      if (g.activo) {
        e.preventDefault();
        mover();
        return;
      }
      const lejos = Math.hypot(g.x - g.x0, g.y - g.y0) > 8;
      if (!lejos) return;
      // El ratón arrastra con solo moverse; el dedo que se mueve antes de tiempo
      // estaba desplazando la página o deslizando la fila.
      if (g.tipo === "mouse") {
        window.clearTimeout(g.temporizador);
        activar();
      } else limpiar();
    }

    function alLevantar(e: PointerEvent) {
      const g = gesto.current;
      if (!g || e.pointerId !== g.puntero) return;
      const destino = g.activo ? g.destino : null;
      const id = g.id;
      limpiar();
      if (destino) soltarRef.current(id, destino.prev, destino.nivel);
    }

    function alCancelar(e: PointerEvent) {
      const g = gesto.current;
      if (!g || e.pointerId !== g.puntero) return;
      limpiar();
    }

    /** Para el `onPointerDown` de cada fila. */
    function empezar(e: React.PointerEvent, id: string, nivel: number) {
      if (!habilitadoRef.current || gesto.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // El círculo tiene su propio «mantener» (todos los estados) y los botones
      // de la fila hacen lo suyo.
      if ((e.target as HTMLElement).closest(".xr-estado, .xr-plegar, .xr-fila-agregar, .xr-mas-hondas")) return;
      gesto.current = {
        id,
        nivel,
        puntero: e.pointerId,
        tipo: e.pointerType,
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        y: e.clientY,
        temporizador: window.setTimeout(activar, e.pointerType === "mouse" ? ESPERA_RATON : ESPERA_TACTIL),
        activo: false,
        filas: [],
        rama: null,
        fantasma: null,
        indicador: null,
        baseContenedor: 0,
        desplazador: document.documentElement,
        destino: null,
        cuadro: 0
      };
      window.addEventListener("pointermove", alMover, { passive: false });
      window.addEventListener("pointerup", alLevantar);
      window.addEventListener("pointercancel", alCancelar);
    }

    return { limpiar, empezar };
  }

  return empezar;
}
