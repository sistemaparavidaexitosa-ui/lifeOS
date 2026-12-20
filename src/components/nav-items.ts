// Navegación — espejo de NAV[] en LifeOS 4.html. Ver /docs/UX_MAP.md para el
// mapeo completo vista HTML -> ruta -> componente -> fuente de datos -> acción.
//
// Actualización (rediseño Monday-style): cada item ahora declara `icon`
// (clave de NAV_ICONS en src/components/icons.tsx) para la sidebar con
// íconos, y `color` (token de acento por sección) para dar contexto visual
// rápido — igual que los grupos de colores de Monday.com.
import type { NavIconKey } from "./icons";

export interface NavItem {
  href: string;
  label: string;
  group: string;
  icon: NavIconKey;
  color: string; // variable CSS de acento, ver globals.css
  /**
   * Fuera del menú lateral, pero presente en esta lista.
   *
   * /notebooks y /activity se alcanzan desde el conmutador del espacio
   * (WorkspaceTabs), no desde el menú: los cuadernos y lo que ha pasado viven
   * DENTRO del espacio de trabajo, igual que los proyectos. /intelligence y /intelligence/memory, desde el panel de
   * /money y desde Configuración, por la razón que se explica más abajo.
   *
   * En los dos casos la entrada tiene que figurar aquí igualmente, porque de
   * esta lista sale el título de la barra superior (AppShell) y sin ella la
   * pantalla se titularía "Life OS".
   */
  hidden?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/home", label: "Home", group: "Panel", icon: "home", color: "var(--accent)" },
  // Fuera de la interfaz (rediseño); la ruta y su backend siguen.
  { href: "/reports", label: "Reportes", group: "Panel", icon: "reports", color: "var(--accent)", hidden: true },
  { href: "/execution", label: "Proyectos y Tareas", group: "Execution OS", icon: "board", color: "var(--c-purple)" },
  { href: "/execution/eisenhower", label: "Matriz de Eisenhower", group: "Execution OS", icon: "eisenhower", color: "var(--c-purple)", hidden: true },
  { href: "/graph", label: "Mapa de dependencias", group: "Execution OS", icon: "graph", color: "var(--c-purple)", hidden: true },
  // /planning vive dentro de /time (rediseño): la ruta redirige.
  { href: "/planning", label: "Tiempo y planeación", group: "Execution OS", icon: "planning", color: "var(--c-purple)", hidden: true },
  { href: "/time", label: "Tiempo y planeación", group: "Execution OS", icon: "time", color: "var(--c-purple)" },
  { href: "/notebooks", label: "Notebooks", group: "Execution OS", icon: "workspaces", color: "var(--c-purple)", hidden: true },
  { href: "/activity", label: "Actividad", group: "Execution OS", icon: "workspaces", color: "var(--c-purple)", hidden: true },
  // "Equipos y Colaboración" (/workspaces) ya no está aquí: los espacios de
  // trabajo son el contenedor de los proyectos (migraciones 0030/0031), no un
  // módulo aparte, y se administran desde /execution con el selector de
  // espacio y el panel de Equipo. El ícono `workspaces` sigue en icons.tsx
  // porque ese selector lo usa.
  { href: "/development", label: "Desarrollo personal", group: "Personal Development OS", icon: "development", color: "var(--c-orange)" },
  { href: "/development/goals", label: "Metas Personales", group: "Personal Development OS", icon: "personalGoals", color: "var(--c-orange)" },
  { href: "/development/routines", label: "Rutinas y Hábitos", group: "Personal Development OS", icon: "routines", color: "var(--c-orange)" },
  // La pestaña Analítica de Rutinas (F2) vive en su propia ruta para que
  // Recharts solo se descargue ahí; la entrada existe para el título.
  { href: "/development/routines/analytics", label: "Rutinas y Hábitos", group: "Personal Development OS", icon: "routines", color: "var(--c-orange)", hidden: true },
  // "Hábitos" ya no es una entrada: desde 0046 un hábito no existe fuera de su
  // rutina, así que una pantalla propia solo podía enseñar una lista sin el
  // contexto que la hace legible. /development/habits sobrevive como redirect.
  { href: "/development/habits", label: "Hábitos", group: "Personal Development OS", icon: "habits", color: "var(--c-orange)", hidden: true },
  { href: "/development/library", label: "Biblioteca", group: "Personal Development OS", icon: "library", color: "var(--c-orange)" },
  { href: "/development/nutrition", label: "Nutrición", group: "Personal Development OS", icon: "nutrition", color: "var(--c-orange)" },
  // "Intelligence OS" ya no es una sección del menú. Anunciarla como tal
  // prometía un cerebro central que todavía no existe: el motor está
  // construido para cinco ámbitos y `analyze()` solo acepta Dinero
  // (lib/insights/actions.ts). Las recomendaciones se leen donde se generan
  // —el panel embebido al final de /money—, no en una bandeja aparte.
  //
  // Las DOS pantallas siguen vivas, y no por nostalgia: lo que silencias
  // vuelve como contexto de rechazo del próximo análisis, así que tiene que
  // haber dónde ver y deshacer lo silenciado. Se llega desde el enlace del
  // propio panel y desde la tarjeta de Configuración.
  { href: "/intelligence", label: "Recomendaciones", group: "Intelligence OS", icon: "insights", color: "var(--c-teal)", hidden: true },
  { href: "/intelligence/memory", label: "Memoria", group: "Intelligence OS", icon: "memory", color: "var(--c-teal)", hidden: true },
  { href: "/money", label: "Dashboard y Gastos", group: "Money OS (privado)", icon: "money", color: "var(--c-green)" },
  { href: "/money/budget", label: "Presupuesto", group: "Money OS (privado)", icon: "budget", color: "var(--c-green)" },
  { href: "/money/analisis", label: "Análisis de gasto", group: "Money OS (privado)", icon: "budget", color: "var(--c-green)" },
  { href: "/money/watchlist", label: "Watchlist", group: "Money OS (privado)", icon: "investments", color: "var(--c-green)" },
  { href: "/investments", label: "Inversiones", group: "Money OS (privado)", icon: "investments", color: "var(--c-green)" },
  { href: "/savings", label: "Ahorros", group: "Money OS (privado)", icon: "savings", color: "var(--c-green)" },
  { href: "/debt", label: "Deudas", group: "Money OS (privado)", icon: "debt", color: "var(--c-green)" },
  { href: "/cashback", label: "Cashback", group: "Money OS (privado)", icon: "cashback", color: "var(--c-green)" },
  { href: "/wealth", label: "Patrimonio", group: "Money OS (privado)", icon: "wealth", color: "var(--c-green)" },
  { href: "/goals", label: "Metas Financieras", group: "Money OS (privado)", icon: "goals", color: "var(--c-green)" },
  { href: "/household", label: "Hogar y Dependientes", group: "Money OS (privado)", icon: "household", color: "var(--c-green)" },
  { href: "/settings", label: "Configuración", group: "Cuenta", icon: "settings", color: "var(--muted)" },
  // El panel de administración (0044) no puede estar en el menú: esta lista la
  // importa un componente cliente y es la misma para todo el mundo, así que
  // ponerlo aquí visible anunciaría la ruta a quien recibe un 404 al abrirla.
  // Se alcanza desde Configuración, y solo si eres administrador. Figura de
  // todos modos porque de esta lista sale el título de la barra superior: sin
  // la entrada, la pantalla se titularía "Life OS".
  { href: "/admin", label: "Administración", group: "Cuenta", icon: "settings", color: "var(--muted)", hidden: true },
  // El panel del arranque guiado (D-165). Oculto como /admin: se llega desde el
  // índice de administración, pero de aquí sale el título de la barra superior.
  { href: "/admin/ritual", label: "Arranque guiado", group: "Cuenta", icon: "settings", color: "var(--muted)", hidden: true }
];

