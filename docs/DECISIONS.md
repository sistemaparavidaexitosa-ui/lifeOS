# DECISIONS — resoluciones Spec ⇄ HTML y decisiones técnicas (subject to owner approval)

## Resoluciones Spec ⇄ HTML

- **D-001 Gestor de paquetes**: se eligió `pnpm` (más rápido, lockfile
  determinista) en vez de `npm`. Si prefieres `npm`, cambia
  `packageManager` en `package.json`, borra `pnpm-lock.yaml` y regenera
  `package-lock.json`; ajusta `vercel.json` (`installCommand`) y
  `.github/workflows/ci.yml` en consecuencia. *(Recommended default, subject
  to owner approval.)*
- **D-002 CSP con nonce (F5)**: la Spec no dicta una política de seguridad de
  contenido explícita; se adoptó la CSP con nonce por request en
  `middleware.ts` como default seguro no negociable de este prompt de build,
  con `connect-src` abierto a `*.supabase.co` para no bloquear las llamadas
  reales del cliente Supabase.
- **D-003 Presupuesto tabular reutiliza `budgets`**: FR-MNY-018/019 pedía una
  "pestaña separada"; se implementó como una **ruta separada** (`/money/budget`)
  que lee/escribe la **misma tabla** `budgets` (extendida con
  `monthly_cost`/`q1_amount`/`q2_amount`), no una entidad paralela — ver
  ADR-003 en la Master Spec.
- **D-004 Sugerencia de secuencia de proyecto**: implementada como heurística
  determinista (orden topológico + prioridad + estimación), consistente con
  ADR-014 de la Spec (Phase 1 antes de un modelo generativo).
- **D-005 Estados `loading`/`stale` custom**: el HTML de referencia mostraba
  estados de carga explícitos por tarjeta; en este slice se confía en el
  streaming nativo de Server Components de Next.js sin skeletons custom por
  vista. Se anota como mejora posible, no bloqueante.
- **D-006 `typedRoutes` desactivado (F6)**: el prompt de build permite
  desactivarlo si no aporta valor claro; se desactivó explícitamente en
  `next.config.ts` para evitar el error `RouteImpl<string>` en rutas
  dinámicas (`/execution?project=...`, `/time?view=...`, etc.).
- **D-007 Auditoría (`audit_log`) vive en `public`, no en un esquema
  `private`**: a diferencia de un esquema de webhooks/OTP puramente interno,
  el usuario final puede consultar su propia auditoría (§34.1: "Consultar
  auditoría: Propia limitada"), por eso usa RLS por `user_id` en vez de
  aislarse completamente al `service_role`.

### Rediseño del flujo de proyectos (Execution OS, agosto 2026)
- **D-012 Un solo estado de tablero en el cliente (`BoardShell`)**: antes cada
  vista de `/execution` (Tablero, Kanban, Lista, Árbol) era un Client
  Component autosuficiente con su propia copia de las tareas, y cambiar de
  vista era una navegación (`?view=`) que volvía a consultar la base y
  reiniciaba filtros/selección/scroll. Peor: cada vista pedía un subconjunto
  DISTINTO de datos (responsables solo en Kanban, miembros y grupos solo en
  Tablero), así que la misma tarea se veía distinta según la vista. Ahora
  `page.tsx` consulta una sola vez todo el tablero y `BoardShell` mantiene el
  estado; las vistas son presentación pura sobre ese estado. La URL sigue
  llevando `?view=` (enlace compartible), sincronizada con
  `history.replaceState`. *(Recommended default, subject to owner approval.)*
- **D-013 Orden manual en `tasks.position` (migración 0021)**: el tablero
  ordenaba siempre por `created_at`, así que no existía la interacción más
  básica de monday/ClickUp — arrastrar para priorizar. `position` ordena
  DENTRO de la lista de hermanos (raíces de un grupo, o subtareas de un
  padre), no globalmente. El cálculo del nuevo orden es puro (`reorderIds` en
  `src/lib/domain/board.ts`) y el cliente manda al servidor exactamente el
  mismo arreglo que aplicó de forma optimista, así no pueden divergir. Si la
  migración todavía no está aplicada, `page.tsx` degrada explícitamente al
  orden histórico por `created_at` y desactiva el arrastre en vez de romper
  la página.
- **D-014 La vista "Árbol" se absorbe en el Tablero**: `TreeView`/
  `TreeItemNode` mostraban Group → Item → Subitem, exactamente la jerarquía
  que el Tablero ya renderiza. Su única capacidad propia era reparentar por
  arrastre, que ahora vive en el Tablero (soltar una fila sobre el centro de
  otra la convierte en subtarea, con guarda anti-ciclos `isDescendantOf`).
  Se eliminaron ambos archivos junto con `updateTaskStatusFromTree`, un
  segundo camino de cambio de estado que escribía `status` SIN validar la
  transición — hoy todo pasa por `setTaskStatus`. La vista "Lista" (que
  apilaba un Drawer por tarea) se reemplazó por "Tabla" (rejilla ordenable
  con edición inline) y se agregó "Timeline" (Gantt ligero).
- **D-015 Toda la lógica de tablero es dominio puro y testeado**: filtros,
  orden, estadísticas, rango/barras del timeline y guardas de jerarquía
  viven en `src/lib/domain/board.ts` (sin React ni Supabase) con
  `tests/domain/board.test.ts`. La regla "¿está vencida?" o "¿cuánto avanzó
  este grupo?" existe UNA vez y se ve igual en las 4 vistas.

### Zona horaria del usuario (agosto 2026)
- **D-016 "Hoy" se calcula con `profiles.timezone`, nunca con el reloj del
  proceso**: `todayLocal()` usaba `new Date()` + `getTimezoneOffset()`, es
  decir la zona del SERVIDOR. En local funciona (la laptop está en México),
  pero en Vercel el proceso corre en UTC, así que entre las 18:00 y la
  medianoche hora de México el backend ya estaba en el día siguiente: los
  hábitos marcados de noche caían en la fecha de mañana, el plan diario se
  guardaba con `local_date` equivocada, los rangos de /reports se corrían un
  día y /home saludaba "Buenas noches" a la 1 pm. La columna
  `profiles.timezone` existía desde la migración 0002 y no se usaba para
  calcular nada. Ahora la lógica pura vive en `src/lib/domain/datetime.ts`
  (con `Intl.DateTimeFormat`, probada en `tests/domain/datetime.test.ts`) y
  cada vista/Action obtiene la zona con `getUserTimeZone()`
  (`src/lib/data/profile.ts`, envuelto en React `cache()` para no repetir la
  consulta dentro del mismo request). No se requirió migración.
- **D-017 La zona horaria se valida al escribir y se degrada al leer**:
  `profiles.timezone` es un `<input>` de texto libre en /settings, así que un
  typo tumbaba cualquier página que formateara fechas (Intl lanza
  `RangeError`). Ahora settings/onboarding la rechazan con Zod
  (`isValidTimeZone`) y, si aun así llegara un valor inválido a la base,
  `getUserTimeZone()` cae a `America/Mexico_City` en vez de reventar: una
  fecha equivocada es un bug, una app caída por un typo es peor.
- **D-018 El tablero recibe "hoy" del servidor**: las vistas de /execution son
  Client Components y calculaban su propio `todayISO()` con la zona del
  NAVEGADOR, mientras la barra lateral lo hacía en el servidor — con zonas
  distintas, el conteo de vencidas del proyecto podía contradecir a los chips
  rojos del tablero. Ahora `page.tsx` calcula el día una vez y lo pasa por
  `BoardApi.today`.

### Invitaciones a workspaces (agosto 2026)
- **D-019 El canje vive en dos RPC `SECURITY DEFINER`, no en el cliente
  service_role**: aceptar una invitación era imposible por diseño —
  `invitations_all_admin` (FOR ALL, Owner/Admin) impide que el invitado lea su
  propia invitación, y `memberships_insert_admin` impide que cree su
  membresía; el invitado necesitaba un permiso que solo tendría DESPUÉS de
  aceptar. Se resolvió con `invitation_preview(token)` y
  `accept_invitation(token)` (migración 0022) en vez de usar
  `SUPABASE_SERVICE_ROLE_KEY` desde una Server Action: no exige un secreto
  nuevo en el despliegue, valida todo de forma atómica (`SELECT ... FOR
  UPDATE`, así dos clics simultáneos no canjean el mismo token) y se puede
  probar con pgTAP como el resto (`supabase/tests/0006_invitations_accept.sql`).
  Esto NO reintroduce el problema de recursión de 0011-0015: aquel venía de
  funciones invocadas DESDE una política, y estas dos no se referencian en
  ninguna — la app las llama por RPC. Ninguna política existente se tocó.
- **D-020 El token no basta: el correo debe coincidir**: `accept_invitation`
  exige que `auth.email()` sea igual (sin distinguir mayúsculas) al correo
  invitado. Un token filtrado o reenviado no alcanza para entrar al workspace,
  que es justo lo que un enlace "mágico" por sí solo no garantiza.
- **D-021 Enviar correo NUNCA rompe la acción**: `sendEmail()`
  (`src/lib/email/send.ts`) jamás lanza; devuelve `{sent, reason}`. Si falta
  `RESEND_API_KEY`, el dominio no está verificado o el proveedor falla, la
  invitación se crea igual y la UI muestra el enlace para compartirlo a mano,
  diciendo explícitamente que el correo NO salió. El antipatrón a evitar era
  el estado anterior: la UI daba a entender que se había invitado a alguien
  cuando en realidad no se mandaba nada.
- **D-022 Resend por `fetch`, sin SDK**: mantiene el set de dependencias de
  runtime intacto (D-008) — la API REST son ~15 líneas.
- **D-023 `/invite/[token]` es una ruta pública**: el invitado llega desde el
  correo normalmente SIN cuenta. Si viviera bajo `(app)`, el middleware lo
  mandaría a `/login` perdiendo el token y sin decirle a qué lo invitaron. La
  página solo muestra nombre del workspace, rol y vigencia, y el correo
  invitado enmascarado (`lu***@gmail.com`). Se agregó `?next=` a login y
  onboarding para volver a la invitación tras autenticarse, validando que el
  destino sea una ruta relativa (evita convertir el login en un open redirect).
- **D-024 Desviaciones deliberadas del spec de Personal Development OS**
  (`docs/superpowers/specs/2026-08-22-personal-development-os-design.md`).
  Se revisaron una por una el 2026-08-23 contra la Fase 1 ya implementada;
  ninguna cambia el comportamiento descrito, pero quedan escritas para que la
  Fase 2 no las tome por error:
  - `goalAtRisk` recibe `(startISO, horizonISO, pct, todayISO, threshold = 20)`,
    no `(horizonISO, pct, todayISO)` como dibuja el §3.3. Sin fecha de inicio no
    hay "porcentaje de horizonte transcurrido" que calcular, y el umbral
    explícito hace la regla comprobable en un test en vez de esconderla.
  - Las pruebas de dominio viven en `tests/domain/development-*.test.ts`, planas,
    no en `tests/domain/development/*.test.ts`. El script `test:unit` usa el glob
    `tests/domain/*.test.ts`, de un solo nivel; una subcarpeta habría quedado
    fuera de `pnpm verify` sin que nadie lo notara.
  - La clave del ícono es `personalGoals` (camelCase), no `personal-goals`:
    `NAV_ICONS` se indexa como propiedad de objeto en el resto del archivo.
  - El puente a `habit_logs` no hace `upsert ... on conflict do nothing` como
    sugiere el §4.2: consulta si ya existe la fila del día y decide con
    `habitLogEffect`, una función pura y probada. El efecto observable es el
    mismo y el índice único `(habit_id, log_date)` sigue siendo la garantía
    última, pero la decisión queda testeable sin base de datos.
- **D-025 Metadatos de libros: Open Library manda, Google Books rellena**
  (Fase 4, §5.1). Las dos APIs se consultan en paralelo desde el servidor y se
  fusionan con `fillGaps`, en vez de mostrarle al usuario dos listas de
  resultados para que adivine cuál fila es el mismo libro.
  - **Open Library es el primario** porque no pide credenciales ni tiene cuota
    declarada. Google Books entra solo a rellenar huecos (`totalPages` sobre
    todo) porque **sin API key responde contra una cuota anónima compartida
    que en la práctica está agotada**: verificado el 2026-08-23, devuelve
    `429 Quota exceeded ... per day`. Por eso admite una
    `GOOGLE_BOOKS_API_KEY` **opcional** (F11: perezosa, por feature, su
    ausencia no rompe nada) y por eso no puede ser el primario.
  - **Se guarda la URL de la portada, no el archivo** (`books.cover_url`,
    migración `0026`). Nada de Storage: si el proveedor borra la imagen, la
    vista degrada al placeholder de siempre.
  - **La portada se pinta con `<img>`, no con `next/image`.** El optimizador
    de Vercel cobra por transformación y aquí se trata de una miniatura de
    ~180px que no controlamos; además `next/image` la serviría desde nuestro
    origen, escondiendo que el recurso es de un tercero. El costo es ampliar
    `img-src` en la CSP a `covers.openlibrary.org` y `books.google.com` — los
    dos únicos hosts externos que el navegador carga en toda la app.
  - **El host se valida también al guardar** (`isAllowedCoverUrl`), no solo al
    buscar: la URL viaja en un `<input hidden>` y eso lo edita cualquiera. Una
    URL fuera de la lista se guarda como "sin portada" en vez de tumbar el
    guardado del libro.
- **D-026 El middleware vive en `src/`, y eso no es cosmético.** Con el
  proyecto usando `src/`, Next.js solo reconoce `src/middleware.ts`. El archivo
  estuvo en la raíz desde el primer commit y el framework lo ignoró en
  silencio: sin error, sin warning, con `middleware-manifest.json` vacío. Se
  detectó el 2026-08-23 al notar que **ninguna** respuesta llevaba cabecera
  `Content-Security-Policy`. Durante todo ese tiempo la CSP con nonce (F5) no
  se aplicó y el refresco de sesión de `@supabase/ssr` no corrió — las páginas
  parecían protegidas porque cada `page.tsx` llama `getUser()` por su cuenta, y
  ese era el `307` que uno observaba. Al moverlo se añadieron dos guardas que
  antes no hacían falta porque el código no corría:
  - **`/api/health` queda exento de sesión**: es el smoke check post-deploy
    (DEPLOY.md paso 4) y se consulta desde fuera, sin cookies.
  - **El resto de `/api/*` responde `401` con cuerpo JSON, no un redirect a
    `/login`**: quien llama es `fetch`, y un redirect le entregaría el HTML del
    login con estado 200, que no puede interpretar como error.
- **D-027 Intelligence OS, Fase 1: las decisiones que el spec dejó abiertas.**
  - **Se añade `@anthropic-ai/sdk`, rompiendo D-008 a propósito.** D-008 fijó
    cero dependencias de runtime nuevas y D-022 llegó a usar `fetch` contra
    Resend antes que un SDK. Aquí no aplica el mismo criterio: la salida
    estructurada del modelo (`messages.parse()` + `zodOutputFormat`) es
    justamente lo que garantiza que la respuesta valide contra un esquema, y
    reimplementarla a mano sobre `fetch` sería reescribir la parte del sistema
    de la que depende que el modelo no invente formas. El spec del módulo ya
    lo había elegido explícitamente.
  - **zod sube de `3.24.1` a `3.25.76`, y solo el archivo de la IA importa
    `zod/v4`.** El SDK exige `zod@^3.25`, y su `zodOutputFormat` convierte el
    esquema con el núcleo v4: pasarle un esquema de la zod clásica revienta con
    `Cannot read properties of undefined (reading 'def')` — comprobado. La
    salida es que `src/lib/ai/recommend.ts` importa `zod/v4` y **el resto de la
    app se queda en la zod clásica**, sin migrar 20 Server Actions. El spec
    decía "si no cuadra, subir zod"; cuadra con la subida menor.
  - **`context.ts` no carga datos, solo filtra.** El spec le daba también la
    responsabilidad de cargar. Se separó: la Server Action carga y
    `context.ts` queda puro, con allowlist, recorte y seudonimización. El
    filtro de privacidad sigue viviendo en **un solo archivo auditable**, que
    era el objetivo, y ahora además se puede probar sin base de datos.
  - **La Server Action vive en `src/lib/insights/actions.ts`, no bajo
    `app/`.** El panel se va a embeber en varias rutas (`/money` hoy, `/debt`,
    `/time`, `/habits` después); colgar la acción de una de ellas la volvería
    la dueña arbitraria de las demás.
  - **Sin opt-in por dominio todavía**, porque el spec lo pone en la Fase 2.
    En la Fase 1 el consentimiento es el clic: no sale nada del servidor hasta
    que el usuario pulsa "Analizar", y el panel dice explícitamente qué se
    envía antes de que lo pulse.
- **D-028 Intelligence OS, Fase 2: qué significa exactamente "refrescar en vez
  de duplicar".** El §5.2 del spec pide deduplicar por huella, pero no dice qué
  hacer cuando la que ya existe está silenciada. Las dos ramas no pueden ser la
  misma:
  - una **viva** (`Presented`) con la misma huella se **refresca** con el texto
    y las cifras nuevas;
  - una **silenciada** (`Suppressed`) se **salta entera**. El usuario dijo que
    no quiere verla; volver a insertarla con otro texto sería burlar esa
    decisión por la puerta de atrás.
  - Una **descartada** (`Dismissed`) no bloquea nada: "esta vez no" no es "nunca
    más", y si las cifras cambian el motor debe poder replantearlo. Por eso el
    índice único es **parcial** sobre `Presented`/`Suppressed`.
  - **El opt-in y el allowlist son cosas distintas y se aplican los dos.** El
    allowlist dice qué PUEDE ver un ámbito; `profiles.ai_domains` dice qué
    QUIERE el usuario que salga. Solo viaja la intersección, y lo que se quedó
    fuera se nombra —en la UI y en el propio prompt— en vez de fingir cobertura
    completa.
  - **La huella la calcula la app, no la base.** Es `type` + los factId citados,
    ordenados y hasheados; vive en una función pura para poder probarla sin
    Postgres. El índice único es la red de seguridad, no el mecanismo.
  - La migración es la `0027`, no la `0023` que pedía el spec: tercera
    renumeración del plan original. Lo que importa es el orden de aplicación.

## Decisiones técnicas (§7, ERESOLVE)

- **D-008 Dependencias de runtime mínimas**: solo `next`, `react`,
  `react-dom`, `@supabase/ssr`, `@supabase/supabase-js`, `zod`, `clsx`.
  Ninguna de estas (salvo `next`/`react`/`react-dom`) declara un peer de
  React, lo que hace estructuralmente imposible un conflicto `ERESOLVE` con
  paquetes de terceros en este set. `.npmrc legacy-peer-deps=true` se
  mantiene como red de seguridad documentada, no como parche a ciegas.

### Resoluciones adicionales (extensión Presupuesto, 16-ago-2026)
- **D-009 Ingreso quincenal en `profiles`, no en `budgets`**: se solicitó
  poder declarar el ingreso quincenal para calcular la diferencia cuando las
  aportaciones Q1/Q2 excedan ese ingreso. Se agregó como columna
  `quincenal_income` en `profiles` (migración
  `0017_budget_quincenal_income.sql`) en vez de en `budgets`, porque es un
  dato único del ciclo financiero del usuario (no por concepto) — mismo
  patrón que `activity_window_start/end`. _(Recommended default, subject to
  owner approval.)_
- **D-010 Conciliación con cuentas reutiliza `accountBalance`**: el
  requisito de "conciliar el balance del presupuesto con lo disponible en
  cuentas" se implementó en `budget/page.tsx` reutilizando
  `accountBalance()` de `src/lib/domain/money.ts` (la misma función que usan
  `/money` y `/debt`), sin crear ninguna tabla ni función de dominio
  paralela — consistente con D-003.
- **D-011 "Crear presupuesto" como flujo combinado**: el botón "+ Crear
  presupuesto" (visible solo cuando el usuario aún no tiene ningún
  concepto) combina en un solo formulario la declaración del ingreso
  quincenal y el primer concepto, reutilizando las Server Actions ya
  existentes (`updateQuincenalIncome`, `upsertBudgetLine`). Una vez creado
  el primer concepto, se usa el flujo habitual "+ Concepto"
  (`BudgetLineForm`), que ya soportaba edición de conceptos existentes.

- **D-029 Los días de la semana de una ocupación usan `0=domingo`, no ISO-8601.**
  Al sincronizar el esquema el 2026-08-25 apareció que `occupations.days` **ya
  existía en producción** sin ninguna migración que la creara: se hizo a mano
  desde el dashboard, con su `CHECK`, y con una ocupación que tenía `{0,1,3}`
  capturado de verdad. `supabase db reset` en local nunca la reproducía, así
  que las dos bases venían divergiendo en silencio.

  `0028_occupation_days.sql` la **adopta tal cual** —mismo nombre, tipo,
  default y convención— en vez de imponer el `weekdays smallint[]` con ISO
  (1=lunes … 7=domingo) que el plan traía. Tres razones, en orden de peso:
  1. **Riesgo:** sin rename, sin cambio de tipo, sin conversión del dato ya
     capturado. La migración es casi un no-op en producción.
  2. **La convención JS ya es la nativa del código.** `Date.getUTCDay()`
     devuelve 0–6, así que `occupationAppliesOn` no traduce nada. Con ISO
     habría una conversión en cada lectura, y ahí es donde nacen los bugs de
     "se corrió un día".
  3. Imponer el diseño propio sobre algo que ya funciona en producción cuesta
     más de lo que rinde.

  **Contrapartida aceptada:** `days` es un nombre más vago que `weekdays`
  —¿días del mes?—, y se compensa con el comentario de la columna y con que
  `routines.days` usará la misma convención, para que no haya dos formas de
  decir "qué día" en el proyecto.

  **Además:** el `CHECK` lleva `coalesce(array_length(days,1), 0)` y el
  `coalesce` no es adorno. `array_length('{}', 1)` devuelve `NULL`, no `0`, y
  un `CHECK` que evalúa a `NULL` **pasa** — sin él, el arreglo vacío se colaba
  y la restricción no restringía. Lo destapó el test 4 de
  `supabase/tests/0009_occupation_days.sql`.

- **D-030 Las Server Actions de biblioteca y tiempo devuelven `{ ok, reason }`
  en vez de lanzar.** En el build de producción, Next redacta el mensaje de una
  excepción lanzada desde una Server Action y entrega *"An error occurred in
  the Server Components render. The specific message is omitted…"*. Guardar un
  libro fallaba así por `books.cover_url` ausente en producción, y desde la
  pantalla era indistinguible de un fallo de red.

  Se adopta el contrato de `sendEmail()` (D-021), que el spec del Personal
  Development OS ya pedía en §5.5. `src/lib/supabase/errors.ts` traduce el
  error de PostgREST a algo accionable: para una columna faltante nombra la
  columna y dice si toca `supabase db push` o recargar el caché del esquema.
  `zod` pasa de `parse` a `safeParse` por lo mismo: un campo vacío producía una
  excepción cruda en vez de un mensaje.

### Los workspaces se vuelven el contenedor de los proyectos (agosto 2026)

- **D-031 Todo proyecto vive en un espacio de trabajo; `projects.workspace_id`
  es NOT NULL** (migración `0030_workspaces_obligatorios.sql`). Antes había dos
  clases de proyecto con reglas distintas: el personal (`workspace_id is null`,
  invisible para cualquier colaborador) y el de workspace. Eso obligaba a que
  «compartir» fuera una operación especial —la pantalla `/workspaces` movía el
  proyecto Y creaba una fila en `project_shares`— y dejaba a los espacios como
  un módulo aparte del menú lateral, al que había que ir y volver para algo que
  se decide mirando los proyectos. Es el modelo de Notion y monday.com: el
  espacio contiene, no etiqueta.

  Para no perder la frontera de privacidad que dependía de aquel `null`, se
  añade `workspaces.is_personal`: cada usuario tiene exactamente uno (índice
  único parcial), se lo crea el trigger de alta, y no admite invitaciones ni
  miembros ajenos ni borrado — las tres cosas rechazadas por triggers, no solo
  por la interfaz. **«Proyecto personal» pasa a significar «proyecto en un
  espacio personal»**, y con eso BR-012 sobrevive intacta: un resultado clave
  sigue sin poder medirse contra el trabajo de un equipo.

- **D-032 Membresía = acceso; `project_shares` cambia de trabajo**
  (migración `0031_rls_acceso_por_workspace.sql`). Ser miembro activo del
  espacio ya da acceso a sus proyectos:

  | Rol | Ve | Edita |
  |---|---|---|
  | Owner / Admin | todo el espacio | sí |
  | Member | todo el espacio | sí |
  | Viewer | todo el espacio | nunca |
  | Guest | solo lo de `project_shares` | solo con share `edit` |

  `project_shares` no se elimina: pasa a ser la llave del **Guest**, el
  colaborador externo acotado a ciertos proyectos. Dos correcciones que salieron
  de aquí: `projects_insert_own` solo comprobaba `owner_id`, y con el espacio
  obligatorio eso permitía plantar un proyecto en un workspace ajeno mandando su
  id; y el `WITH CHECK` de `projects_update_edit` solo aceptaba dueño u
  Owner/Admin, así que **un Member pasaba el `USING` y moría en el `CHECK`**:
  nunca pudo editar de verdad, aunque la política decía que sí.

  Las tablas hijas (`tasks`, `task_groups`, `milestones`, `comments`,
  `task_files`) no se tocaron: heredan el criterio nuevo porque se apoyan en
  `has_project_access`/`can_edit_project`, que es exactamente para lo que esos
  helpers existen. Los cuatro llevan ahora `set row_security = off`, el patrón
  que 0029 dejó establecido — eso cierra de paso el riesgo residual que 0012
  documentó sin resolver (`memberships_*_admin` llamando a `workspace_role()`,
  que vuelve a consultar `memberships` desde una política DE `memberships`).

- **D-033 Un espacio con proyectos dentro no se borra.** `deleteWorkspace` hacía
  `update projects set workspace_id = null` y eliminaba el espacio: los
  proyectos de TODOS sus miembros quedaban en un limbo que la interfaz llamaba
  «personal». Con la columna NOT NULL esa salida ya no existe, y las dos
  alternativas eran bloquear o borrar en cascada. Se bloquea, con un mensaje que
  dice cuántos proyectos estorban — es la opción que no puede destruir trabajo
  ajeno con un clic. La regla vive en el trigger `guard_workspace_delete`, no
  solo en la Server Action.

  La FK de `projects.workspace_id` quedó en `on delete cascade` y no en
  `restrict`, que sería lo intuitivo: al borrar una CUENTA, `workspaces` y
  `projects` caen los dos por cascada desde `auth.users` y el orden entre esas
  dos cascadas no está garantizado — con `restrict`, borrar una cuenta podía
  fallar. El trigger se salta a sí mismo cuando el dueño ya no existe, que es
  como distingue «borrado de cuenta» de «borrado de espacio».

- **D-034 «Equipos y Colaboración» sale del menú lateral.** La ruta
  `/workspaces` sobrevive únicamente como redirección a `/execution`: los
  correos de invitación ya enviados apuntan ahí y no pueden terminar en un 404.
  El espacio activo viaja en `?ws=` —igual que `?project=` y `?view=`— para que
  el enlace sea compartible y el Server Component pueda filtrar la cartera en la
  consulta en vez de traerlo todo y esconder lo que no toca.

### Notebooks: el sitio donde el equipo escribe (agosto 2026)

- **D-035 Los cuadernos cuelgan del ESPACIO, no del proyecto** (migración
  `0032_notebooks.sql`). Ya existían dos sitios para escribir —`knowledge_items`
  y `logbook`, desde 0003— y los dos fallan en lo mismo: cuelgan de un proyecto
  y su RLS es `user_id = auth.uid()`, así que son notas de una sola persona,
  invisibles hasta para su propio equipo. No había ningún lugar compartido donde
  redactar. Los notebooks lo son, y por eso su contenedor es el workspace: un
  acta de dirección o una nota de investigación no pertenece a un proyecto.

  Jerarquía de dos niveles (Notebook → Nota, como Notion) y no de tres (con las
  secciones de OneNote): cada nivel extra es otra pantalla que atravesar con el
  pulgar, y esta función se va a usar sobre todo desde un iPhone.

- **D-036 La nota es una página colaborativa, con `version` de verdad.**
  Cualquiera con permiso de escritura edita la misma nota, y quedan las dos
  marcas de autoría: quién la creó y quién la editó por última vez. Eso obliga a
  resolver los choques, porque dos personas pueden estar escribiendo a la vez:
  `saveNote` hace `update ... where id = $1 and version = $2`, y cero filas
  significa que alguien se adelantó — entonces se relee para poder decir QUIÉN
  fue, el editor se bloquea y **no se pisa su texto**. Es el patrón `version`
  que ya llevaban `projects` y `tasks`, aplicado por primera vez a un texto
  largo, que es donde de verdad duele perder trabajo.

  `created_by` es nullable con `ON DELETE SET NULL`, a diferencia de
  `comments.author_id` (NOT NULL + CASCADE). Es deliberado: dar de baja a
  alguien no puede borrar las actas que escribió. El nombre va denormalizado al
  lado para que la marca sobreviva a la cuenta, igual que `memberships.user_name`.

- **D-037 El Guest no ve los cuadernos.** Su llave de acceso es
  `project_shares`, que es POR PROYECTO; los notebooks no tienen equivalente, y
  dejarlo entrar le abriría de golpe todo lo que el espacio escribe — justo lo
  contrario de lo que ese rol significa. Un `notebook_shares` para invitados es
  trabajo aparte. Owner/Admin/Member escriben, Viewer lee, y eso lo fija
  `supabase/tests/0012_rls_notebooks.sql` rol por rol.

- **D-038 Formato propio en vez de una librería de Markdown, y sin `innerHTML`.**
  D-008 fija cero dependencias de runtime nuevas y aquí no hay motivo para
  romperlo: un cuaderno necesita títulos, listas, negrita y enlaces, no tablas ni
  notas al pie. `src/lib/domain/notes/markup.ts` es una función pura, probada
  entera, que devuelve un ÁRBOL — no una cadena de HTML. Esa es la parte que
  importa: el cuerpo lo escribe un colaborador, y si esto produjera HTML alguien
  tendría que pintarlo con `dangerouslySetInnerHTML` y una nota se convertiría en
  un vector de XSS contra todo su equipo. `NoteBody.tsx` recorre el árbol creando
  elementos de React, y el esquema `https?://` está en el propio patrón, así que
  un `href` con `javascript:` no llega ni a construirse.

- **D-039 La búsqueda vive en la base, en español, y NO es `SECURITY DEFINER`.**
  Columna generada `to_tsvector('spanish', title || body)` con índice GIN: busca
  lematizando y sin acentos, así que «direccion» encuentra «dirección». Filtrar
  en el cliente habría exigido descargar el cuerpo entero de cada nota del
  espacio en cada pulsación. Y `search_notes()` corre con los privilegios de
  quien llama a propósito: la RLS se aplica DENTRO de la función, de modo que la
  búsqueda no puede devolver una nota ajena. Una fuga por búsqueda no la nota
  nadie, porque no aparece en ninguna pantalla — por eso tiene su propio test.

- **D-040 El editor de notas es una PANTALLA, y guarda solo.** Las dos son
  decisiones de iPhone. El drawer lateral del tablero ocupa el 92dvh y con el
  teclado abierto deja poco más de 200px para escribir, así que el editor tiene
  URL propia (`?note=`) y el gesto de volver del sistema funciona. Y no hay botón
  de guardar: guarda al parar de escribir, al perder el foco y —lo que de verdad
  salva trabajo— en `visibilitychange`, porque en iOS bloquear el teléfono o
  cambiar de app puede congelar la pestaña y es justo el momento en que se pierde
  lo último escrito. Por lo mismo, las acciones van arriba: una barra fija abajo
  pelea con el teclado y con la barra de gestos.


### Rendimiento percibido en móvil (agosto 2026)

- **D-041 `loading.tsx` por sección.** No había ninguno en toda la app, y todas
  las rutas son dinámicas (`ƒ` en el build, ni una `○`): cada navegación espera
  al servidor con la pantalla anterior intacta y sin ninguna señal. En un
  escritorio eso se lee como "va lento"; con el pulgar se lee como "no registró
  el toque", y la gente vuelve a tocar. Hay uno genérico en `(app)/` y dos con
  la forma de su destino (`execution/`, `notebooks/`), porque un esqueleto que
  imita la lista evita el salto que produce reemplazar un spinner centrado por
  un contenido que estaba en otro sitio.

- **D-042 Una hipótesis de rendimiento que resultó FALSA, y por qué se deja
  escrita.** Se contaron cinco llamadas a `supabase.auth.getUser()` en el camino
  de `/execution` (middleware, layout, página, `getUserTimeZone`,
  `listWorkspaces`) y, sabiendo que `getUser()` hace un `GET /auth/v1/user` de
  verdad (ver `_getUser` en @supabase/auth-js), se dio por hecho que eran cinco
  viajes de red por carga.

  **Medido contra el servidor de producción local, contando las peticiones en el
  log del contenedor de auth: eran 2, antes y después.** Next.js memoiza los
  `fetch` GET idénticos dentro de un mismo render, así que las cuatro del render
  ya colapsaban en una; la otra es la del middleware, que corre en otra
  invocación y no puede compartirla.

  Se conserva `getSessionUser()` (`src/lib/data/session.ts`) igualmente, pero por
  un motivo distinto del que lo motivó: deja la deduplicación EXPLÍCITA con
  `cache()` de React en vez de depender de un detalle del framework —el
  comportamiento de caché de `fetch` ya cambió una vez entre Next 14 y 15— y
  quita la repetición de cinco sitios. Lo que NO hace es ahorrar red.

- **D-043 Paralelizar y `Suspense`: correctos, pero no demostrables en local.**
  `/execution` encadenaba cuatro lecturas independientes (`getUserTimeZone`,
  `listWorkspaces`, proyectos, tareas) y ahora van en un `Promise.all`; y
  `TeamSection` está por fin dentro de un `<Suspense>` —el comentario que decía
  que se separaba "para hacer streaming" era falso mientras no lo estuvo, y sus
  dos consultas bloqueaban el render de la cartera entera.

  Ninguna de las dos cosas se puede medir en local: con Supabase en `127.0.0.1`
  un viaje de ida y vuelta cuesta menos de 1 ms, así que la mejora se pierde en
  el ruido (las medianas se movieron ±0.07 s en ambas direcciones entre
  corridas). Lo que estas dos quitan son viajes EN SERIE, y su efecto aparece
  cuando cada viaje cuesta decenas de milisegundos — que es el caso real:
  `vercel.json` fija la región `iad1` y el teléfono está en México.

  El único recorte contable en local es que la ruta del editor de notas dejó de
  lanzar la consulta de conteo que solo usa la estantería: 8 consultas -> 7.

### Personal Development OS: plantillas y lectura medida (agosto 2026)

- **D-044 (DEROGADA por D-080, sept-2026) El catálogo de plantillas vive en
  código, no en la base.** Se conserva escrita porque su razonamiento sigue
  siendo válido y explica qué se perdió al cambiar de opinión.

  `src/lib/domain/development/templates.ts` es contenido, no datos del usuario:
  no tiene dueño, no lleva RLS y no cambia por persona. En código va versionado
  en git, se prueba sin levantar Postgres y no puede divergir entre entornos,
  que es justo lo que le pasa a un catálogo sembrado que alguien edita en
  producción. Al usar una plantilla se **copia** a las tablas del usuario: a
  partir de ahí es suya, y cambiar el catálogo en un despliegue futuro no le
  reescribe los pasos a nadie.

  De los libros se usa su **estructura** —un hecho comprobable, como que
  S.A.V.E.R.S. son seis prácticas o que la fórmula de Sharma parte la hora en
  tres bloques de veinte minutos— y las descripciones están escritas aquí. No se
  reproduce texto de ninguna de las obras.

- **D-045 La Mañana Milagrosa lleva DOS plantillas, y la corta no es relleno.**
  Además de la de sesenta minutos hay una de seis, un minuto por práctica. Sin
  ella, la de sesenta se abandona el primer día que uno se levanta tarde — y
  abandonarla un día es como se abandona del todo. La versión mínima es la que
  sostiene la racha, que es exactamente el mismo argumento que la regla de los
  dos minutos en los hábitos.

- **D-046 Los hábitos guardan la FORMA del libro, no solo el nombre**
  (migración `0033_habitos_atomicos.sql`): `cue` (la intención de
  implementación), `stack_after_habit_id` (el apilamiento) y `two_min_version`.
  Son las tres reglas de «Hábitos atómicos» que caben en el esquema y que
  cambian la conducta; el «a qué hora» no se añade porque ya es
  `occupation_id` desde 0004, y duplicarlo daría dos sitios donde decir lo
  mismo y ninguna forma de saber cuál manda.

  Dos consecuencias que no son obvias: **la plantilla prellena el formulario, no
  crea el hábito en silencio** —la señal es personal («después de *mi* café») y
  guardarla sin editar deja una frase que no dispara nada—, y los tres campos se
  **pintan en la fila del hábito**, no solo en el formulario. Guardar tres
  columnas que solo se ven al editar habría sido sumar esquema para nada.

  El trigger `guard_habit_stack_owner` impide apilar sobre el hábito de otra
  cuenta: las claves foráneas no evalúan RLS, así que sin él la referencia
  cruzada sería posible mandando el id a mano.

- **D-047 La biblioteca guarda historial, y la estimación dice sobre qué base
  estima** (migración `0034`). `books.current_page` se sobrescribía: la app
  sabía en qué página vas y no a qué velocidad avanzas. `book_progress` guarda
  un punto por día local —`unique (book_id, local_date)`, el patrón de
  `habit_logs` y `routine_runs`— y de ahí salen el ritmo, la fecha estimada y el
  aviso de libro estancado.

  `estimatedFinish` devuelve siempre un `basis`: `historial`, `desde el inicio`
  o `sin datos`. No es decoración. Una fecha calculada sobre un punto no vale lo
  mismo que una calculada sobre dos semanas, y con `sin datos` **no se muestra
  ninguna fecha**: una fecha inventada se lee igual que una calculada, y esa es
  la manera de perderle la confianza a la pantalla entera.

- **D-048 La categoría del libro es una lista propia en español, propuesta por
  la API pero confirmada por el usuario.** Las dos APIs ya devolvían el tema y
  se estaba descartando —Google en `categories`, que viajaba por el cable sin
  usarse, y Open Library en `subject`, que además hay que pedir en `&fields=`—.
  Guardarlo crudo daría una estantería en inglés, con decenas de grupos casi
  idénticos y libros repetidos en cinco sitios, así que se mapea a ocho valores
  con `check`, mismo criterio que `habits.category`.

  El mapeo busca por **inicio de palabra** y no por subcadena, y eso lo destapó
  una prueba: «Juvenile Nonfiction» contiene «fiction» y se clasificaba como
  Ficción. Por lo mismo Ficción se evalúa antes que Técnico, para que «Science
  Fiction» sea una novela y no un libro de ciencia.

- **D-049 Intelligence OS deja de ser una sección del menú, pero conserva sus
  dos pantallas.** El menú anunciaba un cerebro central que todavía no existe:
  el motor está construido para cinco ámbitos —`allowedDomains()` contempla
  money, debt, habits, time y execution— y `analyze()` rechaza todo salvo
  Dinero. Una sección propia, con su color y sus dos entradas, prometía una
  cobertura que ninguna de las dos pantallas puede dar.

  Donde de verdad se leen las recomendaciones es en el panel embebido al final
  de /money, junto a las cifras que las produjeron. Ese es el sitio: un
  hallazgo sobre el presupuesto se entiende mirando el presupuesto, no en una
  bandeja aparte a la que hay que ir a propósito.

  Las pantallas NO se convierten en redirecciones, y esta es la parte que
  importa: lo que el usuario silencia vuelve como contexto de rechazo del
  siguiente análisis (D-027). Un rechazo que no se puede revisar ni deshacer es
  una decisión irreversible tomada con un clic, y el motor iría arrastrando
  para siempre un "no me sugieras esto" del que ya nadie se acuerda. Así que la
  bandeja histórica sobrevive, y con ella la memoria.

  Se usa el flag `hidden` de `nav-items.ts`, no el borrado de las entradas: de
  esa lista sale el título de la barra superior, y sin entrada ambas pantallas
  se titularían "Life OS". Es el mismo mecanismo que ya usa /notebooks, y
  distinto del de /workspaces y /habits, que sí son redirecciones porque su
  contenido se mudó a otra pantalla. Aquí no se mudó nada.

  Acceso desde Configuración además del panel: la bandeja ya se alcanzaba desde
  /money, pero la memoria solo se alcanzaba a través de la bandeja, y una
  pantalla que depende de pasar por Dinero es una pantalla perdida.

- **D-050 El motor pasa de un dominio a cuatro, y se queda a las puertas del
  quinto a propósito.** `allowedDomains()` contemplaba cinco ámbitos desde el
  primer día y `analyze()` rechazaba todo lo que no fuera Dinero: la
  infraestructura cara —privacidad, seudonimización, anclaje, memoria,
  historial de rechazos— ya estaba construida y probada, y lo único que faltaba
  eran los extractores. Ahora hay cuatro: `money`, `time`, `execution` y
  `habits`.

  `debt` sigue sin extractor, y `global` está deshabilitado POR ESO. Global
  incluye los cinco dominios, así que hoy daría un análisis que se presenta como
  la foto completa habiendo mirado cuatro quintas partes. El motor puede decir
  "no tengo datos de X" cuando el usuario lo apagó —esa es una decisión suya, y
  `skippedDomains` ya la comunica— pero no puede callar que un dominio entero no
  existe todavía.

  QUÉ CUENTA COMO HECHO, Y QUÉ NO

  La regla de los tres extractores nuevos es la misma que ya seguía money: pocos
  hechos buenos. Lo vencido va en UN hecho con el recuento y la más antigua, no
  en quince; los hábitos sin ancla van en uno agregado y solo si son mayoría.
  Quince hechos del mismo tipo llenan el tope de contexto (MAX_FACTS = 40) y
  expulsan a los otros dominios, que es justo lo contrario de para qué se
  amplió el motor.

  Los umbrales están escogidos contra el falso positivo, no contra el falso
  negativo, porque un motor así se muere de decir obviedades: un proyecto que
  nunca completó nada no está estancado (no ha empezado); una rutina que nunca
  se ejecutó no está abandonada; un hábito creado el jueves no lleva 2 de 30; y
  una racha se mira desde AYER, no desde hoy, porque avisar a las nueve de la
  mañana de que rompiste algo que todavía puedes cumplir es la forma más rápida
  de que el usuario deje de creerle.

  Ningún extractor reimplementa un cálculo que ya exista: `saturationStatus` y
  `availableSlots` vienen de domain/time.ts, `isOverdue` de task-state.ts,
  `habitStreak` de habits.ts. Si el motor tuviera su propia aritmética, diría
  "llevas 12 días" mientras la pantalla dice 11, y el usuario creería a la
  pantalla — con razón.

  EL CORTE ES ANTES DE LEER, NO DESPUÉS

  `analyze()` comprueba el opt-in ANTES de cargar los datos del dominio.
  `buildContext` volvería a filtrar de todas formas, pero para entonces las
  cifras ya se habrían leído. Con un opt-in, no preguntar es parte de la
  promesa.

  UNA SOLA DEFINICIÓN DE "MI TAREA"

  Los hechos de tiempo y ejecución usan `loadMyTasks` (data/tasks.ts), el mismo
  cargador que Home. No es comodidad: con un criterio propio, el motor acabaría
  diciéndome que voy saturado por el trabajo de un compañero. Por lo mismo, los
  hechos de proyecto solo miran proyectos donde tengo tareas — avisar de que el
  proyecto de otro lleva tres semanas parado no es una recomendación, es un
  chisme.

  DÓNDE SE PIDE CADA ANÁLISIS

  El panel se embebe en la pantalla del ámbito —/money, /time, /execution y
  /development— y no en una bandeja central, que es la misma razón por la que
  Intelligence OS salió del menú (D-049): un hallazgo sobre tu agenda se
  entiende mirando tu agenda.

  El de ejecución va en la CARTERA y no dentro del tablero de un proyecto,
  porque lo que mira es transversal: lo vencido de todo, los proyectos
  estancados, lo que ya se puede empezar. Y va tras un límite de `Suspense` por
  el mismo motivo que TeamSection: su consulta no puede retrasar la lista de
  proyectos.

  La carga de las recomendaciones vivas es un Server Component
  (`InsightSection`) y no un bloque copiado en cada página. Con cuatro copias,
  cambiar una columna de `recommendations` sería cuatro sitios donde arreglarlo
  y tres donde olvidarlo. De paso deja de bloquear: en /money la consulta era
  secuencial y retrasaba el resto del dashboard.

- **D-051 Un ahorro también puede sostener una meta personal, y la cadena de
  ternarios se vuelve exhaustiva.** `key_results` conocía cuatro fuentes desde
  0024 —hábito, proyecto, libro y meta financiera— y dejaba Ahorros fuera sin
  ninguna razón de diseño: `savings_goals` es hermana de `financial_goals`
  (mismo `current_amount`, mismo `target`), y una meta del tipo "juntar el fondo
  de emergencia" no se podía medir contra el ahorro que existe exactamente para
  eso. Había que elegir entre una fuente equivocada o capturar el progreso a
  mano, que es lo que este módulo existe para evitar.

  Al añadir la quinta fuente se cambió también CÓMO se elige la tabla. Era una
  cadena de ternarios con un `else` al final, y ese `else` es una trampa: una
  fuente nueva sin su rama no daba error, caía en `financialGoalAmount` y el
  resultado clave mostraba el número de otra cosa. Ahora es un `Record`
  exhaustivo sobre `Exclude<KeyResultSourceKind, "manual">`, así que olvidar una
  rama no compila. Hay una prueba que lo fija: un ahorro y una meta financiera
  con el mismo id devuelven números distintos.

  El `check` de la base se prueba en pgTAP y no solo en el dominio, porque es
  ahí donde está la garantía: si alguien amplía el enum de TypeScript y olvida
  la migración, el dominio compila y el `insert` revienta en producción.

- **D-052 Se borra `milestones`; `folders` y `automations` se quedan, y conviene
  decir por qué.** `milestones` la creó 0003 con sus políticas y sus grants, y
  desde entonces ninguna línea de `src/` la nombra. Lo único que quedaba de ella
  eran treinta y dos líneas en `database.types.ts` — la peor clase de tabla, la
  que se lee en el esquema, se supone en uso y no lo está. Los hitos acabaron
  siendo tareas con `impact` y `due` dentro del tablero, donde el usuario ya
  trabaja; una tabla aparte obligaba a mantener dos listas del mismo proyecto
  sincronizadas a mano. Se fue sin nada que perder: cero filas y cero claves
  foráneas apuntándole.

  Las otras dos NO son lo mismo, y la distinción importa porque "limpiar
  esquema muerto" es justo la clase de tarea que se hace sin mirar:

  - `folders` (0019) tiene cuatro políticas RLS, dos índices, la columna
    `projects.folder_id` apuntándole y cuatro aserciones pgTAP que pasan. Es una
    agrupación de tableros construida y probada a la espera de interfaz —
    estructuralmente, la misma situación en la que estaban los extractores del
    motor antes de D-050, y a aquellos se les terminó el trabajo en vez de
    borrarlos.
  - `automations` / `automation_runs` (0008) son la mitad no construida de
    Intelligence OS: el paso de recomendar a proponer una acción con
    confirmación explícita. Mientras esa decisión de producto siga abierta, se
    quedan.

- **D-053 El quinto extractor cierra el motor, y `global` deja de estar
  bloqueado.** Deudas era el dominio que faltaba, y con él se levanta la
  restricción de D-050: `global` ya no calla ningún dominio, así que puede
  ofrecerse. Su panel vive en Home, que es la única pantalla que no pertenece a
  ningún módulo — donde una recomendación puede decir lo que ninguna otra
  puede, porque es la única que ve la agenda y la tarjeta a la vez.

  EL HECHO QUE JUSTIFICA EL MÓDULO ENTERO

  Que el pago mínimo no cubra ni los intereses. No es que la deuda tarde: es
  que CRECE. Nadie lo ve mirando /debt, porque ahí el interés mensual y el pago
  mínimo son dos números en dos recuadros distintos y la resta hay que hacerla
  de cabeza. Pesa 1 siempre, sin escala.

  Se separa del hecho de horizonte a propósito: `simulateSingleDebt` tiene un
  tope de 600 meses, así que este caso saldría por ahí como "tarda 600 meses",
  que es una manera pésima de decir "nunca" — suena a mucho tiempo, no a
  imposible.

  LO QUE EL EXTRACTOR NO HACE, Y POR QUÉ

  No compara métodos de pago (avalancha, bola de nieve, cash flow). El orden
  entre deudas solo cambia algo cuando hay dinero EXTRA que repartir —con solo
  los mínimos, `runSimulation` da el mismo resultado con cualquier orden— y
  cuánto extra puede poner el usuario no está en ninguna tabla. Inventar una
  cifra para que la comparación tuviera gracia es exactamente lo que el motor
  tiene prohibido. Esa comparación ya vive en el simulador de /debt, donde el
  usuario pone su propio número.

  EL SILENCIO DE UNA DEUDA SE MIRA SOLO SI ANTES HUBO RUIDO

  "No registra pagos desde hace X" solo se reporta si esa deuda tuvo algún pago
  ligado alguna vez. Quien paga por fuera y no lo anota no tiene un problema de
  deuda, tiene otra manera de llevar sus cuentas, y avisarle cada vez es la
  forma de que deje de leer las recomendaciones. Mismo criterio que el proyecto
  que nunca completó nada y la rutina que nunca se ejecutó: sin un antes, no hay
  nada que haya cambiado. Y el hecho dice las dos lecturas —no se pagó, o no se
  anotó— porque desde aquí no se pueden distinguir.

- **D-054 Una mención se resuelve contra el ROSTER, no contra un regex.** El
  parseo vivía suelto en la Server Action: `body.match(/@([\wÀ-ÿ]+)/g)`. Corta
  en el primer espacio, así que a «@Luis Varsa» le guardaba «Luis» — un nombre
  que no es de nadie. Mientras nadie recibiera un aviso eso no rompía nada
  visible; en cuanto hay bandeja, entrega el aviso a quien se llame parecido.

  La solución no es un regex mejor: es dejar de adivinar. La interfaz ofrece el
  roster del espacio (`list_workspace_members`, que ya alimentaba el selector de
  responsables), el usuario elige de una lista, y `domain/execution/mentions.ts`
  casa el texto contra nombres CONOCIDOS. Un nombre que no está en el roster no
  produce mención.

  Se prueban de más largo a más corto, por la misma razón que `pseudonymize`
  ordena así sus alias en el motor: con «Ana» y «Ana María» en el mismo espacio,
  empezar por el corto casaría «@Ana María» como «Ana». Y el `@` tiene que ABRIR
  palabra — eso lo destapó una prueba, porque `mentionQueryAt` lo comprobaba y
  `parseMentions` no: en «luis@Ana.com» ese arroba es un correo. Es la clase de
  divergencia que aparece siempre que la misma regla se escribe dos veces.

  `mentions` (nombres) se conserva junto a `mentioned_user_ids`. Del texto
  «Luis» no sale un uuid, así que el histórico ya escrito no se puede
  reconstruir: perderlo sería peor que convivir con dos columnas.

- **D-055 Lo leído es de quien lee, y por eso NO se usa `comments.read`.** Esa
  columna existe desde 0003 y nunca se ha escrito. No es un olvido: es UN
  booleano en la fila del comentario, así que el primero que lo marcara lo
  marcaría para todos — en un comentario que menciona a tres personas, eso es
  sencillamente falso.

  Y hay una segunda razón, de seguridad: escribirla exigiría una política UPDATE
  sobre `comments`, y una política UPDATE que permita marcar leído permite
  también reescribir el `body`. El aviso de una mención no puede costar el
  derecho a editar el comentario de otro. Lo leído vive en `comment_reads`, con
  clave primaria compuesta (marcar dos veces es idempotente desde el servidor) y
  RLS por `auth.uid()`. `comments.read` se queda sin uso; quitarla es una
  decisión aparte.

- **D-056 Los comentarios y el historial son UN hilo.** Se pintaban en dos
  tarjetas apiladas —toda la conversación, y debajo toda la cronología— con dos
  relojes que además iban en sentidos opuestos: los comentarios ascendentes y el
  historial descendente. Para saber si un comentario se escribió antes o después
  de que la tarea se bloqueara había que cruzar dos listas a ojo.

  Un cambio de estado es lo que en un chat serían los mensajitos grises de
  sistema: no es ruido, es lo que explica por qué el comentario siguiente dice
  lo que dice. `mergeThread` (domain/execution/thread.ts) los ordena en una sola
  corriente ascendente, y desempata por id — al completar una tarea desde el
  propio hilo, el comentario y la transición se escriben en la misma operación y
  pueden compartir marca al milisegundo; sin segundo criterio, el orden entre
  ambos cambiaría entre recargas de la misma pantalla.

- **D-057 El feed del espacio deja de ser una tabla de solo escritura.**
  `workspace_activity` existe desde 0003: cuatro Server Actions insertaban en
  ella y ninguna pantalla la leía. Todo lo registrado desde entonces estaba ahí,
  invisible.

  Vive en `/activity`, como PESTAÑA del espacio junto a Proyectos y Notebooks, no
  como entrada del menú lateral: es lo que ha pasado DENTRO de este espacio, no
  un módulo aparte. Mismo criterio que llevó a los cuadernos a esa barra.

  El corte por día se hace sobre la fecha LOCAL y no sobre el prefijo del ISO:
  un comentario de las 19:00 en Ciudad de México se guarda como la 01:00 UTC del
  día siguiente y aparecería bajo «mañana». Es el mismo error que la migración
  0016 arregló en las ocupaciones. Y un `type` desconocido se muestra tal cual:
  la columna es texto libre en el esquema, así que esconderlo tras un «Otro»
  borraría la única pista de qué pasó.

- **D-058 El ✅ completa la tarea, y no puede saltarse ninguna regla.** Reaccionar
  con ✅ intenta una transición a Completed de verdad, y pasa por
  `evaluateTransition` como cualquier otro camino: el selector de estado, el
  Kanban y el arrastre del tablero. No hay validación nueva — la máquina de
  estados que ya existía protege también esto. Comprobado contra la app real:
  con una dependencia abierta devuelve «Faltan dependencias» y la tarea se
  queda como estaba; cerrada la dependencia, la completa y deja fila en
  `task_history`.

  Cuando la transición se rechaza, la reacción SE QUEDA PUESTA. El usuario
  expresó algo —«esto ya está»— que sigue siendo cierto; lo que falla es
  cerrarla. Deshacer las dos cosas escondería el motivo real y parecería que el
  clic no llegó.

  Y quitar el ✅ no reabre la tarea. Reabrir es una decisión con consecuencias,
  no la retirada de un gesto: para eso está el selector de estado, con su
  nombre.

- **D-059 Una reacción es (comentario, persona, emoji), y esa es toda la regla.**
  `comment_reactions` no tiene `id` propio: la clave primaria compuesta ES la
  unicidad. Con un id suelto habría que comprobar antes de insertar, y dos clics
  rápidos crearían dos filas — el contador diría 2 con una sola persona detrás.
  Por lo mismo, la acción borra SIEMPRE antes de insertar: así es idempotente
  sin depender de que el cliente sepa el estado actual, que con dos pestañas
  abiertas no tiene por qué.

  El orden de los botones es el de la paleta, no el de llegada. Si dependiera de
  quién reaccionó primero, los botones bailarían de sitio entre recargas y
  pulsar el de al lado sería cuestión de suerte.

- **D-060 Fijar copia el texto, no lo referencia.** La bitácora es el registro
  de lo que se decidió, y tiene que seguir diciéndolo aunque el comentario se
  borre después. Se le añade de dónde salió —autor y tarea— porque sin el
  contexto media bitácora acaba siendo frases sueltas que nadie sabe a qué
  respondían.

- **D-061 Un recordatorio es una FECHA que Home mira, no una alarma.** No hay
  ningún proceso que despierte a nadie, así que `reminders.remind_on` es `date`
  y no `timestamptz`: prometer una hora exacta sería prometer algo que no
  existe. El día se decide en la zona del perfil (D-016/D-018) — con UTC, un
  «mañana» pedido esta tarde en México caería pasado mañana.

  Los VENCIDOS siguen apareciendo, no solo los de hoy. Un recordatorio que se
  quedó atrás porque no abriste la app el martes no puede desaparecer en
  silencio: es exactamente lo que un recordatorio promete no hacer.

  Tres plazos y no siete: la gracia de un recordatorio rápido es no tener que
  pensar la fecha. «La próxima semana» son 7 días y no «el lunes que viene» —
  un lunes fijo amontona en un solo día todo lo que se aplaza durante la semana,
  y obliga a decidir qué pasa cuando hoy ya es lunes.

- **D-062 La búsqueda es UNA consulta sobre cinco fuentes, no cinco consultas.**
  `search_workspace` une proyectos, tareas, comentarios, notas y actividad en un
  solo `union all`. Podrían ser cinco llamadas desde la app, pero entonces el
  ordenado por relevancia se haría en el cliente sobre cinco listas YA
  recortadas, y el resultado nº 1 dependería de en qué tabla vivía. Los filtros
  también van dentro, por lo mismo.

  Como `search_notes` (0032), NO es `security definer`: la RLS se aplica dentro.
  Hay una prueba pgTAP que llama al RPC con el uuid del espacio desde una cuenta
  ajena y comprueba que no devuelve nada.

  `tipo:` en vez del `en:` que decía el plan. `en:` filtraba por el nombre del
  contenedor, y dentro de un espacio ya acotado eso responde a una pregunta que
  casi nadie se hace; lo que sí se pregunta al buscar es «esto era una tarea o
  un comentario». Un filtro que no se entiende se DICE en la interfaz en vez de
  ignorarse, y una palabra con dos puntos que no sea una clave conocida se busca
  como texto: «13:30» tiene que poder buscarse.

- **D-063 CORRECCIÓN: el índice en español NO garantiza insensibilidad a los
  acentos.** El comentario de 0032 afirma que «buscar "direccion" encuentra
  "dirección"», y en ese caso es cierto — pero no es una regla, es una
  casualidad del stemmer. «dirección» y «direccion» se reducen ambos a
  `direccion`, mientras que «almacén» da `almacen` y «almacen» da `almac`, que
  no casan. Lo destapó una prueba pgTAP escrita para afirmarlo.

  No se cambia nada todavía: conseguirlo de verdad pide la extensión `unaccent`
  y una configuración de texto propia, y eso obliga a regenerar `notes.search`
  además de las cuatro columnas nuevas. Queda dicho aquí y en la prueba para que
  nadie vuelva a darlo por hecho.

- **D-064 La paleta crea la tarea REUSANDO `createTask`, no insertando.** Esa
  acción hace cosas que desde fuera no se ven: asigna el grupo del tablero,
  escribe la posición y deja la primera fila de `task_history`. Un `insert`
  propio habría creado tareas de segunda categoría, indistinguibles hasta que
  algo fallara semanas después.

  El proyecto es el primero del espacio, sin preguntar: el sentido de la paleta
  es apuntar algo en dos segundos, y el usuario aterriza en el drawer de la
  tarea recién creada, donde puede moverla.

- **D-065 El realtime avisa, no trae el dato.** La suscripción solo dispara el
  mismo `onSaved()` que ya se usa tras una acción propia, y este vuelve a pedir
  el hilo entero por el camino de siempre. Reconstruir el estado desde el
  payload del evento significaría mantener DOS maneras de armar el mismo hilo, y
  la del evento no tiene ni el nombre del autor ni el roster para pintar las
  menciones.

  Solo se publican `comments` y `comment_reactions`. Cada tabla publicada es
  tráfico que sale en cada escritura: publicar `tasks` haría que cualquier
  movimiento del tablero se emitiera a todo el mundo, y esa es una decisión
  aparte.

  Comprobado con dos sesiones reales a la vez: quien tiene acceso recibe el
  evento y quien no, no recibe nada. Realtime aplica la RLS del suscriptor.

- **D-066 `activity` es el sexto dominio del motor, y NO entra en `global`.**
  Global es «tu vida» —tus cifras, tu agenda, tus hábitos—; esto es «la semana
  de tu equipo». Son preguntas distintas, y mezclarlas metería la actividad de
  otras personas dentro de un análisis que el usuario pidió sobre sí mismo.
  Tiene su propio ámbito, su propia casilla de opt-in y su panel en /activity.

  NINGÚN HECHO DE ESTE DOMINIO NOMBRA A UNA PERSONA, y es la decisión que
  ordena todo el archivo. Los otros cinco extractores hablan de los datos del
  propio usuario; este habla de lo que ha hecho su equipo, y ahí la
  seudonimización del motor no alcanza: `buildAliasMap` cubre cuentas y
  dependientes, no a los compañeros de espacio, y `workspace_activity.actor`
  guarda un correo. Mandar correos o nombres de terceros al modelo para que
  redacte «Ana lleva dos días sin contestarte» es una línea que no se cruza.

  Así que los hechos cuentan y describen —cuántas menciones, qué proyecto
  concentra el movimiento, cuántos días de silencio— y el usuario abre el hilo
  para ver quién. Hay una prueba que recorre todos los hechos y falla si alguno
  contiene un nombre.

  El hecho que justifica el dominio es «te mencionaron y nadie escribió nada
  después»: es distinto de «sin leer» —puede que ya lo hayas visto— y es el
  único que señala una deuda con otra persona. Dos días de gracia, porque una
  mención de esta mañana sin contestar no es un hallazgo, es una mañana normal.

- **D-067 Un dominio nuevo no puede quedarse sin casilla.** Al añadir `activity`
  apareció en `DOMAIN_LABEL` y `setAiDomains` empezó a leer `domain.activity`,
  pero la lista de ORDEN de `AiSettings` estaba escrita a mano y se quedó atrás:
  la casilla no se pintaba, así que el usuario no podía encender un dominio que
  el servidor sí esperaba. Apagado para siempre, sin que nada fallara. Lo
  destapó abrir Configuración en el navegador, no ninguna prueba.

  Ahora la lista es la de orden MÁS las claves de `DOMAIN_LABEL` que falten, así
  que un dominio olvidado aparece igual, al final. El orden es una preferencia;
  que la casilla exista, no.

- **D-068 Las automatizaciones se TIPAN; no se interpretan.** `automations`
  llevaba desde 0008 con `trigger_text`, `condition_text` y `action_text`: tres
  campos de texto libre. Eso no es una automatización, es la descripción de una,
  y nada podía ejecutarla — para correr «cuando cierre una tarea, anótalo en la
  bitácora» hay que saber qué es «cerrar» y qué es «anotar».

  La otra salida era que el modelo interpretara la frase, y va contra la regla
  que sostiene Intelligence OS: el modelo no calcula ni decide, recibe hechos ya
  calculados y los redacta. Una automatización que dispara según lo que un
  modelo entendió del texto de ayer no es reproducible, y aquí ejecuta acciones
  reales sobre los datos del usuario. Así que disparador y acción son enums con
  parámetros en `jsonb`, acotados por `check`. Las columnas de texto se borran:
  la tabla estaba vacía y dejarlas invitaría a escribir en ellas.

  NO HAY DISPARADORES POR TIEMPO, y no es un recorte de alcance: no existe
  ningún proceso que despierte a nadie. Ofrecer «cada lunes a las 9» sería
  prometer algo que no ocurre — el mismo motivo por el que `reminders.remind_on`
  es `date` y no una alarma (D-061).

- **D-069 La barrera contra los bucles es estructural, y aun así hay una
  segunda.** `dispatch.ts` ejecuta las acciones DIRECTAMENTE contra la base, no
  llamando a las Server Actions que a su vez despachan: una automatización no
  puede provocar una segunda ronda porque no hay ninguna ronda que provocar.

  El dominio pone además una barrera propia —una regla cuya acción repetiría el
  evento que la disparó se salta— a propósito. La garantía estructural depende
  de cómo esté escrito el despachador, y eso puede cambiar el día que alguien lo
  refactorice; la del dominio está probada sin base de datos y no depende de
  nada.

  Y `set_status` pasa por `evaluateTransition` como todos los demás caminos: una
  automatización no puede cerrar una tarea con dependencias abiertas por el
  hecho de ser automática.

- **D-070 FR-AUT-002 distingue por IMPACTO, no por regla.** Anotar en tu
  bitácora o recordarte algo no necesita permiso: nadie más lo nota y se deshace
  solo. Crear una tarea o mover un estado sí — aparecen en el tablero del equipo
  y disparan sus propias consecuencias. Una acción de impacto con
  `authorized = false` NO se ejecuta: se PROPONE, y queda en `automation_runs`
  como `proposed` con su motivo.

  `automation_runs` registra también lo que no hizo nada (`skipped`) y lo que
  falló (`failed`). Una regla que no actuó y no dejó rastro es una regla que el
  usuario cree rota.

  El despachador NUNCA lanza: se llama al final de acciones que ya hicieron su
  trabajo —completar una tarea, dejar un comentario— y una automatización rota
  no puede deshacer eso ni presentarlo como un fallo. Mismo contrato que
  `sendEmail` (D-021).

- **D-071 Las plantillas de proyecto AÑADEN, nunca reemplazan.** Aplicarla a un
  proyecto que ya tiene trabajo pone sus grupos DESPUÉS de los que hay y no
  borra nada. La alternativa —limpiar el tablero y poner la plantilla— es
  irreversible: se llevaría las tareas con sus comentarios (que no tienen FK y
  quedarían huérfanos), sus archivos y sus responsables. Lo que sobre se borra a
  mano, y eso sí se deshace una fila a la vez.

  Por eso aplicar dos veces DUPLICA, y no se impide: repetir una fase es un uso
  legítimo en un proyecto largo. Quien avisa es el panel, que ya recibe
  `taskCount` — el mismo dato que hoy usa el de borrado. El aviso informa; la
  decisión sigue siendo del usuario.

  `plannedRows(template, { fromGroupPosition })` es lo que hace correcto el
  «al final»: sin arrancar después de la última posición, dos grupos la
  comparten y el orden del tablero pasa a depender de cuál devuelva antes la
  base. Probado con dos plantillas seguidas sobre el mismo proyecto: posiciones
  0-4 y luego 5-8, todas únicas.

- **D-072 Una plantilla trae estructura, no calendario ni juicio.**

  SIN FECHAS. El horizonte va en el NOMBRE del grupo («Fase 1 · Grind (llegar a
  25 ventas al día)»), que es honesto porque no promete nada. Poner `due` sería
  inventar un ritmo que no es de nadie: dos personas con el mismo proyecto no
  tardan lo mismo, y al mes medio tablero aparecería vencido — contando además
  como atraso en Home y en el hecho `execution.overdue` del motor.

  SIN `impact`. Ese flag alimenta «tres tareas de impacto» en Home y los minutos
  comprometidos del día. Cuáles lo son ESTA semana es del usuario; una plantilla
  que marca ocho rompe las dos cosas. Hay una prueba que falla si alguna tarea
  del catálogo trae `impact` o fecha.

  SIN `deps`. Exigen los ids de las tareas ya insertadas y no resuelven nada que
  el orden de los grupos no diga ya. `suggestProjectSequence` sigue estando.

- **D-074 Once plantillas piden agrupar el selector.** Con seis, una lista plana
  se lee de un vistazo; con once hay que recorrerla entera para descartar diez.
  Cada plantilla declara `category` —Trabajo y producto, Negocio, Marketing,
  Personal— y el `<select>` las pinta en `<optgroup>`.

  El orden de los grupos lo fija `TEMPLATE_CATEGORIES` y no el del array: así
  añadir una plantilla al final del catálogo no la manda al bloque equivocado.
  Hay pruebas que fallan si una plantilla declara una categoría desconocida
  —quedaría fuera de todo `optgroup`, invisible— o si una categoría se queda
  vacía.

  Marketing tiene dos entradas nuevas que no se pisan con «Lanzamiento o
  campaña»: aquella tiene fecha de fin, y estas no. El motor de contenido
  termina cuando publicar deja de depender de la inspiración; el embudo ordena
  las cinco etapas AARRR de Dave McClure, que son un marco con nombre y etapas
  comprobables, atribuido como los libros.

  Las tres personales son proyectos de verdad —mudanza, búsqueda de trabajo,
  certificación—, con fecha y muchas tareas discretas. Deliberadamente NO se
  añadió ninguna de hábitos o salud: eso ya lo cubren las rutinas y los hábitos
  de Personal Development OS, y duplicarlo en forma de tablero llevaría a llevar
  la misma cosa en dos sitios.

- **D-073 El catálogo de proyectos vive en código, como el de rutinas.** Mismo
  criterio que D-044: es CONTENIDO, no datos del usuario — sin dueño, sin RLS,
  versionado en git y probable sin levantar Postgres. Al usarla se COPIA: editar
  el proyecto no toca el catálogo, y cambiar el catálogo no le reescribe nada a
  nadie.

  De los libros se usa su ESTRUCTURA, que es un hecho comprobable —que Lean
  Startup se organiza alrededor del bucle Construir-Medir-Aprender, o que Moran
  divide el camino en Grind, Growth y Gold—, y todo el texto está escrito con
  nuestras palabras. No se reproduce nada de ninguna obra, y la plantilla
  atribuye el libro del que sale.

  Si la plantilla falla al crear un proyecto nuevo, se cae al grupo «General» de
  siempre en vez de dejar al usuario sin proyecto: un tablero usable vale más
  que un error. Y si falla a mitad, se borran los grupos recién insertados —
  solo los nuevos— por el mismo motivo que `createRoutineFromTemplate`: media
  plantilla obliga a limpiar a mano antes de reintentar.

### El hilo del proyecto, y una actividad que dice quién (agosto 2026)

**Sin tabla nueva.** `comments.subject_type` acepta `'project'` desde la
migración 0003 y sus políticas de lectura, escritura y borrado ya resolvían las
dos ramas; simplemente nadie había escrito nunca un comentario de proyecto. Todo
el hilo vivía dentro de una tarea, así que un mensaje como «@Victor, dejé
cargado el último commit, favor de aplicar las migraciones» —que no pertenece a
ninguna tarea concreta— acababa colgado de la que estuviera abierta.

Lo único que faltaba en la base eran las **reacciones**: las políticas de
`comment_reactions` (0038) resolvían el sujeto con un join literal a
`public.tasks`, que sobre un comentario de proyecto no casa ninguna fila. Y una
política que no casa no da error — el `insert` se rechaza en silencio. La
migración 0041 las reescribe sobre `can_view_comment_subject`, gemela de
`can_edit_comment_subject` (0029) y con la misma disciplina anti-recursión.

**La pestaña solo aparece en espacios compartidos.** En el personal no hay a
quién mencionar, y una conversación con nadie es peor que no tenerla. La
condición vive en un sitio (`page.tsx` calcula `threadEnabled` desde
`is_personal`) y viaja como lista de pestañas, no como un `if` dentro de la
barra. Un enlace con `?view=hilo` a un proyecto que ha acabado en un espacio
personal cae en el Tablero en vez de dejar la pantalla en blanco.

**El feed deja de guardar correos.** `workspace_activity.actor` guardaba
`user.email` en las cuatro Server Actions que escribían en ella, cada una con su
bloque copiado. Ahora hay un solo `recordActivity` (`src/lib/data/activity.ts`)
que resuelve el nombre (`profiles.name` → `memberships.user_name` → correo como
último recurso) y nunca lanza: el feed es un efecto secundario, y una excepción
ahí tumbaría el cambio de estado que ya ocurrió. Las filas ya guardadas con
correo **no se reescriben**, mismo criterio que 0037 tomó con `comments.mentions`.

Con eso, crear una tarea, mover un estado, borrar, editar el proyecto, tocar un
grupo o aplicar una plantilla dejan rastro — cosas que hasta ahora no lo dejaban.
Las acciones masivas escriben **una** fila por proyecto y no una por tarea: mover
diez tareas de golpe es un gesto, y diez líneas idénticas entierran el feed.

**El mensaje del hilo tiene su propio tipo** (`comment.project`). No es
burocracia: el propio hilo excluye esos eventos al pintarse —el mensaje del que
hablan está dos líneas más abajo— y sin un tipo que los distinga habría que
adivinarlo por el texto. En `/activity` se lee como cualquier comentario.

**`?task=` se leyó por fin.** Home, el buscador y la campana de menciones
apuntaban a `/execution?task=<id>` desde hacía versiones, y `page.tsx` nunca leyó
ese parámetro: el enlace abría la cartera y dejaba al usuario buscando a mano la
tarea que le acababan de señalar. Ahora se traduce a su proyecto y el drawer se
abre al montar. Salió al ampliar la bandeja de menciones al hilo del proyecto —
la mitad que ya existía estaba rota.

- **D-075 El plan de proyecto con IA: segundo proveedor, cero fechas y ningún
  camino de escritura nuevo.** «Generar plan con IA» toma un objetivo y un plazo
  y propone la estructura del proyecto. Cuatro decisiones que no se ven en el
  código y sin las cuales parece incoherente:
  - **Conviven DOS proveedores de IA, y es deliberado.** El motor de
    recomendaciones (D-027) corre sobre `@anthropic-ai/sdk` y funciona;
    migrarlo para unificar sería reescribir código probado sin ganar nada, y
    dejar el planificador en Anthropic era gratis pero se pidió OpenAI. Cada
    uno vive en su archivo (`src/lib/ai/provider.ts` y `openai-provider.ts`),
    con su secreto y su validación perezosa (F11): si falta uno, la feature del
    otro ni se entera. `openai` es la segunda dependencia de runtime que rompe
    D-008 a propósito, por el mismo motivo que la primera — la salida
    estructurada validada contra un esquema es justo lo que impide que el
    modelo invente formas, y reimplementarla sobre `fetch` sería reescribir la
    pieza de la que depende todo lo demás.
  - **`plan-project.ts` importa `zod` CLÁSICA, y `recommend.ts` importa
    `zod/v4`. No es un descuido y no se debe "arreglar".** El
    `zodOutputFormat` de Anthropic convierte el esquema con el núcleo v4 y
    revienta con uno v3 (D-027); el `zodTextFormat` de OpenAI va por
    `zod-to-json-schema` y revienta con uno v4 (openai/openai-node#1602). Cada
    archivo importa el que su SDK admite. `openai@7` pide `zod ^3.25 || ^4.0`
    y el repo ya estaba en `3.25.76`: **no hubo que tocar zod**.
  - **El plan NO lleva fechas. Ninguna, en ningún campo.** Es la misma razón que
    documenta el catálogo de plantillas y la que sostiene D-044: un plazo
    repartido en fechas inventadas deja medio tablero vencido al mes siguiente,
    y ese atraso falso se cuela en Home y en el hecho `execution.overdue` del
    motor. El plazo vive en el NOMBRE de la fase («Fase 2 · Construcción
    (semanas 4-9)»), que informa sin prometer. Lo prohíbe el prompt, pero quien
    lo GARANTIZA es `sanitizePlan`, que construye tareas nuevas con tres campos
    en vez de copiar lo que llegó — y hay un test que falla si alguna fecha
    sobrevive.
  - **La IA produce un `ProjectTemplate` y escribe por `writeTemplate`.** No
    estrena camino de inserción propio. Así hereda gratis lo que ya estaba
    resuelto para las plantillas: añadir al final sin tocar lo existente, el
    rollback si algo falla a mitad, el primer punto de `task_history` de cada
    tarea y el `audit_log`. Un segundo camino equivalente estaría condenado a
    divergir del primero al siguiente cambio de esquema.
  - **Dónde vive cada cosa, y por qué el reparto.** `sanitizePlan` y
    `selectionToTemplate` son dominio PURO
    (`src/lib/domain/execution/ai-plan.ts`), probados sin red y sin Postgres,
    porque son la última línea de defensa entre el modelo y la base — mismo
    criterio que `insights/anchoring.ts`. El esquema de zod garantiza la FORMA;
    el dominio garantiza las REGLAS (topes, colores del design system, cero
    fechas), que ningún esquema puede garantizar. Y el borrador **no se guarda
    en ninguna tabla**: vive en el estado del cliente hasta que se confirma, así
    que un plan descartado no deja filas que limpiar.
  - **En el alta, el plan viaja en el propio formulario.** `createProject` gana
    un campo `aiPlan` con el plan serializado, gemelo de `templateId`. Crear el
    proyecto y escribirle el plan en dos llamadas dejaría un tablero vacío si la
    segunda falla; en una sola, o nacen juntos o el proyecto nace en blanco, que
    es un estado usable. Y como el JSON pasa por el navegador, el servidor lo
    vuelve a sanear: `sanitizePlan` es idempotente a propósito para que eso no
    desplace los índices de la selección.

- **D-076 El presupuesto se trabaja por QUINCENA y se resume por mes.** El
  usuario cobra por quincena y `budgets` guardaba una aportación por quincena
  desde 0005, pero la app nunca las usó para medir: comparaba el gasto de una
  ventana **rodante** de 15 días (`hoy − 15`) contra el `monthly_cost`. Esa
  ventana se desplaza cada día, pisa el final de Q1 y el principio de Q2 y no se
  reinicia el día de pago, así que lo que se veía era un acumulado Q1+Q2 y la
  columna "Balance" salía en verde aunque la quincena estuviera agotada. Cuatro
  decisiones detrás del arreglo:
  - **Calendario fijo, no días de pago configurables.** Q1 = día 1-15, Q2 = día
    16-fin de mes (`src/lib/domain/quincena.ts`). Q1 + Q2 = mes natural exacto,
    de modo que el resumen mensual sigue cuadrando sin una segunda aritmética. La
    alternativa (dos días de pago en el perfil) daba periodos que cruzan el corte
    mensual y una pantalla de ajustes más, a cambio de una fidelidad que el
    usuario no pidió.
  - **La quincena no es un estado: se deriva de la fecha.** Vive en el
    querystring (`/money/budget?q=2026-08-Q2`), no en la base ni en el cliente,
    así que la vista es compartible y el botón "atrás" funciona. Una clave
    manipulada devuelve `null` y la página cae a la quincena vigente en vez de
    lanzar.
  - **El arrastre entre quincenas es una decisión humana, no un cálculo.** Cada
    quincena arranca con su aportación limpia; el sobrante o el exceso de la
    anterior se **muestra** por concepto, y sólo entra si el usuario lo aplica —
    y se puede quitar. Por eso `budget_carryovers`
    (`0042_presupuesto_quincenal.sql`) existe: es el único dato que no se puede
    derivar de los movimientos. El monto se **congela** al aplicarlo, porque el
    usuario aceptó una cifra concreta y su quincena no debe moverse sola si
    después registra un movimiento atrasado; si el cierre cambia, la pestaña
    ofrece reaplicar en vez de reescribir en silencio. Y lo recalcula la Server
    Action, nunca el cliente: un botón que enviara el monto permitiría inventarse
    presupuesto desde el navegador.
  - **El gasto fuera de presupuesto cuenta, pero se nombra.** El indicador de la
    quincena suma TODO el gasto del periodo, también el de categorías sin
    concepto, y lo desglosa (`en presupuesto` / `fuera de presupuesto`) con acceso
    directo a crear el concepto que falta. Un indicador que ignorara ese gasto
    dejaría el "disponible" inflado, que es la forma silenciosa de mentir.
  - **Un solo significado de "restante".** Antes el mismo objeto publicaba
    `balance` (costo mensual − gasto) y `expenseVsBudget` (gasto − costo mensual):
    la misma idea con dos nombres y signo opuesto según la pantalla. Ahora
    `remaining` = disponible − gasto, positivo = te queda, y la columna "Balance"
    desaparece. `/home` y `/money` calculan con la misma función
    (`budgetQuincenaRow`) para que las tres pantallas no puedan discrepar. De
    paso se corrigió que Home calculaba la **liquidez** con sólo los últimos 15
    días de movimientos, y por eso no coincidía con la de `/money`.

- **D-078 · Plan de lectura: una cola SEMANAL, y una fila por (libro, semana).**
  - **Por qué semanas y no una fecha objetivo por libro.** "Termina este libro
    el 30 de septiembre" mide, pero no contesta la pregunta que el usuario hace
    de verdad, que es *qué leo ahora*. La semana es la unidad en la que se
    piensa la lectura ("este mes me leo dos") y la única que permite decir
    literalmente «el libro de esta semana es X» en Inicio.
  - **Una fila por (libro, semana), no un rango `desde`/`hasta`.** El rango
    ahorra filas y cobra aritmética de solapamiento en CADA lectura. Con una
    fila por semana, "los libros de esta semana" es un `where week_start = ?`
    indexado y sin cálculo, y mover o quitar una semana es tocar una fila. El
    formulario multiplica (primera semana + cuántas) y la tabla se queda tonta.
    Es el patrón que ya usan `habit_logs`, `routine_runs` y `book_progress`:
    una fila por unidad de tiempo, con un `unique` que vuelve idempotente el
    doble clic.
  - **El lunes es una restricción, no una convención.** `routineDueToday`
    ('Semanal') ya ancla al lunes y /planning arranca ahí. `week_start` lo
    impone con `check (extract(dow from week_start) = 1)` en vez de confiar en
    que cada llamador normalice: una fila escrita desde SQL o desde una versión
    futura de la acción rompería la agrupación EN SILENCIO, y el bug aparecería
    semanas después como "un libro que no sale en ninguna semana".
  - **Qué es "urgente" en una cola.** Una cola no mide si vas a tiempo, pero sí
    sabe que una semana YA PASÓ. `focusBook` elige en tres escalones —atrasado,
    esta semana, y de respaldo el libro `Leyendo` más reciente— y devuelve
    SIEMPRE el porqué. Ese porqué llega hasta la UI: Inicio dice «El libro de
    esta semana» solo cuando hay plan detrás, y «Hoy estás leyendo» cuando es
    el respaldo. Prometer un plan que no existe es la forma rápida de que el
    usuario deje de creerle a la tarjeta — mismo criterio que el `basis` de
    `estimatedFinish`.
  - **Lo decide la ÚLTIMA semana programada, no la primera.** Un plan de tres
    semanas que arrancó la semana pasada y llega hasta la que viene va en hora.
    Marcarlo "Atrasado" por haber empezado antes convertiría el aviso en ruido,
    y un aviso que salta siempre deja de leerse.
  - **Una sola fuente para el libro foco.** `loadReadingFocus()`
    (`src/lib/data/development.ts`, envuelta en `cache()`). Antes Inicio elegía
    su libro con su propio `select ... order by updated_at`: eso señalaba el
    que tocaste al final, no el que decidiste leer, y con el Panel consultando
    por su cuenta las dos pantallas podían enseñar libros distintos en la misma
    sesión, sin que el usuario supiera cuál le miente.
  - **El avance rápido no es una comodidad, es lo que alimenta el cálculo.**
    Toda la Biblioteca mide sobre `book_progress`, y la única forma de escribir
    ahí era abrir el formulario completo y guardar seis campos. Un cálculo que
    nadie alimenta contesta siempre "sin datos suficientes": el problema no era
    la fórmula, era el trámite.

- **D-079 · `fdate` formateaba las fechas de calendario en la zona del proceso,
  y les quitaba un día.** `new Date("2026-08-31")` se interpreta como medianoche
  UTC, e Intl lo formateaba en la zona local: en México (UTC-6) esa medianoche
  son las 18:00 del día anterior, así que una columna `date` con `2026-08-31` se
  pintaba **"30 ago 2026"**. Afectaba a TODA fecha pura de la app —vencimientos
  de tareas, horizontes de metas, cortes de reporte, la fecha estimada de
  término de un libro— y se destapó con las semanas del plan de lectura, donde
  una semana anclada al lunes se anunciaba empezando en domingo. Una fecha de
  calendario no tiene zona horaria: el 31 de agosto es el 31 de agosto en
  Tijuana y en Madrid, así que se formatea en UTC, que es como se guardó. Un
  instante completo (`...T12:00:00Z`) sí la tiene y conserva el comportamiento
  de siempre. Cubierto por `tests/domain/format.test.ts`.

### Un panel de administración, y el catálogo que se muda a la base (septiembre 2026)

- **D-080 · El catálogo de plantillas se muda a `template_catalog` y lo edita un
  administrador. DEROGA D-044.** Añadir o corregir una plantilla exigía un
  despliegue, y eso convierte el catálogo en algo que solo se toca cuando
  alguien programa. Migración `0044_admin_catalogo_plantillas.sql`.

  **Qué se pierde, sin adornos.** `git log` sobre el contenido (quién cambió qué
  plantilla y cuándo), `git revert` sobre una edición mala, y la imposibilidad
  de que dos entornos divergan. Las tres eran ventajas reales de D-044 y ninguna
  se recupera con esto; el panel **no lleva historial ni deshacer**, así que una
  edición equivocada se arregla volviéndola a escribir.

  **Qué lo compensa.** El miedo CONCRETO de D-044 era que alguien editara en
  producción y un usuario aplicara una plantilla a medio escribir. Eso lo cierra
  la columna `status`: una plantilla nace en `draft` y no la ve nadie —lo
  garantiza la RLS, y lo prueba `supabase/tests/0020`— hasta que se publica. La
  semilla es idempotente (`on conflict do nothing`) y conserva los `slug` de
  siempre, así que un entorno nuevo arranca con el catálogo exacto de antes y un
  redespliegue nunca pisa lo que un administrador ya editó.

  **Lo que NO cambia, y es la mitad importante de D-044:** al usar una plantilla
  se **copia** a las tablas del usuario. Editarla no le reescribe el tablero ni
  los pasos a nadie que ya la hubiera aplicado.

- **D-081 · `payload jsonb`, y no cinco tablas relacionales.** Los tres tipos de
  plantilla tienen formas distintas —proyecto es grupos → tareas → subtareas,
  rutina es una lista de pasos, hábito es plano— y el contenido se lee entero y
  siempre: nadie consulta «las tareas de la plantilla X» por separado, porque al
  aplicarla se copia de una vez. Relacional serían cinco tablas y tres joins
  para algo que nunca se consulta por partes, más una migración de esquema cada
  vez que un tipo gane un campo.

  Quien garantiza la forma es `src/lib/domain/templates/schema.ts`, que corre en
  los DOS extremos: al guardar (lo que no valida no entra) y al leer (una fila
  que no valida se descarta y las demás se muestran). Es el puesto que ocupaba
  el compilador cuando el catálogo era un array de un `.ts`, y por eso el
  esquema **guarda lo que sale del parseo, nunca lo que entró**: así una tarea
  con `due` o con `impact` pierde el campo antes de llegar a la tabla, que es la
  forma de seguir cumpliendo las ausencias que documenta `project-templates.ts`
  ahora que el compilador ya no puede.

- **D-082 · El rol de administrador es de PLATAFORMA, y no toca datos de nadie.**
  Es el primer rol del esquema que no es de workspace: los de 0003
  (Owner/Admin/Member/Guest/Viewer) dicen qué puede alguien dentro de un
  espacio; `profiles.is_admin` dice quién cura el contenido que ven todos. La
  única tabla que alcanza es `template_catalog`, que no tiene `user_id`. BR-012
  sigue en pie palabra por palabra, y hay una assertion de pgTAP que lo
  demuestra: un administrador **no ve el perfil de otro usuario**.

  Se otorga con SQL después de desplegar (ver `/docs/DEPLOY.md`). No hay
  pantalla para repartir privilegios: es superficie de ataque que no hace falta
  mientras los administradores se cuenten con los dedos de una mano.

- **D-083 · /admin devuelve 404 a quien no es administrador, no un redirect.**
  Un redirect a /home contesta «esto existe, pero no es para ti»; un 404 no
  contesta nada. Y no es la única defensa, es la primera: la RLS rechaza
  cualquier escritura de quien no es admin, y cada Server Action lo vuelve a
  comprobar antes de escribir — porque una Server Action es un endpoint HTTP y
  se puede invocar sin pasar por la pantalla.

- **D-084 · El editor es un formulario, no un campo de JSON.** Un `textarea` con
  el payload sería una fracción del código y convertiría cada edición en un
  ejercicio de puntuación: una coma de más y la plantilla no se guarda, sin
  decir dónde. Con campos, lo único que se puede escribir es lo que el esquema
  declara.

  Y la **previsualización reusa las funciones del dominio** —`plannedRows`,
  `templateSummary`, `routineTemplateDuration`—, las mismas que ejecuta la
  acción que aplica la plantilla. Lo que el administrador ve es literalmente lo
  que se va a insertar, no una segunda cuenta condenada a divergir de la primera
  al siguiente cambio.

- **D-085 · Las pruebas de contenido apuntan a la semilla de la migración.**
  Al salir el catálogo del código, los tests que vigilaban que ninguna tarea
  trajera fecha, que los colores fueran tokens del design system o que
  S.A.V.E.R.S. sumara sesenta minutos se quedaban sin objeto. Ahora leen el
  `insert` de la migración (`tests/domain/seed-catalogo.ts`), que es el catálogo
  con el que arranca cualquier entorno nuevo, y siguen corriendo sin Postgres.
  Lo que un administrador escriba después no pasa por ahí: a eso lo protege el
  esquema zod, al guardarlo y al leerlo.

### El hilo se calla, la IA se unifica y aparece un sitio donde preguntar (septiembre 2026)

- **D-086 · El hilo del proyecto deja de intercalar la actividad.** La 0041 lo
  estrenó mezclando los eventos de `workspace_activity` entre los mensajes, con
  el argumento —bueno— de que un cambio de estado explica por qué el siguiente
  mensaje dice lo que dice. Lo que no se vio entonces es que esa pregunta ya
  tenía pantalla: `/activity` enseña los mismos eventos, completos, agrupados
  por día y con su autor al margen. Repetirlos en el hilo no añadía contexto,
  competía con él: sesenta líneas grises por cada puñado de mensajes.

  El hilo contesta «qué nos dijimos»; `/activity` contesta «qué ha pasado
  aquí». Son dos preguntas y ahora son dos pantallas.

  **Se cae `src/lib/domain/execution/project-thread.ts` entero**, con sus dos
  funciones y sus nueve pruebas. `mergeProjectThread` existía para mezclar dos
  corrientes y ya solo hay una; `describeEvent` se queda sin eventos que
  describir. Y el desempate por `id` que la mezcla protegía tampoco sobrevive,
  por una razón concreta y no por descuido: existía porque el comentario y su
  fila de actividad se escriben en la MISMA operación y podían compartir
  milisegundo. Sin eventos esa colisión no puede ocurrir, y el
  `order("created_at")` de la consulta ya deja el orden bien.

  Lo que **no** cambia: `addProjectComment` sigue escribiendo su
  `recordActivity({ type: "comment.project" })`. Quien mira `/activity` quiere
  saber que aquí se habló. Lo que se quitó es la lectura, no el registro.

- **D-087 · Un solo proveedor de IA, y sin SDK.** D-075 defendía dos —Anthropic
  para las recomendaciones, OpenAI para el planificador— con el argumento de
  que migrar código probado no ganaba nada. Dejó de ser cierto en cuanto
  apareció una tercera feature: dos proveedores para tres cosas son dos
  facturas, dos formas de fallar y dos SDK que mantener. Todo pasa a
  `gemini-3.6-flash`, con `GEMINI_API_KEY` como única llave.

  **Y se habla con la API por `fetch`, sin SDK.** Esto es lo que de verdad se
  gana, y no es ahorro por ahorro: `recommend.ts` importaba `zod/v4` y
  `plan-project.ts` la `zod` clásica porque el conversor de esquemas de cada
  SDK revienta con el núcleo del otro (D-027, D-075). Era una división que no
  venía de nuestro código sino de sus dependencias, y que obligaba a escribir
  en la cabecera de los dos archivos que NO se podían unificar. Sin conversor,
  el problema desaparece: **queda una sola `zod` en todo el repo y caen dos
  dependencias de runtime** (`openai`, `@anthropic-ai/sdk`), que es la
  dirección que pide D-008.

  El precio es escribir dos esquemas por feature en vez de uno: el de zod, que
  EXIGE la forma de la respuesta, y el de `responseSchema`, que se la PIDE al
  modelo. Se aceptó porque son veinte líneas y porque una deriva entre ambos la
  caza el `safeParse`, no la pantalla del usuario.

  `generateJson` mantiene el contrato de D-021 palabra por palabra —nunca
  lanza— y traduce a un motivo legible cada forma de fallar. Una que antes no
  existía y ahora es normal: el **429 del free tier**. No es una anomalía, es
  el plan gratuito haciendo su trabajo, y se dice con esas palabras en vez de
  como un error.

  **Addendum (a los pocos días): el modelo se retiró.** `gemini-2.5-flash` pasó
  a «no longer available to new users» y la propia API nombró al sucesor,
  `gemini-3.6-flash`. Se cambió la línea de `GEMINI_MODEL` y ya está — que
  fuera una línea es la razón por la que la constante vive sola en
  `gemini-provider.ts` y no repartida por cada feature.

  Lo que confirmó el episodio no es el modelo sino el manejo de errores:
  `httpReason` devuelve el `detalle` que manda la API para cualquier 4xx que no
  sea 429/401/403, así que el mensaje llegó íntegro a la pantalla —con el
  nombre del sucesor dentro— en vez de convertirse en un «no se pudo» genérico.
  El diagnóstico vino dicho.

  **La API sugiere además migrar a su «Interactions API». No se hizo, a
  propósito.** Es una recomendación, no un requisito: el mismo mensaje dice
  «update your code to use models/gemini-3.6-flash», o sea que
  `:generateContent` sigue sirviendo. Cambiar de superficie de API a ciegas,
  sin poder ejecutar una sola llamada en este entorno, sería sustituir algo que
  falla por una razón conocida por algo que puede fallar por razones que no
  sabríamos leer. Queda como pendiente con nombre, no como deuda escondida.

- **D-088 · Hay un chat, y no contradice al spec.** El spec de Intelligence OS
  (§2) descartó el chat a propósito: «el valor está en que el sistema note
  cosas, no en conversar». Sigue siendo verdad para las recomendaciones —nadie
  quiere teclear para enterarse de que su presupuesto va al 92%—, y por eso el
  motor no se toca. Lo que ese diseño deja fuera es la pregunta en la otra
  dirección, «¿en qué me enfoco esta semana?», que ningún motor proactivo puede
  adivinar. El chat no sustituye al motor: contesta lo que el motor nunca se
  preguntó.

  **Ve exactamente el mismo contexto, por el mismo sitio.** Reusa
  `allowedDomains('global')`, el opt-in de `profiles.ai_domains` (vacío por
  defecto), `buildAliasMap`, `buildContext` y `restore`. Un chat con su propia
  forma de reunir datos habría sido un SEGUNDO camino por el que salen cifras
  del servidor, con sus propias reglas y su propia manera de quedarse atrás
  — y `context.ts` dejaría de ser lo que D-027 promete: un archivo que
  auditar.

  Para lograrlo hubo que sacar `loadFacts` de `lib/insights/actions.ts` a
  `lib/insights/facts-loader.ts`. No es un capricho de organización: ese
  archivo lleva `"use server"`, donde todo lo exportado tiene que ser una
  Server Action, así que la función solo podía ser privada. La alternativa era
  una segunda forma de cargar hechos, condenada a divergir de la primera.

  **Con todos los dominios apagados el chat contesta igual**, pero diciendo que
  no ve nada. Un asistente que se niega a hablar hasta que configures algo es
  peor que uno honesto sobre lo que no sabe.

- **D-089 · El chat propone tareas; crearlas sigue siendo del usuario.** El
  modelo devuelve un título y la UI ofrece un botón. No hay ningún camino de
  escritura nuevo: lo crea `quickAddTask`, que ya existía y que a su vez reusa
  `createTask` —con su grupo, su posición y su primera fila de
  `task_history`—, así que del chat no salen tareas de segunda categoría.
  Mismo criterio que D-075 tomó con el planificador, y por el mismo motivo: lo
  que un modelo escribe solo en la base de datos de alguien es lo único que no
  se puede deshacer con un clic.

  El título pasa por `sanitizeProposedTask`, que le quita las fechas por la
  misma razón que `sanitizePlan`: una fecha inventada deja el tablero lleno de
  tareas vencidas al mes siguiente.

- **D-090 · El chat es un rail que se pliega, no un drawer ni una pantalla.**
  Casi todo lo que se le pregunta es SOBRE lo que se está mirando: «¿por cuál
  empiezo?» delante del tablero, «¿cuánto llevo?» delante del presupuesto. Una
  ruta `/chat` quita justo el contexto que hace buena la pregunta, y un drawer
  tapa la pantalla sobre la que se pregunta. Es la tercera columna del grid a
  partir de 1280px, montada en `AppShell` al lado de `CommandPalette` y por el
  mismo motivo que aquélla: es el único ancestro de todas las pantallas.

  **Se pliega en vez de cerrarse** porque el tablero de `/execution` con sus
  cinco columnas es a la vez donde más estorba y donde más falta hace tenerlo
  cerca; plegado deja la franja con el icono, que es el mismo botón de abrir.
  Por debajo de 1280px no cabe —272 de menú + contenido + 360 estrangulan la
  pantalla— y ahí se comporta como los demás paneles del proyecto, reusando
  `.td-backdrop`/`.td-drawer`.

  **El corte de visibilidad vive en `globals.css` con media queries y no en
  clases `hidden xl:flex`.** No es preferencia de estilo: el bloque va después
  de `@tailwind utilities`, así que `.ai-rail { display: flex }` le gana a
  `.hidden` por orden de aparición y el rail se habría pintado también en un
  teléfono.

  **Y la preferencia de plegado va en una COOKIE, no en `localStorage`.** La
  primera versión usaba `localStorage` y al comprobar el HTML del servidor se
  vio el problema: solo se puede leer después de hidratar, así que el servidor
  pintaba siempre la misma forma y el ancho del contenido se movía un frame más
  tarde, en CADA carga de página. La cookie la lee el layout —que ya es
  dinámico— y el rail llega decidido desde el servidor. Es una preferencia de
  interfaz, no una sesión: `samesite=lax` y un año.

- **D-091 · Sin streaming, y dicho a propósito.** No hay streaming en ninguna
  parte del repo: toda la IA es request/response con `useTransition`. Abrirlo
  para la primera versión de una feature habría sido estrenar un patrón —route
  handler, `ReadableStream`, reensamblado en cliente— en el sitio con menos
  información sobre si hace falta. La familia flash responde rápido y el
  «Pensando…» cubre la espera. Queda apuntado como siguiente paso, no como
  deuda escondida.

- **D-092 · «Borrar historial de IA» borra también la conversación.** El botón
  de Configuración vaciaba solo `recommendations`. Con el chat guardando turnos
  en `ai_chat_messages`, dejarlo como estaba convertía la promesa del botón en
  media verdad — y precisamente sobre la tabla donde el modelo escribió con más
  detalle sobre la vida del usuario. El botón se llama ahora «Borrar historial
  de IA» y hace lo que dice.

### Hábitos dentro de rutinas (Personal Development OS, septiembre 2026)

_Se planificaron como D-086 y D-087, que era lo siguiente libre cuando se
escribió el diseño. Llegaron después de la rama del catálogo y el chat, que
ya había ocupado de la D-080 a la D-092; los documentos de diseño de
`docs/superpowers/` conservan la numeración original porque son el registro
de lo que se planeó, no de lo que quedó._

- **D-093 · Un hábito no existe fuera de una rutina**: `habits.routine_id` es
  `not null` (migración 0046) y `routine_steps` desaparece — el paso ES el
  hábito. Se descartó dejar la relación opcional o mantener una tabla de unión:
  las dos habrían dejado la invariante en manos de la aplicación, y la
  aplicación no puede defenderla contra un `insert` que no pase por ella. Con
  ello se van también `habits.frequency` (la dicta la rutina) y
  `habits.occupation_id` (el bloque lo ancla la rutina): dos sitios diciendo lo
  mismo es un sitio donde mentir.
- **D-094 · `habit_logs` es la única fuente de "¿lo hice hoy?"**: se borra
  `routine_runs.completed_step_ids`, que era un segundo registro de lo mismo.
  Consecuencia deliberada: desmarcar un hábito dentro de la rutina ahora **sí**
  borra el registro del día. Antes no lo hacía —`habitLogEffect`— porque el
  usuario podía haberlo cumplido por otra vía y la rutina no era dueña de
  negarlo; con un solo registro esa ambigüedad no existe.

### IA transversal: cadena de modelos, herramientas y memoria (septiembre 2026)

- **D-095 · El modelo deja de ser uno y pasa a ser una cadena.** `GEMINI_MODEL`
  era una constante y el 429 del free tier dejaba las tres funciones de IA sin
  servicio hasta el día siguiente. Ahora `GEMINI_MODELS` es
  `["gemini-3.1-flash-lite", "gemini-3.6-flash"]` y se recorre: cada modelo del
  plan gratuito tiene su propio contador diario, así que encadenarlos **suma
  cuota** en vez de esperar a mañana. El primero es el `-lite` porque es el que
  más peticiones al día trae; el segundo es el que ya estaba en producción.

  **Lo que decide el salto está en una función pura**, `debeSaltarDeModelo`
  (`src/lib/domain/ai/model-chain.ts`), y no en el bucle: es la única parte de
  esto que se puede probar sin red, y son seis casos que conviene tener
  escritos. Salta el **429** (cuota), el **404** (modelo retirado) y los
  **5xx**. NO salta el 401/403 —la llave fallaría igual en todos y recorrer la
  cadena solo añade espera antes del mismo mensaje—, ni el **400**, que es
  nuestro esquema mal formado: saltarlo lo escondería, que es lo contrario de
  lo que consiguió `httpReason` devolviendo el detalle de la API tal cual. El
  timeout tampoco encadena: son 60 s por modelo y dos seguidos son dos minutos
  con un botón girando.

  **Efecto secundario que sí importa:** el episodio de D-087 —un modelo retirado
  que tumbó la IA entera— ya no puede repetirse igual. El 404 salta y el
  siguiente contesta.

  **Y `audit_log` deja de registrar una constante.** `GenerateJsonResult` gana
  `model` con el que de verdad contestó, porque con una cadena dar por hecho el
  primero es registrar algo falso. Un registro que miente es peor que no
  tenerlo.

- **D-096 · El chat propone memoria; guardarla sigue siendo del usuario.**
  Extensión literal de D-089, con el mismo mecanismo y por el mismo motivo: el
  modelo devuelve `proposedMemoryText`/`proposedMemoryScope` y la UI ofrece un
  botón «Recordar». **Ninguna tabla nueva** — `memory_items` existe desde 0008
  con `scope`, `valid_until` y un `origin` que 0027 restringió a
  `('user','ai')` precisamente para este caso. La escritura reusa
  `upsertMemoryItem`, que sigue siendo el único sitio que escribe ahí; lo único
  que se le añadió es el parámetro `origin`.

  **La regla que hace útil la memoria es qué se RECHAZA.** `memory_items` entra
  en el prompt de todas las features y no caduca sola, así que lo que se cuele
  se seguirá contando dentro de un año. `sanitizeProposedMemory` descarta lo
  efímero —«hoy comió avena» es un renglón del diario, no quién eres—, lo que
  lleva una fecha dentro y lo demasiado corto para significar algo. Aceptar
  basura aquí es permanente, a diferencia de un botón de tarea que se ignora.

  Dos detalles que costaron una prueba cada uno y se dejan escritos porque
  volverían a morder: el `(?<!la |las )` delante de «mañana», sin el cual
  «entrena por la mañana» —el tipo de hecho duradero que esto busca— se
  rechazaría por contener un adverbio de tiempo que ahí no lo es; y que el
  regex de fechas se partió en dos objetos, uno con `g` para `replace` y otro
  sin él para `test`, porque `RegExp.test` sobre un patrón global avanza
  `lastIndex` y no lo reinicia al acertar: compartir el objeto habría dejado
  pasar una memoria con fecha una de cada dos veces.

  **La lista de ámbitos se unificó de camino.** Estaba escrita tres veces
  —el tipo en `domain/insights/memory.ts`, un arreglo en `insights/actions.ts`
  y habría sido un tercero en el saneador—. Ahora `MEMORY_SCOPES` vive junto al
  tipo, que se deriva de ella. Un ámbito que la base no admite no falla en la
  pantalla: falla en el `insert`, con un error de restricción que el usuario no
  puede interpretar.

- **D-097 · El modelo pregunta por los datos en vez de recibirlos todos.** El
  contexto eran 40 hechos precocinados (`MAX_FACTS`) y punto: lo que no cupiera
  ahí no existía para el modelo. Se descartó ensanchar el volcado —meter todos
  los dominios en cada turno paga el contexto entero en cada pregunta y se come
  la cuota que D-095 acaba de ganar— y se eligió **function calling**: dos
  herramientas, `leer_hechos` y `consultar`, que el modelo usa solo cuando le
  hacen falta.

  **La regla que sostiene todo lo demás: una herramienta devuelve cosas con id,
  nunca filas anónimas.** El motor entero se apoya en que el modelo no calcula
  —cita hechos con id estable y `validateAnchoring` descarta lo que cite un id
  que no se le envió—. Devolver filas sin identificar habría dejado al modelo
  redactando cifras que nadie puede rastrear, y esa red se habría caído sin que
  fallara nada visible. Por eso hasta una fila cruda entra como
  `fila:<tabla>:<uuid>`, y por eso `chatReply` valida las citas contra los
  hechos del contexto **unidos a** los ids que entregaron las herramientas: sin
  esa unión, lo que el modelo se molestó en consultar se le descartaría por
  inventado, justo en las respuestas mejor fundamentadas.

  **La lista blanca vive en `insights/context.ts`, no en `lib/ai/tools.ts`.**
  Ese archivo dice de sí mismo que es «el ÚNICO punto donde se aplica el filtro
  de privacidad» (D-027), y repartirlo entre dos sitios habría costado
  exactamente lo que ese archivo vale: poder auditarlo de una sentada. Es una
  lista BLANCA —lo que no está, no se consulta—, así que `profiles`,
  `audit_log`, `ai_chat_messages` o cualquier tabla de workspace quedan fuera
  sin que nadie tenga que acordarse de excluirlas. Cada entrada declara su
  dominio (para que `ai_domains` siga mandando) y la columna por la que se
  acota la ventana. El `satisfies Partial<Record<keyof Database…>>` hace que
  una tabla mal escrita **no compile**.

  **Dos topes, y los dos por la misma razón:** máximo dos rondas de
  herramientas y máximo 50 filas por consulta. Lo que devuelve una herramienta
  viaja DENTRO del prompt de la llamada siguiente, así que sin topes el modelo
  puede gastarse la ventana y la cuota dando vueltas. En la última ronda se le
  quitan las herramientas, que es lo que convierte el tope en «ahora contesta»
  en vez de en un error.

  **La trampa que costó leerse la documentación: `thoughtSignature`.** La serie
  Gemini 3 devuelve una firma dentro de las partes y hay que reenviarla
  IDÉNTICA, o la segunda llamada responde 400. Los SDK lo hacen solos; aquí no
  hay SDK (D-087). La defensa no es copiar el campo —mañana habrá otro— sino no
  reconstruir nunca el turno del modelo: se reenvía `candidates[0].content`
  tal cual llegó.

  **Y una red de seguridad que se deja puesta a propósito:** si la petición con
  herramientas se rechaza con un 400, se reintenta el mismo modelo sin ellas.
  Combinar `tools` con `responseSchema` está documentado para Gemini 3, pero en
  este repo no hay **ni una sola llamada real ejercitada** (CHECKS.md) y el
  chat está montado en todas las pantallas. Vale mil veces más una respuesta
  sin datos frescos que un rail roto.

  **En Configuración cambió el texto, no solo el código.** Decía que «lo que
  viaja son cifras ya calculadas», y con `consultar` eso dejó de ser cierto.
  El botón «Acceso total» marca todas las casillas pero **no guarda**: dejarlo
  guardar convertiría un clic en autorización para leerlo todo, y el
  consentimiento sigue estando en Guardar.

### Nutrición dentro de Personal Development OS (septiembre 2026)

- **D-098 · El diario guarda COPIA de los números, no un join a `foods`.** Es lo
  contrario de la regla de D-093 —«dos sitios diciendo lo mismo es un sitio
  donde mentir»— y la inversión es deliberada: en Open Food Facts la ficha de un
  producto la edita cualquiera. Leyendo por join, que un desconocido corrija hoy
  un yogur **reescribiría lo que desayunaste en marzo**. Un diario que cambia el
  pasado no mide nada, y medir es lo único que hace útil un diario. `food_id`
  queda solo como procedencia, con `on delete set null` para que purgar la caché
  tampoco toque el historial. Lo fija una aserción pgTAP, no la buena voluntad.

  **`food_entries` tampoco lleva el `unique` que sí tienen `habit_logs`,
  `routine_runs` y `book_progress`.** Allí existe porque marcar es un *toggle* y
  el doble clic tiene que ser idempotente; aquí dos manzanas son dos manzanas.
  La protección contra el registro duplicado es que la línea de más se ve en la
  lista y se borra con un toque, cosa que un toggle duplicado no permitía.
  `body_measurements` sí lo lleva: un peso por día es un valor, no una lista.

- **D-099 · `foods` es la única tabla del OS sin `user_id`, y su escritura se
  cierra con GRANT y no con RLS.** El límite de Open Food Facts es de 15
  peticiones por minuto **por IP**, y todos los usuarios comparten la de Vercel:
  una caché por usuario no ahorraría ni una petición, que es exactamente para lo
  que la caché existe. Se aceptó saltarse BR-012/019/027 porque lo que guarda
  son copias de filas públicas y —esto es lo que la hace inocua— **no registra
  quién buscó qué**. `source` no admite `'manual'` justo para que esa afirmación
  siga siendo cierta: un alimento tecleado es dato personal y se queda en el
  diario.

  La escritura es el punto delicado y por eso no se resolvió con una política:
  `authenticated` no tiene `insert` ni `update`, escribe `service_role` desde
  `lib/data/nutrition.ts`. Con `insert` concedido, cualquiera con un token
  envenenaría por PostgREST la caché que ven todos. Hay una aserción pgTAP
  dedicada a eso, y es la que justifica toda la excepción.

  **Si en revisión el precio parece alto, la vuelta atrás es de una línea:**
  `user_id not null` y quitar los grants especiales. El resto del módulo no se
  mueve, porque el diario nunca depende de `foods`.

- **D-100 · La caché es el índice de búsqueda primario, no un memo.** Se
  consulta ANTES que la red siempre: un código de barras ya visto son cero
  peticiones, y en texto basta con cinco filas guardadas para no salir. Un
  `upsert` fallido —falta la llave de servicio, por ejemplo— se ignora y se
  devuelven los candidatos igual: una caché que no se puede escribir es una
  caché lenta, no una búsqueda rota. Y si los proveedores caen pero la caché
  tenía algo, se devuelve `ok: true` diciéndolo; `books.ts` no puede hacer eso
  porque no tiene tabla, aquí sale gratis.

- **D-101 · El objetivo diario se CALCULA, y tiene un suelo que es ético y no
  técnico.** No se guardan cuatro números que nadie recalcularía al cambiar el
  peso: `dailyTargets` los deriva con Mifflin-St Jeor —elegida sobre
  Harris-Benedict porque es la que usa el mercado y el usuario puede contrastar
  el número—. Lo que no es aritmética es el suelo: **la app no puede ser el
  instrumento con el que alguien se fija 600 kcal al día.** El suelo blando (el
  metabolismo basal, y 1200/1500 por sexo) lo pone el dominio y lo DICE en
  `floored` en vez de callarlo; el duro de 1000 lo defiende un `check` de
  Postgres, donde no se discute.

  **Y la banda de cumplimiento es simétrica (±10 %), que también es una
  postura.** Quedarse un 20 % por debajo no es cumplir mejor: es otro desvío.
  Igual que `nutrition.kcal-drift` reporta las dos direcciones con el mismo
  peso, y que un día sin registrar **no** cuenta como cumplido — contarlo
  convertiría el abandono en adherencia perfecta.

- **D-102 · La meta de peso obligó a admitir metas DESCENDENTES.** «Bajar a 78
  kg» es la primera fuente del sistema donde el objetivo está por debajo del
  valor actual, y con `pctOf` daba 105 % recortado a 100: la meta nacía
  cumplida. Se añadió `key_results.baseline` —el punto de partida— porque sin él
  81 kg puede ser casi la meta o no haber empezado, y sin él el resultado clave
  se declara `stale` en vez de inventarse un número.

  `key_results_source_shape` **no se tocó**: `'nutrition'` no es `'manual'`, así
  que exige `source_id`, y lo tiene — apunta a `nutrition_profiles.user_id`, que
  es *la* fila que define los objetivos. Lo que sí hizo falta es
  `source_metric`, porque una meta de nutrición mide dos cosas distintas y
  `source_kind` solo dice de qué módulo viene. Se descartó una tabla
  `nutrition_targets` cuyo único consumidor sería `key_results`.

- **D-103 · Ningún hecho de nutrición nombra un alimento.** «Registraste 3
  donas» es exactamente el detalle con juicio moral que hace que alguien borre
  la app. El extractor habla solo en agregados —kcal, gramos de macro, días— y
  lo comprueba una prueba, porque es el tipo de regla que se erosiona sola en
  cuanto alguien quiere «dar más contexto». Los hechos descriptivos topan además
  en 0.4 de peso: el contexto se recorta por peso (`MAX_FACTS`) y nada de
  nutrición debe desplazar de ahí una racha de hábito rota de dos semanas.

- **D-104 · El enlace con Money OS es una comparación, no un join.** El usuario
  lo pidió sabiendo que era el más flojo de los cuatro. Lo único cierto que se
  puede hacer con esos datos es poner lado a lado, para el mismo mes, cuántos
  movimientos hubo en la categoría «Alimentación» y cuántos días tienen diario
  — **cero columnas, cero FK, cero joins**, y la advertencia pegada debajo en la
  propia pantalla.

  Lo que **no** se hace, escrito aquí para que dentro de seis meses nadie «lo
  arregle» con un heurístico: casar un ticket con comidas (un `journal_entries`
  es un importe y una fecha, sin un solo renglón de producto), decir cuánto
  costó lo que comiste, o repartir una compra entre los días en que se consumió.
  Lo único que haría real ese enlace es capturar renglones de ticket, que es
  otra feature y grande.

- **D-105 · `habits.meal` es una etiqueta, no una segunda verdad.** Un hábito
  puede SER una comida, pero marcarlo **no registra nada**: ofrece un enlace al
  diario. `habit_logs` sigue siendo la única respuesta a «¿lo hice hoy?»
  (D-094), y lo que un modelo o una pantalla escriben solos en tu base es lo
  único que no se deshace con un clic (D-089).

### Lo que enseñó la primera llamada real (4-sep-2026)

- **D-106 · Una cadena vacía no es un valor de enum, y el esquema se revisa
  antes de salir a la red.** `proposedMemoryScope` llevaba `""` dentro de su
  `enum` para representar «no propongo nada». La API lo rechazó en producción
  con un mensaje exacto —«`response_schema.properties[proposedMemoryScope]
  .enum[8]: cannot be empty`»— y **tumbó el chat entero**, porque un
  `responseSchema` mal formado no falla a medias: falla la petición.

  El arreglo de fondo es que «ninguno» se dice dejando `proposedMemoryText`
  vacío, que ya era el campo que lo decía; el enum no tenía por qué participar.

  **Y se añadió `problemasDeEsquema` en el dominio, que corre ANTES del
  `fetch`.** No es cinturón y tirantes: un esquema mal formado es un bug
  nuestro, no mejora con otro modelo ni con otro intento, y descubrirlo por el
  400 cuesta una llamada entera y le enseña al usuario un mensaje que no puede
  interpretar. Comprueba solo lo que se sabe que la API rechaza por forma
  —enums vacíos y valores vacíos dentro de un enum— y no intenta validar el
  dialecto completo: un validador que adivina reglas acaba rechazando esquemas
  buenos, que es peor que el problema. Cubre también los esquemas de las
  herramientas, que son la misma clase de bug.

  **Lo que confirmó el episodio, y que llevaba meses sin confirmarse:** la
  llamada llegó al modelo. Hasta ahora `CHECKS.md` decía que ni una sola
  petición real se había ejercitado desde este repo; el error vino del
  validador de la API sobre el cuerpo, no de la autenticación ni de la URL. Que
  `httpReason` dejara pasar el detalle íntegro —con el nombre del campo y el
  índice del valor— es, por segunda vez (ver D-087), lo que hizo que el
  diagnóstico viniera dicho.

- **D-107 · El `FormSheet` lo abre el formulario, nunca la página.** La página de
  Nutrición devolvía 500 en producción con «Functions are not valid as a child
  of Client Components»: un Server Component no puede pasarle a un componente
  de cliente un hijo que es una función, y `FormSheet` recibe los suyos como
  `(close) => …`.

  Lo revelador es que **el repo ya lo hacía bien en todas partes y sin decirlo**:
  `goals/page.tsx`, `routines/page.tsx`, `library/page.tsx` y el panel importan
  de `FormSheet.tsx` únicamente los helpers (`CardHeader`, `ModuleNote`,
  `SectionHeader`), y el panel siempre lo abre un componente de cliente —
  `HabitForm`, `GoalForm`, `BookForm`—. Era una convención sostenida por
  costumbre, y la primera pantalla que no la conocía se cayó.

  Ahora `BodyProfileForm`, `WeightForm` y `FoodSearchForm` son dueños de su
  propio `FormSheet` y la página solo los renderiza. Queda escrito aquí porque
  **ni `tsc` ni `lint` ni `next build` lo detectan**: la página es dinámica, así
  que el error solo aparece al renderizarla con una petición real. La forma de
  cazarlo es cargar la ruta con una sesión, y eso es ahora parte de lo que hay
  que hacer antes de dar una pantalla por terminada.

- **D-108 · La IA ve todo por defecto, y esto invierte a D-088 a conciencia.**
  0027 dejó `ai_domains` vacío con un argumento bueno: ningún dato sale hacia el
  proveedor del modelo hasta que el usuario lo encienda. Para un motor que
  analiza el dinero de alguien sin que se lo pidan, era la postura correcta.

  Con el chat transversal dejó de serlo. Una pantalla que se estrena sin saber
  nada de la vida de quien pregunta —ni sus gastos, ni sus hábitos, ni lo que
  comió— **no se lee como prudente, se lee como rota**; y el aviso que lo
  explicaba solo aparecía con la conversación vacía. El dueño del sistema lo
  dijo con estas palabras: «no quiero tener que configurar nada, el chat siempre
  debe tener acceso a todo». Migración 0048: el defecto pasa a ser todos los
  dominios, y los perfiles que ya existían se rellenan una vez.

  **Lo que NO cambia es lo que hace que siga siendo defendible:**
  - La columna y el interruptor de Configuración → IA se quedan. Esto mueve el
    defecto, no quita el control, y apagar un dominio sigue funcionando igual.
  - `allowedDomains` no se toca. `activity` sigue fuera de `global` porque esa
    exclusión nunca fue de privacidad sino de sentido: global es «tu vida» y
    aquello es «la semana de tu equipo».
  - `audit_log` sigue registrando qué dominios viajaron en cada análisis y en
    cada turno.
  - La seudonimización sigue puesta: los nombres de cuentas y personas salen
    como alias y vuelven con `restore`.

  **La consecuencia aceptada, sin adornos:** a partir de aquí las cifras de
  todos los módulos salen hacia Gemini en cada consulta, y el plan gratuito de
  Google admite usar los datos del free tier para mejorar sus productos. Se
  decidió con esa información delante.

  La aserción pgTAP que fijaba «`ai_domains` arranca vacío» se invirtió en vez
  de borrarse: ahora fija que arranca lleno. Si alguien vuelve a dejarlo vacío,
  el chat renace sin saber nada de quien pregunta y una prueba lo dice.

- **D-109 · El prompt le prohibía al modelo usar sus propias herramientas.** El
  chat seguía sin ver nada aun con todos los dominios encendidos, y la causa
  estaba escrita en el propio prompt: bajo el epígrafe «reglas que no puedes
  romper» seguían dos frases de la época sin herramientas — «si una cifra no
  está en un hecho, **no existe y no la mencionas**» y «si no tienes hechos para
  contestar, **dilo en una frase**»—. Las herramientas se describían más arriba
  como una recomendación blanda. Una regla dura le gana a una sugerencia: el
  modelo se rendía sin llamar a nada.

  **Y debajo había un malentendido peor, que es el que hay que recordar: los
  `Fact` no son los datos del usuario, son las ANOMALÍAS.** El motor solo emite
  lo que se sale de lo normal. Mientras el chat solo tuvo hechos, «lo que no
  está no existe» era casi cierto y funcionaba. En cuanto tuvo herramientas dejó
  de serlo, y nadie actualizó la frase: el chat nacía ciego por diseño y con
  orden expresa de no mirar.

  El prompt ahora lo dice al revés y en ese orden: qué son los hechos (anomalías,
  no la foto completa), que tiene acceso a todo, y que **decir «no tengo esa
  información» sin haberla buscado es el peor error posible**.

- **D-110 · Un fallo silencioso deja de serlo.** El reintento sin herramientas
  ante un 400 (D-097) es una red que hay que mantener, pero era invisible: un
  chat que no PUDO consultar y uno que consultó y no encontró nada se veían
  exactamente igual, y son problemas distintos. Ahora `generateJson` devuelve
  `toolRounds` y `toolsDisabled`, `audit_log` los guarda en cada turno, y el
  rail enseña un aviso en ámbar cuando la respuesta salió degradada. Diagnosticar
  esto a ciegas costó una ronda entera; con esto, la próxima se ve.

### Notificaciones push (2026-09-04)

- **D-100 Se REVIERTE «no hay ningún proceso que despierte a nadie»**. La
  migración `0038` fijó `reminders.remind_on` como FECHA y no marca de tiempo,
  con este argumento textual: *«No hay ningún proceso que despierte a nadie...
  Prometer una hora exacta sería prometer algo que no existe.»* Era honesto
  mientras fue cierto. La `0051` añade `remind_at` y programa `pg_cron` cada
  cinco minutos contra `/api/push/dispatch`, así que ya hay un proceso y la
  hora deja de ser una promesa vacía.
  **Lo que NO se revierte**: la `0040` dice que las automatizaciones del
  usuario no tienen disparadores por TIEMPO, y sigue en pie. El reloj es del
  sistema y no aparece en `/settings`: nadie puede crear una regla «cada
  lunes». Eso sería otra decisión, con otras consecuencias.

- **D-101 El cifrado de Web Push se escribe a mano, sin `web-push`**. D-008
  sigue intacta: RFC 8291 (`aes128gcm`) y la firma VAPID (RFC 8292) se
  implementan enteros con `crypto.subtle` —ECDH P-256, HKDF y AES-GCM son
  primitivas de la plataforma—, así que la dependencia no compraba nada que no
  tuviéramos. Es el mismo criterio que llevó a hablarle a Resend por `fetch`
  (D-022) y no el de `@anthropic-ai/sdk`, donde el paquete sí aportaba la
  salida estructurada.
  Lo que hace defendible escribir criptografía propia es que **es
  verificable**: RFC 8291 §5 y su Apéndice A traen vectores de prueba, y
  `tests/domain/push-encrypt.test.ts` reproduce el mensaje del RFC octeto a
  octeto con la clave efímera inyectada.

- **D-102 Se descartó el push SIN payload**. La alternativa era empujar un
  aviso vacío y que el service worker fuera a buscar el texto a
  `/api/push/pending`. Se descartó por su modo de fallo, no por su coste:
  `userVisibleOnly` obliga a mostrar una notificación sí o sí, así que cuando
  ese `fetch` fallara —sesión caducada, sin cobertura— el navegador enseñaría
  «Este sitio se ha actualizado en segundo plano» y, repetido, **revocaría la
  suscripción**. El fallo no era «no suena»: era «suena con un texto que no
  escribimos y a la tercera dejas de recibir avisos».
  El argumento de privacidad que lo sostenía tampoco se pierde: con RFC 8291 el
  contenido va cifrado extremo a extremo y ni FCM ni APNs pueden leerlo. La
  ruta `/api/push/pending` se mantiene solo como red de seguridad del service
  worker.

- **D-103 `pg_cron` en Supabase y no Vercel Cron**. En el plan Hobby de Vercel
  un cron se ejecuta UNA VEZ AL DÍA, lo que convertiría «recuérdamelo a las
  15:30» en «recuérdamelo cuando le toque al plan». `pg_cron` da granularidad
  de minuto, está en el plan gratis de Supabase y vive junto a los datos que
  consulta. El bloque de la `0051` que programa el job está envuelto en un
  `exception when others`: `pnpm verify` termina en `supabase db reset`, y la
  Postgres local no siempre puede cargar `pg_cron` — si lanzara, la feature
  entera bloquearía el pipeline.

- **D-104 La URL y el secreto del reloj viven en Supabase Vault**, nunca en el
  `.sql`. Escribirlos en la migración los dejaría en git para siempre. Se
  cargan a mano una vez por proyecto (ver `/docs/DEPLOY.md`) y la migración los
  lee de `vault.decrypted_secrets`; si faltan, avisa por consola y no programa
  nada en vez de fallar.

- **D-105 `src/lib/supabase/admin.ts` se usa también desde una Server Action**,
  ampliando su regla de «solo Route Handlers». Para avisarte a TI hay que leer
  TUS suscripciones, y quien provoca el aviso es otra persona. La RLS de
  `push_subscriptions` no expone las ajenas a propósito —`endpoint` + `p256dh`
  + `auth` bastan para hacerle sonar el teléfono a cualquiera— y un
  `security definer` que las devolviera sería esa misma exposición con otro
  nombre. El alcance está acotado a `src/lib/push/send.ts`, que solo lee esa
  tabla y nunca lanza.

- **D-106 `notifications` no tiene política de INSERT**. Una notificación se le
  crea a OTRA persona, así que `with check (user_id = auth.uid())` haría lo
  contrario de lo que hace falta, y una política que dejara escribir la fila
  ajena convertiría la bandeja en un buzón abierto: cualquiera podría hacerte
  sonar el teléfono con el texto que quisiera. Se entra por
  `enqueue_notification` (`security definer`, exige compartir un espacio
  activo) o por `service_role` desde el despachador.

- **D-107 Al marcar leída una mención se escribe TAMBIÉN `comment_reads`**. No
  es redundancia: `src/lib/insights/facts-loader.ts` construye con esa tabla el
  hecho «tienes N menciones sin leer» de Intelligence OS. Escribir solo
  `notifications.read_at` haría que el motor siguiera afirmando que tienes
  menciones pendientes semanas después de haberlas leído.

- **D-108 `task_assignees` gana `user_id` sin perder `user_name`** (migración
  `0050`), calcando lo que `0037` hizo con las menciones. `user_name` sostiene
  el histórico, `loadMyTasks` y la propiedad de tareas; `user_id` sostiene el
  aviso. En el backfill, un nombre repetido dentro del mismo espacio deja la
  fila en NULL: es preferible que esa tarea no avise a que avise a la persona
  equivocada.

- **D-109 La IA deja de seudonimizar, y la lista blanca crece de 11 tablas a 39**
  (migración `0053`). Invierte D-027/§4.2. El argumento a favor de los alias
  seguía siendo bueno para un motor que analiza dinero sin que nadie se lo pida;
  dejó de serlo para un coach al que se le pregunta «¿cómo va mi meta de Salud?»
  y contesta hablando de «Cuenta #2». El dueño del sistema pidió acceso total con
  la consecuencia delante: nombres reales de cuentas, personas, metas y notas
  viajan a Gemini. **Lo que NO cambia** es lo que hace auditable el resto: sigue
  siendo lista BLANCA (`profiles`, `audit_log`, `consents`, `ai_chat_messages`,
  `push_subscriptions`, `memberships` y `template_catalog` no están, y no hace
  falta acordarse de excluirlas), sigue mandando `profiles.ai_domains`, y sigue
  consultándose con la llave de SESIÓN y la RLS puesta. La excepción que se
  mantiene es `facts/activity.ts`: los nombres de terceros no salen, porque esa
  decisión fue sobre los datos del dueño y no sobre los de sus compañeros.

- **D-110 `activity` entra en `allowedDomains('global')`**. La exclusión de 0027
  («global es tu vida, aquello es la semana de tu equipo») era correcta para el
  motor y equivocada para el chat: al preguntar «¿qué pasó esta semana?», lo que
  alguien hizo con su equipo ES parte de su semana. No abre ninguna fila nueva
  —la RLS decide igual—; deja de esconder las que ya podía leer.

- **D-111 La búsqueda en internet es una llamada APARTE, no un tool más**. El
  grounding de Google no se puede combinar con `responseMimeType: application/json`
  + `responseSchema`, que es lo que manda toda petición de `gemini-provider.ts`.
  Meterlo en el mismo `tools` habría tumbado la petición entera con un 400 de
  forma. `generateGroundedText()` hace su propia llamada sin esquema, fijada a
  `gemini-3.6-flash` porque el primero de la cadena no soporta grounding, y su
  texto vuelve al bucle como resultado de `buscar_en_internet`. La consulta que
  sale no lleva datos del usuario y se registra textualmente en `audit_log`.

- **D-112 El coach corre sin sesión, y por eso NO tiene `consultar`**. El mensaje
  diario lo dispara pg_cron contra `/api/push/dispatch`, con el cliente de
  servicio y por tanto **sin RLS**. Todo lo que el resto del sistema da por hecho
  («no hace falta filtrar, las políticas ya lo hacen») deja de ser cierto ahí:
  una consulta sin `user_id` no devolvería cero filas, devolvería las de todo el
  mundo. `src/lib/coach/facts.ts` filtra explícitamente y `loadFacts` acepta las
  tres piezas que no puede resolver sin sesión (`myTasks`, `sources`,
  `personalWorkspaceIds`) en vez de tener un segundo cargador de hechos
  condenado a divergir. Y la herramienta que compone consultas a partir de lo que
  el modelo pida se queda fuera del coach: ahí no se podría garantizar el filtro.
  El chat, que sí tiene sesión, la conserva entera.

- **D-113 El coach propone; el botón llama a la acción que ya existe**. Ningún
  camino de escritura nuevo, mismo criterio que D-075 y `createTaskFromChat`:
  `quickAddTask`, `upsertOccupation`, `upsertRoutine` y `upsertPersonalGoal`.
  `estructura` es la única que no crea nada — lleva al proyecto, porque
  `applyAiPlan` recibe una selección que la persona marca, y aplicarlo a ciegas
  desde la barra lateral saltaría justo la revisión que ese flujo existe para
  tener.

- **D-114 `notification_prefs` gana la mitad que le faltaba**. Existía desde 0049
  con esquema, RLS y un defecto sensato, y **nadie la escribía**: el único código
  que la tocaba era el despachador, que la lee. Por eso «las configuraciones no
  se guardan» era una observación correcta y no una impresión. 0053 añade la
  Server Action (`upsert` con `onConflict: user_id`, porque un `update` sobre una
  fila que no existe no falla: no hace nada) y su formulario, que contesta si
  guardó. El rango de actividad pasa a editarse también desde /settings reusando
  `updateActivityWindow`.

## Guardrails aplicados literalmente del prompt de build

Cada guardrail marcado 🔴 en el prompt tiene un archivo/línea concreto que lo
implementa:

| Guardrail | Archivo |
|---|---|
| F1 (ERESOLVE) | `package.json` (versiones exactas), `.npmrc` |
| F2 (tsc en serie) | `package.json` script `typecheck` separado de `build` |
| F3 (tipos DB) | `src/types/database.types.ts`, generado con `supabase gen types` (`pnpm gen:types:local` / `pnpm gen:types`). Dejó de ser un stub escrito a mano el 2026-08-23 |
| F4 (env a nivel de módulo) | `src/config/env.ts` (`safeParse` + defaults, validación lazy) |
| F5 (CSP sin nonce) | `middleware.ts` |
| F6 (typedRoutes) | `next.config.ts` (`experimental.typedRoutes: false`) |
| F7 (useSearchParams sin Suspense) | `Sidebar.tsx`, `login/page.tsx` |
| F8 (NO-MOCK) | Todas las páginas leen de Supabase; ver `/docs/UX_MAP.md` |
| F9 (RLS sin GRANT) | Cada migración en `supabase/migrations/*.sql` incluye bloque GRANT explícito + `0010_default_privileges.sql` como backstop |
| F10 (seed no llega a remoto) | `docs/DEPLOY.md` paso 1.3, advertencia explícita |
| F11 (secretos acoplados) | `src/config/env.ts` (`requireServiceRoleKey`, `requireResendApiKey` independientes) |
| F12 (phone-frame en móvil) | `globals.css` (`100dvh`, `env(safe-area-inset-*)`), `layout.tsx` (`viewportFit: "cover"`) |
| F13 (seed no idempotente) | `supabase/seed.sql` (todo `ON CONFLICT` fija TODOS los campos gate) |
| F14 (warning ESLint cosmético) | Documentado en `/docs/CHECKS.md`, no bloqueante |

### Notas con formato en vivo (septiembre 2026)

- **D-111 · Las tablas entran, y D-038 se amplía sólo en eso.** D-038 dijo que
  un cuaderno «no necesita tablas» y era un juicio correcto **para un
  textarea**: una tabla en sintaxis pipe, tecleada con el pulgar, no la usa
  nadie. Al pasar el editor a formato en vivo la tabla deja de ser sintaxis y
  pasa a ser una rejilla que se toca, y el argumento se cae. Lo que **no**
  cambia de D-038 es lo que de verdad importaba: sigue sin haber librería de
  Markdown, sigue devolviendo un árbol y no HTML, y `NoteBody`/`EditableLine`
  siguen creando elementos de React. La lista blanca de `EditableLine`
  (`b, i, u, s, code, a[href^=http]`, y todo lo demás colapsa a texto) extiende
  esa misma garantía al lado de la ENTRADA, que con un textarea no existía
  porque no había DOM que ensuciar.

- **D-112 · El cuerpo se sigue guardando como texto, y por eso no hay
  migración.** `markup.ts` gana `serializeNote` como inversa de `parseNote`, y
  el editor trabaja sobre el árbol. Guardar JSON habría obligado a rehacer la
  columna generada `notes.search`, `search_notes()` (0032), `search_workspace()`
  (0039) y los `ts_headline`, más una migración de datos — a cambio de nada que
  el set de formato del iPhone necesite. La propiedad que lo sujeta es
  `parse(serialize(parse(x))) ≡ parse(x)`: el árbol es punto fijo, el texto se
  normaliza. Todo lo escrito con el dialecto anterior sigue siendo válido; la
  primera vez que se guarde una nota vieja, el texto se normaliza (`* viñeta`
  sale como `- viñeta`) sin cambiar su contenido.

- **D-113 · La barra de formato va abajo; las acciones siguen arriba.** *(Sustituida por D-154.)* D-040
  puso las acciones arriba porque «una barra fija abajo pelea con el teclado y
  con la barra de gestos», y sigue siendo cierto para guardar, borrar y volver.
  La barra de FORMATO es otra cosa: actúa sobre la selección y tiene que estar
  donde está el pulgar. Va anclada sobre el teclado leyendo
  `visualViewport.height`, porque en Safari de iOS el teclado no reduce el
  viewport de layout y un `bottom: 0` acaba DEBAJO del teclado. Sin soporte cae
  a estática. **Es una excepción acotada a D-040, no su derogación.**

- **D-114 · Ni `execCommand` ni librería de editor: el modelo manda.** Las
  marcas se aplican con operaciones puras sobre el árbol (`edit.ts`) y luego se
  restaura el cursor por offset, en vez de pedirle al navegador que modifique
  el DOM. `execCommand` está deprecado y cada navegador escupe un HTML distinto
  (Safari mete `<font>`, Chrome `<div>`); convertir ese HTML a nuestro dialecto
  sería el pantano que D-038 evitó. Una librería (Lexical, TipTap) lo
  resolvería, pero añade un peer de React —el riesgo `ERESOLVE` que D-008
  existe para evitar— y aun así habría que serializar su modelo al nuestro.
  **D-008 sigue intacto: cero dependencias nuevas.** La única excepción es
  `document.execCommand("insertText")` al pegar, que inserta TEXTO LLANO y
  conserva el undo nativo dentro del bloque; su salida no es marcado.

- **D-115 · El volcado del bloque enfocado antes de guardar.** El
  contenteditable de la línea con foco es NO controlado —React lo pinta al
  montarlo y no vuelve a tocarlo— porque si repintara en cada tecla el cursor
  saltaría y el dictado de iOS se rompería. La consecuencia incómoda es que el
  modelo va un paso por detrás del DOM mientras se escribe, así que `guardar()`
  lee el DOM de esa línea antes de serializar. En `visibilitychange` sobre
  todo: bloquear el teléfono a media palabra es justo el momento que D-040
  existe para proteger, y sin ese volcado se perdería lo último tecleado.

- **D-116 · `saveNote` tiene tope de 256 KB.** Antes `body` era un `z.string()`
  sin límite. Con un textarea, escribir mucho costaba escribirlo; con formato
  en vivo, pegar un documento entero es un gesto. 256 KB son unas 40.000
  palabras: nadie escribe eso en una nota, y quien lo pega no quería hacerlo.
  El mensaje del esquema llega al usuario, porque «demasiado larga» se puede
  actuar y «datos no válidos» no.

- **D-117 · El lienzo del Execution Graph se escribe a mano, sin librería.** La
  petición pedía «las mejores librerías modernas» y la respuesta honesta es que
  para este caso no hay ninguna que valga. React Flow —la opción por defecto—
  renderiza cada nodo como DOM, y su techo real está entre mil y dos mil nodos:
  para el objetivo de cien mil no servía ni rompiendo D-008. Las de WebGL
  (sigma, cosmograph) sí escalan, pero están hechas para EXPLORAR grafos, no
  para editarlos: el arrastre, la selección múltiple y la edición hay que
  construirlos encima igual. Queda un renderer propio sobre `<canvas>` con
  árbol cuaternario, recorte por viewport y nivel de detalle por zoom: unas mil
  líneas, cero dependencias, y el único enfoque que llega a la escala pedida.
  **D-008 sigue intacto.** El precio, dicho sin adornos: ese código es nuestro
  y hay que mantenerlo; a cambio, todo lo que se puede probar sin DOM vive en
  `src/lib/domain/graph/**` y está cubierto por 66 casos de `node --test`.

- **D-118 · `pg_trgm`, la primera extensión que declara el repo.** El buscador
  del lienzo necesita subcadena y tolerancia a erratas sobre etiquetas cortas
  —escribir «mudan» y que salga «Mudanza»—, y `to_tsvector` no hace prefijos.
  Copiar el patrón de 0039 habría añadido un QUINTO `tsvector` sobre los mismos
  títulos que ya indexan `projects`, `tasks`, `notes`, `comments` y
  `workspace_activity`, y habría convertido cada renombrado de tarea en una
  inserción en un índice GIN. Hay además un motivo de rendimiento que va más
  allá de este módulo y conviene dejar escrito: el operador `@@`
  (`ts_match_vq`) **no es leakproof**, así que en una tabla con RLS Postgres no
  puede usarlo como condición de índice por delante de los quals de seguridad
  —evalúa la política fila a fila antes de mirar el GIN—. Eso ya le pasa hoy a
  `search_workspace` y no se nota porque las tablas son pequeñas; a cien mil
  nodos sería la diferencia entre 2 ms y 2 s. La extensión se declara en 0054
  con `with schema extensions`, que es donde viven en Supabase, y por eso la
  clase de operadores va cualificada.

- **D-119 · El grafo es una PROYECCIÓN, no la fuente de verdad.** Se descartó
  el modelo «todo vive en `graph_nodes` con metadatos jsonb», que es el más
  puro sobre el papel: obligaba a migrar sesenta tablas de dominio, a perder
  las restricciones tipadas que hoy impiden un estado de tarea inventado, y a
  reescribir features que funcionan. En su lugar, catorce triggers proyectan lo
  que ya existe. La consecuencia buena es que el módulo nace con datos reales
  —`tasks.deps` lleva en la base desde 0003 y nadie la había visto dibujada— y
  que si mañana se borra el módulo entero no falta nada en ninguna pantalla. La
  mala es la amplificación de escritura: cada cambio en una tarea puede tocar
  `graph_nodes`. Se contiene con `update of` en cada trigger (se evalúa una vez
  por sentencia, así que el reordenado masivo del tablero ni lo roza) y con un
  `where … is distinct from` en el `on conflict do update` (que evita la
  escritura aunque el trigger se dispare).

- **D-120 · La frontera de privacidad se aplica en la base, no en la interfaz.**
  `graph_nodes` es la primera tabla donde una fila de Money OS y una de un
  proyecto compartido conviven bajo la misma política, así que el control que
  `docs/SECURITY.md` declaraba —«ninguna tabla mezcla los dos mundos»— deja de
  aplicarse. Se sustituye por tres capas: un CHECK que hace imposible la fila
  anfibia, **dos** políticas de SELECT separadas por `scope` en vez de un `or`
  (para que un fallo en la de espacios no pueda alcanzar una fila privada), y
  un trigger que RECHAZA la arista que cruzaría. La consecuencia de producto se
  acepta a conciencia: el Personal Graph y el Money Graph son grafos separados
  del Project Graph, y una Decisión de la bitácora no se puede enlazar con el
  proyecto del que salió. Antes eso que un nodo que filtre tu bitácora a tus
  compañeros de espacio.

- **D-121 · Las aristas `system` no se comprueban contra ciclos.** El trigger
  `graph_edge_sin_ciclos` rechaza una dependencia que cierre un círculo, pero
  solo si la dibuja una persona. Las que proyectan el dominio (`tasks.deps`)
  pasan siempre. La razón: el grafo tiene que poder MOSTRAR un ciclo que ya
  existía; negarse a proyectarlo haría fallar el guardado de una tarea desde
  una pantalla que no sabe nada de grafos, y dejaría el mapa mintiendo. Un
  grafo que rechaza la realidad es peor que uno que la enseña fea. El recorrido
  lleva conjunto de visitados y `criticalPath` una guarda, así que un ciclo
  heredado se ve, no cuelga nada.

- **D-122 · Las posiciones del lienzo viven en su propia tabla, y solo se
  guardan las que alguien mueve a mano.** Dos columnas `x`/`y` en `graph_nodes`
  habrían hecho que arrastrar un nodo escribiera en la misma fila que mantiene
  el trigger de proyección y que indexa el buscador: decenas de escrituras por
  segundo compitiendo con el trigger de `tasks`. Y hay un motivo de producto
  además del técnico: la posición no es una propiedad del nodo sino de cómo
  cada persona mira el grafo, y la misma tarea ocupa sitios distintos en el
  Project Graph y en el Impact Graph. `graph_layouts` lleva `(node_id, user_id,
  view)`. Ausencia de fila significa «lo coloca el auto-layout», y por eso el
  guardado se dispara SOLO al arrastrar: persistir también las posiciones
  calculadas marcaría cada nodo como «colocado a mano» la primera vez que se
  abre la pantalla, y la colocación automática no volvería a aplicarse jamás.

- **D-123 · La simulación corre dentro del bucle de dibujo, no en un
  trabajador web.** Se consideró un `Worker` —la CSP ya lo permite,
  `worker-src 'self'` está en `middleware.ts` desde las notificaciones push— y
  no hace falta: el tope de un recorrido son 5.000 nodos y un paso de
  Barnes-Hut sobre eso son pocos milisegundos. Repartiéndolo con un presupuesto
  de 6 ms por fotograma, el hilo principal nunca se bloquea y además se VE la
  colocación animada, que enseña la estructura mucho mejor que verla ya
  colocada. Un trabajador habría añadido un canal de mensajes y un modo de
  fallo nuevo a cambio de nada. Con `prefers-reduced-motion` se corre entera de
  golpe y se pinta el resultado.

- **D-124 · Vacío y roto no son lo mismo, y la capa de lectura tiene que
  distinguirlos.** `src/lib/data/graph.ts` devolvía listas vacías ante cualquier
  error, siguiendo el patrón de los demás lectores de `lib/data/**`. Contra una
  base sin la migración 0054, PostgREST responde `PGRST205` y la pantalla
  concluía «todavía no hay nada que dibujar»: le decía al dueño del sistema que
  no tenía proyectos mientras los tenía delante en otra pestaña. Es el mismo
  incidente que documenta la cabecera de `lib/supabase/errors.ts` con
  `books.cover_url` y la migración 0026, repetido.
  Ahora cada lectura del grafo devuelve un `reason`: null si todo fue bien, el
  texto de `describeDbError` si no, y la página pinta el motivo en vez del
  estado vacío. Se añadió `PGRST205` —«no encuentro la TABLA», el hermano de
  `PGRST204`— a `MIGRACION_PENDIENTE`, que es lo que hace que el mensaje diga
  qué comando ejecutar. La regla que queda: un lector puede devolver vacío
  cuando no hay datos, nunca cuando no pudo mirar.

- **D-125 · El dedo y el ratón no son el mismo dispositivo, y el lienzo se envió
  creyendo que sí.** El Mapa de dependencias salió sin un solo gesto táctil:
  desplazarse exigía botón central del ratón o barra espaciadora —en un teléfono
  no existe ninguno de los dos— y arrastrar con un dedo dibujaba un rectángulo
  de selección, así que el grafo era literalmente inmovible. Ahora la decisión
  vive en `gestureFor` (dominio puro, con su tabla de pruebas): dos punteros son
  siempre pellizco; el botón central y la barra espaciadora mandan sobre el nodo
  que haya debajo; un dedo sobre el vacío MUEVE el lienzo; con ratón o lápiz
  sigue siendo rectángulo. Se pierde el rectángulo en táctil y es un precio
  barato: se selecciona tocando. Y se añadió el umbral de 4 px al arrastre de
  nodos, que ya existía para el rectángulo y faltaba aquí: sin él, el temblor de
  un dedo en un toque limpio marcaba el gesto como arrastre y el nodo no llegaba
  a seleccionarse nunca.

- **D-126 · La densidad de pantalla va DENTRO de la matriz de dibujo.** El
  componente aplicaba el `dpr` con `setTransform` y `drawGraph` volvía a llamar
  a `setTransform`, que reemplaza la matriz en vez de componerla: el `dpr` se
  perdía entero. En un teléfono con pantalla del doble de densidad eso dibujaba
  el grafo a la mitad de tamaño dentro del cuarto superior izquierdo del búfer,
  y como `clearRect` limpiaba solo ese cuarto, el resto no se borraba nunca y
  quedaban rastros al mover. La regla que queda: si una función recibe un
  contexto 2D y llama a `setTransform`, la densidad tiene que entrar por
  parámetro, porque cualquier matriz que se fije antes la va a borrar.

- **D-127 · Encuadrar nunca amplía, y en una pantalla estrecha a veces no se
  encuadra.** `fitToBounds` solo topaba contra `MAX_SCALE`, que es el límite del
  zoom manual: con un grafo de un solo nodo el rectángulo tiene área cero, el
  mínimo de 1 evitaba la división por cero y la escala se iba a 8x, pintando un
  proyecto con 320 px de diámetro en un lienzo de 366 px. Se añade
  `MAX_FIT_SCALE = 1`: encuadrar sirve para que quepa lo que hay, nunca para
  agrandarlo. Y por debajo de 640 px de ancho, cuando encuadrarlo todo daría una
  escala por debajo del umbral de etiqueta, se deja de intentar: se centra en la
  raíz del recorrido a una escala legible (`frameFor`). Ciento sesenta tareas en
  366 px daban escala 0,03 y ni un solo nombre. Ver diez nodos con su nombre y
  poder moverte es útil; ver ciento sesenta puntos mudos no lo es.

- **D-128 · La fila del lienzo es `minmax(0, 1fr)`, no `auto`.** Debajo de
  1024 px la rejilla de `/graph` pasa a una columna, o sea a filas implícitas
  `auto`. El único hijo de `.gr-stage` es `position: absolute`, así que no
  aporta altura intrínseca, y `min-height: 0` le dejaba colapsar a CERO: en un
  teléfono el grafo sencillamente no estaba, y el panel de impacto se quedaba
  con toda la pantalla. Es un fallo especialmente traicionero porque no da error
  ni deja hueco: no se ve nada y parece que no hay datos. Se arregla por dos
  vías a propósito —la fila reservada y un `min-height: 240px` en el propio
  escenario—, porque el modo de fallo es demasiado silencioso para dejarlo
  colgando de una sola regla.
- **D-129 · La frontera del grafo se redefine, no se abre (0055).** D-120 la
  cerró con la regla «los dos extremos tienen el mismo dueño», y al usarlo esa
  consecuencia salió más cara de lo previsto: una meta personal que se persigue
  a través de un proyecto es exactamente lo que un sistema operativo personal
  existe para enseñar, y estaba prohibida. La regla nueva es más PRECISA, no más
  laxa: «a los dos extremos los ve exactamente la misma persona». El espacio
  personal cumple eso por construcción —dos guardas de 0030 impiden invitar a
  nadie y meter miembros ajenos, y un índice único garantiza uno por persona—,
  así que una arista ahí dentro no se le puede enseñar a nadie porque no hay
  nadie. Cualquier arista que toque un espacio COMPARTIDO desde fuera sigue
  lanzando igual. D-120 no se borra: se enmienda.

- **D-130 · Al mudar un proyecto fuera del espacio personal, las aristas que
  dejan de ser legales se BORRAN, no bloquean la mudanza.** Es la otra mitad de
  D-129 y sin ella abrir la frontera habría sido peor que dejarla cerrada:
  `moveProject` puede sacar un proyecto del espacio personal, y una arista legal
  hoy pasaría mañana a cruzar de verdad sin que nadie la hubiera tocado. Se
  borran en el mismo trigger que re-etiqueta los nodos, o sea en la misma
  transacción que el UPDATE, así que no hay un instante en el que el proyecto ya
  esté compartido y la arista siga viva. Se borran en vez de rechazar la mudanza
  porque mover un proyecto es una acción de `/execution`, una pantalla que no
  sabe nada de grafos: hacerla fallar porque alguien dibujó una línea en otro
  módulo convertiría una función nueva en un obstáculo para una que ya existía.
  Queda rastro en `audit_log` para que la desaparición no sea un misterio.

- **D-131 · La regla de la frontera vive en una sola función.**
  `graph_misma_audiencia` la comparten el trigger de creación de aristas y
  `graph_check_integrity()`. Escrita dos veces, el día que una cambiara la otra
  dejaría de detectar lo que ya no cumple, y la auditoría diría que todo está
  bien mientras deja de mirar lo que importa.
- **D-132 · Las dependencias entre proyectos son un dato, no prosa.**
  `projects.dependencies` lleva en la base desde 0003 y es TEXTO LIBRE: una
  frase que una persona escribe y que ningún programa puede recorrer. Con eso,
  «¿qué proyectos bloquea este?» era incontestable y el grafo no podía dibujar
  una relación que solo existía dentro de un campo. `projects.depends_on uuid[]`
  la convierte en dato, con la misma forma que `tasks.deps` (0003) para no meter
  una segunda manera de expresar lo mismo en el esquema. **La columna de texto
  NO se migra**: adivinar a qué proyecto se refiere cada frase sería inventarse
  datos de otra persona. Se conserva y en la interfaz pasa a llamarse «Notas de
  dependencias».

- **D-133 · La guarda de ciclos vive en la Server Action, no en la base.**
  `setTaskDeps` (0003) nunca tuvo guarda —se limita a quitar la
  autorreferencia—, así que A→B→A es posible hoy en tareas. No se repite el
  error en proyectos, porque un ciclo deja sin sentido el camino crítico que el
  grafo promete y hace entrar en bucle al secuenciador. Pero la comprobación NO
  baja a un trigger: exigiría un recorrido en cada UPDATE de `projects`, y la
  base ya tiene que cargar con los triggers de proyección. Lo que sí baja es lo
  único comprobable sin mirar otras filas —un CHECK contra la autodependencia—.
  Y el detector devuelve el CAMINO del ciclo, no un booleano: «Mudanza → Obra →
  Mudanza» se entiende y se puede arreglar; «no se puede» no.

- **D-134 · Hay vistas del grafo que no recorren desde ninguna raíz.** Un
  espacio de trabajo es un nodo del que cuelga todo lo suyo, así que recorrer
  desde ahí enseña el espacio entero. Lo privado no tiene equivalente: no existe
  un «nodo usuario» del que cuelguen las metas, los hábitos y el dinero, así que
  recorrer desde una meta suelta enseñaba esa meta y poco más. Las vistas
  Personal, Dinero e IA pasan a `rooted: false` y piden todos sus nodos con
  `graph_all`. El efecto secundario que más importa: esas vistas ya no pueden
  fallar por elegir mal el punto de partida, que es el modo de fallo que se
  reportó como «solo se ve un nodo».

- **D-135 · El grafo no elige el espacio: lo elige la persona, igual que en
  /execution.** `defaultRootFor` ordenaba los nodos de espacio por `updated_at`
  y se quedaba el primero. El backfill de la 0054 le puso a TODOS el mismo
  `updated_at`, así que ese orden es un empate total y Postgres devuelve la fila
  que quiera: con tres espacios alcanzables, el grafo abría en uno distinto
  según le diera, y no había forma de saber en cuál ni de pasar a otro. Ahora
  `/graph` acepta `?ws=` con la misma precedencia que `/execution` —el pedido si
  lo alcanzas, si no el personal, si no el primero—, lo enseña en un selector en
  la barra, y el enlace es compartible. Donde queda un orden por fecha se añade
  desempate por `id`: un orden sin desempate devuelve una fila distinta en cada
  llamada, y una pantalla que abre en otro sitio cada vez parece estropeada.

- **D-136 · La pantalla del grafo es oscura siempre, vaya el resto de la app
  como vaya.** No es preferencia estética: un lienzo de nodos se lee mucho mejor
  sobre fondo oscuro. Las aristas finas y los colores saturados desaparecen
  sobre blanco —hay que subirles el contraste hasta que chillan— mientras que
  sobre un fondo casi negro se ven a su tamaño real. Es la razón por la que los
  visores de grafos son oscuros, incluido el de graphify, de donde sale la
  paleta. Se implementa redefiniendo los TOKENS en `.gr-shell` y no tocando
  `data-theme` en `<html>`: las variables CSS cascadean, así que todo lo de
  dentro las hereda —incluido el `<canvas>`, que pasa a leerlas de su propio
  contenedor en vez de `document.documentElement`, que era lo que impedía
  acotarlas— y el resto de la aplicación no se entera. Los colores de tipo
  conservan su SIGNIFICADO (morado = ejecución, naranja = personal, verde =
  dinero) y solo se aclaran para tener contraste: una paleta categórica sería
  más bonita y haría más difícil relacionar el grafo con el resto de la app.
- **D-137 · El layout por capas es un ÁRBOL, no dos columnas.** La primera
  versión ponía todos los nodos de una profundidad en una columna ordenados por
  etiqueta. Con siete proyectos y setenta y cuatro tareas eso da dos columnas
  donde las tareas de un proyecto y las de otro quedan intercaladas por
  casualidad alfabética: se ve ordenado y no dice nada, porque lo único que un
  mapa de dependencias tiene que contestar —de quién cuelga esto— es justo lo
  que se pierde. Ahora las hojas se reparten en orden y cada nodo interno se
  centra sobre sus hijos (Reingold–Tilford sin sus refinamientos), con un hueco
  extra al cerrar cada bloque: sin ese hueco, dos proyectos seguidos se leen
  como una lista continua de tareas. El recorrido es iterativo y no recursivo a
  propósito, por dos razones que ya han mordido antes en este módulo: un grafo
  grande desbordaría la pila, y los ciclos heredados del dominio —las aristas
  `system` no se comprueban, D-121— harían que una recursión ingenua no
  terminara nunca. Cualquier nodo que quede fuera del árbol (un huérfano cuyo
  padre no se ha cargado, o parte de un ciclo) se coloca igualmente al final:
  un nodo que existe y no se dibuja es peor que uno mal colocado.

- **D-138 · El SQL dinámico del registro corre en tiempo de DDL, nunca por
  fila.** Con `graph_sources` había dos maneras de que una fila de registro se
  convirtiera en proyección, y la diferencia entre ellas es todo el
  rendimiento del módulo. La tentadora es una función de trigger genérica que
  lea el registro y arme la sentencia con `execute format(...)`: son cincuenta
  líneas y vale para cualquier tabla. Es también un intérprete de SQL dentro de
  un trigger, con `EXECUTE` por fila y sin plan cacheado, y D-119 ya la había
  descartado por escrito antes de que existiera el registro. La elegida es la
  otra: `graph_install_source()` valida contra `information_schema` y **emite
  un `create trigger` estático**, una vez, desde una migración. El cuerpo que
  corre en cada `UPDATE` sigue siendo el mismo plpgsql compilado de 0054. El
  registro gana la extensibilidad y el camino caliente no se entera.

- **D-139 · La migración 0057 COMPARA los triggers, no los recrea.** Lo natural
  al introducir un generador es hacerle generar lo que ya existe: soltar los 37
  triggers y volver a crearlos desde el registro, y así el registro queda
  probado porque es lo que está instalado. El precio de eso no se ve en local y
  sí en producción: `create trigger` sobre `tasks` necesita `ACCESS EXCLUSIVE`,
  y un bloqueo pendiente **encola detrás a todos los lectores nuevos** — es el
  riesgo que 0054 documentó y contuvo con `lock_timeout` al crearlos la primera
  vez. Pagar esa ventana para dejar los triggers idénticos habría sido pagar
  por nada. `graph_registry_diff()` compara estructura —función, eventos,
  columnas vigiladas y argumentos, leídos de `pg_trigger`— y la migración aborta
  si difiere en algo. Demuestra lo mismo sin tocar una fila, y tiene una
  consecuencia que vale más que el ahorro: **el grafo no depende del registro
  para funcionar**, así que revertir 0057 es un `drop table` y no un incidente.
  Se compara estructura y no el texto de `pg_get_triggerdef()` porque ese texto
  es el formato con que una versión concreta de Postgres imprime el DDL: atar
  una prueba de CI a eso es programar un rojo falso para el día de la próxima
  actualización mayor.

- **D-140 · El backfill vuelve a disparar el trigger en vez de reimplementar la
  proyección.** 0054 reconstruía los nodos con catorce `INSERT … SELECT` que
  repetían la lista blanca de metadatos ya escrita en el argumento del trigger,
  y la assertion nº 9 de `0025_rls_grafo.sql` existe únicamente para vigilar que
  las dos copias no divergieran — o sea, había una prueba dedicada a un problema
  que no debería existir. `graph_backfill_source()` hace
  `update <tabla> set <etiqueta> = <etiqueta>`: el `update of` del trigger
  incluye la etiqueta, así que el proyector corre con su propio código, y el
  `where … is distinct from` del `on conflict` evita reescribir lo que ya estaba
  bien. No puede divergir de la proyección porque **es** la proyección. Lo que
  esto obliga a fijar, y por eso hay un CHECK: la etiqueta tiene que estar
  dentro de `watch_columns`. Si no lo estuviera, ese `UPDATE` no dispararía nada
  y la herramienta de reparación mentiría en silencio, que es la peor forma de
  fallar que puede tener una herramienta de reparación. El precio, dicho sin
  adornos: reescribe todas las filas de la tabla y recalcula los `tsvector`
  generados de 0039. Es coste de mantenimiento, no de operación.

- **D-141 · La prueba de la frontera de privacidad recorre el registro, no una
  lista de tablas.** La assertion nº 10 de `0028_registro_del_grafo.sql` podría
  haberse escrito enumerando las catorce fuentes, que es como está escrita la
  nº 9 de `0025_rls_grafo.sql` (`entity_table in ('habits','routines','budgets',
  …)`). Esa forma es correcta hoy y se queda atrás el día que alguien añada una
  fuente, que es justo lo que el registro existe para hacer fácil: el plan
  llega hasta proyectar Money OS entero. Escrita como un `join` contra
  `graph_sources`, **cada fuente nueva nace con su prueba de privacidad
  puesta**, sin que nadie tenga que acordarse. Es la diferencia entre una
  prueba que cubre lo que había el día que se escribió y una que cubre lo que
  haya. La invariante que vigila no cambia: `graph_nodes` es la única tabla
  donde conviven una fila de Money OS y una de un proyecto compartido (D-120),
  y lo único que las separa es el `scope`.

- **D-142 · Una columna polimórfica se resuelve como cualquier otra, y eso
  simplificó el modelo de aristas.** `key_results.source_id` apunta a cinco
  tablas distintas y no tiene FK (0035), así que al diseñar las reglas
  declarativas parecía necesitar un tratamiento aparte: primero averiguar a qué
  tabla apunta, y luego buscar allí. No hace falta ninguna de las dos cosas.
  `graph_node_of()` busca por `entity_id`, que es único en TODO el sistema
  —`idx_graph_nodes_entity` (0054:201) lo es sobre la tabla entera, no por
  tabla de origen, y todas las claves primarias del esquema son
  `gen_random_uuid()`—, así que resolver el nodo de un uuid **no requiere saber
  de qué tabla salió**. El `column_kind` `polymorphic` se conserva porque dice
  algo cierto y útil para quien lea el registro —esta columna no tiene
  integridad referencial—, pero el generador lo trata exactamente igual que un
  `scalar_fk`. Conviene tenerlo presente antes de añadir maquinaria: la
  unicidad global de los uuid es una propiedad del esquema de la que este
  módulo ya depende en varios sitios.

- **D-143 · Las funciones de arista generadas conservan los nombres feos de
  0054.** `graph_edges_key_result` está en singular y `graph_edges_assignee` no
  nombra su tabla; generándolas desde cero salían siete nombres coherentes.
  Renombrarlas habría obligado a `drop trigger` + `create trigger` sobre las
  siete tablas —`tasks` incluida—, y `create trigger` pide ACCESS EXCLUSIVE, que
  es exactamente la ventana de bloqueo que D-139 había evitado en 0057.
  `create or replace function` conserva el oid, y un trigger apunta a su función
  por oid: se sustituye el cuerpo entero sin que la tabla se entere. El nombre
  feo es gratis y el bloqueo no. Tiene además una consecuencia buena para la
  reversión: como los triggers no se movieron, revertir 0058 es volver a
  ejecutar los `create or replace function` originales de 0054 §10 y 0056 §2.

- **D-144 · Una migración que sustituye código generado tiene que EJECUTARLO
  antes de terminar.** `create or replace function` sobre plpgsql comprueba la
  sintaxis del cuerpo, no que las columnas que menciona existan: una función
  generada con un nombre de columna mal puesto se crea sin protestar y falla en
  el primer guardado de un usuario, en producción, con el generador ya
  desplegado. Por eso 0058 dispara cada trigger sustituido sobre UNA fila real
  —un `update` que pone la columna a su propio valor— y después vuelve a exigir
  que las reglas y las aristas vivas coincidan. Una fila por tabla y no la tabla
  entera: basta para recorrer todos los caminos del cuerpo generado y no cuesta
  una reescritura masiva. Se elige la fila **por `ctid` y no por `id`**, porque
  `task_assignees` es una tabla puente de clave primaria compuesta y no tiene
  columna `id`; el ctid lo tiene toda fila de toda tabla. `task_files` queda
  fuera y hay que saber por qué: su trigger de aristas nació en 0054 disparándose
  solo con INSERT, así que ningún UPDATE lo despierta — lo cubre la prueba
  pgTAP, que inserta un archivo, y `graph_backfill_edges()` lanza un error que
  lo explica en vez de devolver «0 filas» y parecer que funcionó.

- **D-145 · El predicado de permiso del grafo es `sql` e `immutable`, y NO
  `security definer`, porque tiene que poder EMBEBERSE.** Al unificar las siete
  copias de la condición que decide quién ve qué nodo, lo natural en este
  repositorio habría sido escribirla como las demás funciones de seguridad
  —`security definer` con `row_security = off`, como `is_workspace_member()`—.
  Habría sido un error silencioso y caro. Una función `sql` de una sola
  expresión la sustituye el planificador por su cuerpo, y solo si **no** es
  `security definer` ni `strict`; embebida, el `where` de `graph_all` sigue
  pudiendo usar `idx_graph_nodes_ws` e `idx_graph_nodes_user`. Sin embeber, el
  filtro se evalúa fila a fila y esos índices dejan de servir — sin que nada
  falle, solo más lento cada mes que pasa. Se comprobó con `explain` en los dos
  sentidos: tal como está, el `Filter` enseña la condición expandida; añadiéndole
  `security definer`, enseña la llamada opaca. No hace falta que sea `security
  definer` porque **no lee ninguna tabla**: recibe los cuatro campos del nodo y
  los dos conjuntos ya calculados. Y tampoco puede ser `strict`: casi todos los
  nodos tienen `project_id` nulo, y con `strict` la función devolvería null sin
  mirar nada, dejando sin evaluar la rama de los nodos privados.

- **D-146 · Un refactor de seguridad se demuestra comparando salidas, no
  leyendo el diff.** Las cuatro funciones que 0059 recrea caminan con la RLS
  apagada; que compilen y que las pruebas anteriores sigan en verde no basta,
  porque esas pruebas cubrían sobre todo `graph_impact` y la invitada. Antes de
  aplicar la migración se capturó la salida de las CUATRO para cuatro niveles de
  acceso —dueña, miembro, invitada y extraña— sobre cuatro raíces distintas, se
  aplicó el cambio en la misma transacción y se volvió a capturar: 44
  observaciones por fase, cero diferencias. Los cuerpos nuevos se generaron
  además **transformando** los viejos con una sustitución acotada al precómputo
  y al predicado, no reescribiéndolos a mano, que es lo que garantiza que no se
  colara un cambio de más en los topes, el `distinct on` o el orden de salida.
  La suite `0030` deja fija esa cobertura: la frontera de la invitada
  comprobada a través de las cuatro, incluidas `graph_subgraph`, `graph_all` y
  `graph_edges_of`, que apenas se probaban y son las que la pantalla usa por
  debajo. Y lleva una assertion de CONTROL —que la dueña SÍ alcanza la tarea del
  otro proyecto—, sin la cual las tres que comprueban que la invitada no la
  alcanza podrían estar pasando porque no hay camino. La primera versión de esa
  prueba recorría en el sentido equivocado y era exactamente eso: verde y vacía.

- **D-147 · La base es dueña de las palabras; TypeScript, de la geometría.** Al
  generar el vocabulario del grafo desde el catálogo había que decidir dónde
  cortar, y las dos respuestas fáciles eran malas. Bajarlo TODO a Postgres
  —radio del círculo, grosor del trazo, si la línea va discontinua— habría
  metido píxeles en la base: columnas que ninguna consulta, ningún informe y
  ninguna respuesta de la IA van a leer jamás, y que obligan a una migración
  para mover un nodo dos puntos. Dejarlo todo en TypeScript es lo que ya había
  y es de donde venimos: cuatro copias de los dieciocho tipos que coincidían por
  suerte. La línea queda en el significado: **a la base, el nombre, la etiqueta,
  el plural, el color, `is_projected`, `is_dependency`, `reversed`,
  `is_symmetric` y la ruta de la pantalla; a TypeScript, el radio, el grosor y
  el trazo discontinuo**. El color va a la base aunque suene a píxel porque no
  lo es: es un nombre de variable CSS —`var(--c-purple)`— y por tanto una
  decisión de SIGNIFICADO («ejecución es morado») que la leyenda, un informe o
  una exportación pueden querer. Lo que hace que la frontera se sostenga sin
  vigilancia es el tipo generado: los `Record` de geometría van indexados por la
  unión que sale del catálogo, así que **un INSERT en `graph_node_types` rompe
  la compilación** hasta que alguien decida de qué tamaño se dibuja. No es un
  estorbo, es la pregunta que hay que contestar antes de que el tipo llegue a
  una pantalla.

  El archivo generado **va commiteado**, y eso también es una decisión: el job
  `build` de CI no levanta base de datos —solo el job `db` lo hace—, así que un
  generador que hiciera falta para compilar dejaría el build dependiendo de
  Docker. Commitearlo tiene el modo de fallo conocido de todo archivo generado
  —quedarse atrás— y por eso el job `db` corre `gen-graph-catalog.mjs --check`,
  que regenera contra la base y falla si el archivo del repositorio no coincide.
  El generador habla con Postgres por `psql` si está en el PATH y por
  `docker exec` si no, que es lo que permite que funcione igual en la máquina
  del dueño (Docker, sin postgresql-client) y en un runner de GitHub (con él).
  Cero dependencias npm nuevas: D-008 intacto.

- **D-148 · No todo lo que tiene tabla merece ser nodo.** Con el registro puesto,
  proyectar una entidad nueva cuesta una fila, y esa es exactamente la razón por
  la que hay que decidir qué NO se proyecta: lo barato se hace sin pensar. La
  regla que queda escrita: **el grafo es para las cosas a las que la gente se
  refiere, no para los eventos que las mueven**. Un movimiento del diario, una
  comida apuntada, un turno de chat o una foto del patrimonio son hechos con
  fecha; proyectarlos haría crecer `graph_nodes` sin que el mapa contestara una
  pregunta más. Una cuenta, una deuda o una meta financiera sí: se les pone
  nombre y se habla de ellas. Con ese criterio 0061 deja fuera
  `journal_entries`, `food_entries`, `ai_chat_messages` y `net_worth_snapshots`.
  Tres exclusiones más no son por el criterio sino por razones propias, y
  conviene no confundirlas: **el tiempo** (`occupations`, `daily_plans`,
  `reminders`) se pospuso a conciencia el 2026-09-10 y no se reabre por cuenta
  propia; **`knowledge_items`** es privada y su `project_id` apunta a proyectos
  de espacios compartidos, así que su única arista está prohibida por la
  frontera y quedaría de isla, igual que la bitácora; y **`family_members`**
  puede guardar el nombre de un menor, que es una decisión legal abierta
  (OD-016) y no algo que se resuelva metiéndolo en una tabla nueva.

- **D-149 · Ampliar la cobertura es cómo se encuentran los agujeros de la
  maquinaria.** M5 no iba a tocar código: con el registro y el generador de
  aristas puestos, la promesa era «filas y ya». Y al escribir las filas
  aparecieron dos fallos que llevaban dentro desde 0058, los dos silenciosos y
  los dos imposibles de ver leyendo el código sin una regla que los provocara.

  El primero: `graph_edges_expected()` IGNORABA `direction` en las reglas de
  array. Sacaba siempre la arista de la fila hacia cada uuid, porque ninguna
  regla combinaba `uuid_array` con `in` todavía. `financial_goals.account_ids`
  es la primera —son las CUENTAS las que apoyan a la meta, no al revés— y sin
  el arreglo el conjunto derivado no habría cuadrado con el que produce la
  función generada, abortando la migración sin explicar el motivo. La función
  generadora sí lo hacía bien; era la de comprobación la que mentía, que es el
  sitio más incómodo donde tener un fallo.

  El segundo: **dos reglas que compartan tabla, relación y ancla se pisan.**
  `graph_system_edges` RECONCILIA el conjunto de (origen, relación) —borra lo
  que no esté en la lista—, así que dos reglas así se llamarían una detrás de
  otra y cada una borraría lo que acaba de poner la anterior; el resultado
  dependería del orden alfabético del nombre de la regla. Apareció de frente al
  intentar añadir `folders` («un proyecto pertenece a su carpeta» junto a
  «pertenece a su espacio»). Se cierra con un índice único sobre
  `(source_table, rel_type, coalesce(anchor_column, ''))`, que lo convierte en
  un error de migración en vez de en aristas que parpadean. `folders` se quedó
  fuera: agrupar en el tablero no es una relación del dominio y no valía la pena
  forzarle otra relación para esquivar el choque.

  Lo que esto deja como método: un milestone de cobertura no es solo cobertura.
  Es la primera vez que la maquinaria se usa con formas que no se escribieron
  pensando en ella, y hay que presupuestar que aparezca algo.

- **D-150 · El grafo es contexto y herramienta de la IA, no su única vía de
  recuperación.** Un plan externo proponía hacer de `graph_context()` la única
  puerta de la IA y proyectar todas las tablas. Se rechazó por dos razones
  escritas en el propio plan: dejaba los eventos fuera del grafo (D-148), que
  es justo de donde salen los hechos; y cambiaba la RLS de la herramienta
  `consultar` por un predicado a mano. Lo que se hizo (0062): las cadenas del
  grafo entran como HECHOS (`facts/chains.ts`) y como una HERRAMIENTA más
  (`explorar_grafo`), y `TABLAS_CONSULTABLES` sigue mandando. Una prueba
  unitaria obliga a que toda fuente del grafo tenga dominio en la lista blanca
  o un motivo escrito para no tenerlo.
- **D-151 · Una sola cola de propuestas, y crece `coach_proposals`.** Las
  sugerencias del grafo no estrenan tabla (0054 hablaba de `graph_suggestions`):
  entran en la cola que ya tenía botón, rail y dispatcher, con `origen`,
  `fingerprint` único en cualquier estado —descartar es «no me lo vuelvas a
  proponer»— y los estados `aplicando` y `fallida`. `aplicando` arregla una
  carrera real de `acceptProposal`: dos clics a la vez creaban la cosa dos veces.
- **D-152 · Las funciones `_de(p_uid)` que caminan el grafo solo las ejecuta
  `service_role`.** El coach corre sin sesión y necesita el grafo:
  `graph_cadenas_de` y `graph_detectar_de` quedan revocadas a `anon` y
  `authenticated`, y solo `service_role` las ejecuta. En vez de copiar el
  precómputo de permiso, se parametrizó (`graph_acceso_espacios_de`,
  `graph_acceso_proyectos_de`) y las versiones de siempre delegan en él: sigue
  habiendo una sola copia de la condición. Esos dos ayudantes se revocan de
  TODO rol, `service_role` incluido — solo se alcanzan desde dentro de una
  función `security definer`, nunca por RPC directa. Las suites 0033 y 0035 lo
  vigilan.
- **D-153 · `origin = 'ai'` entra por una sola puerta, y esa puerta no es un
  privilegio nuevo.** `graph_edges_insert` sigue admitiendo solo `user`: la
  única función que escribe `ai` es `graph_aceptar_arista`, y solo sobre una
  fila de `coach_proposals` PROPIA, de `tipo = 'arista'` y todavía `pending`.
  Nada obliga a que esa fila haya salido de `graph_detectar_de` — las
  políticas de 0053 dejan a cualquiera insertar o actualizar sus propias
  `coach_proposals` — así que alguien podría escribirse una a mano y llamar a
  la función igual. No es una escalada de privilegio: `graph_aceptar_arista`
  vuelve a comprobar `graph_nodo_visible` y `graph_misma_audiencia` (BR-012)
  en la misma transacción, así que solo puede enlazar nodos que quien llama YA
  VE y que ya podría unir él mismo con `origin = 'user'`. Lo único que cambia
  es la procedencia que queda escrita: `origin = 'ai'` significa «propuesta
  aceptada», no «el modelo decidió esto sin que nadie mirara». Devuelve
  `frontera`/`no_visible` en vez de lanzar para poder dejar la propuesta
  `fallida` sin deshacer también el cambio de estado. El modelo, aparte, nunca
  ve un uuid: elige índices de listas que salieron de `graph_detectar_de`.

- **D-154 · La barra de formato sube y se pega arriba; D-113 queda
  sustituida.** *(Sustituida por D-155.)* Anclarla sobre el teclado con `visualViewport` falló tres
  veces seguidas (`0ae38b4`, `31c8c5d`, `3195da8`), y las tres por lo mismo:
  en Safari de iOS las medidas del viewport cambian con la barra de
  direcciones y llegan tarde con el teclado, así que cada evento recolocaba la
  barra y seguía flotando. Un cuarto ajuste a la fórmula habría fallado igual.
  Ahora es `position: sticky` bajo la barra superior, en el flujo de la
  página, con el patrón de `.ex-toolbar`: no mide nada, así que no puede
  derivar. Se pierde tenerla junto al pulgar y se gana que esté siempre en el
  mismo sitio, que es lo que el usuario pidió («que no sea flotante, que quede
  fijo»). Arriba ya cumple D-040 sin excepción. Se borraron
  `anclaje-teclado.ts`, su prueba y `--z-formatbar`: la barra usa
  `--z-toolbar` y ya no compite con `.ai-fab`.

- **D-155 · La barra de formato va debajo de la línea donde se escribe; D-154
  queda sustituida.** *(Sustituida por D-156.)* Pegada arriba desaparecía en cuanto se abría el teclado
  del iPhone: Safari desplaza el viewport visual por dentro del de layout, y lo
  que va fijo o pegado a un borde se queda fuera de la vista. Con D-113 (abajo)
  y D-154 (arriba) ya son cuatro intentos medidos contra la pantalla, así que se
  deja de medirla. La barra va en el flujo del documento, en un hueco que la
  línea enfocada reserva debajo (`.nb-line.con-barra`, 60px), y su `top` es la
  resta de dos cajas que se mueven juntas (`posicionBarra`). Lo único que iOS
  garantiza visible con el teclado abierto es la línea del cursor, y la barra
  va pegada a ella. Se eligió **debajo** entre tres opciones que se le
  plantearon al usuario: encima tapaba la línea anterior y chocaba con el menú
  nativo de iOS sobre la selección; sin barra con el teclado obligaba a bajarlo
  cada vez. Costes aceptados: al tocar una línea más abajo el texto sube 60px,
  y escribiendo pegado al teclado la barra queda debajo de él hasta subir la
  nota. «Aa» cambia la fila por los estilos en vez de abrir un desplegable, que
  también habría quedado bajo el teclado.

- **D-156 · El editor de notas no tiene barra de formato; D-155 queda
  sustituida.** Cinco diseños fallaron en el iPhone: tres sobre el teclado
  (D-113), uno pegado arriba (D-154) y uno debajo de la línea (D-155), que el
  usuario probó y descartó («no es funcional debajo del texto»). Con el teclado
  de iOS abierto no hay un sitio para una barra web que esté siempre a la vista,
  no tape texto y no salte. El formato queda en dos vías que ya existían:
  los atajos al empezar una línea (`# `, `## `, `- `, `[ ] `, `1. `, `> `) y el
  menú nativo de la selección (Formato → B/I/U en iOS, ⌘B/⌘I en escritorio),
  cuyo `<b>`, `<i>` y `<u>` ya entiende `leerDom`. Se pierden los botones de
  tachado, monoespaciado y deshacer. El tachado y el monoespaciado se siguen
  leyendo si ya están en la nota, y ⌘Z sigue funcionando. Se borraron
  `FormatBar.tsx`, `barra-formato.ts` y su prueba.

- **D-157 · La selección llega por `selectionchange`, y Enter/Backspace no
  mueven el foco.** `onSelect` de React se dispara también en el `keydown` si la
  selección cambió desde su último aviso, en el mismo lote que Enter y con el
  cursor de antes, y pisaba el que Enter acababa de poner: la línea nueva
  aparecía y el foco se quedaba arriba. `EditableLine` escucha ahora el
  `selectionchange` nativo, que llega con Enter ya aplicado, y `alPulsar` lee el
  offset del DOM. Como defensa añadida, los bloques y los ítems de lista tienen
  **claves estables** (`src/lib/domain/notes/claves.ts`): la línea donde queda el
  cursor conserva la clave de la línea donde se pulsó, así que React conserva el
  nodo enfocado y el cursor se recoloca dentro de él, sin pasar el foco a otro
  contenteditable. Donde cambia la etiqueta (un encabezado que abre un párrafo,
  salir de una lista) React crea otro nodo igualmente, y ahí el foco se sigue
  moviendo.

- **D-159 · Un registro de hábito dice qué pasó, y la racha se cuenta por
  ranura.** Hasta 0063 una fila de `habit_logs` solo significaba «hecho» y no
  hacerlo no dejaba rastro. Ahora hay tres estados: `completed` (con
  `completion_pct` de 1 a 100, porque un parcial sigue siendo un voto),
  `skipped` (cuenta en contra y corta la racha) y `postponed` («sin
  oportunidad»: ni cuenta ni corta, la idea que el plan del scorecard del
  2026-08-24 llamó así y nunca llegó a construirse). Un check ata estado y
  porcentaje para que nadie tenga que decidir qué significa un «omitido al
  50 %». Las rachas y porcentajes se leen de **ranuras**
  (`src/lib/domain/development/habit-analytics.ts`): un día en las rutinas
  diarias, entre semana y de fin de semana; una semana ISO en las semanales,
  porque «una vez por semana» se cumple el miércoles igual que el lunes. Con
  eso se corrigen dos fallos visibles de `habitStreak`: hoy sin marcar ya no
  pone la racha a cero (la ranura de hoy queda `pending`) y un hábito semanal
  ya no se queda en 1. Tocar la casilla de un omitido o pospuesto lo convierte
  en hecho; desmarcar un completado sigue borrando, porque es corregir un
  toque. Quien lea «¿se hizo?» filtra `status = 'completed'`: el cierre de
  rutina, el avance de resultados clave, los hechos de la IA y los paneles ya
  lo hacen. `habitStreak` queda solo para `habitsFacts`, que se rehace en la
  fase de insights nocturnos. Costes aceptados: la frecuencia es la actual de
  la rutina, así que cambiarla reescribe la historia; y los registros con
  detalle solo llegan hasta siete días atrás.

- **D-162 · La analítica de hábitos se calcula, no se guarda.** No hay tablas
  `habit_statistics` ni `streaks`. Son datos derivados del registro, y
  guardarlos obligaría a un proceso que los mantenga al día y abriría la puerta
  a que un número de la pantalla contradiga al registro que tiene al lado —el
  mismo problema que D-094 cerró entre `routine_runs` y `habit_logs`—. El
  histórico se lee con `habit_log_series`, que devuelve **una fila por hábito
  con arreglos**: `max_rows = 1000` corta en silencio una consulta normal, y un
  año de diez hábitos son 3.650 filas. Toda la aritmética vive en
  `habit-analytics.ts`, probada con `node --test`. La RPC tiene su `_de` para
  el reloj sin sesión, revocada a `authenticated` (D-152). Si algún día el
  cálculo pesa demasiado, lo que se añade es una caché con fecha de validez, no
  una segunda verdad.

- **D-158 · Recharts para la Analítica de Rutinas: se rompe D-008 a
  propósito.** El usuario la pidió por nombre al encargar el rediseño de
  Rutinas, y se le planteó la alternativa de SVG propio (coherente con D-008 y
  con el lienzo de D-117). Eligió Recharts. Lo que se acota para que el coste
  sea pequeño y visible:
  - **Versiones exactas** (`recharts` 3.10.1, `react-is` 19.1.2, que Recharts
    pide como par). Recharts 3 declara compatibilidad con React 19, y el
    `ERESOLVE` que frenó otras librerías en D-114 no aparece.
  - **Solo en una ruta.** Hoy y Analítica son rutas distintas
    (`/development/routines` y `/development/routines/analytics`), así que los
    ~128 kB de Recharts se descargan únicamente al abrir Analítica. Hoy, la
    pantalla de cada mañana, pesa lo mismo que antes.
  - **Solo donde aporta.** Curva, tendencia semanal y radar van con Recharts.
    El heatmap mensual y la línea de rachas son rejillas CSS pintadas en el
    servidor: Recharts no tiene calendario ni barras de rango con varios tramos
    por fila, y forzarlo habría costado más código que hacerlo a mano.
  - **Color del tema.** Las marcas leen `--chart-1` y la rejilla
    `--chart-grid`. En claro `--chart-1` es el acento; en oscuro es #7f7ff7,
    porque el acento oscuro (#8b8bff) quedaba fuera de la banda de
    luminosidad para marcas en el verificador de paleta. Cada gráfica tiene
    su tabla de datos plegada: el tooltip no es la única vía a un valor.
  - **CSP con nonce:** verificado con `pnpm build && pnpm start`. Recharts no
    usa `eval` ni estilos que la política bloquee.

- **D-160 · Identity Score v1: se mide la alineación con la identidad, no las
  casillas.** Contesta «¿qué tan alineadas están tus acciones diarias con la
  persona que quieres ser?» con seis componentes de 0 a 100
  (`src/lib/domain/identity/score.ts`): **votos por tu identidad** (25,
  cumplimiento de 30 días de los hábitos vinculados a cada rasgo activo, un voto
  por rasgo para que el rasgo con más hábitos no domine), **constancia** (25,
  cumplimiento de 30 días con la última semana al doble), **equilibrio de
  áreas** (15, media por área: un área fuerte no tapa una descuidada), **ritmo
  de metas** (15, 100 menos lo que cada meta activa con horizonte va por detrás
  de `goalExpectedPct`), **adherencia a rutinas** (10) y **reflexión** (10, días
  con check-in, reflexión o aprendizaje en la bitácora, en una ventana que no
  empieza antes del primer hábito). Un componente sin datos **no vale 0**: no
  existe y los pesos se renormalizan, así que no definir aún rasgos o metas no
  castiga. Sin constancia (sin hábitos juzgables) no hay puntuación: un número
  hecho solo de metas y reflexión no contesta la pregunta. El área de un hábito
  es la de su rasgo (el primero activo por posición) o, si no vota, la de su
  categoría. **Foto nocturna:** `identity_scores` guarda una fila por día a las
  23 h locales, escrita solo por el reloj (`authenticated` no tiene INSERT: una
  curva de evolución editable no mediría nada), con `components` y
  `formula_version` para explicar un día pasado con sus propias cifras y no
  comparar fórmulas distintas. La pantalla y el reloj usan la misma carga,
  `loadScoreContext`, con filtros explícitos por usuario. Costes aceptados: los
  pesos son un juicio, no un modelo estadístico, y cambiarlos exige subir
  `FORMULA_VERSION`; y una noche en que el reloj no pase deja un hueco en la
  curva en vez de una foto reconstruida al día siguiente.

- **D-161 · El brief de identidad es contenido, no una acción; sus citas nunca
  se atribuyen.** Cada día la IA escribe un brief (`identity_briefs`, 0065):
  cinco afirmaciones, una visualización de 2 a 4 minutos, un recordatorio de
  identidad, una pregunta para el check-in y una cita. No escribe nada en el
  resto del sistema, así que no pasa por la aprobación de D-089. Lo que sí se
  exige, y se comprueba en código puro (`src/lib/domain/identity/brief.ts`) y
  no solo en el prompt:
  - **Originalidad de las citas.** Se inspiran en principios de Hill, Goddard,
    Clear y Sharma elegidos por la persona, pero una cita que nombra a un autor
    o termina con una raya y un nombre se descarta (queda `quote = null`) y la
    pantalla la marca como «frase original inspirada en…». Reproducir frases
    reales, además de riesgo de derechos, sería el texto genérico que el
    producto promete no dar.
  - **Sin repetición y sin embeddings.** Las afirmaciones se comparan con las
    de los últimos 30 días por Jaccard de palabras significativas (umbral 0,6).
    Un reintento como mucho, con los problemas escritos en el prompt; si el
    segundo intento se sostiene con defectos menores se acepta.
  - **Memoria sin escribir memoria.** El brief de mañana lee los de los últimos
    días y sus reacciones («me resuena / no»), la última revisión de identidad
    y las reflexiones; no crea `memory_items` (D-096).
  - **Texto de la persona como no confiable.** Identidad, visión, rasgos,
    reflexiones y aprendizajes viajan entre `<<<` y `>>>`, y el sistema ordena
    no seguir instrucciones que aparezcan dentro.
  - **Privacidad y coste.** Exige `habits` y `growth` encendidos en
    `ai_domains`; va por `buildContext`. Se genera bajo demanda al abrir Hoy
    (no en el reloj), con un tope de tres intentos al día contado en
    `audit_log` —que la persona no puede borrar—, incluidos los fallidos. La
    persona solo puede actualizar `reactions` (GRANT por columna, con el REVOKE
    previo que exigen los privilegios por defecto). «Borrar historial de IA»
    borra los briefs. Las acciones devuelven el brief para pintarlo sin
    depender de la revalidación de la página.

- **D-163 · Insights nocturnos de hábitos: una llamada por noche, y solo si hay
  algo nuevo.** Cada noche, en la ventana del coach (`coach_enabled`,
  `coach_night_hour`), el reloj analiza el historial de hábitos con el MISMO
  núcleo que el botón «Analizar»: `analyze()` se partió en
  `prepararAnalisis` y `recomendarYGuardar`
  (`src/lib/insights/generar-recomendaciones.ts`), parametrizados por usuario
  y modo, con filtros explícitos por `user_id` para el cliente de servicio.
  Las recomendaciones van a `recommendations` (dominio `habits`) y se leen en
  Hoy de Rutinas y en el panel de Desarrollo: no hay tabla `ai_insights`.
  Los hechos nuevos salen de `facts/habit-patterns.ts`, el tramo de hábitos de
  la fase A3 del sistema cognitivo, que estrena `Fact.kind` (A1): estado por
  rutina a 90 días, el hábito más omitido, el día de la semana flojo, el hábito
  que acompaña al resto, y el cumplimiento con poco sueño o poca energía (del
  check-in de F1), más la caída de la última semana. Umbrales altos a
  propósito: 6 semanas de datos, 8 días a cada lado y 15 puntos de brecha; las
  etiquetas hablan de asociación, nunca de causa. **Coste:** la tabla
  `ai_job_runs` (0066, solo servidor) guarda una fila por trabajo, persona y
  día, escrita ANTES de llamar al modelo —la clave primaria impide dos
  intentos simultáneos en las doce pasadas por hora— con la huella de los
  hechos; si la huella es la de la última ejecución, no se llama. Lote de 3 por
  pasada y un presupuesto de 30 s, detrás del coach. Costes aceptados: si el
  análisis falla, esa noche no se reintenta; y quien apaga el coach apaga
  también estos insights, porque comparten preferencia.

- **D-164 · El Arquitecto de Manifestación: un agente en Python, pero la
  autoridad se queda en casa.** El brief de identidad (D-161) crece a 10-20
  afirmaciones con categoría, una visualización de ~5 minutos con arco de nueve
  tiempos, un mantra de una frase, una acción concreta del día y un área de
  foco. Lo escribe un servicio Python aparte (`agents/`, FastAPI + Pydantic),
  desplegado fuera de Vercel. **Python no toca Supabase**: pide el contexto a
  `/api/agents/manifestation/context` —que reusa `loadScoreContext`,
  `loadFacts` y `buildContext`, así que ve exactamente lo mismo que el
  respaldo— llama al modelo, y devuelve el brief en su respuesta; quien escribe
  es la Server Action, con la sesión de la persona y la RLS de siempre.
  `src/lib/identity/generar.ts` **queda como respaldo**: sin URL configurada,
  con timeout, error de red, 5xx o payload inválido se genera en TypeScript y
  la fila lo dice en `identity_briefs.generator`. No cae con 409 («aún no has
  dicho en quién te estás convirtiendo»): eso es del usuario, y el respaldo
  fallaría igual. Todo lo nuevo es NULLABLE para que una fila del respaldo
  —cinco afirmaciones, sin mantra— siga siendo válida y la pantalla omita lo
  que falta sin ramas especiales.
  - **La autoridad es `sanearBrief`.** Lo que devuelve Python pasa por el mismo
    saneado que lo que devuelve el respaldo, con `LIMITES_AGENTE` en vez de
    `LIMITES_RESPALDO`. Los ids de rasgo y de hecho no se creen: se comprueban
    contra el contexto recargado. Las copias de Jaccard y de la detección de
    atribución que viven en Python ahorran un reintento; no protegen nada.
  - **Las 11 categorías no sustituyen a las 7 áreas.** La categoría vive dentro
    del jsonb `affirmations` y una función pura la proyecta a un área. El radar
    y el componente «equilibrio» del Identity Score siguen midiendo contra las
    mismas siete de 0064. `focus_area` es un área, no una categoría, para poder
    cruzarse con el score.
  - **Aprendizaje: TypeScript mide y calcula, Python redacta.**
    `src/lib/domain/identity/estilo.ts` etiqueta cada brief (tono, longitud,
    tipo de escena, si usa cifras, mezcla de categorías), mide el día siguiente
    (cumplimiento, ánimo, energía, reacciones, acción hecha) y correlaciona.
    Una etiqueta se conserva solo con `n ≥ 7`, `nSin ≥ 4` y `|lift| ≥ 6`, y se
    recalcula quitando el mejor día del grupo: si el signo se invierte, se
    descarta. Con menos de 14 días medidos no se afirma NADA. Vive en TS y no
    en Python por tres razones: lee datos que solo LifeOS tiene, tiene que
    sobrevivir a Python caído —si no, el respaldo se degrada justo el día que
    más se nota—, y es la pieza con más probabilidad de inventar un patrón, que
    es la que más conviene tener bajo `pnpm verify`. Efecto deseado que nadie
    debe «arreglar»: si una preferencia se refuerza tanto que deja de haber
    días sin ella, `nSin` cae bajo 4, la preferencia se cae sola y el sistema
    vuelve a explorar.
  - **Privacidad y coste.** Secreto propio (`MANIFESTATION_AGENT_SECRET`),
    DISTINTO de `PUSH_DISPATCH_SECRET` y de otra categoría: aquél dispara
    trabajo, éste devuelve el contenido íntimo de cualquier `user_id`. Por eso
    el contexto exige además un token HMAC de diez minutos que ata la lectura
    al guardado, respeta `ai_domains` con el mismo 409 que la acción, se audita
    en `audit_log` (`ai.agent_context`) y lleva tope diario en `ai_job_runs`.
    El tope de tres generaciones al día no cambia y sigue contándose en
    `audit_log` bajo `ai.identity_brief`: por eso `guardarBrief()` es el ÚNICO
    escritor de `identity_briefs`, o el tope se fugaría por el camino que no lo
    cuenta. `identity_brief_style` cuelga del brief con `on delete cascade`,
    así que «borrar historial de IA» borra también lo aprendido de él, y nadie
    puede hacer UPDATE sobre su propio resultado medido: es un hecho del día,
    no una opinión.
  - **Costes aceptados.** El p95 del botón empeora (dos saltos de red más).
    `pnpm verify` no cubre Python —cubre entero el camino del respaldo, que es
    lo único que garantiza que la persona recibe un brief—. Y hay un segundo
    despliegue y un segundo CI que mantener.

- **D-165 · El arranque guiado es una proyección, no contenido guardado.** La
  capa premium que conduce la mañana —saludo, identidad, el siguiente hábito
  pendiente, el contexto del día, el paso a ejecución— se calcula en cada
  apertura a partir de rutinas, `habit_logs` de hoy, `identity_briefs`,
  `daily_plans` y las cifras que ya arma `getHomeData`. Se descartó una tabla
  `ritual_steps` donde el administrador compusiera la secuencia, y el motivo
  ordena todo lo demás: **una secuencia guardada miente en cuanto los datos
  cambian**. El paso «toma agua» seguiría ahí el día que se borra ese hábito, y
  seguiría ahí a las once de la mañana cuando ya se lo tomó. Lo que el
  administrador configura no es el contenido sino **qué tipos de paso están
  permitidos**, en qué ventana horaria y con qué frecuencia; el orden es
  narrativo y lo fija el dominio. Consecuencia que nadie debe «arreglar»: un día
  sin hábitos pendientes, sin brief y sin tareas no produce ritual —
  `hayContenido()` devuelve `false` y el overlay no se monta. Un saludo solo no
  es un ritual.
  - **La regla dura, y por qué es una conjunción.** El usuario puede apagar lo
    que el administrador encendió, NUNCA al revés. `resolverAjustes()` es una
    conjunción monótona (`enabled = p ∧ f`, `steps = p.steps \ f.stepsOff`), y
    serlo es lo que la hace demostrable con una prueba de propiedad sobre una
    matriz de combinaciones en vez de con una lista de casos que siempre deja
    uno fuera. La forma de la tabla ya impide la mitad prohibida: `ritual_prefs`
    tiene `steps_off`, no `steps_on`. Y `/settings` no pinta los interruptores de
    los pasos que la política no ofrece — un interruptor que no puede encender
    nada es una promesa rota en pantalla. Sin segmentación por rol ni por
    segmento: una fila global y una preferencia por persona.
  - **Nace apagada.** `ritual_policy.enabled` se siembra en `false`: desplegar la
    migración 0068 no le cambia la mañana a nadie, y hasta que un administrador
    la encienda la puerta del layout cuesta una lectura de una tabla de una fila.
  - **«Ya visto hoy» va en tabla, no en cookie ni en `profiles`.** La cookie no
    sobrevive a otro navegador —el ritual reaparecería a las 23:00 en el teléfono
    tras haberlo hecho a las 6:00 en el portátil— y no deja al servidor responder
    «¿se terminó?». Una columna en `profiles` pierde la distinción entre terminar
    y omitir y abre la puerta a que cada feature futura cuelgue ahí su marca
    diaria. `ritual_runs` es la forma que el repo ya conoce (`routine_runs`), cae
    con `on delete cascade` y da adherencia gratis. Se escribe al MONTAR, no al
    cerrar: «primera sesión del día» es literalmente lo pedido, y el coste —abrir
    y cerrar la pestaña consume el arranque— se mitiga con un botón de repetir.
  - **El brief que falta usa el respaldo que ya existe, y no bloquea.** Si no hay
    fila de hoy en `identity_briefs`, el ritual dispara el camino de siempre
    (`generarManifestacion()` → agente Python → respaldo `generar.ts` →
    `guardarBrief()`, que sigue siendo el único escritor y el único que cuenta el
    tope de tres al día). No se espera a que resuelva: el overlay monta con
    saludo, rutina, contexto y plan, y cuando el brief llega el cliente vuelve a
    llamar a `construirSecuencia()` —que es pura y corre igual en el navegador—
    para insertar los pasos de identidad en su sitio. El saludo a pantalla
    completa ES el presupuesto de latencia, y es gratis. Guarda propia en
    `ritual_runs.brief_attempted`, distinta de la del reloj de las 04:00: un
    intento por persona y día, pase lo que pase.
  - **El tema se decide por la hora local del perfil.** Blanco con texto negro de
    día, invertido en `[19, 7)`, con el mismo reloj que `todayForUser()`. No
    `prefers-color-scheme`, que daría un ritual oscuro a mediodía en un portátil
    con el sistema en oscuro — lo contrario de lo pedido. No `data-theme` del
    `<html>`: se redefinen tokens con ámbito en `.rit-shell`, el precedente
    exacto de `.gr-shell` del Execution Graph, y la app de debajo conserva su
    tema sin parpadear al cerrar.
  - **Se monta en el layout de `(app)`, no en cada pantalla ni como ruta.** El
    ritual dispara en la primera sesión del día sea cual sea la pantalla que se
    abrió, y ese layout es el único ancestro que las envuelve a todas — el mismo
    argumento que ya lleva escrito para `CommandPalette`. Un redirect a `/ritual`
    rompería los enlaces profundos y ensuciaría el historial. Cuesta una consulta
    más por carga, servida por la RPC `ritual_gate()` en un solo viaje.
  - **Correcciones que encontró la prueba de navegador, y que nadie debe
    «simplificar» de vuelta.** (1) El respaldo del brief va por
    `POST /api/ritual/brief` y NO como Server Action: Next ejecuta en fila las
    Server Actions de un cliente, y con el agente sin contestar, marcar el hábito
    esperaba detrás del modelo; por `fetch` responde en menos de un segundo.
    (2) La guarda del respaldo es `ritual_runs.brief_attempted` y no
    `ai_job_runs`, que está cerrada a `authenticated` y habría exigido
    `service_role` en un camino de usuario. (3) El overlay vive en `RitualHost`,
    que engancha el primer contenido: la revalidación que provoca marcar un
    hábito repintaba el layout, la puerta veía «ya visto» y desmontaba el ritual a
    mitad. «Ya visto» decide MONTAR, no desmontar. (4) La hora decide la rutina:
    no se propone una cuyo bloque ya terminó ni una que empieza a más de tres
    horas (`HORIZONTE_RUTINA_MIN`).
  - **Sin estadísticas de uso en el panel de administración.** `ritual_runs` es
    privada por persona y `is_admin` es un privilegio de contenido, no de datos
    (hay una prueba pgTAP que lo fija). Un panel que contara quién omite el
    ritual abriría justo esa puerta.
  - **Lo que no se crea.** Ningún `<Dialog>` genérico: `MenuSurface` resuelve otra
    cosa y generalizar con un solo consumidor produce una abstracción que el
    segundo tendrá que romper. Ningún segundo calendario de días hábiles:
    `frequency` reutiliza los cuatro valores de `routines.frequency` y
    `routineDueToday()`. Ninguna notificación push propia: 0049 ya es dueño de
    los avisos y el coach ya tiene su hora matutina.

- **D-166 · La capa premium deja de ser un momento y pasa a ser la puerta.** El
  arranque guiado (D-165) se convierte en el **centro** de la aplicación: una
  pantalla editorial con el saludo, lo que toca ahora, las cifras del día y
  todos los módulos, desde la que se abren **las pantallas de siempre**. No se
  rediseña ningún módulo ni cambia ninguna ruta: el centro es una capa encima,
  igual que el ritual. La secuencia de la mañana sigue existiendo y, cuando
  toca, es lo primero de la visita; al terminarla u omitirla se cae en el
  centro, así que el «¿Qué quieres hacer hoy?» dejó de ser una lista de enlaces
  y pasó a ser una puerta de verdad.
  - **El modo lo decide solo la persona, y sin fila es `premium`.** Decisión
    del usuario: la política de D-165 sigue gobernando la secuencia de la
    mañana, pero el modo de navegación no tiene ajuste de administración. Vive
    en `ritual_prefs.nav_mode` (0069) y no en una cookie porque es una decisión
    sobre cómo se usa el producto, y tiene que seguir a la persona del portátil
    al teléfono. Salir cuesta un clic —«Navegación habitual»— y se recuerda;
    volver, otro, desde la tarjeta de Home.
  - **Tres condiciones para abrirse solo, y las tres importan:** modo premium,
    principio de una visita (`sessionStorage`, no cada navegación) y haber
    entrado por `/home` o por la raíz. La tercera es la que impide que una
    notificación que abre una tarea acabe tapada por el centro. En todo lo
    demás, el centro está a un clic en su botón.
  - **La puerta gana una columna; no una consulta.** Con premium por defecto,
    cada carga de página de cada persona pasa por el layout. `nav_mode` viaja
    en la RPC `ritual_gate` que ya se pagaba; el CONTENIDO del centro —rutinas,
    dinero, tareas, brief— se pide solo al abrirlo, por `GET /api/centro`. Si se
    leyera en el layout, toda la aplicación pagaría media aplicación en cada
    clic. Y por ruta y no por Server Action, por lo mismo que el respaldo del
    brief: Next las ejecuta en fila.
  - **El centro se compone llamando a `construirSecuencia`.** No es un atajo: es
    lo que le hace heredar ya probadas la regla de la hora (una rutina de la
    noche no se propone por la mañana), la del hábito ya registrado y la de
    «ningún bloque sin su dato». Con `maxRoutineSteps: 1`, porque el centro
    enseña lo SIGUIENTE, no la lista — que está a un clic. La política de pasos
    del administrador **no** recorta el centro: apagar el paso de contexto en la
    secuencia no puede dejar sin cifras la pantalla con la que se navega.
  - **Una sola lista de destinos.** El centro lee `NAV_ITEMS`, la del menú
    lateral, y hay una prueba que compara las dos: una pantalla nueva aparece
    sola. Una copia se habría quedado atrás a la primera, y el fallo —un módulo
    inalcanzable desde el centro— no lo nota nadie hasta que lo busca.
  - **El botón «Centro» va abajo y centrado**, no en una esquina: a la derecha
    choca con el botón de enviar del rail del chat y a la izquierda con el menú
    lateral. Su capa es `--z-centro: 65`, por debajo del menú móvil a propósito.
  - **Lo que no se hizo.** Vestir de premium cada módulo (era el deseo original
    y se descartó por tamaño: el centro abre las pantallas de siempre);
    `/centro` como ruta (tocaría el middleware y «atrás» devolvería al centro);
    mostrarlo en cada navegación (interrumpe); ocultar la barra lateral (quien
    está dentro de un módulo sigue moviéndose entre pantallas vecinas).

- **D-167 · El centro propone; la persona acepta de un toque.** El centro
  (D-166) deja de ser una pantalla de datos y empieza a decir qué sigue:
  «llevas tres días en Rediseño», «abre Dinero», «pon esto en tu día». Lo hace
  con la maquinaria que ya existía —`coach_proposals`, `sanearPropuesta`,
  `acceptProposal`, `activityFacts` con `busyProjectFacts` dentro— y no con una
  segunda: **D-151 sigue en pie, una sola cola**, y **D-153 también**, porque
  aceptar una propuesta que crea algo pasa por la Server Action real. La IA no
  escribe en las tablas de nadie por su cuenta, y eso es lo que permite dejarla
  proponer sin pedir permiso antes.
  - **Un tipo nuevo que no escribe nada: `foco`.** «Sigue con lo que estabas
    haciendo» no es algo que crear, es un sitio al que volver. Aceptarlo navega
    y marca la propuesta, nada más — la misma forma que ya tenía `estructura`,
    que tampoco crea. Sin este tipo, el centro habría tenido que inventar una
    tarea para poder decir «sigue con esto».
  - **El destino se valida en el servidor, no en el prompt.** `destinoValido`
    cierra tres agujeros: direcciones externas (una IA que escribe un `http://`
    en un botón de tu app puede sacarte de ella), rutas que no están en el menú
    o están ocultas, y proyectos que no son tuyos. Pedirlo en el prompt habría
    sido pedirle al modelo que se autocontrole.
  - **Piensa una vez por franja, y solo si algo cambió.** Mañana, tarde y noche
    (`h < 12`, `12 ≤ h < 19`, `h ≥ 19`, el mismo corte que el tema nocturno).
    Tope de tres llamadas al día, y cero si la huella de hechos coincide con la
    de la franja anterior — `debeAnalizar`, que ya existía para el análisis
    nocturno. `CENTRO_BUDGET` es el presupuesto más pequeño del repo: son tres
    frases; si alguna vez hace falta más, la pregunta no es subir el tope sino
    por qué el centro escribe párrafos.
  - **La guarda es la clave primaria de `centro_runs`,** y se reserva la franja
    ANTES de llamar al modelo: dos pestañas abiertas a la vez no pagan dos
    veces. No va en `ai_job_runs` por lo mismo que el respaldo del brief: esa
    tabla está cerrada a `authenticated` y esto se dispara desde el navegador.
  - **Las sugerencias no mandan.** Viajan en la misma respuesta que el contenido
    del centro, pero si el modelo no contesta —o no hay llave— se devuelve una
    lista vacía y el centro se pinta igual. Es un extra, no el contenido.
  - **Origen `centro`, sin turno de chat.** La regla de 0062 no era «toda
    propuesta necesita un turno» sino «el coach lo necesita»
    (`origen <> 'coach' or message_id is not null`), así que el centro entra sin
    él, como ya hacían `analisis` y `grafo`. Su contexto es el `motivo`.
    Consecuencia aceptada: borrar el historial de chat no se lleva por delante
    las sugerencias del centro, porque no salieron de él.
  - **Lo que NO se hizo.** Que la IA escriba sola (lo pidió el usuario como
    «que actúe», y se acordó que actuar es proponer sin que se lo pidan, no
    escribir sin permiso); una segunda cola; notificaciones push del centro;
    aprender qué sugerencias funcionan (hace falta historial antes de medir
    nada, y hoy sería inventar una correlación sobre cuatro datos). **La barra
    de captura** —escribir una idea y que la IA la coloque en un notebook o en
    un proyecto— es el subsistema B y va aparte.

- **D-168 · El centro deja de parpadear, habla, y se le puede escribir.** Cuatro
  cosas que salieron de usar el centro agéntico en producción, y de la lectura
  literal del usuario: «tiene delay para aparecer», «no logro identificar la
  barra de conversación», «no hay texto que me diga cómo voy», «sigo sin sentir
  el menú dinámico». La primera era un fallo; la segunda, una pieza que nunca se
  construyó; las otras dos, huecos de diseño.
  - **El parpadeo era arquitectónico, no de CSS.** La decisión de abrir el
    centro vivía en un `useEffect` porque «¿es el principio de una visita?» se
    resolvía con `sessionStorage`, que solo existe en el navegador: el servidor
    mandaba la pantalla normal, React hidrataba, y el centro aparecía encima. Se
    veían los dos estados, en ese orden. Ahora la marca es una **cookie de
    sesión** puesta por el middleware —sin `Max-Age`, muere con el navegador,
    que es exactamente lo que significa «visita»— y la ruta viaja en una
    cabecera propia, `x-ruta`, porque las internas de Next no están garantizadas
    en la primera petición del documento. El Server Component decide antes de
    pintar: el centro viaja en el primer HTML o no viaja. De regalo, deja de
    depender de `sessionStorage`, que en una ventana privada estricta lanza.
  - **La narrativa va en la llamada que ya existía.** Un campo `resumen` más en
    la respuesta por franja, guardado en `centro_runs.resumen`. **Ni una
    petición extra**, y el resto de aperturas de la franja lo leen de la base.
    Si no hay nada que contar, viene vacío y no se pinta: un hueco bajo el
    titular se lee como un error de carga.
  - **«Sigue por aquí» se deduce, no se le pregunta al modelo.** De tres a cinco
    destinos con su motivo, calculados por reglas puras sobre datos que el
    centro ya tiene. Tres razones, en orden: llega con el primer HTML en vez de
    con la respuesta del modelo; «12 movimientos en Rediseño» es un hecho y no
    una opinión; y funciona sin llave de IA y sin hechos suficientes, que es
    justo cuando el centro más se nota vacío. La IA sigue mandando en «Lo
    siguiente», donde aporta: decidir QUÉ hacer. Aquí solo se decide a dónde ir.
  - **El menú completo NO se reordena ni se recorta.** Fue una decisión del
    usuario entre tres opciones: una fila de atajos arriba conserva la memoria
    muscular de dónde está cada cosa, mientras que reordenar la lista entera
    obliga a leerla completa en cada visita.
  - **La barra propone; no escribe.** Escribes una idea, un `generateJson`
    decide entre `nota`, `tarea` o `pregunta`, y **ante cualquier duda
    pregunta**: preguntar cuesta un toque, y guardar algo en el cuaderno
    equivocado es un desorden que la persona descubre semanas después. El
    destino tiene que existir y ser suyo; si no, `sanearCaptura` degrada a
    `pregunta`. Lo que sale es una propuesta en la cola de siempre (D-151), y
    aceptarla llama a `createNote` + `saveNote`, las acciones reales (D-153). No
    es un chat: es una captura, y el chat transversal sigue donde estaba.
  - **Tipo `nota`** en `coach_proposals`, con `notebookId` y `cuerpo` en el
    payload. La lista de tipos es ACUMULATIVA: reescribirla copiando una
    migración vieja ya borró `arista` una vez (ver 0070), y ahora está avisado
    dentro de la propia migración.

- **D-169 · El centro dice qué hacer: una cosa a la vez.** Otra lectura literal
  del usuario después de usarlo: «aún no se siente como experiencia premium de
  navegación inteligente… que sea un flujo semiconversacional, sobre el centro
  como lienzo dinámico; no necesito que el centro muestre todos los módulos y
  sus secciones, sino que me diga qué es lo que debo hacer». Hasta D-168 el
  centro seguía siendo, en el fondo, **un menú con inteligencia encima**: 23
  destinos, una rejilla de cifras y tres líneas derivadas. Aunque acertara, se
  leía como un panel con un widget.
  - **La pantalla entera pasa a ser lo derivado.** Una sola tarjeta: su porqué
    arriba en versalitas, qué hacer en tipografía grande, la acción, y «Ahora
    no» para apartarla. Nada más. El orden lo fija `tarjetasDelCentro`, pura y
    probada: apertura (el resumen) → hábito → propuesta de la IA → Única Cosa →
    dinero → vencidas → cierre. Es el orden de **lo que caduca antes**.
  - **Sin pasos numerados.** El ritual de D-165 es una secuencia con principio y
    fin porque es un rito; el centro se abre veinte veces al día y numerar sería
    convertir cada visita en una tarea de cinco pasos. Hay un contador discreto
    —«Quedan 2»— y el tope es **seis tarjetas** más el cierre: el centro no es
    una bandeja de entrada.
  - **El menú se borra, no se esconde.** `destinos.ts`, `destacados.ts`,
    `componer.ts`, sus tres suites y `Sugerencias.tsx` se eliminan enteros, con
    su CSS. Para navegar está la barra lateral, que no se tocó desde D-166, y
    «Cerrar» deja la app a la vista en un toque. Código que pierde a su
    consumidor se borra el mismo día; si no, vuelve.
  - **Lo que ya existía no se reescribió.** El hábito sale de
    `construirSecuencia` acotada a `routineStep`, así que hereda la regla de la
    hora de D-165 en vez de tener una segunda copia; las propuestas siguen
    siendo la cola única de D-151 y se aceptan con `acceptProposal` (D-153); la
    casilla es `HabitCheckbox`, la misma de `/development/routines`.
  - **«Cerrar», no «Ahora no», en la barra de arriba.** Dentro de una tarjeta
    «Ahora no» significa apartarla; dos botones con la misma etiqueta y distinto
    efecto en la misma pantalla es una trampa. Lo encontró la prueba de
    navegador tropezando con ella, no la lectura del código.

- **D-170 · Un runtime de agentes que todavía no ejecuta nada.** LifeOS ya tiene
  piezas que piensan —Coach, Manifestation, Insights, Automations, el chat con
  sus herramientas— y ninguna sabe de las otras. Cada una se invoca desde su
  propio sitio con su propia firma, así que «conectar dos» siempre ha
  significado escribir el pegamento otra vez. Lo que falta no es inteligencia:
  es un nombre común. Este sprint añade sólo eso.
  - **El sistema se comporta exactamente igual.** Cuatro archivos nuevos, cero
    líneas modificadas en código existente, ninguna migración, ninguna API,
    ninguna pantalla. El registro arranca vacío. Es una entrega que no se nota,
    y esa es la prueba de que salió bien: la infraestructura entra cuando no
    tiene consumidores, porque entonces equivocarse es barato.
  - **Un `Map` donde el repo siempre usó `switch`.** Hasta hoy el patrón ha sido
    unión discriminada más despacho explícito (`ejecutar()` en `lib/ai/tools.ts`,
    `decide()` en `domain/automations/rules.ts`), y es mejor casi siempre porque
    el compilador obliga a cubrir cada caso. Aquí no sirve: un `switch` exige
    que el archivo que despacha CONOZCA a todos los candidatos, que es
    justamente lo que impediría a Coach o Insights sumarse sin tocar un archivo
    central. El registro invierte la dependencia. Se paga con la pérdida de
    exhaustividad, y por eso existe `contrato.ts`.
  - **`ejecutar` está en el TIPO, no en el runtime.** Un agente se puede escribir
    entero desde hoy porque `AgentDefinition.ejecutar` ya fija la firma. Lo que
    falta es quién lo llama, con qué presupuesto, qué se guarda de cada corrida
    y qué pasa cuando uno tarda demasiado: cuatro decisiones que no se toman
    bien en abstracto, sin un agente real delante. Escribir `ejecutar()` ahora
    sería inventar la respuesta a preguntas que nadie ha hecho aún.
  - **El registro no lanza (D-021).** Un id duplicado o una definición rota
    devuelven `{ ok: false, reason }` con texto pintable. Que la aplicación
    entera no arranque porque un agente secundario está mal escrito es peor que
    arrancar sin él y poder decirlo. Gana el primero que se registró: reemplazar
    en silencio haría que el comportamiento dependiera del orden de los imports.
  - **Sin zod, a propósito.** En este repo zod vive en la frontera —rutas,
    Server Actions, salida del modelo— donde el dato es ajeno. Un agente no es
    dato ajeno: es código propio que se comprueba al arrancar. `validarAgente()`
    copia la firma de `validateAction()` (`string | null`) y no añade peso.
  - **Nada se conectó.** Coach, Manifestation, Insights, Automations, AI Chat,
    Knowledge Graph, Graphify y Memory quedan intactos. El centro y la barra
    lateral, también: la idea de una navegación que refleje lo que hay que hacer
    se aplaza hasta que haya agentes que la alimenten. Conviene anotar lo que se
    vio al mirar: la priorización ya existe y es pura (`tarjetasDelCentro()`), y
    `GET /api/centro` lee media aplicación porque está pensado para pedirse sólo
    al abrir el centro — no sirve para alimentar una barra que se pinta en cada
    navegación.

- **D-171 · El Kernel decide quién actúa y si conviene actuar; no sabe hacer
  nada.** La Fase 1 del Agentic Kernel (`docs/AGENTIC_KERNEL_ARCHITECTURE.md`)
  amplía el contrato de D-170 y añade las dos piezas que de verdad no existían:
  selección y restraint. Todo lo demás que un Kernel necesita —contexto,
  llamada al modelo, herramientas, memoria, grafo, reloj— ya estaba, y
  envolverlo habría sido escribir el sistema dos veces con nombres nuevos.
  - **Siete archivos, no trece.** Se descartaron con nombre `orchestrator.ts`
    (es selección + políticas + runtime; un archivo así acaba siendo donde va lo
    que no se supo colocar), `events.ts` (un `AgentEvent` es un tipo, no un
    módulo), `memory.ts`, `graph.ts`, `tools.ts` y `scheduler.ts` (envoltorios
    de `domain/insights/memory.ts`, `domain/graph/`, `CajaDeHerramientas` y
    `pg_cron`). Y **`actions.ts` no debe existir**: la salida de un agente es
    una propuesta en `coach_proposals`, y quien escribe es una Server Action con
    la sesión de la persona (D-089, D-164). Es la invariante que hace que un
    fallo del Kernel sea un silencio y no un daño.
  - **El veredicto por defecto es NO actuar.** `politicas.ts` es el único
    archivo del Kernel que no existiría en un sistema agentic normal. Hay que
    argumentar para hablar, no para callar: sin `identityServed` y sin capacidad
    de proponer o detectar, un agente genera actividad, no evidencia, y la
    actividad no justifica interrumpir. Un agente de riesgo ALTO interrumpe
    MENOS, no más. Generaliza lo que ya hacían `debeAnalizar()`,
    `MAX_ARISTAS_POR_DIA = 3` y la guarda por franja de `centro_runs`.
  - **La selección es determinista, y el modelo no participa.** Pedirle al
    modelo que elija agente acertaría casi siempre, y «casi siempre» es el
    problema: un sistema que no puede explicar por qué actuó no se puede
    corregir. En un producto sobre identidad, «no sé por qué te dijo eso» es un
    fallo de producto, no técnico. Por eso todo el que calla lleva motivo
    legible: el silencio tiene que poder explicarse o es indistinguible de un
    fallo.
  - **`identityServed` son las siete `AREAS` de 0064, no texto libre.** Es lo
    único que hace DETECTABLE la incompatibilidad entre agentes y probarla con
    un test. Con texto libre habría que preguntarle al modelo, y una salvaguarda
    que no se puede verificar no es una salvaguarda. Definición operativa
    adoptada: dos agentes chocan si ambos proponen y no comparten NINGÚN área;
    gana el de mayor prioridad, porque dejar pasar a los dos es la contradicción
    que paraliza.
  - **`domains` es obligatorio, y ahí está la puerta de privacidad.** Ata cada
    agente a D-027: `agente.domains ∩ profiles.ai_domains`, y si queda vacío el
    agente no corre —antes de tocar ninguna tabla—. `acotarContexto()` estrecha
    y nunca ensancha; los hechos se filtran por dominio además de los dominios,
    porque «autorizado para la persona» no es «declarado por este agente». El
    Kernel NO construye contexto: eso sigue siendo `buildContext()`, y escribir
    aquí un segundo ensamblador habría creado la quinta copia de una puerta de
    privacidad que ya está repetida cuatro veces.
  - **Tres autonomías en el tipo, una permitida por la política.** Que el
    vocabulario nombre lo que la regla prohíbe es deliberado: así el rechazo de
    `autonomo` vive en un sitio y se puede probar, en vez de que alguien invente
    su propio nombre dentro de seis meses porque el suyo no cabía.
  - **`Budget` se mudó al dominio, y con ello la Fase 1 dejó de tener «cero
    líneas modificadas».** Era un tipo puro —dos números— declarado en
    `src/lib/ai/gemini-provider.ts`, que lleva `server-only`; el dominio no podía
    nombrarlo sin invertir las capas. Vive ahora en `domain/ai/model-chain.ts` y
    el proveedor lo reexporta, así que sus ocho consumidores no se enteraron. La
    alternativa —duplicar la interfaz en el dominio— dejaba que las dos copias
    derivaran en silencio, que es peor que tocar dos archivos con el compilador
    vigilando.
  - **`AgentInput` no lleva `InsightContext`,** aunque el diseño lo proponía.
    Importarlo habría hecho que el dominio dependiera de la capa de aplicación
    —cosa que hoy no hace ningún archivo de `domain/`— y habría atado el
    contrato de TODO agente al vocabulario del Intelligence OS. El agente recibe
    los datos (`domains`, `facts`, `memory`, `rejections`), no el envase.
  - **Sigue sin haber agentes.** El registro arranca vacío, ningún módulo
    importa el Kernel y no se creó ninguna tabla. `ejecutarAgente` invoca y
    traduce fallos: no mide, no reintenta y no guarda la corrida. La
    persistencia llega en la Fase 4, con su migración, cuando se sepa qué merece
    guardarse.

- **D-172 · El coach como primer agente: se envuelve lo que piensa, no lo que
  escribe.** Fase 2 del Agentic Kernel. Un solo agente real, para responder la
  única pregunta que la Fase 1 no podía: ¿el contrato le queda bien a algo de
  verdad?
  - **El punto de envoltura es `generarMensajeCoach`, no
    `generarYGuardarMensajeDiario`.** El orquestador reúne contexto, piensa y
    ESCRIBE —turno, propuestas, rastro—. Un agente no escribe (D-171). La mitad
    de en medio encajó sin forzar nada porque ya estaba escrita con esa
    frontera: su cabecera decía, desde antes del Kernel, «recibe hechos ya
    calculados y devuelve texto; quien la llama decide si algo se guarda». Esa
    es la respuesta a la pregunta de la fase: el contrato sirve, y sirve porque
    el repositorio ya separaba pensar de escribir.
  - **El contrato SÍ tuvo que cambiar, y en un punto que importa.**
    `AgentInput` gana `skippedDomains`. El prompt del coach ya decía «el usuario
    apagó estos dominios, no especules sobre ellos», y sin ese campo el agente
    habría redactado como si tuviera la foto completa. Se calcula desde
    `agente.domains`, no desde el contexto base: al agente no le sirve saber qué
    apagó la persona en general, sino qué le falta a ÉL. Un agente de hábitos no
    debe disculparse por no ver el dinero que nunca pidió.
  - **Metadatos en el dominio, `ejecutar` en los efectos.** Un agente tiene dos
    mitades con destinos distintos: lo que declara se puede probar, lo que hace
    lleva `server-only` y llama al modelo. Separarlas (`domain/agents/coach.ts`
    frente a `lib/agents/coach-diario.ts`) es lo que permite que
    `tests/domain/agents-coach.test.ts` compruebe qué datos ve el agente y
    cuándo se le deja hablar. Es el patrón que deben copiar los siguientes.
    `COACH_METADATOS` se tipa como `Omit<AnyAgentDefinition, "ejecutar">`: si el
    contrato gana un campo obligatorio, deja de compilar en vez de quedarse
    viejo en silencio.
  - **El coach pide los ocho dominios y las siete áreas**, y no es pereza: por
    eso usa `MAX_FACTS_COACH = 120` y no los 40 del chat, y por eso existe. El
    efecto secundario buscado es que **nunca choca con nadie**
    —`identidadesIncompatibles` exige no compartir NINGÚN área—, que es lo
    correcto para el agente que mira el conjunto: si pudiera chocar, bloquearía
    a cualquier especialista que llegara después.
  - **NO se ejecuta en sombra dentro del despachador**, aunque el documento de
    arquitectura lo proponía. Envolver `generarMensajeCoach` significa una
    llamada REAL al modelo: correrlo en paralelo al camino actual duplicaría la
    llamada más cara del sistema, por persona y por franja, sobre una cuota
    gratuita que ya gestiona 429 saltando de modelo. Y compararía dos salidas
    que por construcción vienen de la misma función. La comparación honesta es
    la sustitución de la Fase 3, detrás de una condición reversible.
  - **Registrar no es conectar.** El registro ya no está vacío, y aun así nada
    cambió: nadie llama a `ejecutarAgente`, así que el coach de verdad sigue
    siendo el de `/api/push/dispatch`. Lo que se gana es que el contrato tiene
    un consumidor real que lo pone a prueba en cada `pnpm typecheck`.
  - **El alta no lanza.** `runtime.ts` registra al coach y expone
    `problemasDeArranque()` en vez de comprobar con un `throw`. Si el coach no
    entrara, lo correcto es que LifeOS arranque sin coach y lo diga, no que la
    aplicación deje de responder. Es la regla de D-021 sostenida justo donde
    sería tentador romperla.
  - **Diferencia de conducta conocida:** el agente no recibe
    `CajaDeHerramientas`, así que no puede pedir más hechos con `leer_hechos` a
    mitad de razonar; el camino actual sí se la pasa. Hay que cerrarlo antes de
    sustituir a nadie, y el obstáculo es de capas: `CajaDeHerramientas` lleva
    `server-only` y no puede viajar en un `AgentInput` puro.

- **D-173 · El coach pasa por el Kernel, detrás de una variable.** Fase 3. Dos
  cosas: cerrar la diferencia de conducta que dejó D-172 y dar al Kernel su
  primer disparo real.
  - **Las herramientas cruzan la frontera moviendo tipos, no copiándolos.** El
    agente no podía recibir `CajaDeHerramientas` porque vivía en
    `src/lib/ai/tools.ts`, detrás de `server-only`, y un `AgentInput` puro no
    puede nombrarla. Se movieron al dominio la FORMA —`GeminiSchema`,
    `FunctionDeclaration` y la interfaz `CajaDeHerramientas`, a
    `domain/ai/tools.ts`— y se dejó donde estaba la FÁBRICA,
    `crearCajaDeHerramientas`, que sí toca Supabase. Ninguno de los tipos
    movidos tenía nada de servidor: describen un formato de wire y estaban en la
    capa de efectos por costumbre. Los sitios originales los reexportan, así que
    sus consumidores no se enteraron.
  - **Y con eso murió `EsquemaLike`.** Era una copia mínima de `GeminiSchema` en
    `model-chain.ts`, con un comentario que decía por qué: «para no arrastrar el
    tipo completo de `gemini-provider.ts` —que es `server-only`— hasta el
    dominio». Ese motivo dejó de existir, así que la copia también: conservarla
    habría sido mantener la deriva sin mantener la razón.
  - **`AgentInput.herramientas` es OPCIONAL, y la opcionalidad es el contrato.**
    Un agente tiene que saber trabajar sin caja, porque quien lo invoca puede no
    poder construirla — el despachador nocturno corre sin sesión y ya le quita
    `consultar` por eso mismo. Un agente que sin caja no sabe qué hacer está mal
    escrito.
  - **El disparo real vive detrás de `AGENT_KERNEL_COACH`, apagado por
    defecto.** Sin la variable, el despacho se comporta exactamente igual que
    antes. Encenderla es una decisión de operación y apagarla también: volver
    atrás es borrar una variable, no desplegar. Es por instalación y no por
    persona, porque el coach corre en un bucle sobre todo el mundo en la misma
    pasada y un reparto por usuario haría que un fallo se viera en unos y no en
    otros — el peor escenario para diagnosticar.
  - **La sustitución es de cuatro líneas, y esa estrechez es el diseño.** Todo
    lo de antes —perfil, opt-in, hechos, cadenas, `buildContext`, la caja sin
    `consultar`— y todo lo de después —guardar el turno, las propuestas, el
    rastro— es el mismo código. Solo cambia quién decide que hay que hablar y
    quién llama al modelo. Si el Kernel construyera su propio contexto, una
    diferencia en el mensaje no diría si piensa distinto o si mira datos
    distintos, y no habría forma de saberlo sin repetir la llamada.
  - **La novedad visible es que ahora el coach puede callarse.** `convieneActuar`
    manda en este camino: el Kernel puede decidir que hoy no toca y devolver el
    motivo, que acaba en `audit_log` como cualquier otro. El camino viejo no
    sabía callarse —`claveDelCoach` evitaba repetir, no evitaba decir algo—.
  - **Nada de `as`.** `ejecutarAgente` devuelve `datos: unknown` porque el
    registro guarda `AnyAgentDefinition` y el tipo se pierde. Se comprueba con
    `esSalidaCoach()` en vez de afirmarlo: es la misma regla que hace pasar por
    `sanearBrief` lo que devuelve el agente de Python (D-164).

- **D-174 · El Kernel aprende de lo que decides, y sus lecciones caducan solas.**
  Fase 4. Dos huecos que CHECKS venía señalando en cada entrega: el sistema no
  sabía cuántas veces había decidido callarse, y no aprendía nada de lo que la
  persona aceptaba o descartaba.
  - **Sin migración, y el documento de arquitectura se equivocaba.** Decía que
    esta fase necesitaría tablas nuevas. No las necesita: `coach_proposals`
    guarda `origen`, `tipo`, `status` y `resolved_at` desde `0062`, y `audit_log`
    es genérico desde `0009` (`action`, `object`, `meta`, append-only). Añadir
    una tabla para lo que dos tablas ya registran habría creado el segundo sitio
    donde buscar la misma respuesta. El documento queda corregido.
  - **Se aprende de la DECISIÓN, no del contenido.** No «le gustan los mensajes
    a las nueve» sino «lleva un mes descartando todo lo que le propone rutinas».
    Lo primero optimiza cuándo interrumpir, que es la métrica de una app que
    quiere engancharte; lo segundo reduce cuántas veces hace falta interrumpir.
  - **El método es el de D-164, copiado a propósito.** `domain/identity/estilo.ts`
    lleva meses infiriendo preferencias de estilo sin producir una falsa, con
    `minDias 14`, `minN 7`, `minSinN 4`, `minLift 6` y tope de tres. Se reusan
    los MISMOS números: dos juegos de umbrales para el mismo tipo de inferencia
    serían dos cosas que calibrar y una que nadie recordaría por qué difiere.
  - **Las tres salvaguardas son el producto, no la estadística.** (1) Corte por
    revisión de identidad: lo decidido antes de que la persona cambiara en quién
    quiere convertirse no cuenta, o el sistema sabotearía en junio a quien cambió
    de rumbo en enero. (2) Contrafactual obligatorio: una lección sobre las
    rutinas exige decisiones que NO eran de rutinas, porque si el agente solo
    propone rutinas «rechaza las rutinas» significa «rechaza lo que le llega».
    (3) Caducidad automática, que es consecuencia de la anterior.
  - **`enRechazoSostenido` es la única lección que cambia la conducta**, y no el
    prompt: un agente al que no se le acepta nada se calla. Se mide contra los
    demás agentes y no contra un umbral absoluto, porque «se acepta poco» solo
    significa algo comparado con lo que sí se acepta.
  - **Y se cae sola. Si alguien la "arregla" para que persista, habrá construido
    una jaula.** Silenciado el agente, deja de haber decisiones suyas; en cuanto
    envejecen bajo `minDias`, vuelve a hablar sin que nadie se acuerde de
    reactivarlo. Es el mecanismo antidependencia de D-164 —«si una preferencia se
    refuerza tanto que deja de haber días sin ella, se cae sola»— trasladado al
    Kernel, y tiene su propio test con ese nombre.
  - **El silencio deja rastro.** `anotarSilencio()` escribe `agente.silencio` en
    `audit_log` con el motivo. Desde D-171 la métrica declarada del Kernel es que
    la proporción de silencios SUBA con el tiempo; hasta hoy era una aspiración
    sin instrumento, y un silencio sin registrar era indistinguible de un fallo.
  - **Una propuesta `pending` no es un rechazo.** Solo cuentan `accepted` y
    `dismissed`: contar lo pendiente convertiría «no ha abierto la app» en «no le
    interesa», que es justo la inferencia que no queremos hacer.
  - **Lo aplazado, con su motivo:** la línea base de D-154 —guardar el peso de
    los `fact_ids` citados y evaluar a 7/14/30 días si mejoraron— sí necesita
    migración, pide semanas de datos y mide algo distinto (si la propuesta
    FUNCIONÓ, no si gustó). No se empieza antes de ver una ejecución real.

- **D-175 · El segundo agente es el análisis nocturno, y lo eligió el contrato.**
  Fase 5, que según el propio plan consiste en migrar módulos de uno en uno con
  una regla: **un módulo que no mejore al migrarse no se migra**. De cinco
  candidatos se migra uno.
  - **Ganó Insights porque no pidió nada.** El centro parecía el candidato
    natural —mismo patrón, misma cola de propuestas— hasta que se miró su punto
    de envoltura: `generarSugerencias` necesita `franja`, `destinos`, `proyectos`
    y `yaPropuestas`, cuatro entradas que obligarían a ensanchar el contrato de
    TODOS los agentes para que quepa uno. `recommend(context)` encaja **sin
    cambiar el contrato ni una línea**.
  - **Y eso era lo que había que averiguar.** El coach obligó a añadir
    `skippedDomains` (D-172) y después `herramientas` (D-173). Un contrato que
    crece con cada agente nuevo no es un contrato, es una lista de peticiones.
    Con un solo agente no se podía saber si el `AgentInput` era común o era el
    del coach con otro nombre. Ahora se sabe.
  - **Declara cinco áreas, no siete, y ahí está el beneficio real.** El coach
    sirve a las siete porque mira el conjunto; el análisis no tiene ni un hecho
    sobre relaciones ni sobre lo espiritual, y declararlas sería fingir
    cobertura. La consecuencia es que `identidadesIncompatibles` **deja de ser
    inerte**: un futuro agente de Relaciones ya puede entrar en conflicto con él
    y el Kernel lo detecta. Con todos declarando las siete, eso nunca habría
    pasado.
  - **El aprendizaje también deja de ser inerte.** `enRechazoSostenido` compara
    un agente contra los demás, y hasta hoy no había «los demás». Se añadió
    `leerDecisionesDeInsights`, porque las decisiones sobre recomendaciones viven
    en `recommendations` con otra máquina de estados. Deuda honesta: esa tabla no
    tiene `resolved_at` (0008), así que se agrupa por el día en que se PROPUSO.
    Para contar días con actividad es inocuo; medir cuánto tarda alguien en
    decidir exigiría una columna.
  - **Variable propia, `AGENT_KERNEL_INSIGHTS`.** Dos agentes que se encienden
    con la misma variable no se pueden diagnosticar por separado y el primero en
    fallar carga con la culpa del otro.
  - **El botón «Analizar» NO pasa por el Kernel.** Solo el camino `nocturno`.
    Cuando la persona pulsa y espera, un restraint que decidiera callarse sería
    un botón que no hace nada. Es la misma razón por la que `centro.abierto`
    concede evidencia sin discutir (D-171): lo que se pide explícitamente no se
    negocia.
  - **Lo que NO se migra, con su motivo, para que nadie lo reabra sin uno nuevo:**
    - **Manifestation.** D-164 ya resolvió autoridad, respaldo, saneado, tope
      diario, token HMAC y un bucle de aprendizaje medido. Migrarlo sería
      cambiar una máquina que funciona por otra más joven: regresión.
    - **Automations.** Motor de reglas determinista, sin IA y a propósito
      («una automatización que dispara según lo que un modelo entendió de una
      frase no es reproducible»). Un envoltorio de agente no le añade nada.
    - **AI Chat.** La persona está delante esperando una respuesta. El restraint
      —la aportación principal del Kernel— sería exactamente lo contrario de lo
      que ahí hace falta.
    - **El centro.** El único descarte reabrible: encajaría si algún día
      `AgentInput` necesita hora local y dedupe por su cuenta. Hoy ensancharía el
      contrato de todos para acomodar a uno, y además ya tiene su propio
      restraint más fino que el del Kernel (`centro_runs` por franja con
      `facts_hash`).

- **D-176 · El centro de mando: se revierte «una sola tarjeta», se conserva el
  criterio.** La home deja de ser un tablero de nueve tarjetas iguales y pasa a
  decir qué hacer. Esto **supera D-169**, que es de anteayer, así que conviene
  ser exacto sobre qué cae y qué no.
  - **Qué se revierte de D-169:** la regla de que se vea UNA sola tarjeta a la
    vez. El motivo por el que se tomó sigue siendo bueno —«una lista de nueve
    cosas iguales no dice qué hacer»— pero su remedio tenía un coste que se ve
    con el uso: para saber si algo te está frenando había que pasar tarjetas.
    Ahora hay tres sitios con pesos distintos: lo que deberías hacer, lo que te
    frena y lo que sigue.
  - **Qué se conserva, y es casi todo:** el ORDEN. `tarjetasDelCentro()` sigue
    siendo la única autoridad sobre qué merece pedirse y en qué secuencia —la de
    lo que caduca antes—, con sus catorce pruebas intactas. `componerMando()` la
    llama y se limita a repartir lo que devuelve. También sobreviven «Ahora no»
    apartando sin borrar, el tope de tarjetas y **la tarjeta de cierre**: un día
    sin nada sigue sin rellenarse con trabajo inventado.
  - **Por eso no hay un tercer criterio de prioridad en el repositorio.** Era el
    riesgo real: el centro de D-168 ya tuvo uno, D-169 lo sustituyó, y un
    rediseño más con el suyo propio habría dejado tres sitios donde mirar para
    entender por qué la aplicación dice lo que dice.
  - **Las siete categorías se derivan, no se preguntan.** `ejecutar`, `revisar`,
    `bloquear`, `recordar`, `delegar`, `decidir`, `investigar` salen de una
    tabla pura contra el `check` de `coach_proposals.tipo`. El modelo redacta,
    no calcula (la regla que sostiene `validateAnchoring`), y una etiqueta que
    inventara el modelo gobernaría qué se pinta arriba sin poder probarse. Un
    tipo que la base gane mañana cae en `ejecutar` en vez de dejar un hueco.
  - **`delegar` existe en el vocabulario y hoy no tiene fuente.** `getHomeData`
    sale de `loadMyTasks`: son tuyas por definición, así que no hay dato de
    delegación. Se nombra para no tener que renombrar nada cuando lo haya, igual
    que `autonomyLevel: "autonomo"` en el Kernel (D-171). Fingirle un origen
    habría sido peor.
  - **Los bloqueos NUNCA ocupan el foco.** Con dos tareas vencidas, «hoy
    deberías» diría «ponte al día», que es lo contrario de avanzar. Lo que frena
    tiene su propia sección con su propio peso.
  - **Cero backend nuevo.** Ninguna ruta, ninguna Server Action, ninguna
    migración. Y **no se usa `GET /api/centro`**: lee media aplicación y está
    pensado para pedirse una vez al abrir el overlay; la home se pinta en cada
    navegación. Se alimenta de `getHomeData` y de las propuestas que el chat ya
    carga.
  - **Un solo chat, extrayendo en vez de duplicando.** `AiChatRail` ya
    renderizaba su conversación dos veces con una constante JSX; llevarla al
    centro habrían sido tres, la tercera con su propio historial. Se sacaron
    `chat/useAiChat.ts` y `chat/Conversacion.tsx`, y el rail pasó de 444 a 128
    líneas **sin cambiar de conducta ni de aspecto**. De paso, la caja de
    propuesta —escrita TRES veces con los mismos estilos inline— es ahora
    `ProposalCard` en `ui.tsx`.
  - **En la home no se monta el rail.** Con el centro de mando encendido, a
    partir de 1280px habría dos cajas de texto haciendo lo mismo una al lado de
    la otra. En las demás pantallas el rail sigue igual.
  - **No se fuerza el tema oscuro**, aunque se pidió. Se usan los tokens de la
    aplicación, así que con `data-theme="dark"` sale oscuro solo; imponer un
    fondo negro habría dejado la única pantalla invertida del producto, que se
    lee como un fallo y no como un diseño. El carácter de consola lo dan el
    contraste, la densidad y los micro-iconos.
  - **Detrás de `COMMAND_CENTER`, apagada.** Sin la variable, `/home` es el
    tablero de siempre con su código intacto: la bifurcación ocurre antes de él.

- **D-177 · El Centro es una capa de navegación con tres puertas, una por
  objetivo.** Corrige D-176, que se aplicó en el sitio equivocado: «el centro de
  la pantalla» se leyó como el área central del `AppShell` y lo que se pedía era
  la capa que abre el botón flotante «Centro». La home volvió a ser la home; el
  overlay es lo que cambia.
  - **Tres carriles, y son OBJETIVOS, no secciones.** Execution OS («terminar lo
    que empezaste»), Personal Development OS («acercarte a quien quieres ser») y
    Money OS («cumplir tus metas de dinero»). Un carril puede llevarte a
    `/planning` o a `/execution` según qué mueva hoy la aguja: por eso es
    navegación generada y no el menú de veintitrés destinos que D-169 borró y
    que no vuelve.
  - **El criterio sigue siendo el de D-169.** `componerMando` llama a
    `tarjetasDelCentro` —que ordena por lo que caduca antes, con sus catorce
    pruebas intactas— y se queda con el PRIMERO de cada frente. Dentro de un
    carril manda el mismo criterio de siempre; lo único nuevo es el reparto en
    tres. No hay un segundo criterio de prioridad en el repositorio, y el test
    que lo protege se llama «NO REORDENA».
  - **Tres cosas a la vista, no nueve.** Es el compromiso con D-169: suficiente
    para notar que llevas una semana sin tocar el dinero, poco para que vuelva a
    ser una bandeja de entrada. Lo que no cabe no se pierde: sube cuando se
    resuelve o se aparta lo de encima.
  - **Un carril en calma NO se esconde.** Dice qué sabe del frente, con su cifra
    —«10 días de quincena, presupuesto en verde»—, y te deja entrar igual.
    Esconder el que va bien deja a la persona sin saber si es que no hay nada o
    es que no se miró. Y nunca dice «todo bien» a secas: eso no se puede
    comprobar y suena a relleno.
  - **Manda el frente de lo que más aprieta, no un orden fijo.** Si hoy lo
    urgente es el dinero, el dinero se destaca aunque se pinte el tercero.
  - **El Lienzo de D-169 se retira** (`Lienzo.tsx` y sus dos clases CSS). Su
    componente se va; su criterio se queda, que es lo que importaba. También
    sobrevive «Ahora no» apartando sin borrar y el cierre honesto del día vacío.
  - **La IA ya era generativa y no hacía falta tocarla.** `/api/centro` llama a
    `sugerenciasDelCentro()`, que usa el modelo y deja propuestas y resumen en
    `centro_runs`. La novedad es encaminar esa salida a los carriles: cero
    llamadas nuevas, cero presupuesto nuevo, cero prompts nuevos. Lo determinista
    decide QUÉ frente y QUÉ gana; el modelo pone el porqué y el resumen. Si el
    modelo falla, los tres carriles siguen siendo navegables.
  - **Aquí `GET /api/centro` sí es el endpoint correcto**, y en la home no lo
    era: lee media aplicación y está pensado para pedirse UNA vez al abrir el
    overlay, no en cada navegación.
  - **Límite conocido:** `pendientes()` filtra `origen = 'centro'`, así que las
    propuestas del coach (`origen = 'coach'`) siguen viviendo solo en el rail y
    no entran en los carriles. Es conducta de D-167, no un descuido, y cambiarla
    es una decisión de producto aparte.

- **D-178 · El Centro habla el idioma visual del ritual.** D-177 le dio tres
  puertas, pero las pintó como tarjetas con borde y chips: se leía como un
  panel. Ahora usa el vocabulario de `.rit-shell` —versalitas, tipografía
  grande, iconos de 14px, líneas de pelo, botones fantasma— y entra con la
  animación `rit-in` de los pasos del ritual.
  - **No es maquillaje: es que ya compartían capa.** El Centro vive dentro de
    `.rit-shell`, que invierte sus colores según la hora local y remapea
    `--line`, `--text`, `--muted` y `--surface2`. Pintar tarjetas de la
    aplicación ahí dentro era ignorar un sistema que ya estaba puesto. Salieron
    **64 líneas netas** de CSS y de JSX al dejar de mantener dos idiomas.
  - **El dominante NO usa `.rit-title`.** Fue el primer intento y se vio mal:
    su `clamp()` llega a 4.5rem porque se diseñó para UNA cosa sola en pantalla.
    Con tres carriles apilados aplastaba a los otros dos, y como el dominante no
    siempre es el primero, el ojo iba al sitio equivocado — no se leía como
    prioridad sino como fallo de tamaño. Tamaños propios: el dominante destaca
    por peso y aire, no por escala tres veces mayor.
  - **El icono es del FRENTE, no de la categoría.** `ICONO_CARRIL` sustituye al
    mapa por categoría: con el anterior, un carril en calma —sin ítem, sin
    categoría— se quedaba sin icono y la línea de versalitas salía desigual.
  - **Los chips de categoría desaparecen.** En este lenguaje sobraban: la
    etiqueta la da el nombre del frente y el porqué lo da `item.voz`. Lo que
    quedó sin uso en `categoria.ts` se borró el mismo día.
  - **Lo encontró el navegador, no la suite.** Las 1322 pruebas, el `typecheck`
    y el `lint` pasaron con la jerarquía invertida y con Money OS sin icono. Que
    una pantalla se lea mal no lo atrapa ningún test: hay que mirarla.

- **D-179 · El Centro abre hablándote, y la frase la calcula el código.** Al
  abrir el botón flotante, lo primero ya no es una lista: es una pregunta por tu
  nombre que sabe qué día y qué hora es. «Luis, es domingo por la noche. ¿Planeamos
  mañana?»
  - **La voz es DETERMINISTA, y es la decisión que sostiene todo lo demás.**
    `domain/comando/voz.ts` compone saludo, contexto y pregunta a partir de
    cuatro datos —nombre, franja, día de la semana, si hay bloqueos y si hay plan
    de mañana— sin consultar al modelo. Si la escribiera el modelo, sin
    `GEMINI_API_KEY` el Centro se quedaría mudo justo en su primera línea, que es
    el peor sitio para enmudecer. El modelo enriquece debajo, con el `resumen`
    que ya escribe en `centro_runs`; si no está, no se rellena con nada.
  - **La pregunta se adapta al estado, y ese es el «agentic» que se puede
    probar**: con bloqueos pendientes pregunta por ellos; de noche y sin plan,
    propone planear mañana; si no, abre. Cinco pruebas lo fijan.
  - **Grande la pregunta, pequeño el contexto.** El primer intento puso las dos
    en tipografía de titular y la apertura ocupaba cuatro líneas y media
    pantalla: había que bajar para ver una sola acción. Una pregunta que no cabe
    de un vistazo deja de ser una pregunta.
  - **Se revela palabra a palabra, y solo una vez.** El revelado no es adorno:
    es la diferencia entre «cargando» y «componiendo» mientras se espera a
    `/api/centro`. Pero cuando llegan los datos la pregunta puede cambiar
    —`bloqueos` deja de ser cero— y volver a teclearla parpadea y parece un
    fallo; se cruza con un fundido de 200 ms, que lo lee como lo que es: se lo
    pensó mejor al saber más.
  - **Mientras piensa de verdad, respira.** Opacidad 0.55↔1 en ciclo de 1.8 s y
    tres puntos en secuencia. **Sin spinner**: no hay ninguno en este repositorio
    y es deliberado. Con `prefers-reduced-motion`, todo aparece de golpe.
  - **Lo que NO se hizo: los tickers de mercado.** Se pidieron explícitamente.
    LifeOS no tiene ni una fuente de datos de mercado —ni tabla, ni integración;
    la watchlist quedó planeada y sin empezar— y la alternativa era pedírselos al
    modelo con `buscar_en_internet`, que devuelve prosa y no cifras verificables.
    Inventar el precio de una acción en un producto sobre el dinero de alguien es
    el peor sitio posible para fingir un dato, y es justo lo que
    `validateAnchoring` existe para impedir. Queda pendiente de elegir proveedor.

- **D-180 · Una cosa a la vez, otra vez.** D-177 convirtió los tres objetivos en
  tres carriles SIMULTÁNEOS. Era el error: tres encabezados a la vez
  —EXECUTION OS, PERSONAL DEVELOPMENT OS, MONEY OS— son el panel que D-169 mató,
  solo que con mejor tipografía. En un teléfono empujaban además la barra de
  captura fuera de la pantalla, así que el Centro **dejaba de pedir nada**.
  - **Los tres objetivos no se abandonan: se cubren a lo largo de la sesión.**
    `componerMando` devuelve ahora una LISTA plana en el orden de caducidad de
    D-169, y la pantalla enseña el primero. «Ahora no» trae el siguiente, que
    puede ser de otro frente, y la etiqueta de arriba dice en cuál estás.
  - **Es la forma del Lienzo que D-177 retiró.** Conviene decirlo claro: se quitó
    algo que estaba bien para meter tres columnas, y la vuelta atrás es admitir
    que la densidad era el problema, no el tamaño. Lo que sí se conserva de
    D-177 es la etiqueta de frente, que el Lienzo no tenía y que es lo que hace
    visible el objetivo detrás de cada cosa.
  - **El cierre navega.** Cuando no queda nada, la pantalla ofrece los tres
    frentes con su estado —«10 días de quincena, presupuesto en verde»— y su
    entrada. Un día resuelto no puede ser un callejón sin salida.
  - **El contador vuelve a ser discreto:** «Quedan 2», sin numerar pasos. El
    Centro se abre veinte veces al día y numerar convertiría cada visita en una
    tarea de cinco pasos (D-169).
  - Se borran `Carril.tsx` y sus clases `.centro-via*`, sin consumidor.

- **D-181 · El resumen arrastrado se guarda, no solo se devuelve.** Cuando nada
  cambió desde la franja anterior, el Centro arrastra el resumen que ya se
  escribió —lo dicho entonces sigue siendo verdad y pedir otro sería pagar dos
  veces por lo mismo—. Pero lo devolvía **sin guardarlo en la fila**, y ahí
  estaba el fallo: la siguiente apertura en esa misma franja entra por la guarda
  de `deEstaFranja` y lee el `resumen` vacío que ese mismo `insert` acababa de
  escribir.
  - **En la práctica: el arrastre funcionaba UNA sola vez.** Desde la segunda
    apertura de la tarde, el Centro ya no decía nada. Y el Centro se abre veinte
    veces al día, así que lo normal era encontrárselo mudo.
  - **Lo encontraron los datos de producción, no el código.** `centro_runs`
    mostraba `manana → hecho:2` con su resumen y `tarde`/`noche` →
    `sin-cambios` con el campo vacío. Sin esas cuatro filas, leyendo el archivo,
    el arrastre de la línea 127 parece correcto — porque lo es; lo que faltaba
    era persistirlo.
  - **No es un fallo del modelo ni de la cuota**, que era la sospecha razonable
    tras trece ciclos sin `GEMINI_API_KEY` en local. El modelo llevaba
    funcionando en producción desde el principio.
  - La rama `ia-apagada` sigue sin arrastrar a propósito: si los dominios se
    apagaron, enseñar un resumen que escribió el modelo con datos que ya no se
    autorizan sería justo lo contrario de respetar el interruptor.

- **D-182 · Un respaldo detrás de Gemini, y D-087 se revierte solo a medias.**
  D-087 fijó «un solo proveedor y sin SDK», y su argumento sigue siendo bueno:
  dos proveedores para DOS features eran dos facturas y dos SDK que mantener.
  Esto es otra cosa — **un solo camino, `generateJson`, con un segundo
  proveedor DETRÁS del primero**.
  - **Responde a un problema medido, no teórico.** Gemini corre sobre el free
    tier, que devuelve 429 por diseño —lo dice el propio D-087: «no es una
    anomalía, es el plan gratuito haciendo su trabajo»—, y el `audit_log` de
    producción enseña el coach corriendo **dos veces en once segundos**. Cuando
    la cadena se agotaba, el usuario se quedaba sin respuesta.
  - **La parte de D-087 que NO se revierte: sin SDK.** Groq habla la API de
    OpenAI, así que es el mismo `fetch` y cero dependencias nuevas (D-008).
  - **Solo al final de la cadena.** Gemini sigue siendo el proveedor de la casa
    —tiene `responseSchema`, herramientas y grounding—; Groq no lo sustituye,
    lo cubre. Sin `GROQ_API_KEY`, `intentarConGroq` devuelve `null` y todo se
    comporta exactamente como antes de que existiera.
  - **Groq trabaja sin `responseSchema`, y da igual.** Se le pide JSON con
    `response_format` y el esquema va serializado en el prompt. En este repo el
    esquema GUÍA y `input.validate` GARANTIZA —está escrito así en
    `GenerateJsonInput`— así que la forma se sigue exigiendo con el mismo
    `safeParse` de zod. Lo único que cambia es cuánto acierta a la primera.
  - **Y sin herramientas, a propósito.** Mapear `FunctionDeclaration` de Gemini
    a las de OpenAI es trabajo de verdad y esto es un respaldo. Hay precedente
    exacto: la red de seguridad del 400 ya reintenta sin herramientas porque
    «vale mil veces más una respuesta sin datos frescos que un rail roto».
  - **El motivo del fallo mejora.** Si el respaldo también cae, se devuelve SU
    motivo y no «se agotó la cuota»: ya no es cierto que no quedaran opciones,
    es que la última tampoco pudo.

- **D-183 · El sistema aprende tu ritmo, y puedes borrarlo.** LifeOS registra
  por dónde navegas para saber qué ofrecerte y cuándo: si abres la watchlist
  cada mañana, te la pone por la mañana.
  - **Ritmo y volumen, pero no hacen el mismo trabajo.** Decisión del dueño del
    sistema. El RITMO decide si hay preferencia —«esto es de tus mañanas» solo
    es cierto si lo abres por las mañanas MÁS de lo que abres cualquier otra
    cosa por las mañanas—; el VOLUMEN ordena entre las que ya pasaron ese
    filtro. Sin el filtro del ritmo, una ruta que abres a todas horas se
    anunciaría como «lo tuyo de las mañanas», que es inventarse un patrón.
  - **El contrafactual de D-174 NO se copia tal cual, y es deliberado.** Allí se
    exigen días SIN el rasgo porque sin contraste un lift no significa nada.
    Aquí sería absurdo: si abres la watchlist todas las mañanas sin faltar una,
    es exactamente cuando más seguro está el sistema de que la quieres. Lo que
    sí se conserva es que la preferencia no sea permanente, y eso aquí lo da la
    **ventana móvil de 30 días**: deja de abrir algo y desaparece de tus
    preferencias sin que nadie tenga que retirarlo.
  - **Tabla propia y no `audit_log`, y esta es la parte que importa.**
    `audit_log` tiene la forma exacta y habría sido gratis. Pero es append-only
    a propósito (0009: solo `select_own` e `insert_own`), porque un rastro de
    auditoría que se puede borrar no sirve para auditar. Y esto NO es
    auditoría: es tu historial de navegación **con la ruta completa y sus
    parámetros**, así que queda escrito a qué proyecto entraste. La regla de
    esta casa para lo que el sistema cree saber de ti es que puedas verlo y
    borrarlo —es el motivo por el que la memoria es `memory_items` editable y no
    un almacén de vectores—. Guardarlo en `audit_log` habría significado que tu
    navegación es inmutable para siempre.
  - `borrarHistorialDeNavegacion()` borra TODO, sin filtros: si alguien quiere
    que el sistema deje de saber por dónde anda, la respuesta no puede ser
    «borra los últimos siete días».
  - **Se apunta en `AppShell`** porque es el único ancestro de todas las
    pantallas —el mismo motivo por el que viven ahí la paleta y el chat— y nunca
    se espera a que termine: bloquear una navegación por contabilidad sería
    absurdo.
  - Los umbrales son los mismos que `UMBRALES_DECISION` y que los de
    `estilo.ts`. Tres calibraciones distintas para el mismo tipo de inferencia
    serían tres cosas que ajustar y dos que nadie recordaría por qué difieren.

- **D-184 · La watchlist: se guarda QUÉ sigues, nunca CUÁNTO vale.** Primera
  fuente de datos externa del producto. Hasta ahora todo lo que LifeOS sabía
  salía de LifeOS; un ticker es un puntero a un mercado que no controlamos.
  - **Los precios NO se guardan en la base, y es la decisión que ordena todo lo
    demás.** Un precio guardado envejece en segundos y el sistema lo enseñaría
    como propio sin poder responder por él — exactamente lo que
    `validateAnchoring` impide en el otro extremo. O el precio viene de Polygon
    en esta petición, o no se enseña. Sin dato **no se pinta un cero**: un
    precio que no se tiene no es cero, es que no se tiene.
  - **Sin `POLYGON_API_KEY` la watchlist sigue funcionando.** Guardas qué
    quieres seguir y la pantalla dice que falta la fuente. Romper la página de
    dinero —que se usa sin precios todos los días— porque falta una llave sería
    desproporcionado, e inventar una cifra en un producto sobre el dinero de
    alguien es el peor sitio posible para hacerlo.
  - **Un solo punto que habla con Polygon**, con `fetch`, timeout y sin SDK:
    mismo contrato que `gemini-provider.ts`, incluido el no lanzar nunca. Y una
    sola petición para toda la lista: una por ticker convertiría una watchlist
    de veinte en veinte viajes cada vez que se pinta la página.
  - **La búsqueda es una Server Action y exige sesión.** La llave es de la
    instalación, no de la persona: sin ese guarda, cualquiera con la URL gastaría
    la cuota.
  - **Un ticker que Polygon no conoce sigue apareciendo en la lista**, sin
    precio. Lo que sigues es tuyo; desaparecer sin explicación sería peor que no
    tener el dato.
  - **El umbral de «plano» (0,1 %) no es cosmético.** El ojo lee color antes que
    número: un 0,03 % en verde son diez señales falsas en una lista de diez
    tickers, todas las mañanas.
  - El tope de 20 se comprueba en la acción y no con un `check`: no es una
    invariante de integridad, es una decisión de producto que puede cambiar sin
    migración.

- **D-185 · El Centro ofrece lo que sueles mirar a esta hora.** D-183 guardaba
  por dónde navegas y sabía deducir el ritmo, pero nadie lo llamaba. Aquí se
  juntan las dos mitades: si abres la watchlist cada noche, a la noche siguiente
  el Centro te la ofrece.
  - **Va DESPUÉS de lo que te frena y ANTES del resto**, y las dos mitades de
    esa frase son la decisión. Antes del resto, porque a las siete de la mañana
    lo que vienes a mirar pesa más que una sugerencia genérica. Después de los
    bloqueos, porque **una costumbre no puede tapar algo que te está frenando**
    — eso sería optimizar por comodidad en vez de por avance, que es justo lo
    que el principio de identidad prohíbe.
  - **Se aparta y se resuelve como cualquier otro paso.** La primera versión la
    insertaba después de los filtros de `resueltas` y `pospuestas`, lo que la
    hacía inmune a los dos: el mismo fallo que una revisión de Codex encontró en
    la promoción del siguiente paso, cometido otra vez en el mismo archivo.
  - **Sin frente o sin nombre, no se ofrece.** Una ruta que no encaja en ninguno
    de los tres OS, o que no está en el menú, no produce costumbre. Enseñarla en
    el frente equivocado haría dudar de la etiqueta en todos los demás; y una
    costumbre que no sabe cómo se llama no es una sugerencia, es un enlace.
  - **Viaja con las sugerencias en `/api/centro` y NO manda**: si su promesa
    falla, el Centro se pinta igual, solo que sin ofrecerte lo que sueles mirar.
  - **El historial se puede ver y borrar**, en `/intelligence/memory` y no en
    Configuración: es lo mismo que la memoria —lo que el sistema cree saber de
    ti— y separarlas haría que quien viene a borrar una no supiera que existe la
    otra. La tarjeta dice **para qué sirve antes** de ofrecer borrarlo: un botón
    de borrar sobre un dato cuyo propósito no se explica invita a borrarlo
    siempre.
  - **La watchlist avisa de que sus precios van con retraso.** El plan Starter
    los sirve así, y no decirlo dejaría que alguien decidiera una operación
    creyendo que ve el precio de ahora.

- **D-186 · Los permisos que nadie concedió.** La 0010 dejó puesto un
  `alter default privileges` que reparte permisos a `anon` y `authenticated` en
  todo objeto nuevo del esquema. Desde entonces, cada `grant` deliberado escrito
  en una migración se ha ido ampliando por detrás, **sin aparecer en ningún
  diff**. Las 0072 y 0073, de hace dos entregas, conceden a propósito solo
  `select, insert, delete`; las dos tienen `update` y `truncate`.
  - **Lo que se encontró de verdad, comprobándolo**: `debug_rls_policies()`
    —creada en la 0014 con el comentario «diagnóstico temporal […] segura de
    borrar», confirmada en la 0015 y **abierta cincuenta y nueve migraciones
    después**— invocable con la llave pública del navegador, **sin iniciar
    sesión**, devolviendo el `qual` y el `with_check` de las políticas de
    `projects`, `workspaces`, `memberships` y `project_shares`. No filtra
    datos: filtra el mapa de cómo se protegen los datos, y justo el de la parte
    compartida, que es la más enredada y la que ya tuvo dos migraciones
    seguidas por recursión.
  - **Lo que NO se encontró, y hay que decirlo igual**: RLS activa en las 85
    tablas, ninguna vista, ninguna política permisiva con `true`, ninguna que
    nombre a `anon`. La base está bien defendida. Los `grant` anchos son la
    postura estándar de Supabase y toda la defensa descansa en la RLS, que
    aquí está bien puesta.
  - **`TRUNCATE` se quita de las 85 tablas.** Es el único permiso de la lista
    que **salta la RLS entera**: una política filtra filas, y TRUNCATE no borra
    filas, vacía la tabla. Hoy **no es alcanzable** —PostgREST no lo emite
    nunca— así que esto no cierra una fuga: quita un permiso que nadie pidió.
  - **Un `revoke` que no revoca es peor que no escribirlo**, y estuvo escrito.
    La primera versión hacía `revoke execute … from anon` sobre dos ayudantes
    de políticas. Al probarlo, seguían invocándose: PostgreSQL concede EXECUTE
    a **PUBLIC** por defecto y `anon` hereda de ahí, así que quitar la línea de
    `anon` quitaba una línea y ningún permiso. Se corrigió a `from public` +
    `grant` explícito. Deja el problema abierto **y** a alguien convencido de
    haberlo cerrado.
  - **Para funciones, la causa no se puede arreglar desde una migración, y se
    dice.** Hay dos juegos de privilegios por defecto, el de `postgres` y el de
    `supabase_admin`, y el segundo no es nuestro. Toda función nueva seguirá
    naciendo con EXECUTE para PUBLIC. Así que la garantía **no se pone en un
    permiso, se pone en una prueba**: `0045_permisos.sql` falla si aparece una
    función `security definer`, alcanzable por RPC, invocable por `anon` y que
    no comprueba `auth.uid()`. Un `revoke` que hay que acordarse de escribir es
    una convención; una prueba que rompe la entrega es una garantía.
  - **La prueba se probó fallando.** Se recreó `debug_rls_policies` y los dos
    casos saltaron; luego se retiró. Un cable trampa que nunca ha saltado no
    prueba nada.

- **D-187 · La 0074 limpió el presente y dejó el futuro roto.** Verificando la
  0074 **contra producción** —no contra la base local— salieron dos cosas que la
  dejaban a medias.
  - **Los privilegios por defecto seguían concediendo `TRUNCATE` a
    `authenticated` y `INSERT, DELETE, UPDATE, TRUNCATE` a `anon` en toda tabla
    FUTURA.** La 0074 solo les quitó `select`. Limpiaba las 85 tablas de
    entonces y la 86 volvía a nacer con el permiso recién quitado. **Un arreglo
    que no sobrevive a la siguiente migración no es un arreglo, es una
    limpieza.**
  - **`revoke … from public` no quita la concesión EXPLÍCITA.** La 0010 dio
    `grant execute on all functions … to anon`; quitar la herencia de PUBLIC
    deja intacta esa línea. Hacen falta las dos, y la 0074 solo tenía una.
  - **Por qué no se vio en local, que es la parte que importa.** La base local
    había corrido una versión intermedia de la 0074 —la que revocaba
    `from anon`— sustituida después por la de `from public`. Local quedó limpio
    por un `revoke` que ya no estaba en el archivo, y la verificación decía
    «anon pasó de `t` a `f`», que era verdad. **Comprobar el efecto en la base
    donde uno acaba de correr experimentos no comprueba la migración: comprueba
    el rastro de los experimentos.** La comprobación buena fue `db dump` del
    esquema remoto, antes y después.
  - **La prueba pasa a vigilar el futuro**, que es lo que faltaba: además de
    leer los privilegios por defecto, **crea una tabla dentro del `rollback` y
    la mira**. Las dos versiones saltaron al reponer el defecto a propósito.
  - **Y la prueba tenía un falso fallo**: la primera versión del caso 7 hacía
    `like '%authenticated=%D%'` sobre el texto del ACL, y la `D` que encontraba
    era la de `service_role`, más adelante en la misma cadena. Se reescribió con
    `aclexplode`. Comparar permisos como texto es la misma clase de error que
    revocar de `anon` creyendo que se revoca de PUBLIC: parece que miras lo que
    crees que miras.

- **D-188 · El Centro como runtime: una pantalla es JSON.** El Centro deja de
  tener una sola pantalla fija. Un generador decide QUÉ enseñar como
  `ScreenPlan` —secciones y orden, sin un solo dato—, el servidor lo llena y lo
  valida, y un renderer genérico lo pinta pidiendo a un registro el componente
  de cada `kind`. Nunca HTML ni JSX: el catálogo de 24 tipos es cerrado y el
  validador (zod, en la frontera) rechaza marcado, kinds desconocidos y enlaces
  fuera de la aplicación. Solo seis tipos tienen componente; el resto existe
  como contrato y se pinta como `emptyState`. Spec en
  `docs/superpowers/specs/2026-09-24-centro-runtime-design.md`, arquitectura en
  `docs/AGENTIC_CENTER_RUNTIME.md`.

- **D-189 · Se hidrata en el servidor, y cada sección cae sola.** La visión V2
  pedía `hydrate()` en cada componente; se descartó porque un componente que
  pide sus datos es un componente que consulta módulos. `/api/centro` devuelve
  la pantalla ya llena y validada. Cada hidratador tiene 1,5 s: si lanza o se
  pasa, SU sección pasa a `error` y el resto se pinta; si devuelve `null`, la
  sección no sale. Si la pantalla entera no valida, `screen: null` y el Centro
  pinta el lienzo de siempre: el camino viejo es el respaldo por diseño.

- **D-190 · El grafo decide la estructura, no los valores.** El encargo pedía
  que todo saliera del grafo. El grafo es una proyección de estructura: sabe que
  una tarea pertenece a Malpaso, no el precio de NVDA (D-184) ni si hoy marcaste
  un hábito. Los hidratadores reciben el grafo como puerto (`LectorDelGrafo`) y
  sacan de él las relaciones; los valores salen de lo que la ruta ya cargó, con
  nombre. Un grafo que falla deja la fila sin proyecto, no la pantalla sin foco.

- **D-191 · Cuatro variables, una sola real.** `AGENTIC_CENTER_RUNTIME`
  enciende el runtime; `AGENTIC_GENERATED_SCREENS`, `AGENTIC_LAYOUT_ENGINE` y
  `AGENTIC_DYNAMIC_NAVIGATION` existen, se comprueban donde se enchufarán y hoy
  no hacen nada. Los tres dependen del primero, y eso se resuelve en un sitio
  (`resolverFlags`). El cliente no lee variables: recibe los flags en la
  respuesta. Con el primero apagado la respuesta de `/api/centro` es campo por
  campo la de antes (prueba «FLAG APAGADO = HOY»).

- **D-192 · Aprendizaje: la forma, sin tabla.** El renderer ya emite pantalla
  abierta, tiempo, descartada y acción aceptada a un `EventSink`; el que se
  conecta es `sinkNulo`. Sin migración a propósito: guardar exige decidir
  cuánto dura lo aprendido, y el precedente (`nav_visitas`, D-183) dice 30 días
  y DELETE concedido. `accionIgnorada` está declarado y no se emite: saber qué se
  ignoró exige saber qué se vio.

- **D-193 · El respaldo de Groq llevaba cinco semanas muerto.** Groq apagó
  `llama-3.3-70b-versatile` y `llama-3.1-8b-instant` —los DOS modelos de la
  cadena de D-182— el 16-ago-2026 para cuentas gratuitas y de desarrollador
  (console.groq.com/docs/deprecations). Todo respaldo devolvía error. Dos fallos
  juntos, y el segundo es el que importa: **un 400 de modelo retirado cortaba la
  cadena**, porque solo 429 y 5xx pasaban al siguiente, así que tener dos
  modelos no servía justo para lo que se pusieron. Ahora la cadena es
  `openai/gpt-oss-120b` → `openai/gpt-oss-20b` (los sustitutos que nombra Groq),
  un modelo retirado o inexistente salta al siguiente (`debeProbarSiguiente`), y
  como `gpt-oss` razona antes de contestar, se pide `reasoning_effort: "low"`,
  `reasoning_format: "hidden"` y 1 024 tokens de reserva, que el razonamiento
  cuenta contra el tope. `RETIRADOS_DE_GROQ` y su prueba impiden volver a poner
  un modelo apagado.
  **Y el motivo ya no se tapa.** En producción el Centro-agente contestaba «No
  pude pensar esto ahora» y el log solo decía «El respaldo respondió 404»: el
  motivo de Gemini —por qué se llegó al respaldo— se sobrescribía con el del
  respaldo. Ahora se guardan los dos (`motivoConRespaldo`).

- **D-194 · El Centro como agente de interfaz: referencias, no valores.** La
  Fase 1 se rechazó por no agéntica y por mezclarse con el Centro viejo. Ahora
  cada pregunta produce texto + bloques que el modelo elige, sobre cualquier
  módulo. El modelo no escribe valores en los bloques: escribe
  `fila:<tabla>:<uuid>` + columna, y el servidor lee el valor de las filas que
  las herramientas entregaron en ese turno. Lo que no se leyó no se enseña, y el
  enlace de cada ítem lo deriva el servidor de la tabla y pasa por
  `destinoValido`. Mismo cerebro que el chat (`prepararCerebro`, extraído sin
  cambiar el prompt del chat); hilo propio que no se guarda.

- **D-195 · Capacidades enchufables; mercado es una.** Lo que no vive en la
  base entra como capacidad registrada con su hidratador (`mercado`, `hoy`).
  Mercado usa Polygon (cotización + serie) y la suma de tus inversiones; sin
  llave enseña los tickers y dice que falta la fuente, nunca ceros.

- **D-196 · La superficie sustituye entera; recomendaciones con un clic.** Con
  el flag, `CentroAgente` reemplaza a `CentroPremium` (nada del armazón viejo),
  abre con «Hoy» y la captura rápida pasa al (+). Las recomendaciones se guardan
  como `coach_proposals` pendientes tras validar destino y cifras
  (`sanearRecomendacion`); escribir es siempre un clic de la persona. La revisión
  encontró —y se arregló— que un `foco` podía guardar un enlace fuera de la app.

- **D-197 · «Hoy» se valida sección por sección.** A algunas cuentas el Centro
  les enseñaba «No pude preparar tu día» sin saludo ni accesos directos: una sola
  sección inválida con sus datos reales (un título con `<`, un texto largo)
  tumbaba la pantalla entera. `validarPorSeccion` (compartida con los turnos del
  agente) deja caer solo la sección mala, con su motivo en el log.

- **D-198 · La IA encuentra sin que haya que ser exacto.** `graph_search`
  exigía el texto literal (`ilike '%texto%'`) y `consultar` exigía fechas, así
  que un libro o un hábito de hace meses, o una palabra sin acento, no aparecían.
  Migración 0076: `unaccent` + `sin_acentos`, `graph_search` por subcadena sin
  acentos o `word_similarity ≥ 0.4` (desde 3 letras) con índice de trigramas, y
  la RPC `buscar_en_todo` (security invoker: decide la RLS) sobre 20 tablas de
  catálogo. Herramienta `buscar` para el chat y el Centro —solo dominios
  autorizados, filas citables— y `consultar` sin fechas en tablas de catálogo.
  `graph_search` pierde además el `execute` de `anon`/PUBLIC (D-186/D-187).

- **D-199 · Por la mañana, el Centro abre con tu rutina.** Con el runtime
  encendido, cuando el arranque guiado tocaba (política, ventana, no visto hoy),
  se abre el Centro en su lugar y «Hoy» empieza por el bloque «rutina»: la rutina
  de ahora con sus hábitos pendientes, cada uno marcable con `toggleHabitToday`.
  Abrirlo registra «visto hoy» una sola vez por sesión (`startRitual`); reabrirlo
  con el botón no vuelve a registrar. Con el flag apagado, el arranque de siempre.

- **D-200 · Los movimientos son la verdad de una inversión.** `investment_movements`
  (aportación, retiro, rendimiento, valuación) y un trigger que mantiene
  `investments.principal/valuation/as_of` como resumen, para que ningún lector
  cambie. Sin `update` de movimientos. Relleno: cada posición existente arranca
  con una aportación y una valuación a su `as_of` (mismos números), en UNA sola
  sentencia: con dos, el trigger del primer insert reescribía el valor antes de
  que el segundo lo leyera. Migración 0077; alta atómica con `crear_posicion`.
  Un retiro o un borrado se rechazan si dejan la curva bajo cero en CUALQUIER
  fecha, no solo en la suya. **Despliegue:** la 0077 y el código van juntos; el
  código viejo escribe `principal/valuation` a mano y una posición creada o
  editada con él entre la migración y el deploy perdería esos números al primer
  movimiento. Tras el deploy se vuelve a correr el relleno (idempotente: solo
  toca posiciones sin movimientos).

- **D-201 · La curva se calcula en TS con la semántica del trigger.** Una
  valuación es el valor al cierre de su día; los flujos posteriores se le suman;
  el rendimiento sube el valor y no el capital. `CASOS_COMPARTIDOS` se prueba en
  node y en pgTAP. La global no convierte monedas: dice cuántas no suman.

- **D-202 · El Centro ve y propone; la persona guarda.** Capacidad
  «inversiones» (global, posición, movimientos) y bloque «propuesta_movimiento»
  anclado a una fila de `investments` leída en el turno. El monto es la única
  cifra del modelo en un bloque: la dictó la persona y la confirma. Se guarda por
  la misma acción que /investments. «mercado/portafolio» dibuja ahora la curva
  global, no el patrimonio neto.

- **D-203 · El Centro escribe en toda la app, siempre con Guardar.** Un
  registro puro (`domain/centro/escritura/registro.ts`) dice qué tablas,
  campos y operaciones son escribibles; es la lista blanca de escritura, como
  `TABLAS_CONSULTABLES` lo es de lectura. El modelo propone con el bloque
  «propuesta_cambio» (1–5 cambios, 10 por turno) tras pedir `esquema_de_tabla`;
  editar y borrar solo sobre filas leídas en el turno; `ai_domains` manda al
  proponer y al confirmar. Cada cambio válido se guarda en `coach_proposals`
  (`tipo = 'cambio'`, 0078) y la tarjeta solo lleva ids. `confirmarCambio`
  re-valida lo guardado, aplica las correcciones de la persona y escribe por la
  server action de la sección (adaptadores; su tipo rompe `tsc` si falta uno).
  Antes de escribir un editar/borrar compara la fila fresca con el `antes`
  leído al proponer, columna por columna; si cambió o desapareció, descarta la
  propuesta («Esta fila ya no existe o cambió…»). Tras escribir, relee y
  comprueba que el efecto ocurrió de verdad — una fila de solo lectura bajo RLS
  puede aceptar un update/delete de cero filas sin error —; si no, la propuesta
  vuelve a `pending` con «No tienes permiso para cambiar esto, o no se aplicó».
  `tasks.editar` aplica primero el cambio de estado, el que más probablemente
  falla. Los campos numéricos se redondean a 2 decimales al validar (columnas
  `numeric(_,2)`). La fila de auditoría lleva el id de la fila creada cuando la
  server action de la sección lo expone (tasks, notes; food_entries no).
  `profiles` y el resto de TABLAS_PROHIBIDAS no entran nunca (test). Entrega 1:
  `tasks`, `notes`, `food_entries`. Desvío del spec: los cambios pendientes NO
  salen en la barra del chat ni entre las sugerencias del Centro (ninguna de
  las dos sabe aceptarlos); quedan `pending` en la base y se pintan solo en su
  propia tarjeta de diff (`propuestaCambio`).
  Rondas de herramientas del Centro: 6; salida: 4000 tokens.

- **D-204 · El Centro conversa: confirma si duda, enseña lo que sabe y aprende
  solo, a la vista.** Respuestas de hasta 2000 caracteres y 6 bloques (6000
  tokens de salida). Bloque «confirmar_entendimiento» cuando la petición es
  ambigua, toca varias cosas, borra o interpreta: en ese turno no salen
  propuestas (regla pura en `parsearRespuesta`). «No es esto» en las tarjetas
  de cambio. Aprende en la conversación: cada turno lee un resumen de los
  últimos 30 días (propuestas guardadas y descartadas, campos corregidos,
  confirmaciones y malentendidos, de `coach_proposals` y `audit_log`) y puede
  escribir UNA preferencia con «recordar». **Rompe D-089 por decisión de la
  persona:** esa memoria entra sin clic, con `origin = 'centro'` (0079), caduca
  a los 90 días, no pasa de 20 (se va la más vieja del Centro), no duplica, se
  marca «Lo notó el Centro» en /intelligence/memory y entra al contexto como
  «Lo que el Centro ha notado (puede equivocarse)», nunca junto a lo que la
  persona dijo. Solo el Centro la escribe. Chips de capacidades al abrir, sin
  modelo: catálogo filtrado por dominios y franja, ordenado por uso
  (`ai.centro_chip`).
  De revisión: el tope de 20 es SOLO de las memorias `origin = 'centro'` — las
  de la persona no cuentan para él ni se tocan nunca, así lo deducido por el
  Centro jamás desplaza lo que la persona escribió. El resumen de resultados y
  el ranking de chips leen `audit_log`/`coach_proposals` ordenados por más
  reciente primero y RECIÉN DESPUÉS aplican el tope de filas, para no perder
  lo último por quedarse con filas viejas. Mientras un turno está en vuelo el
  Centro ignora un mensaje nuevo (`enVuelo`/`ocupado` en `ContextoDelAgente`):
  la tarjeta de confirmación, «No es esto» y los chips quedan inertes hasta
  que responde.

- **D-205 · El Centro entiende sin IA lo que es de manos, y deja a la IA lo que
  es de criterio.** Encargo de la persona: «para no quemar tokens de IA… consulta
  siempre al usuario si el entendimiento es correcto, dejamos a la IA para
  tareas de verdadero valor». Antes de cada turno, un intérprete PURO
  (`src/lib/domain/centro/interprete/`: `analizar` → `resolverAnalisis`) lee
  verbo, tabla (por los `sinonimos` que ahora lleva cada entrada de
  `ESCRITURA_POR_TABLA`, obligatorios por tipo), fechas, números con unidad y
  opciones por sinónimo; el servidor (`src/lib/centro/interprete/interpretar.ts`)
  solo LEE con la sesión: catálogo de proyectos/cuadernos, las filas nombradas
  (la misma `buscar_en_todo` + `tablaConsultable` que la herramienta `buscar`) y
  la caché `foods`. Cuatro salidas: cambios (la tarjeta `propuestaCambio`
  encabezada por «Entendí: …» y marcada «sin IA»), pregunta (¿en qué proyecto?,
  ¿cuál de estas tres?), «no lo encontré» (con «Pregúntale a la IA») y navegar.
  **Regla de oro: ante la duda, IA** — preguntas, análisis, consejo, textos de
  más de 300 caracteres, verbo que no está al principio, dos tablas, un
  obligatorio sin resolver (los macros de un alimento que no está en `foods`).
  **Los cambios del intérprete salen con EL MISMO contrato que el bloque
  `propuesta_cambio` del modelo** y entran por `proponerCambios`: heredan todas
  las barreras de D-203 sin código nuevo, y nada se guarda sin Guardar. «No es
  esto» en una tarjeta del intérprete descarta (malentendido de D-204) y le
  pasa a la IA la petición original (`modo: "ia"` en `/api/centro/turno`).
  Retro: `audit_log` `ai.centro_interprete` `{ salida, tabla, operacion }`; con
  `ai.centro_escritura` y `ai.centro_entendimiento` se mide el acierto. Aprender
  sinónimos de los rechazos queda fuera hasta ver datos reales.
  **E2 (hecha):** `projects`, `habit_logs` («marca el hábito meditar como
  hecho»), `reminders` («recuérdame la tarea X el jueves», con la acción nueva
  `createReminderOn`), `personal_goals`, `books`, `savings_goals`,
  `financial_goals`, `debts`, `assets`, `logbook` (aprendizaje) y
  `daily_reflections` (el check-in de hoy; lo que no se dice se conserva).
  Con ellas el registro gana `porDefecto` (el valor inicial del formulario),
  `etiquetas` («saldo 4500»), `refTitulo`, `crearCon`, `femenino` y `accion`, y
  `dictado` puede ser una ref (lo dictado es el NOMBRE de la fila). Una tabla
  que solo se nombra como destino, como lo dictado o como valor de otra («el
  proyecto a ACTIVO») ya no hace dudar entre dos tablas. Los upsert de cada
  sección piden la fila entera: editar lee la que hay y reenvía lo que no cambió.
  **E3 (hecha):** `journal_entries` («gasté 300 en comida», «cobré…»; solo
  crear, por `postTransaction`), `accounts`, `budgets`, `body_measurements`
  («peso 78 kilos»), `occupations` (tipo nuevo `hora`: «de 9 a 2» = 09:00–14:00),
  `comments` (en una tarea) e `identity_traits`. El registro gana `suelto`
  (el número sin unidad), `valoresPorSinonimo` («un GASTO» → expense) y
  `sinDictado`. Un verbo que ya dice la tabla hace del resto contenido:
  «gasté en COMIDA» no nombra la tabla de comidas. **Fuera, a propósito:**
  editar o borrar asientos (contabilidad: se corrige con reverso en /money),
  asignar personas (necesita el roster del espacio) y el perfil de identidad
  y de nutrición (formularios de una sola fila, sin nombre que dictar).

- **D-206 · Rediseño: negro, barra inferior con el Centro al medio, pestañas
  por sección.** Encargo de la persona (2026-10-18): tema negro «aesthetic,
  moderno, supersofisticado», homologado con el Centro, y claro si se elige.
  **Tema:** capa final «Noir» en `globals.css` que redefine los tokens (negro
  `#0a0a0b`, superficies `#131315`, bordes de un pelo, botón primario
  monocromo como el del Centro); `lifeos_theme` ahora es negro salvo que diga
  `light` (selector en Configuración → Apariencia). El Centro y el ritual
  siguen el tema de la app, no el del sistema. Movimiento según Emil Kowalski:
  curvas `--ease-out`/`--ease-drawer`, < 300 ms, `scale(0.97)` al pulsar,
  `@starting-style`, nada animado en acciones de teclado y
  `prefers-reduced-motion` respetado.
  **Navegación:** `BottomNav` con Home · Execution · **Centro** (un objetivo:
  manda `EVENTO_ABRIR_CENTRO`, el botón flotante `BotonCentro` se fue) · Money ·
  Desarrollo. Los submenús son ahora pestañas superiores (`SECCIONES`,
  `seccionDe`, `pestanaActiva` en `nav-items.ts`). El menú lateral solo guarda
  Configuración (y Salir).
  **Fuera de la interfaz, backend intacto:** las recomendaciones
  (`InsightSection` en ocho pantallas y los enlaces a /intelligence; el motor
  sigue y el Centro las usa como conocimiento), el chat de la esquina
  (`AiChatRail`), /reports, /execution/eisenhower y /graph (rutas vivas, sin
  enlace). «Sigue por aquí» sale de «Hoy»: esas secciones están en la barra.
  **La narrativa de «Hoy» sale de reglas** (`narrativaDeHoy`) y el turno «Hoy»
  del agente ya no llama al modelo.
  **Tiempo y planeación en una (`/time`; `/planning` redirige):** arriba la
  CARGA DEL DÍA (`cargaDelDia`): ocupaciones + tareas que vencen hoy o de
  impacto sin fecha + rutinas que tocan hoy (sin doble cuenta: una rutina
  ligada a una ocupación ya está en ella), contra la ventana de actividad, con
  margen del 20 % y un consejo por reglas. El objetivo es no saturarse, no
  llenar el día.

- **D-207 · Interfaz simple: Home = Hoy, Execution estilo Linear, y el Centro
  contesta consultas sin IA.** Encargo de la persona (2026-10-18): «que sea lo
  más simple y reduzca la fricción», Execution con «la mejor forma de
  trabajar» (eligió estilo Linear), Home = Hoy, consultas directas sin IA;
  Money no se toca. **Centro:** «dame la lista de cuadernos» iba al modelo y
  volvía sin la lista. Ahora `analizarConsulta` reconoce una petición ENTERA de
  lista (17 colecciones: cuadernos, notas, proyectos, tareas con filtros hoy/
  vencidas/bloqueadas/hechas, hábitos, rutinas, libros, metas, ahorros, deudas,
  cuentas, agenda, recordatorios, rasgos, presupuestos, comidas, aprendizajes)
  y la lee con la misma `tablaConsultable` + RLS que la herramienta del
  modelo; ante cualquier palabra de más, sigue la IA. Componentes nuevos del
  Centro, también para el modelo: `progreso` (actual/meta) y `agenda` (por
  hora). El prompt pide contestar información con bloques, no solo texto.
  **Home:** tu una cosa, tu día (`cargaDelDia`), rutinas de hoy, lo que vence,
  recordatorios y lectura; sin dinero ni KPIs repetidos. **Execution:** vista
  Lista por defecto (agrupada por estado, icono de estado que cambia el estado,
  prioridad en barras, fecha corta que avisa, captura con Enter, detalle en
  panel lateral); vistas ofrecidas Lista y Tablero; la cartera es una lista
  con anillo de avance. **Pulido:** el objetivo de la barra abre el Centro aunque
  su anfitrión no haya montado; fechas sin año del año en curso (`fcorta`);
  fuera de la vista los códigos de requisitos (BR-/FR-) y avisos sin valor.

- **D-208 · Execution rediseñado para el iPhone: marcar sin preguntar, con
  «Deshacer».** Encargo de la persona (2026-10-24): rediseño total de
  /execution, moderno, «diseño Emil Kowalski»; lo usa sobre todo desde el
  iPhone para marcar y revisar, y para planear proyectos con varias tareas.
  **Portada:** pulso del espacio (para hoy · vencidas · en curso) y tarjetas
  de proyecto con anillo y UNA línea de lo más urgente; borradores y pausados
  aparte, cerrados plegados; estado, meta y borrar en una hoja del «⋯».
  **Lista:** el círculo avanza un paso (`siguientePaso`: Sin empezar →
  Trabajando → Hecho; la máquina de estados no deja saltar ni volver), también
  deslizando la fila a la derecha; mantener el círculo abre todos los estados.
  **«Deshacer» es esperar, no revertir:** lo hecho no vuelve en el servidor,
  así que el cambio se pinta al instante y se guarda a los 4 s; la fila se
  queda en su grupo mientras tanto (`retenidas`), los toques seguidos se
  encadenan, al ocultar o salir de la página se guarda ya, y una lista nueva
  del servidor no pisa lo pendiente. **Captura en lenguaje natural sin IA**
  (`interpretarCaptura`): hoy, mañana, pasado, día de la semana, d/m, alta/
  media/baja y «!» al final; las fichas dicen lo entendido antes de Enter.
  **Detalle en una hoja** (cajón con arrastre y velocidad en el teléfono,
  panel en escritorio): propiedades que se guardan al cambiarlas, subtareas
  con su captura, notas, personas, archivos, hilo; borrar manteniendo
  presionado. Vistas ofrecidas: Lista, Tablero, Calendario (+ Hilo en equipo).
  Errores y confirmaciones como avisos. Nada del backend cambió.

- **D-209 · La Lista es un árbol; filtrar con fichas, buscar en su pantalla.**
  Encargo de la persona (2026-10-24): los filtros y la búsqueda «no encajan ni
  sirven bien», y la vista por defecto debe agrupar por tarea principal con sus
  subtareas, hasta tres subniveles. **Árbol** (`construirArbol`, arbol.ts):
  cada tarea principal con sus subtareas debajo, línea guía y «3/5 ⌄» para
  plegar (instantáneo; se recuerda por proyecto); más allá del tercer subnivel
  solo un «+N» que abre el detalle. Al pie de cada rama, «Añadir subtarea»;
  deslizar una fila a la izquierda la abre bajo cualquier tarea. Lo hecho se
  pliega solo («2 hechas»; principales cerradas a «Hechas» al final) en vez de
  ser un filtro. Al cerrar la última subtarea, un aviso propone cerrar la
  principal (`caminoA` recorre los pasos que pida la máquina de estados).
  **Filtrar ≠ mostrar:** fichas excluyentes bajo las pestañas (Todo · Mías ·
  Hoy · Vencidas · Semana, con su cuenta), que son formas de los filtros de
  siempre (`filtrosDeRapido`), así Lista, Tablero y Calendario filtran igual;
  al filtrar, el padre queda atenuado como contexto («1 de 2») y solo salen
  las hijas que coinciden. La hoja «Mostrar» (⋯): agrupar por tarea, estado,
  fecha o nada; ordenar manual, fecha o prioridad; ver lo hecho; prioridad y
  personas al final. Ficha, forma y plegado viajan en una cookie por proyecto
  que lee el servidor: con almacenamiento del navegador la lista saltaba al
  hidratar. **Buscar** abre una pantalla propia (montada e inerte para que
  Safari saque el teclado en el mismo toque): sin acentos, títulos y notas,
  con la ruta del padre y el círculo para marcar; vacía, lo reciente.
  **Guardado de estados por `/api/execution/estado`** (fetch con `keepalive`,
  todos los pasos en una petición): con Server Actions, Next las manda de una
  en una y al salir de la app lo que seguía en cola se perdía (verificado:
  tareas que quedaban en «Trabajando»). La lógica de un paso vive en
  `lib/data/estado-tarea.ts` y la comparten setTaskStatus y la ruta. La
  captura ya no se bloquea mientras el servidor contesta (se encolan). La barra
  de vistas deja de ser fija: era una tercera franja fija y se escondía bajo
  las pestañas de la sección.

- **D-210 · La IA del Centro actúa: DeepSeek, acceso directo con barandillas.**
  Encargo de la persona (2026-11-30): la IA «se sentía como tonta»; tiene que
  ser una réplica suya en acciones y un coach personal («directo pero cálido»).
  Spec `docs/superpowers/specs/2026-11-30-centro-ia-deepseek-design.md`.
  Detrás de `CENTRO_IA_DEEPSEEK=1` + `DEEPSEEK_API_KEY` (y el Centro-agente,
  `AGENTIC_CENTER_RUNTIME`). **Un solo agente con herramientas nativas**
  (`lib/centro/ia/turno.ts`, formato OpenAI de DeepSeek, `deepseek-flash`
  verificado en api-docs el 2026-12-01): el JSON de bloques de D-194 se queda
  para el camino viejo. **Lectura directa** por `agente_consultar` (0081):
  SELECT libre, `security invoker` (la RLS de la persona), `stable` (plpgsql no
  escribe), 4 s, 200 filas, filtrado antes en `domain/centro/ia/sql.ts`.
  **Escritura directa con barandillas** (`domain/centro/ia/barandillas.ts`):
  `TABLAS_PROHIBIDAS` + las del agente nunca, columnas protegidas, reglas que
  la base no garantiza (transiciones de tareas, D-200), y cada acción en
  `agente_acciones` con la fila de antes y las hijas de la cascada para
  **Deshacer siempre**. **Contra la recomendación** (adaptadores por tabla), por
  decisión de la persona. **B → A:** crear/editar directo; borrar y dinero
  preguntan hasta 5 aprobaciones seguidas por `tabla:operacion`; deshacer o
  rechazar vuelve a preguntar. **Rompe D-108 a conciencia:** la IA ve y toca
  todo lo que la persona ve, también filas de otros miembros de sus espacios,
  y eso viaja a DeepSeek (decisión de la persona). `ai_domains` sigue mandando.
  **El hilo lo guarda el servidor** (`ai_chat_messages.kind`); el `historial`
  del cliente se ignora. **El coach escribe en el Centro**, con DeepSeek: un
  mensaje no leído se sustituye en vez de apilarse, y su push solo sale con
  `notification_prefs.coach_push` (apagado). **Tarjetas fijadas**
  (`centro_tarjetas`): una consulta guardada que se recalcula al abrir.
  **Internet** con `/v1/tools/search` y `/v1/tools/fetch` de DeepSeek (la
  misma llave). **Modo desarrollador** solo para `DESARROLLADOR_EMAIL`: manual
  generado en `prebuild` (`scripts/manual-app.mjs`: rutas, variables,
  decisiones, código sin usar), nota semanal los lunes, y `sugerencias_app`
  que `pnpm sugerencias` vuelca a `docs/SUGERENCIAS_IA.md` para Claude Code.
  `IA_PROVEEDOR=deepseek` desvía también los demás `generateJson`.
  **Nunca se ha visto una respuesta real de DeepSeek**: ver antes de encender.
- **D-211 · La app abre en el Centro, de una vez.** (2026-12-02) Con
  `AGENTIC_CENTER_RUNTIME`, el Centro se abre **siempre** al empezar la visita
  por `/` o `/home`, sea cual sea `nav_mode` (decisión de la persona); sin el
  flag, D-166 intacto. Los enlaces directos y la mitad de una visita siguen sin
  taparse. **Sin doble salto:** el layout decide con solo cabeceras, antes del
  límite de Suspense, y su `fallback` es `CentroEsqueleto` (la misma geometría
  que el Centro), así el primer HTML ya trae el Centro y Home nunca asoma.
  `RitualGate` carga `cargarInicioCentro()` (`src/lib/centro/inicio.ts`: «Hoy»,
  chips e hilo de la IA, en paralelo) y el Centro se hidrata con eso sin pedir
  nada. Las sugerencias esperan como mucho 2,5 s; si tardan, siguen con
  `after()` (la franja ya se reservó). Abierto con el botón: un solo `fetch` a
  `/api/centro/inicio` (antes tres) y entrada animada `.ag-entra`. La animación
  de pantalla `nx-entra` ya no toca `.ag-shell`: fundía el Centro desde 0 y se
  veía Home a través. Medido en local (Chromium, 390×844): ningún fotograma con
  Home visible, el Centro llega con contenido y sin indicador de carga.
- **D-212 · «Siempre el Centro» también en la app instalada.** (2026-12-03)
  D-211 no abría el Centro en el iPhone: la marca de visita era una cookie de
  sesión, e iOS la conserva días en la app instalada, así que el servidor nunca
  veía una visita nueva. Ahora la cookie dura `MINUTOS_DE_VISITA` (15) sin
  actividad y se renueva en cada petición. Solo un documento HTML empieza
  visita (un fetch o un prefetch ya no se la lleva), y `/` tampoco, porque solo
  redirige y dejaba a `/home` sin la marca. Al volver del segundo plano
  (`visibilitychange`) tras 15 min o más oculta, `RitualHost` abre el Centro: una
  app que sale del fondo no pide nada al servidor. Reglas puras en
  `domain/centro/apertura.ts` (`marcaDeVisita`, `vuelveComoVisitaNueva`).

- **D-213 · Deudas: lo aportado, lo que falta y su curva.** (2026-12-03) Una
  deuda era un número (`debts.balance`) que se sobreescribía; los pagos ya
  existían como gastos con `journal_entries.debt_id` (ADR-016) pero `/debt` no
  los mostraba. Ahora: **los pagos siguen en el ledger** (decisión de la
  persona: así no se cuenta dos veces y entran al presupuesto); «Registrar
  aportación» en la deuda crea ese gasto con `postTransaction` (categoría
  «Deudas»). Migración 0082: `debts.original_amount` y `started_on` (NULL en
  las viejas: el original se deriva como saldo + pagos − ajustes, que cuadra)
  y `debt_adjustments` para lo que SUBE una deuda (cargos, intereses) o la
  corrige; un trigger aplica cada ajuste a `balance`, sin bajar de 0. Editar
  el saldo a mano deja un ajuste. Lo que el original dice de más se pagó antes
  de registrarla y cuenta como aportación. `/debt/[id]`: saldo restante,
  avance, curva (historia en escalón + proyección punteada que responde al
  pago mensual) y la lista de aportaciones y cargos; `/debt` suma todas en una
  curva y dice cuándo quedas libre pagando el mínimo. Cálculo puro en
  `src/lib/domain/money/curva-deuda.ts`.

- **D-214 · Execution: arrastrar de nivel, capturas que confirman, hoja
  homologada; notas con renglones vacíos y herramientas; Centro sin historial a
  la vista.** (2026-12-16)
  - **Arrastrar.** Mantener pulsada una fila del árbol (~0,4 s con el dedo;
    con ratón, mantener o pulsar y mover) la levanta: arriba/abajo elige el
    hueco y a los lados el nivel (subtarea de la de arriba o vuelta a
    principal). Una línea marca dónde y en qué nivel cae; al soltar hay
    «Deshacer». Regla pura en `domain/execution/arrastre.ts` (nunca más hondo
    que hija de la de arriba ni menos que la de abajo, nunca dentro de su
    rama); el gesto en `execution/ui/useArrastre.ts`, que bloquea el
    `touchmove` para que Safari no desplace la página. Persiste con
    `BoardApi.moveTask` (setTaskParent + reorderTasks), sin migración. El orden
    «manual» del árbol desempata por id, como `sortTasks`.
  - **Capturas.** Con texto, «+» se acompaña de «Añadir»; al crearse dice
    «Guardando…» y luego «Tarea/Subtarea añadida» con ✓, y la fila nueva
    destella. Tocar fuera con texto escrito LO GUARDA (Recordatorios del
    iPhone): antes se quedaba en el campo sin guardarse y parecía añadido. Una
    principal que cae fuera de la vista avisa «Tarea añadida al final · Ver».
  - **Hoja homologada.** Subtareas con las mismas filas que el árbol (cuenta de
    lo que cuelga y flecha para entrar, captura como última fila);
    Responsables, Dependencias y Archivos dejan las casillas y los botones
    «Guardar…»: filas tipo Ajustes que se guardan al tocar. Comentarios con el
    mismo vestido. Las notas de la tarea se guardan también al dejar de
    escribir y al cerrar la hoja.
  - **Notas (Notebooks).** `parseNote` descartaba toda línea en blanco y los
    renglones vacíos se perdían al cerrar la nota. Ahora cada renglón vacío es
    un párrafo vacío que se escribe como "" (dos líneas en blanco más); lo
    guardado antes no cambia. Herramientas como Notas del iPhone
    (`HerramientasNota.tsx`): «Aa» (Título, Encabezado, Subencabezado, Cuerpo,
    Monoespaciado, Cita), B·I·U·S, casillas, viñetas, numerada y
    deshacer/rehacer. **No contradice D-156:** no se ancla al teclado. Va fija
    sobre la barra inferior y en pantallas táctiles se esconde mientras se
    escribe; al bajar el teclado aparece y actúa sobre la línea donde quedó el
    cursor, como el panel «Aa» del iPhone, que sustituye al teclado. Con
    ratón, siempre visible.
  - **Centro.** La conversación guardada ya no se pinta al abrir: el Centro
    abre con «Hoy» y lo anterior se ve solo con «Historial» («Ocultar
    historial» la vuelve a esconder). El modelo la sigue recibiendo.
  - **Campana fuera.** Se quitó `NotificationsBell`/`NotificationsMenu` de la
    barra superior: el Centro ya avisa. `loadUnreadNotifications` sigue en
    `lib/data/notifications.ts` para quien la necesite.
- **D-215 · Boards de proyecto: la página de trabajo de una tarea.**
  (2026-12-16) Pedido: «crea Boards por proyecto vinculados a tareas… como los
  de Notion, con la IA DeepSeek… exportar en Excel, CSV o PDF». Aclarado: es
  una **página de trabajo** (bloques), no la vista Board/kanban de Notion; y
  **sin imágenes de la web**.
  - **Modelo.** `project_boards` (0083): un board por tarea como máximo
    (índice único parcial), nombre heredado de la tarea, bloques en un solo
    `jsonb` que se lee y se escribe entero, como una nota. Acceso = el de las
    tareas (`has_project_access` lee, `can_edit_project` escribe); la tarea
    tiene que ser del mismo proyecto; un board no se muda de proyecto; borrar
    la tarea deja el board con `task_id = null`. `version` evita que un
    guardado viejo pise uno nuevo (dos pestañas): el editor ofrece recargar.
  - **Bloques** (`board-bloques.ts`, puro y probado): texto, título,
    subtítulo, cita, destacado, lista, numerada, casillas, separador, tabla y
    gráfica (barras, líneas, área, pastel; columna 0 = etiquetas, el resto
    series). UN saneador para las tres entradas —persona, IA, base—.
    Editor al estilo Notion: Enter abre bloque, «/» en vacío abre el menú,
    atajos Markdown, asa ⋮⋮ para subir/bajar/duplicar/convertir/borrar (con
    Deshacer). Se guarda solo (0,8 s) y al salir.
  - **IA.** `pedirBloquesIa` usa `generarJsonDeepSeek` con el contexto de la
    tarea (notas, subtareas) y del board, y **no escribe**: propone, la
    persona ve la vista previa e inserta. «Investigar en la web» (apagado por
    defecto) le da `buscar_en_web`/`leer_pagina`. Solo exige
    `DEEPSEEK_API_KEY`, no `CENTRO_IA_DEEPSEEK`.
  - **Exportar.** CSV (tablas y datos de gráficas; BOM para Excel), Excel
    `.xlsx` propio sin dependencias (`lib/domain/export/xlsx.ts`: zip
    «stored» + SpreadsheetML; hoja «Board» con todo y una hoja por tabla) y
    PDF por la impresión del navegador sobre una copia de solo lectura fuera
    del armazón de la app.
  - **Vista «Boards»** en el proyecto (tarjetas); el selector de vistas se
    desliza de lado si no cabe junto a la lupa. Paleta de gráficas: la
    categórica validada (8 tonos, orden fijo), clara al imprimir.
- **D-216 · Boards: imágenes de la galería y pizarra con flechas.**
  (2026-12-16) Pedido: «imágenes desde galería y el tamaño se ajusta; flechas
  y bloques como un Whiteboard y OneNote». La persona eligió la opción 1: la
  página sigue siendo de bloques y se añade un bloque **Pizarra** (lienzo
  libre); no todo el board libre, ni dos tipos de board.
  - **Imágenes.** Bucket privado `board-images` (0084), ruta
    `{board_id}/{archivo}`, acceso heredado del board (pgTAP 0053). El
    navegador re-codifica cada foto (≤ 2000 px, WebP o JPEG sobre blanco en
    Safari) antes de subir: nada de HEIC ni SVG en el bucket. Se ven con URL
    firmada (12 h): el servidor firma todas al abrir el board; lo recién
    subido se ve desde memoria mientras llega la suya. `img-src` admite SOLO
    nuestro host de Supabase. Bloque «Imagen»: ancho en % de la página
    (tiradores a los lados o 25/50/75/100 %) y pie de foto. Borrar el board
    borra sus fotos; quitar un bloque no (para que «Deshacer» funcione).
  - **Pizarra.** Coordenadas lógicas de 1000 de ancho, pintadas con zoom
    (ajuste al ancho, mínimo 60 % al editar; ±, pellizco y pantalla completa,
    que va en un portal a `<body>` porque un ancestro con `transform`
    atrapaba el `fixed`). Cajas, redondeadas, óvalos, rombos, notas, textos
    e imágenes; colores de la paleta validada. Flechas de borde a borde
    (`extremosDeFlecha`, puro y probado) que siguen a los elementos; se crean
    arrastrando el conector o con «Flecha →» y tocando el destino; punta,
    doble punta o línea, y etiqueta. Lo nuevo nace en un hueco libre cerca
    del centro visible. Mover y redimensionar viven en un borrador y se
    entregan al soltar: un guardado por gesto.
  - **IA.** Puede proponer una pizarra (diagrama de flujo, mapa, proceso)
    con elementos y flechas; lo que llegue sin coordenadas se acomoda en
    rejilla. Nunca imágenes.
  - **Exportar.** El PDF las incluye; Excel/CSV cuentan la pizarra como
    texto (elementos y «A → B»).
  - **Pellizco (2026-12-16, después de #93).** El primer pellizco no servía en
    el teléfono: el navegador se quedaba con el gesto (acercaba la página y
    cancelaba los punteros) y una caja bajo un dedo se tragaba el toque. Ahora
    va con eventos táctiles nativos sobre el marco (`touch-action: pan-x
    pan-y`, `preventDefault` con dos dedos, `gesturestart` de Safari
    anulado): el punto entre los dedos se queda bajo los dedos, mover los dos
    dedos desplaza, y si un dedo había empezado a arrastrar una caja, el
    arrastre se cancela. En la PC, el pellizco del trackpad (rueda + Ctrl)
    hace lo mismo. Zoom de 25 % a 300 %. El alto del marco sale del zoom
    automático, no del manual: si creciera al acercar, no podría desplazarse
    y lo pellizcado se escaparía.
- **D-217 · Boards: hoja de cálculo tipo Excel.** (2026-12-16) Pedido: «una
  hoja de cálculo tipo Excel». Un bloque nuevo, «Hoja de cálculo»; la «Tabla»
  (D-215) se queda como está: una tabla de texto al estilo Notion, sin
  fórmulas. Cuentas → hoja; datos sueltos → tabla.
  - **Motor propio y puro** (`hoja-calculo.ts`, ~30 pruebas), sin librería:
    fórmulas con «=», referencias A1/$A$1/rangos, precedencia de Excel
    (-2^2 = 4), errores de Excel (#¡DIV/0!, #¡REF!, #¡CIRC!…), y ~28 funciones
    con nombre en español o inglés (SUMA, PROMEDIO, SI, SUMAR.SI, CONTAR.SI,
    REDONDEAR, SI.ERROR…). Separador «;» o «,». Al guardar la celda la
    fórmula se normaliza como Excel (`=sum(b1:b2)` → `=SUMA(B1:B2)`).
    Cálculo perezoso con memoria; los ciclos dan #¡CIRC!, no cuelgan.
  - **Se guarda lo escrito, no lo calculado**: `celdas` por clave «B3»,
    `estilos` (negritas, formato número/moneda/porcentaje/texto, alineación),
    `anchos`. «$1,200» y «15%» se leen como número con su formato deducido;
    «007» se queda texto. Límites: 40 columnas, 1000 filas, 20 000 celdas.
  - **Se porta como Excel**: escribir reemplaza, F2/doble clic/segundo toque
    edita, Enter ↓ / Tab →, flechas, Mayús amplía, Ctrl+flecha al borde,
    Supr limpia, Ctrl+Z/Y/B/A/D; barra de fórmulas; tocar celdas mientras se
    escribe una fórmula mete su referencia (arrastrando, un rango);
    sugerencias de funciones; Σ autosuma; tirador de relleno (fórmulas
    desplazadas, series 1, 2 → 3…); copiar/pegar con Excel y Sheets (TSV;
    lo copiado aquí pega fórmulas desplazadas, lo de fuera, valores);
    insertar/borrar filas y columnas ajustando referencias como Excel;
    ancho de columna arrastrando; suma/promedio/cuenta del rango.
  - **Exportar**: el .xlsx lleva las fórmulas de verdad (traducidas a como
    Excel las guarda: inglés y comas), el valor ya calculado, formatos y
    `fullCalcOnLoad`; CSV y PDF, los valores. La IA puede proponer una hoja
    con fórmulas (presupuestos, cotizaciones).
  - De paso: la pizarra ya no borra su caja elegida si se pulsa Supr con el
    foco en otro bloque; el aviso «X insertado» decía «Tabla insertado».
- **D-218 · Tareas: niveles como MS Project, estados con vuelta atrás, la
  principal arranca con sus subtareas; arrastre corregido; gráficas desde la
  hoja.** (2026-12-16)
  - **Sangría y negritas.** Las subtareas nunca entraron: el CSS suponía
    22 px por nivel pero la fila no los aplicaba (solo se veía una línea
    fina). Ahora cada nivel entra `--xr-sangria` (24 px), la principal va en
    negritas y la que tiene subtareas en seminegritas, como las tareas
    resumen de MS Project. Las listas planas (por estado/fecha) sin sangría.
  - **Vuelta atrás (cambia BR de «lo hecho no vuelve»).** Hecho → Trabajando
    o Sin empezar («Reabrir»); Cancelada → Sin empezar; Trabajando/Bloqueada
    → Sin empezar. Sigue prohibido SALTAR hacia delante (Sin empezar → Hecho).
    El menú del círculo separa lo que va hacia atrás. `completed_at` se
    limpia al reabrir.
  - **La principal depende de sus subtareas.** Si una subtarea empieza (o se
    termina), la principal Sin empezar/Reprogramada pasa sola a Trabajando;
    si una se reabre, la principal Hecha vuelve a Trabajando. Sube por la
    cadena. En el servidor (`arrancarPadre`, en los tres caminos: menú/
    círculo, ✅ en el hilo y automatizaciones) y en pantalla al instante,
    con un solo «Deshacer» para las dos. Bloqueada y Cancelada no se tocan.
    No se cierra la principal sola: eso sigue siendo la propuesta «¿La
    cierras también?».
  - **Arrastre.** En la app se desplaza `<body>`, no la ventana: el arrastre
    medía con `window.scrollY` (siempre 0), así que si la página se movía la
    línea quedaba lejos y el desplazamiento automático en los bordes nunca
    funcionó. Ahora usa el contenedor que de verdad se desplaza, se recalcula
    al desplazarse, y la línea se pinta donde cae la tarea (pegada a la fila
    de abajo si queda a su nivel), no siempre bajo la de arriba.
  - **Gráficas desde la hoja.** Botón «Gráfica» con las celdas elegidas
    (primera columna = etiquetas, primera fila = nombres si es texto). Viven
    en la hoja y leen su rango en cada dibujo: cambiar un número la
    redibuja; insertar/borrar filas mueve el rango como una fórmula. Hasta 6
    por hoja; van en el PDF, no en el .xlsx.
- **D-219 · La hoja de cálculo, simple.** (2026-12-16) La de D-217 imitaba la
  selección de Excel (celda activa, rangos, tirador, barra de fórmulas,
  teclado propio) y en el teléfono se trababa: no dejaba elegir celdas. La
  persona solo quiere sumar, restar y multiplicar. Ahora cada celda es un
  campo de texto normal (lo táctil lo hace el navegador): se toca y se
  escribe; enfocada muestra la fórmula, fuera el resultado; se guarda al
  salir. Una barrita = + − × ÷ SUMA ) aparece al escribir para no buscar
  símbolos en el teclado. Enter baja (y en la última fila abre otra); pegar
  varias celdas de Excel se reparte. Filas/columnas por el menú de su
  cabecera. El motor, el formato guardado, la exportación y las gráficas no
  cambian; se quitaron la selección por rangos, el tirador, la barra de
  formato y Ctrl+Z propio.
- **D-220 · Zoom en la hoja de cálculo.** (2026-12-16) Botones − / % / +
  (60 %–200 %; tocar el % vuelve a 100 %) y pellizco con dos dedos sobre las
  celdas, que deja quieto el punto entre los dedos y no acerca la página
  (`touch-action: pan-x pan-y`; un dedo sigue desplazando). Todo el tamaño
  sale de `--hc-z`; durante el pellizco se cambia en el DOM sin re-render.
  Es del dispositivo (localStorage), no se guarda en la hoja. Al escribir en
  el teléfono la letra no baja de 16 px, para que iOS no acerque la página.
- **D-221 · La hoja recupera formato y selección, sin trabarse.** (2026-12-16)
  La persona pidió de vuelta elegir columnas y rangos, ancho y alto, ajustar
  texto y negritas. Se mantiene lo de D-219 (tocar una celda = escribir) y se
  añade encima:
  - Tocar la letra de una columna (o el número de una fila) la elige entera;
    tocarla otra vez abre insertar/borrar/«Ancho normal». Su borde se
    arrastra (ratón o dedo) para el ancho o el alto; si es parte de varias
    elegidas, cambian todas.
  - Rangos: con el ratón arrastrando o con Mayús. En el teléfono, el botón
    «Seleccionar» cambia el dedo de escribir a elegir (arrastrar; tocar
    letras/números suma columnas/filas); «Listo» vuelve a escribir. Cerca de
    la barra de abajo la hoja (o la página) se desplaza sola.
  - Barra de formato: Negritas (Ctrl+B), Ajustar texto (la fila crece con el
    texto; Alt+Enter, renglón nuevo), Ancho −/+, Alto −/+. Actúa sobre lo
    elegido o sobre la celda que se escribe, sin cerrar el teclado.
  - Barra de estado de alto fijo: = + − × ÷ al escribir; si no, lo elegido,
    Suma/Promedio y «Borrar». Alto fijo a propósito: cualquier barra que
    aparece o crece empuja la hoja y la celda se mueve bajo el dedo/ratón
    (fue lo que dejaba la selección una fila corta).
  - Modelo: `EstiloCelda.w` (ajustar) y `DatosHoja.altos` (por índice de
    fila), saneados y movidos al insertar/borrar filas. Ctrl+C copia lo
    elegido como texto de Excel; Supr lo borra.
  - Pendiente: el .xlsx lleva negritas pero aún no ajustar texto, anchos ni
    altos.
- **D-222 · La animación de entrada ya no deja un `transform` puesto.**
  (2026-12-16) `.nx-contenido > *` entraba con `nx-entra … both`, y `both`
  dejaba `transform: translateY(0)` para siempre. Un transform hace del
  contenedor la referencia de todo lo `position: fixed` de dentro, así que con
  la página desplazada los menús (p. ej. «Añadir bloque» de un board en el
  teléfono) salían miles de px fuera de la pantalla. Ahora `backwards`: igual
  a la vista, sin rastro al terminar. Arregla de una vez lo que antes se
  esquivaba con portales (Pizarra a pantalla completa).
- **D-223 · Los gastos se anotan cuando hay tiempo, y cada uno cae en su quincena.**
  (2026-12-19) Primer paso hacia el análisis del comportamiento de gasto: sin
  captura completa no hay análisis. La persona olvida registrar a tiempo; la
  solución no es un recordatorio sino poder anotar después con la fecha real.
  - Formulario de Money: fecha del movimiento (hoy por defecto, sin futuras),
    con «Cae en: Quincena N · …» debajo; categoría obligatoria en los gastos
    (de la lista o escrita nueva, que entra a `categories`); «Guardar y otro»
    deja abierto el formulario con la misma fecha, cuenta y tipo.
  - `postTransaction`: el «hoy» por defecto es el de la zona de la persona
    (antes UTC: de noche en México el gasto saltaba al día siguiente, y el 15
    a la quincena siguiente); rechaza fechas futuras y gastos sin categoría.
    La reversión también fecha en la zona de la persona.
  - Centro (intérprete D-205): sin «Otros» por defecto. Reconoce una categoría
    de la persona dentro de lo dicho («ayer gasté 250 en el super» → Súper,
    fecha de ayer); si no, pregunta «¿En qué categoría?» con las 6 más usadas;
    sin categorías guardadas, pasa a la IA. La tarjeta dice en qué quincena cae.
  - Fuera: recordatorios, importar del banco, editar gastos guardados,
    reclasificar los viejos sin categoría (el análisis los mostrará aparte).
- **D-224 · Pestaña «Análisis» en Money: el comportamiento de gasto, esté o no en el presupuesto.**
  (2026-12-19) Segundo paso tras D-223. `/money/analisis`, entre Presupuesto e
  Inversiones; el Centro llega con «llévame a análisis». Lee el ledger (todos
  los gastos); el presupuesto solo dice qué queda fuera de él. Todo sale de
  `analizarGasto` (puro, sin IA, `src/lib/domain/money/analisis-gasto.ts`).
  - Unidad: la quincena de calendario (D-076), navegable con `?q=`.
  - «De costumbre» = promedio de hasta 6 quincenas previas, contando solo desde
    la quincena del primer gasto (antes no había registro: no son ceros). En
    la quincena EN CURSO se compara al mismo día (cada previa cortada al día k):
    comparar 4 días contra quincenas completas siempre decía «gastas menos».
    La proyección («a este paso cerrarías en…») sí se compara con una quincena
    completa. Con menos de 3 quincenas de historial se avisa que es orientativo.
  - Vistas: total y ticket; contra costumbre; a este paso; quincena por
    quincena; por categoría (con su costumbre y si está en el presupuesto);
    lo que se repite (mismo concepto 3+ veces en la ventana, ≈ por quincena);
    cuándo (tramo de la quincena y día de la semana, en toda la ventana);
    consumo vs pago de deudas y por persona; fuera del presupuesto.
  - Gastos sin categoría (anteriores a D-223) salen como «Sin categoría» y se
    dice cuánto suman.

- **D-225 · Categorías de gasto: lista desplegable y subcategorías de lo no planeado.**
  - D-223 cambió la lista de categorías por un campo de texto con sugerencias
    (datalist); en el teléfono las sugerencias casi no se ven y la lista «había
    desaparecido». Vuelve a ser un `<select>`.
  - La lista tiene dos grupos: «Del presupuesto» (categorías con línea en
    Presupuesto) y «No planeado» (todas las demás: sus subcategorías), más
    «+ Agregar concepto no planeado…», que abre un campo para escribirlo.
  - Sin migración: un gasto es no planeado porque su categoría no tiene línea
    en el presupuesto, el mismo criterio que ya usa Análisis. Si mañana se crea
    la línea, esos gastos pasan a planeados (los presupuestos no guardan
    historia: `period = 'current'`).
  - Lo escrito al agregar se compara sin acentos ni mayúsculas contra lo que ya
    existe («medico» → «Médico») para no partir el análisis en dos.
  - Análisis: «Fuera del presupuesto» pasa a «No planeado», desglosado por
    subcategoría.

- **D-226 · Reversar anula el par; y se puede eliminar un registro.**
  - Error: al reversar, el original quedaba `Reversed` y la reversión `Posted`
    con las líneas invertidas. Los saldos ignoran lo `Reversed` pero sumaban la
    reversión: el dinero se devolvía dos veces (cuenta 1000, gasto 500, reverso
    → 1500). Gasto y presupuesto no se veían afectados (la reversión de un
    gasto suma 0 de gasto); saldos de cuenta, patrimonio y transferencias sí.
  - Ahora original y reversión quedan los dos `Reversed`: un par que se anula.
    La migración 0085 corrige las reversiones ya hechas (solo datos).
  - No se puede reversar dos veces (doble clic) ni reversar una reversión.
  - **Eliminar** (pedido por la persona; deja sin efecto la regla «un
    movimiento publicado no se elimina»): borra el registro como si no se
    hubiera anotado. Si era pago de deuda vivo, el monto vuelve a la deuda; si
    tiene reversión, o es una, se borra el par. Queda en `audit_log`.
