# La IA del Centro: una persona que actúa (DeepSeek, acceso directo con barandillas)

Fecha: 2026-11-30 · Rama: `feat/centro-ia-deepseek` · Estado: aprobado y construido (D-210); sin probar con el modelo real

## 1. Intención

La persona probó el Centro y la IA «se sentía como tonta»: no podía escribir ni
hacer. Lo que pide es un asistente que sea **una réplica del usuario en
acciones** y, a la vez, un **coach personal**: alguien que la conoce, que
analiza todo (incluido su comportamiento) y cuyo único objetivo es que cumpla
sus metas. Palabras de la persona: «permite todo», «que sea como una persona»,
«directo pero cálido», «todo su conocimiento es la app full, es parte de Centro
con la IA transversal».

Por qué se sentía tonta (hallazgos en `main` #87):

- El turno (`src/lib/centro/agente/pensar.ts`) llama a `generateJson` de
  `gemini-provider.ts`: el modelo rellena un JSON de bloques con un esquema; no
  es un agente que decide y actúa.
- Escribir (D-203) solo **propone** una tarjeta; nada pasa hasta pulsar
  Guardar. 22 tablas con adaptador.
- Groq lleva muerto desde ago-2026 y nunca se vio una respuesta real de Gemini
  en producción.
- El **Coach de vida** (0053, D-112/D-113) sigue escribiendo dos veces al día en
  `ai_chat_messages` desde `/api/push/dispatch`, pero su sitio (la burbuja
  `AiChatRail`) se quitó en D-206: sus mensajes no se ven en ningún lado y sus
  push llevan a nada.
- El despachador manda push de siete fuentes (recordatorios, vencimientos,
  coach ×2, identidad, estilo, insights, briefs): satura.

## 2. Objetivos

1. **DeepSeek** como cerebro de la IA del Centro (un solo agente, con
   herramientas nativas tipo OpenAI).
2. **Acceso directo** a todas las tablas de la persona (camino 3), con
   barandillas en el servidor.
3. **Autonomía B → A:** crea y edita directo; pregunta antes de borrar o mover
   dinero; con el tiempo deja de preguntar, por tipo de acción.
4. **Deshacer** cualquier acción de la IA, siempre.
5. **Tarjetas fijadas** que la IA crea en el Centro y se actualizan solas.
6. **Coach proactivo** que escribe primero, como mensaje en el Centro, con tope
   y sin saturar; las notificaciones push quedan para lo que la persona programó.
7. **Búsqueda en internet.**

## 3. No-objetivos

- No se rediseña la interfaz del Centro más allá de: hilo único, aviso de
  acción con Deshacer, zona de tarjetas fijadas, historial de acciones.
- No se migran los demás usos de Gemini (plan de proyecto, recomendaciones,
  sugerencias de aristas, agente Python de manifestación). Siguen en Gemini.
- No se toca Money (D-207) salvo lo que la IA escriba en sus tablas.
- No hay multiusuario nuevo: la IA actúa solo como la persona que la usa.

## 4. Anti-objetivos (fracaso aunque funcione)

- Que se siga sintiendo un formulario: «¿quieres que lo cree?» para algo que
  ya pidió.
- Que la app muestre datos que ella misma no sabe pintar (una tarea
  Pendiente→Completada saltándose `TASK_TRANSITIONS`, una inversión en
  negativo contra D-200).
- Que alguna acción no se pueda deshacer.
- Que abrir la app sea encontrar 15 mensajes o el móvil lleno de push.
- Que la IA pueda ampliar sus propios permisos o borrar su rastro.
- Que vea o toque datos fuera de lo que la persona puede ver en la app.
- Adulación: el coach dice las cosas claras.

## 5. Restricciones

- Next.js + Supabase (RLS activa en todas las tablas; ver memoria de
  permisos: **los grants de las migraciones no son los de la base**, verificar
  contra producción con `aclexplode`).
- `maxDuration = 60` en `/api/centro/turno` (Vercel).
- Toda escritura del agente corre **con la sesión de la persona** (RLS puesta).
  El coach corre por cron sin sesión (D-112): ver §7.6.
- El intérprete sin IA (D-205) se queda delante del modelo.
- Última migración en `main`: 0079. `feat/journal` (sin fusionar) ya usa 0080:
  **las de este proyecto empiezan en 0081**.
- Contrato de las llamadas al modelo: nunca lanzan (D-021); un fallo termina en
  la disculpa con 200 y motivo en el log.

## 6. Enfoques considerados

1. **Agente nuevo con herramientas de dominio** (adaptadores por tabla,
   herramientas genéricas `consultar/escribir`). Lo recomendó Claude por
   respetar las reglas de la app; más código por tabla.
2. **Solo cambiar el modelo** y quitar Guardar. Rápido, pero conserva la
   estructura de JSON de bloques que decepcionó.
3. **Acceso directo a la base** — **ELEGIDO por la persona, «con
   barandillas»**. La IA lee y escribe cualquier tabla tal cual, sin
   adaptadores; el servidor solo comprueba un puñado de reglas, una lista de
   tablas prohibidas y guarda la fila anterior para Deshacer. Máxima potencia,
   mínimo código por tabla. Riesgo: las reglas de negocio viven en el código, no
   en la base (verificado: los triggers de la base son del grafo, del resumen de
   inversiones y de `updated_at`), así que las barandillas son la única defensa.

## 7. Diseño

### 7.1 Proveedor DeepSeek

- Módulo nuevo `src/lib/ai/deepseek-provider.ts`: cliente compatible con
  OpenAI (`/chat/completions`, `tools`, `tool_choice`), sin SDK nuevo si
  `fetch` basta. Variable `DEEPSEEK_API_KEY`; modelo por variable
  `DEEPSEEK_MODEL`.
- Modelo por defecto: el barato (`deepseek-flash`, V4.1) para turnos; el
  coach nocturno puede usar `deepseek-v4-pro`. **Nombres y precios se verifican
  en `api-docs.deepseek.com` al construir**, no de memoria (lección D-193).
- Mismo contrato que el resto: nunca lanza, devuelve `{ok, reason}`.
- Bucle de agente: hasta N rondas de herramientas dentro de un presupuesto de
  tiempo que deje margen bajo los 60 s; si se agota, responde con lo que tenga.

### 7.2 Un solo agente, un solo hilo

- El turno del Centro (`pensarTurno`) deja de usar `generateJson`/bloques: el
  agente responde **texto** y, cuando quiere enseñar algo, llama a la
  herramienta `mostrar` con una sección del registro existente
  (`centro-runtime/secciones`: métricas, gráfica, lista, tabla, progreso…).
- El hilo es único y persistente: los turnos de la persona, las respuestas, las
  acciones y los mensajes del coach viven en la misma conversación (reutilizar
  `ai_chat_messages`, que ya es donde escribe el coach; decidir al construir si
  hace falta una columna `kind`).
- Personalidad (system prompt): directo pero cálido; gira alrededor de las
  metas (`personal_goals`, `key_results`); hace seguimiento de lo que propuso;
  reconoce avances; nombra el autosabotaje sin rodeos; nada de adulación;
  usa la memoria (`memory_items`, incluidas las de `origin='centro'`).

### 7.3 Herramientas

| Herramienta | Qué hace |
|---|---|
| `consultar_sql` | SELECT libre de solo lectura para analizar (agregados, cruces entre tablas, rachas). Ver §7.4. |
| `escribir` | `insert` / `update` / `delete` sobre cualquier tabla no prohibida, vía supabase-js con la sesión. Pasa por §7.5. |
| `deshacer` | Revierte una acción del historial por id. |
| `mostrar` | Pinta una sección en la respuesta. |
| `fijar_tarjeta` / `quitar_tarjeta` / `ordenar_tarjetas` | §7.7. |
| `recordar` | Guarda en `memory_items` (ya existe, D-204). |
| `buscar_web` / `leer_pagina` | Entrega 5, §7.9. |
| `esquema` | Devuelve columnas, tipos, enums y FKs de las tablas permitidas, para que el modelo no adivine. Generado de los tipos de la base. |

### 7.4 Lectura directa

- RPC nueva `agente_consultar(sql text)`, **`security invoker`**, que ejecuta
  dentro de `set transaction read only`, con `statement_timeout` corto (≈3 s) y
  un límite de filas (≈200) en el resultado. RLS aplica porque corre como la
  persona.
- Rechaza en el servidor: lo que no sea un solo `select`/`with`, y cualquier
  mención a tablas prohibidas o esquemas fuera de `public`.
- Permisos de la función: `revoke execute … from public`, `grant` solo a
  `authenticated`; prueba en `supabase/tests/` (la garantía es la prueba, no el
  `revoke`). Verificar en producción.

### 7.5 Escritura directa con barandillas

Cada `escribir` pasa por una sola puerta en el servidor
(`src/lib/centro/accion/`):

1. **Tablas prohibidas:** se parte de `TABLAS_PROHIBIDAS`
   (`registro.ts:561`: `profiles`, `workspaces`, `memberships`,
   `invitations`, `project_shares`, `audit_log`, `consents`, `graph_*`,
   `identity_*`, `net_worth_snapshots`, …) más las tablas propias de este
   proyecto (historial de acciones, confianza) y `push_subscriptions`,
   `notification_prefs`. La IA nunca puede escribirlas.
2. **Columnas protegidas:** `id`, `user_id`, `created_at`, `workspace_id` (no
   se mueve una fila de workspace). `user_id` lo pone el servidor.
3. **Reglas de negocio** (lista cerrada, extensible): transiciones de tareas
   (`TASK_TRANSITIONS`; si el paso no está permitido, el agente encadena los
   pasos válidos o lo dice); movimientos de inversión que no dejan la posición
   en negativo (D-200, reutilizar la función que ya lo comprueba); asientos de
   dinero coherentes (signo, cuenta existente). Se reutilizan las funciones
   puras que ya existen; no se reescriben.
4. **Instantánea:** antes de `update`/`delete` se lee la fila entera; se guarda
   en el historial junto con lo nuevo.
5. **Autonomía** (§7.6): si la acción necesita permiso, no se ejecuta; queda
   pendiente y el agente pregunta.
6. **Validación por esquema:** tipos y enums contra el esquema de la base antes
   de mandar; un error de la base vuelve al modelo como resultado de la
   herramienta para que corrija.

Las server actions que hoy tienen efectos además de escribir (revalidar rutas,
recalcular resúmenes) se cubren con `revalidatePath` genérico por tabla; los
triggers de la base (grafo, resumen de inversiones) siguen funcionando solos.

### 7.6 Autonomía B → A y Deshacer

- Tabla nueva `agente_acciones` (0081): `id`, `user_id`, `tabla`, `operacion`,
  `fila_id`, `antes jsonb`, `despues jsonb`, `estado`
  (`hecha | pendiente | deshecha | rechazada | caducada`), `tipo` (clave de confianza),
  `origen` (`turno | coach`), `created_at`. RLS por `user_id`.
- **Tipo de acción** = `tabla:operacion`, también para las tablas de dinero
  (sin agrupador: fiarse de registrar gastos no es fiarse de mover deudas).
- **Por defecto:** `crear` y `editar` se hacen directo; `borrar` y cualquier
  operación sobre tablas de dinero piden permiso.
- **Confianza** (tabla `agente_confianza`, 0081): por `tipo`, contador de
  aprobaciones seguidas. Con **5** aprobaciones seguidas sin deshacer, ese tipo
  pasa a directo. Deshacer o rechazar una acción de ese tipo lo devuelve a
  «pregunta» y pone el contador a cero. La persona ve en el historial qué tipos
  ya hace sola y puede quitarle la confianza a cualquiera. *(Número 5: decisión
  de Claude, ajustable.)*
- **Deshacer:** `insert` → borrar la fila; `update` → restaurar `antes`;
  `delete` → reinsertar `antes` con el mismo `id`. Si la fila cambió después
  (alguien la editó), se avisa en vez de pisar. Cada acción hecha aparece en el
  hilo como una línea («Creé la tarea *X* · Deshacer») y todas en un historial.
- El cron del coach no tiene sesión (D-112). **Decisión:** las acciones del
  coach no se ejecutan en segundo plano; el coach **propone** dentro de su
  mensaje (botón «Hazlo») y la acción corre cuando la persona pulsa, ya con
  sesión. Así la escritura directa siempre tiene RLS. La lectura del coach sigue
  el filtro explícito de `src/lib/coach/facts.ts`, sin `agente_consultar`.

### 7.7 Tarjetas fijadas

- Tabla `centro_tarjetas` (migración propia): `id`, `user_id`, `titulo`,
  `seccion` (kind del registro), `consulta` (la SQL de solo lectura que la
  alimenta, guardada y revalidada con las mismas reglas de §7.4), `parametros`,
  `posicion`, `created_at`.
- Se hidratan al abrir el Centro, ejecutando su consulta con la sesión: datos
  en vivo, no una foto.
- Crear, cambiar, reordenar y quitar = acciones del agente (historial y
  Deshacer); la persona también puede quitarlas a mano.
- Una tarjeta cuya consulta falla se oculta con su motivo en el log, no rompe
  el Centro.

### 7.8 Coach proactivo y notificaciones

- El coach existente (`src/lib/coach/daily.ts`, disparado desde
  `/api/push/dispatch`) pasa a DeepSeek y escribe en el **hilo del Centro**.
- **Tope:** como mucho un mensaje por momento (mañana/noche, máx. 2–3 al día).
  Si el anterior no se leyó, el nuevo lo **sustituye** en vez de apilarse.
- Insights, briefs, identidad y estilo dejan de mandar push y se funden en el
  mensaje del coach del momento (o lo alimentan), no como mensajes aparte.
- **Push solo para recordatorios con hora que creó la persona** (y vencimientos
  si siguen encendidos en sus preferencias). Opcional, **apagado por defecto**:
  un aviso diario «tienes un mensaje del coach».
- Patrones de comportamiento: solo se dicen si se repiten (≥3 veces en el
  periodo) y siempre ligados a una meta. Cada mensaje puede traer una acción.

### 7.9 Internet

- Primero comprobar si la API de DeepSeek ofrece Search/Fetch del lado del
  servidor para la API de desarrollador (fuentes de terceros dicen que existe
  desde oct-2026; no verificado). Si sí, se usa. Si no, `buscar_web` con un
  proveedor (Tavily o Brave, una clave más) y `leer_pagina` con fetch +
  extracción de texto.
- Toda afirmación traída de la web va con enlace a la fuente.

## 8. Entregas (orden acordado)

1. **DeepSeek + agente que actúa (B, con Deshacer).** Proveedor, bucle,
   `consultar_sql`, `escribir`, `esquema`, `mostrar`, `deshacer`, barandillas,
   `agente_acciones`, hilo único con línea de acción. Detrás de una variable.
2. **Todas las tablas + confianza B → A.** Abrir la lista a todo lo no
   prohibido, `agente_confianza`, vista de historial con revocar confianza.
3. **Tarjetas fijadas.**
4. **Coach proactivo en el Centro + limpieza de notificaciones.**
5. **Búsqueda web.**

Cada entrega: probada en navegador contra la app local y **con una respuesta
real de DeepSeek vista antes de encender la variable en producción** (todas las
entregas anteriores de IA se fusionaron sin ver el modelo real).

## 9. Lo que queda para quien construya

- Nombres exactos de modelos/precios de DeepSeek y si `tool_choice`/streaming
  hacen falta.
- Cómo se reparte el hilo en `ai_chat_messages` (columna `kind` o tabla nueva).
- Lista final de reglas de negocio a reutilizar (localizar las funciones puras
  existentes de tareas, inversiones y asientos).
- Qué pasa con las 22 entradas de `ESCRITURA_POR_TABLA` y los adaptadores:
  el intérprete D-205 los sigue usando; el agente ya no.
- Qué hacer con el Kernel (D-170…D-175) y el flag `AGENTIC_CENTER_RUNTIME`:
  el agente nuevo va detrás de su propia variable; retirar lo viejo, en una
  entrega posterior.

## 10. Decisiones tras la revisión del constructor

Marcadas como **decisión de Claude** salvo que se indique; la persona puede
cambiarlas al leer.

1. **Datos compartidos de workspaces: la IA ve y toca todo lo que la persona
   ve** (decisión de la persona, opción B). Sin filtro de `user_id` adicional:
   el límite es la RLS (membresía = acceso, 0031), igual que en la app. Esto
   **rompe a conciencia** la regla de D-108/§4.1 de `insights/context.ts` («solo
   entran hechos donde el usuario es el sujeto»): datos de otros miembros
   viajan a DeepSeek. Se registra como decisión nueva en DECISIONS. Se
   mantiene: nada de otra cuenta fuera de los espacios de la persona (la RLS lo
   garantiza), y las escrituras sobre filas de otros pasan las mismas
   barandillas, historial y Deshacer. Ajustar §3 («la IA actúa solo como la
   persona» = con sus permisos, no solo sobre sus filas).
2. **`profiles.ai_domains` sigue mandando** (decisión de Claude). Cada tabla se
   mapea a un dominio partiendo de `TABLAS_CONSULTABLES` (`insights/context.ts`);
   `agente_consultar`, `escribir` y las consultas de tarjetas rechazan tablas de
   un dominio apagado. Por defecto están todos encendidos, así que «permite
   todo» se cumple sin perder el interruptor.
3. **Deshacer con cascada** (decisión de Claude): antes de un `delete`, la
   instantánea recorre las FK con `on delete cascade` (metadatos de
   `pg_constraint`) y guarda la fila **y todos sus hijos**; deshacer los
   reinserta en orden padre → hijos. Los triggers de la base (grafo, resumen de
   inversiones) se regeneran solos al reinsertar. Si la reinserción falla, se
   dice cuál fila no volvió; nunca se deshace a medias en silencio (transacción).
4. **Aprobar una acción pendiente** (decisión de Claude): las dos vías. Botón
   «Hazlo» en la línea pendiente (va directo al servidor, sin modelo) o un «sí»
   en el chat (el modelo llama a `aprobar(id)`). Solo cuentan para la confianza
   las aprobaciones de acciones pendientes; «No» cuenta como rechazo.
5. **El dinero también puede volverse automático** (la persona pidió «B y con el
   tiempo A»), por tabla y operación, con el mismo umbral de 5.
6. **Entrega 1 cubre las 22 tablas de `ESCRITURA_POR_TABLA`**, con sus reglas
   (transiciones de tareas, D-200, asientos). La entrega 2 abre el resto.
7. **El hilo lo guarda el servidor** (decisión de Claude): `/api/centro/turno`
   deja de aceptar `historial` del cliente y lo carga de `ai_chat_messages`
   (últimos N). Las respuestas del intérprete D-205 también se guardan. La tabla
   sigue en `TABLAS_PROHIBIDAS` para el agente: el hilo lo escribe el servidor,
   nunca una herramienta.
8. **Mensaje del coach sustituido** (decisión de Claude): sus acciones
   pendientes pasan a `caducada`, que no cuenta ni como aprobación ni como
   rechazo.

## 11. Modo desarrollador (añadido 2026-11-30)

**Intención (palabras de la persona):** DeepSeek debe entender la app
completamente y saber que la persona es también su desarrollador; su objetivo
incluye **mejorar la app**, y le escribe primero en el Centro («Oye Luis,
identifico que tienes pedazos de app que no usamos de otros deploys, ¿qué te
parece si los eliminamos?»). Claude Code revisa esas mejoras **cuando la persona
se lo pide**.

- **Solo para una cuenta.** Se activa por la variable `DESARROLLADOR_EMAIL`
  (la cuenta de la app de la persona; el valor vive en el entorno, no en el
  repo). Para cualquier otra cuenta el modo no existe: ni contexto de código ni
  notas de desarrollador. El email nunca viaja a DeepSeek.
- **Cómo conoce la app:** en `pnpm build` se genera un **manual de la app**
  (archivo JSON/Markdown servido solo al servidor):
  - rutas y pantallas, y qué hace cada sección;
  - esquema de tablas (de los tipos de la base);
  - variables de función (`AGENTIC_*`, `AGENT_KERNEL_*`…) y si están
    encendidas en este despliegue;
  - resumen de `DECISIONS.md` (títulos + una línea);
  - **inventario de código muerto** (análisis estático tipo `knip`: archivos,
    exportaciones y componentes que nada usa; rutas sin enlace).
  Cada despliegue lo regenera; nunca se queda viejo.
- **De dónde salen las mejoras:** lo que el agente no pudo hacer (barandilla,
  campo inexistente, error), lo que la persona deshizo o rechazó, el uso real
  (tabla nueva de visitas por ruta, solo de esa cuenta: qué pantallas abre y
  cuáles no en 30 días) y el inventario de código muerto. Solo propone lo que
  se repite o lo que el inventario demuestra.
- **Dónde quedan:** tabla `sugerencias_app` (`id`, `titulo`, `detalle`,
  `evidencia jsonb`, `estado`: `nueva | aceptada | descartada | hecha`,
  `created_at`). La persona responde en el Centro («sí, elimínalo» → `aceptada`;
  «no» → `descartada`). DeepSeek **no toca código**: solo propone y registra.
- **Cómo llegan a Claude Code** (opción A, elegida por la persona): comando
  `pnpm sugerencias` que vuelca las `nueva`/`aceptada` a
  `docs/SUGERENCIAS_IA.md`. Claude deja una nota en su memoria para revisarlo
  al empezar cada trabajo y marca `hecha` lo que implementa. Privado, sin
  GitHub ni claves nuevas.
- **Su identidad** (system prompt fijo en cada turno): vive dentro de lifeOS,
  la app de Luis; Luis es su usuario y su desarrollador; no toca código; quien
  lo cambia es Claude, el desarrollador que trabaja con Luis; su trabajo es
  detectar mejoras, explicárselas a Luis y, si acepta, dejarlas escritas como
  un encargo claro para Claude. Ve también el estado de sus propuestas
  anteriores (aceptadas, descartadas, hechas) para no repetir lo rechazado y
  saber qué se construyó.
- **Fuera por ahora:** automatizar la implementación (issues de GitHub + tarea
  programada de Claude que abre PRs). La persona lo deja para después.
- **Ritmo:** etiqueta «Para el desarrollador», separada del coach; como mucho
  una nota a la semana, más lo que la persona pregunte («¿qué mejorarías?»).
- **Entrega:** va como **entrega 6**, después de la búsqueda web (necesita el
  agente, el hilo y el coach proactivo ya construidos). El registro de visitas
  por ruta puede adelantarse a la entrega 4 para tener 30 días de datos al
  llegar.