// ============================================================================
// Rediseño: barra de navegación inferior + pestañas superiores por sección.
//
// La barra inferior lleva CINCO destinos; el del centro es el Centro (un
// objetivo, no una ruta: abre el agente). Lo que antes eran los submenús de
// cada grupo del menú lateral son ahora las PESTAÑAS de arriba de su sección.
// El menú lateral solo guarda Configuración.
// ============================================================================

export interface Pestana {
  href: string;
  label: string;
}

export interface SeccionDeNav {
  id: "home" | "execution" | "centro" | "money" | "development";
  label: string;
  /** `null` en el Centro: no navega, abre el agente. */
  href: string | null;
  pestanas: Pestana[];
  /** Prefijos de ruta que pertenecen a la sección (además de sus pestañas). */
  rutas: string[];
}

export const SECCIONES: SeccionDeNav[] = [
  { id: "home", label: "Home", href: "/home", pestanas: [], rutas: ["/home"] },
  {
    id: "execution",
    label: "Execution",
    href: "/execution",
    pestanas: [
      { href: "/execution", label: "Proyectos y Tareas" },
      { href: "/time", label: "Tiempo y planeación" }
      // Notebooks y Actividad no: viven DENTRO del espacio de trabajo y ya
      // tienen sus pestañas (WorkspaceTabs) junto al selector de espacio.
    ],
    rutas: ["/execution", "/time", "/planning", "/notebooks", "/activity", "/workspaces", "/graph", "/reports"]
  },
  { id: "centro", label: "Centro", href: null, pestanas: [], rutas: [] },
  {
    id: "money",
    label: "Money",
    href: "/money",
    pestanas: [
      { href: "/money", label: "Dashboard" },
      { href: "/money/budget", label: "Presupuesto" },
      { href: "/money/analisis", label: "Análisis" },
      { href: "/investments", label: "Inversiones" },
      { href: "/money/watchlist", label: "Watchlist" },
      { href: "/savings", label: "Ahorros" },
      { href: "/debt", label: "Deudas" },
      { href: "/goals", label: "Metas" },
      { href: "/wealth", label: "Patrimonio" },
      { href: "/cashback", label: "Cashback" },
      { href: "/household", label: "Hogar" }
    ],
    rutas: ["/money", "/investments", "/savings", "/debt", "/goals", "/wealth", "/cashback", "/household", "/intelligence"]
  },
  {
    id: "development",
    label: "Desarrollo",
    href: "/development",
    pestanas: [
      { href: "/development", label: "Panel" },
      { href: "/development/goals", label: "Metas" },
      { href: "/development/routines", label: "Rutinas y Hábitos" },
      { href: "/development/library", label: "Biblioteca" },
      { href: "/development/nutrition", label: "Nutrición" }
    ],
    rutas: ["/development", "/habits"]
  }
];

const bajo = (ruta: string, prefijo: string) => ruta === prefijo || ruta.startsWith(`${prefijo}/`);

/** La sección de una ruta, o `null` si no es de ninguna (Configuración, Admin). */
export function seccionDe(ruta: string): SeccionDeNav | null {
  return SECCIONES.find((s) => s.rutas.some((p) => bajo(ruta, p))) ?? null;
}

/** La pestaña de la sección que corresponde a la ruta: la de prefijo más largo. */
export function pestanaActiva(ruta: string, s: SeccionDeNav): Pestana | null {
  const candidatas = s.pestanas.filter((p) => bajo(ruta, p.href) || (p.href === "/time" && bajo(ruta, "/planning")));
  return candidatas.sort((a, b) => b.href.length - a.href.length)[0] ?? null;
}
