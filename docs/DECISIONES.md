# Registro de decisiones

Decisiones de diseño y desviaciones respecto al diseño original del proyecto (ver D-012) y al
encargo. Cada entrada tiene un identificador estable `D-NNN`; si una decisión
cambia, se marca como _Sustituida por D-MMM_ en lugar de borrarla.

**Estado:** `Aceptada` (aplicada), `Propuesta` (pendiente de validación por el responsable del
proyecto), `Sustituida`.

---

## Fase 0 — Preparación

### D-001 · Nombre del producto: «esclerosismedicion»

- **Contexto:** el encargo pide renombrar el prototipo original como _esclerosismedicion_, pero
  sigue describiendo una cabecera con el logotipo del prototipo.
- **Decisión:** el identificador técnico es `esclerosismedicion` (paquetes `@esclerosismedicion/*`,
  base de datos, contenedores). El texto de marca visible sale del fichero de literales del
  frontend, con valor por defecto «esclerosismedicion», y el logotipo es un _placeholder_ en
  `assets/branding/` sustituible sin tocar código.
- **Estado:** Aceptada (validada por el responsable del proyecto, 2026-12-09).

### D-002 · Raíz del repositorio

- **Contexto:** el encargo dibuja el monorepo bajo el directorio del prototipo original.
- **Decisión:** la raíz es el directorio actual `esclerosismedicion/`; la estructura interna
  (`apps/`, `packages/shared`, `docker/`, `docs/`, `e2e/`) es la del encargo.
- **Estado:** Aceptada.

### D-003 · TypeScript 6.0.x en lugar de 7.x

- **Contexto:** la última versión estable es TypeScript 7.0, pero `@angular/compiler-cli` 22.3
  exige `typescript >=6.0 <6.1` y `typescript-eslint` 8.75 exige `<6.1`.
- **Decisión:** fijar `typescript ~6.0.3` en todo el monorepo. Revisar cuando Angular y
  typescript-eslint admitan 7.x.
- **Estado:** Aceptada.

### D-004 · Vitest como runner de pruebas unitarias

- **Contexto:** el encargo admite Vitest o Jest. Angular 22 usa Vitest como runner por defecto.
- **Decisión:** Vitest (con cobertura v8) en `shared`, `backend` y `frontend`; Supertest para la
  API; Playwright para E2E. Una sola herramienta y configuración para pruebas unitarias.
- **Estado:** Aceptada.

### D-005 · ESM y compilación de `packages/shared`

- **Decisión:** todo el monorepo es ESM (`"type": "module"`, `module: NodeNext`). `shared` se
  compila con `tsc` a `dist/` y se consume por sus `exports`; por eso `npm run build` construye
  `shared` primero (orden de `workspaces`). Los imports relativos llevan extensión `.js`, válida
  tanto para Node como para el _bundler_ de Angular.
- **Estado:** Aceptada.

### D-006 · Docker no disponible en la máquina de desarrollo

- **Contexto:** Docker no está instalado en el equipo donde se desarrolla.
- **Decisión:** se entregan `docker-compose.dev.yml` (solo MongoDB) y, en la Fase 8, el Compose
  de producción, pero no se pueden ejecutar localmente. Alternativas:
  1. BD de desarrollo con `mongodb-memory-server` persistente en `.data/` (script `dev:db`,
     Fase 2).
  2. Un _job_ de CI que construya las imágenes Docker (Fase 8) para validarlas.
- **Estado:** Aceptada.

### D-007 · Validación de Conventional Commits sin dependencias

- **Decisión:** _hook_ `commit-msg` de Husky con una expresión regular en shell en lugar de
  commitlint (evita ~50 paquetes). `pre-commit` ejecuta lint-staged (ESLint + Prettier).
- **Estado:** Aceptada.

### D-008 · Rama de trabajo `develop`

- **Decisión:** el repositorio se inicializa con `main` como rama por defecto y el trabajo de las
  fases se confirma en `develop`; la integración en `main` la decide el responsable del proyecto.
  No hay remoto configurado.
- **Estado:** Sustituida por D-079.

### D-009 · Mensaje de error de login genérico

- **Contexto:** el diseño original distingue en la UI «usuario no encontrado» y «contraseña incorrecta».
  Distinguirlos permite enumerar usuarios válidos.
- **Decisión:** `POST /api/auth/login` responde siempre `401 INVALID_CREDENTIALS` y la UI muestra
  «Usuario o contraseña incorrectos». Sí se distinguen «servidor no disponible» (fallo de
  `/api/health` o de red) y «demasiados intentos» (429 del _rate limit_).
- **Estado:** Aceptada (desviación deliberada del diseño original).

### D-010 · PASAT: 37 dígitos y 36 sumas

- **Contexto:** el diseño original dice que el paciente «podría haber respondido 60 sumas» y que el
  máximo es 60, pero también que se reducen las sumas de 60 a 36 y que la prueba termina tras
  37 números (3 min a 5 s por número).
- **Decisión:** 37 dígitos, 36 sumas, puntuación máxima 36. El «60» es una errata.
- **Estado:** Aceptada.

### D-011 · Configuración del backend validada con zod

- **Decisión:** `apps/backend/src/config/env.ts` valida el entorno al arrancar (secretos JWT
  ≥ 32 caracteres y distintos, coste bcrypt ≥ 12, CORS por lista blanca, `BODY_LIMIT` 2 MB,
  puerto 30000 por defecto como en el prototipo). Los errores nombran la variable, nunca su
  valor. Las variables se cargan con `node --env-file`, sin `dotenv`.
- **Estado:** Aceptada.

### D-012 · El documento del diseño original, fuera del control de versiones

- **Contexto:** es un PDF de 8,5 MB de autoría ajena; una vez confirmado en el historial no se
  puede retirar sin reescribirlo.
- **Decisión:** se mantiene en `docs/` para consulta local pero está en `.gitignore`. Añadirlo
  después es trivial si se desea.
- **Estado:** Aceptada (validada por el responsable del proyecto, 2026-12-09).

### D-013 · Corrección de los defectos del prototipo

Seguimiento de la tabla de defectos del prototipo que recoge el encargo. Cada fila se marcará como
aplicada en la fase indicada.

| #   | Defecto del prototipo                        | Corrección                                                    | Fase | Estado                          |
| --- | -------------------------------------------- | ------------------------------------------------------------- | ---- | ------------------------------- |
| 1   | Contraseña comparada en el cliente           | `POST /api/auth/login` + JWT; nunca se envía el hash          | 2    | Fase 2 ✅                       |
| 2   | Contraseñas en texto plano                   | bcrypt coste ≥ 12; `import-legacy` re-hashea                  | 2    | Fase 2 ✅                       |
| 3   | `GET /patients` devuelve todos               | Filtro en servidor por `medico` del token                     | 2    | Fase 2 ✅                       |
| 4   | UUID en URL + `record_id` en `localStorage`  | Guards por rol + autorización por endpoint; id desde el token | 2–3  | Fase 2–3 ✅                     |
| 5   | `record_id`/`test_id` calculados en cliente  | `counters` + `findOneAndUpdate`/`$inc`; índices únicos        | 2    | Fase 2 ✅                       |
| 6   | `num_patients`/`last_activity` desde cliente | Actualizados por el servidor en la misma petición             | 2    | Fase 2 ✅ (D-031)               |
| 7   | Puntuación solo en cliente                   | El backend recalcula con `packages/shared`                    | 1–2  | Fase 1–2 ✅                     |
| 8   | HTTP sin TLS, CORS abierto                   | Mismo origen tras proxy HTTPS; CORS por lista blanca          | 2, 8 | CORS ✅ (Fase 2); TLS en Fase 8 |
| 9   | Fechas como `String`                         | `Date` / ISO 8601                                             | 2    | Fase 2 ✅                       |
| 10  | `telefono` como `Number`                     | `String`                                                      | 1–2  | Fase 1–2 ✅                     |
| 11  | Sin control de abuso                         | helmet, _rate limit_ de login, límite de body, logs sin PII   | 2    | Fase 2 ✅                       |

### D-014 · Reconocimiento de voz y privacidad

- **Contexto:** CLNT-II y COWAT usan la Web Speech API. En Chrome, salvo reconocimiento local
  (`processLocally`, solo en versiones recientes y con el paquete de idioma instalado), el audio
  se envía a servidores de Google: es un tratamiento de datos de salud (voz) por un tercero.
- **Decisión:** se pide siempre reconocimiento local cuando el navegador lo admite. El servicio en
  la nube del navegador solo se usa si una opción de configuración del frontend lo autoriza
  (desactivada por defecto) y, en ese caso, las instrucciones avisan de ello. Sin ninguna de las
  dos vías, el test real no se puede iniciar y se explica el motivo. Se implementa en la Fase 5;
  la autorización corresponde al responsable del tratamiento / DPD del hospital.
- **Estado:** Aceptada (validada por el responsable del proyecto, 2026-12-09).

---

## Fase 1 — `packages/shared`

### D-015 · Línea temporal y minutos del PASAT

- **Contexto:** el diseño original y el encargo no fijan desde cuándo se cuentan los minutos ni el
  instante guardado en `times`.
- **Decisión:** el dígito _i_ (0…36) se presenta en _t_ = 5·_i_ s. La ventana de la suma _i_
  (1…36) empieza al presentarse su segundo dígito y dura 5 s. El reloj de `times` y el «TIEMPO
  RESTANTE 3:00» arrancan al aparecer la matriz (2.º dígito), de modo que el último vencimiento
  es `03:00`. El minuto de un ítem es aquel en que empieza su ventana: minuto 1 = sumas 1–12,
  minuto 2 = 13–24, minuto 3 = 25–36. `times` guarda el instante de la respuesta o, si no hay, el
  fin de la ventana (segundos truncados). En el trial (5 sumas) todo cae en el minuto 1.
- **Estado:** Aceptada.

### D-016 · Política de contraseñas: detalles

- **Decisión:** mínimo 7 caracteres contados como _code points_, al menos una letra mayúscula
  Unicode y al menos un símbolo, entendido como cualquier carácter que no sea letra, dígito ni
  espacio (la «ñ» es letra). Máximo **72 bytes UTF-8**, porque bcrypt ignora en silencio lo que
  pase de ahí. La contraseña nueva debe ser distinta de la actual. El generador del alta produce
  10 caracteres con mayúscula, minúscula, dígito y símbolo, sin caracteres ambiguos (0/O, 1/l/I)
  para dictarla o copiarla en papel.
- **Estado:** Aceptada.

### D-017 · Nombres de usuario sin distinguir mayúsculas

- **Decisión:** los usuarios se guardan y comparan recortados y en minúsculas, para que un
  paciente no falle el acceso por una mayúscula. Al cambiarlo se admiten solo dígitos (como el
  `record_id` que se asigna por defecto) o 3–40 caracteres entre letras minúsculas (incluidas
  tildes y ñ), dígitos, `.`, `_` y `-`.
- **Estado:** Aceptada.

### D-018 · CLNT-II: corrección y clasificación

- **Decisión:**
  - `total_result = lt5 + 5to20 + indication` (confirma el supuesto del encargo: el diseño original
    define el resultado como «preguntas respondidas correctamente»).
  - `seconds` son segundos de reloj desde que aparece la imagen hasta que se reconoce la
    respuesta. Umbrales con la compensación de 1 s: `lt5` si ≤ 6 s, `5to20` si ≤ 21 s,
    `indication` en otro caso. La pista (primera letra) aparece a los 20 s. Si la pista estaba en
    pantalla antes de pulsar RESPONDER, la respuesta correcta es siempre `indication` (el cliente
    envía `hintShown`), así no hay hueco entre los 20 s de la pista y los 21 s del umbral.
  - Normalización: minúsculas, sin tildes ni puntuación, sin artículos, sin muletillas iniciales
    configurables («es», «creo que es», «está», «de color»…) y sin espacios («arco iris» =
    «arcoíris»). Se exige coincidencia exacta con `answer` o `acceptedAnswers`: «un gato negro»
    no cuenta como «gato». Es la opción conservadora; los sinónimos se amplían en el manifiesto.
  - Se han quitado del material provisional sinónimos ambiguos («nada» para nadar, «tormenta»
    para rayo).
- **Estado:** Aceptada.

### D-019 · CLNT-II: tiempo máximo por imagen

- **Decisión:** si a los 60 s (`CLNT_CONFIG.maxSecondsPerImage`) no hay respuesta, la imagen se
  registra como `incorrect` con respuesta vacía y se pasa a la siguiente, para que la prueba no
  quede bloqueada. Mejora respecto al diseño original.
- **Estado:** Aceptada.

### D-020 · Datos editables en `packages/shared/src/data`

- **Contexto:** el backend debe recalcular COWAT y CLNT-II, así que necesita las listas de
  palabras y las respuestas del manifiesto.
- **Decisión:** `animales.json`, `nombres-propios-p.json` y `clnt-manifest.json` viven en
  `shared` como única fuente de verdad, se validan con zod al cargarse (un error de edición
  falla al arrancar, no puntúa mal) y el frontend los incluye en su build. Las imágenes del
  CLNT-II irán en `apps/frontend/src/assets/clnt/images/`. El manifiesto tiene 40 ítems en
  5 categorías de 8 (partes del cuerpo, fenómenos naturales y objetos, animales, colores,
  acciones; «volar» usa «¿Qué está haciendo este pájaro?») y 2 ítems de prueba, todo material
  provisional original.
- **Estado:** Aceptada.

### D-021 · COWAT: corrección

- **Decisión:**
  - Limpieza: minúsculas, puntuación eliminada, separación por comas y espacios, descarte de
    tokens con dígitos. Las repeticiones se eliminan comparando sin tildes. `responses` guarda
    todo lo entendido (repeticiones incluidas) y las listas de válidas, sin repetir.
  - Animales: 336 animales (672 formas, singular y plural, incluidos genéricos como «pájaro» o
    «pez»). Los nombres compuestos («oso polar», «caballito de mar») se reconocen uniendo palabras
    consecutivas, la coincidencia más larga primero.
  - Nombres propios con P: solo nombres que no son también palabras comunes. «Paloma», «pilar»,
    «perla», «pastor», «palma» o «puma» se aceptan como palabras válidas.
  - Derivados (opcional, `COWAT_CONFIG.discardDerivatives`, **desactivado** para ser fiel al diseño
    original): raíz simple que quita un sufijo de plural, diminutivo o aumentativo (-s, -es, -ito,
    -illo, -azo, -ote…) y la vocal final; si coincide con la de una palabra ya aceptada, se
    descarta. No se quita «-ón» para no confundir «rata» con «ratón».
  - Palabras mínimas de 2 letras. No se comprueba que la palabra exista en un diccionario (como
    en el diseño original, se confía en el reconocedor configurado en español).
- **Estado:** Aceptada.

### D-022 · JLO: geometría

- **Decisión:** 11 líneas de 180° (línea 1, izquierda) a 0° (línea 11, derecha), cada 18°. Cada
  ítem elige dos líneas distintas al azar. Cada fragmento rojo tiene un inicio entre 0,15 y 0,55
  y una longitud entre 0,25 y 0,45 del radio, sin salirse del abanico. Puntuación: líneas acertadas
  sobre 60; `fully_correct_items` sobre 30. Los pares se guardan ordenados.
- **Estado:** Aceptada.

### D-023 · Datos obligatorios del paciente (minimización)

- **Decisión:** son obligatorios nombre, apellidos, sexo, fecha de nacimiento, EDSS y contraseña
  temporal. Email, teléfono y otros síntomas son opcionales: ninguna función actual los necesita
  (RGPD, minimización de datos). Los campos que fija el servidor (`record_id`, `medico`,
  `med_responsable`, `fecha_app`, `username`, `last_activity`) se rechazan en las peticiones
  (objetos estrictos) para impedir la asignación masiva.
- **Estado:** Aceptada.

### D-024 · Validación con códigos y límites de los envíos

- **Decisión:** los esquemas zod compartidos emiten **códigos** (`REQUIRED`, `EMAIL_INVALID`,
  `PASSWORD_NO_SYMBOL`, `BVMT_SUM_MUST_BE_6`…), no frases. El frontend los traduce con el
  fichero de literales; el backend los devuelve en `error.details`. Así los textos en español
  siguen en un único fichero.
- Los envíos de tests son objetos estrictos: un `total_result` inyectado hace fallar la
  validación. Hay límites de plausibilidad: respuestas del PASAT dentro de su ventana de 5 s,
  tiempos del SDMT crecientes y ≤ 120 s, CLNT-II con exactamente las 40 imágenes del manifiesto y
  ≤ 60 s por imagen, COWAT ≤ 300 fragmentos de ≤ 500 caracteres por categoría, imágenes BVMT-R JPEG
  válidas en base64 de ≤ 1 000 000 caracteres cada una.
- **Estado:** Aceptada.

### D-025 · SDMT: generación de la rejilla

- **Decisión:** el orden de la clave se baraja en cada test y los números 1–9 se asignan en el
  orden en que aparecen. En la rejilla nunca aparece el mismo símbolo en dos celdas consecutivas,
  como en la versión en papel.
- **Estado:** Aceptada.

### D-026 · Total del COWAT en los resultados del paciente

- **Contexto:** el paciente ve un único total por test, pero el COWAT tiene tres recuentos.
- **Decisión:** el total mostrado es la suma de las tres categorías, sin máximo. El profesional
  ve el desglose.
- **Estado:** Aceptada.

---

## Fase 2 — Backend

### D-027 · Autenticación: JWT de acceso + refresh token en cookie

- **Decisión:** access token JWT HS256 de 15 min (librería `jose`, sin dependencias), que el
  cliente guarda **solo en memoria**. Refresh token opaco (32 bytes aleatorios) en una cookie
  `em_refresh` `httpOnly; Secure; SameSite=Strict; Path=/api/auth`. `refresh` y `logout`
  exigen además la cabecera `X-Requested-With: esclerosismedicion` (defensa CSRF adicional).
  Cada petición autenticada comprueba que la sesión del token sigue viva, así que el logout y
  los cambios de credenciales surten efecto al instante, sin esperar a que caduque el token.
- **Estado:** Aceptada.

### D-028 · Sesiones revocables con rotación

- **Decisión:** colección `sessions` con el HMAC del refresh token (nunca el token en claro).
  Cada `refresh` rota el token. Reutilizar un token ya rotado revoca toda la familia (posible
  robo), salvo en los 30 s siguientes a la rotación, para no expulsar a quien tenga la app en dos
  pestañas que refrescan a la vez. Motivos de revocación: `rotated` (los access tokens en vuelo
  siguen valiendo hasta caducar), `logout`, `credentials` y `reuse` (fin inmediato). Las
  sesiones caducan a los 7 días sin uso (`JWT_REFRESH_TTL`) y MongoDB las borra (índice TTL).
- **Estado:** Aceptada.

### D-029 · Cambio de contraseña obligatorio aplicado en el servidor

- **Decisión:** con `must_change_password = true` solo se permite `GET /api/me`, el cambio de
  credenciales y la autenticación. El resto responde 403 con detalle `MUST_CHANGE_PASSWORD`, que
  el frontend usará para llevar al perfil. Cambiar la contraseña pone el indicador a `false` y
  cierra las demás sesiones del usuario.
- **Estado:** Aceptada.

### D-030 · Usuarios formados solo por dígitos reservados

- **Contexto:** el usuario por defecto de un paciente es su `record_id`. Si alguien eligiera
  «15» como usuario, el paciente que reciba el `record_id` 15 chocaría con él.
- **Decisión:** un usuario solo de dígitos solo se admite si coincide con el `record_id` del
  propio paciente; los profesionales no pueden usarlos. En otro caso: 400 con
  `USERNAME_RESERVED`.
- **Estado:** Aceptada.

### D-031 · `num_patients` y `last_activity` sin transacciones

- **Decisión:** el servidor incrementa `num_patients` (`$inc`) al crear el paciente y actualiza
  `last_activity` al guardar un test, en la misma petición pero sin transacción multidocumento
  (no exige MongoDB en réplica). Si la segunda escritura fallara, el dato denormalizado quedaría
  desfasado; por eso `GET /api/me` devuelve el recuento real (`countDocuments`) y no el campo.
- **Estado:** Aceptada.

### D-032 · Limitación de intentos

- **Decisión:** `express-rate-limit` con almacén en memoria. Login: 5 intentos fallidos por IP y
  cuenta y 30 por IP cada 15 min; los aciertos no cuentan. Cambio de credenciales: 5 fallos por
  usuario cada 15 min. Respuesta 429 `TOO_MANY_REQUESTS`. Con varias instancias del backend
  (pm2 cluster, réplicas) haría falta un almacén compartido; el despliegue previsto es una sola
  instancia.
- **Estado:** Aceptada.

### D-033 · `must_change_password` también para profesionales

- **Contexto:** el modelo del diseño original solo lo prevé (como mejora) para pacientes, pero la
  contraseña inicial del profesional la conoce soporte técnico, y las del prototipo estaban en
  claro.
- **Decisión:** se añade el campo a `professionals`. Vale `true` al crear con el CLI y al
  importar del prototipo (también los pacientes importados); `false` en el seed de desarrollo.
- **Estado:** Aceptada (desviación del modelo de datos).

### D-034 · Incidencia conocida: cierre nativo intermitente de Node en los tests (Windows)

- **Síntoma:** en la máquina de desarrollo (Windows 11, Node 24.15), alrededor de 1 de cada 5
  ejecuciones completas de los tests del backend un proceso de Vitest termina con
  `0xC0000409` (un `abort()` nativo). Los tests que llegan a ejecutarse pasan siempre.
- **Investigación:** no es `bcrypt` (ocurre con bcrypt sustituido por un mock y no se reproduce
  con 24 procesos × 2000 hashes), ni la compresión, ni WebCrypto/HMAC/zlib (estrés combinado sin
  fallos), ni la concurrencia entre ficheros (ocurre también en serie), ni la cadena de
  herramientas (los 11 ficheros de `shared` nunca fallan en 15 ejecuciones). No deja informe de
  diagnóstico de Node ni evento en el visor de Windows. Queda como sospecha el manejo de sockets
  (driver de MongoDB y servidores HTTP efímeros de Supertest) en Node 24 sobre Windows.
- **Decisión:** no afecta al código de la aplicación. Si aparece, basta con relanzar los tests.
  El CI corre en Linux. Revisar al actualizar Node.
- **Estado:** Abierta.

### D-035 · Errores, autorización y registros

- **Decisión:** formato `{error: {code, message, details?}}` con mensajes en español
  (`apps/backend/src/errors.ts`). Un paciente de otro profesional devuelve **404**, igual que uno
  inexistente, para no revelar su existencia. Un rol equivocado da 403. Los logs (pino) llevan
  el **patrón** de la ruta (`/api/patients/:recordId`), estado y duración, nunca la URL real (que
  contiene ids y términos de búsqueda). Las respuestas de la API llevan
  `Cache-Control: no-store`. Las consultas de datos de pacientes, altas, modificaciones,
  correcciones, envíos de tests y accesos quedan en `audit_logs` sin datos personales.
- **Estado:** Aceptada.

### D-036 · Un BVMT-R se corrige una sola vez

- **Decisión:** la corrección es atómica (`corrected: false` en el filtro) y no se puede
  repetir: 409 `ALREADY_CORRECTED`. Si el equipo clínico necesitara rectificar correcciones,
  sería una función nueva con su propio registro de auditoría.
- **Estado:** Aceptada.

### D-037 · Dependencias del backend

- **Decisión:** `express` 5, `mongoose` 9, `helmet`, `express-rate-limit`, `pino`,
  `compression`, `jose` y `bcrypt` (nativo, con binarios precompilados para Windows, Linux y
  Alpine; si un entorno no pudiera cargarlo, `bcryptjs` tiene la misma API). Para desarrollo y
  tests: `supertest`, `mongodb-memory-server`, `tsx`, `pino-pretty`. Se evitan dependencias:
  CORS por lista blanca, lectura de la cookie y log de peticiones son middlewares propios de
  pocas líneas, y las variables de entorno se cargan con `node --env-file`, sin `dotenv`.
- **Estado:** Aceptada.

### D-038 · Importación del prototipo

- **Decisión:** `import-legacy --dump <carpeta> [--dry-run]` lee directamente los `.bson` (o
  `.bson.gz`) de `mongodump`, con el lector BSON del driver, sin dependencias extra. Acepta
  nombres alternativos de colección (`clntiis`, `bvmtrs`…). Pasos:
  - Convierte fechas de texto (`dd/MM/yyyy[ HH:mm[:ss]]`, ISO) a `Date`, guardadas como UTC.
  - Hashea las contraseñas en claro y conserva las que ya sean hashes bcrypt.
  - Pasa `telefono` a texto y los usuarios a minúsculas.
  - Recalcula `num_patients` y `fully_correct_items` y rellena los contadores.
  - Obliga a todos a cambiar la contraseña.
  - Valida **todo** contra los esquemas antes de escribir. Ante cualquier error (fecha ilegible,
    usuarios que solo difieren en mayúsculas…) no escribe nada y lista los problemas por
    `record_id`, sin nombres.
  - Solo importa en una base de datos vacía e ignora, con aviso, los campos desconocidos.
  - Los tests del prototipo no tienen datos brutos, así que se importan con sus totales
    originales.
- **Estado:** Aceptada.

### D-039 · Contratos de la API respecto al encargo

- **Decisión:** el encargo no fija códigos de estado ni formas de respuesta:
  - `POST /api/patients` y `POST /api/me/tests/:type` responden 201.
  - Los `PATCH /api/me/*` y el logout responden 204.
  - La corrección del BVMT-R devuelve el test corregido.
  - `GET /api/patients` devuelve un array.
  - `/api/health` responde 503 si la BD no está disponible o el servidor se está apagando.
  - Un `:type` desconocido da 404.

  Todo está documentado en `docs/openapi.yaml`.

- **Estado:** Aceptada.

---

## Fase 3 — Frontend base

### D-040 · Angular 22 sin zone.js, Ionic 9 standalone e imports por componente

- **Decisión:** Angular 22 con componentes standalone, `OnPush` en todos, signals e `inject()`,
  sin zone.js (modo por defecto de Angular 22; Ionic 9 lo soporta explícitamente). Ionic 9 publica
  la API standalone en la raíz `@ionic/angular` (ya no existe `@ionic/angular/standalone`).
  Cada componente se importa desde **su propio punto de entrada** (`@ionic/angular/ion-button`,
  `@ionic/angular/alert-controller`…). Importar desde la raíz metía en el bundle inicial todos los
  componentes usados en cualquier página: 1,04 MB → 572 kB (145 kB comprimidos). Una regla de
  ESLint (`no-restricted-imports`) impide volver a importar desde la raíz.
- **Estado:** Aceptada.

### D-041 · Capacitor solo con su configuración base

- **Contexto:** `@capacitor/cli` arrastra una versión de `tar` con vulnerabilidades altas sin
  versión corregida compatible.
- **Decisión:** el objetivo es la web. Se incluye `capacitor.config.json` (`webDir: www`) y no se
  instala ningún paquete de Capacitor. Para generar una app nativa en el futuro:
  `npm i -D @capacitor/cli @capacitor/core -w @esclerosismedicion/frontend` y `npx cap add android`,
  tras comprobar `npm audit`.
- **Estado:** Aceptada.

### D-042 · Forma de importar zod

- **Decisión:** `import * as z from 'zod'` en lugar de `import { z } from 'zod'`. Con la segunda
  forma el empaquetador no puede eliminar las traducciones de errores de zod ni sus conversores de
  JSON Schema: 443 kB frente a 88 kB minificados en una prueba aislada con esbuild. Mismo código,
  misma API.
- **Estado:** Aceptada.

### D-043 · Sesión en el cliente

- **Decisión:** el access token y el usuario viven en un signal en memoria (`AuthService`),
  **nunca** en `localStorage` ni `sessionStorage`. Al arrancar la app, un inicializador intenta
  restaurar la sesión con la cookie de refresh, con un límite de 5 s, así que recargar la página
  no cierra la sesión.
  - El interceptor añade el `Bearer` solo a `/api`, y la cabecera anti-CSRF a refresh y logout.
  - Ante un 401 `TOKEN_EXPIRED` o `UNAUTHENTICATED` hace un único refresh, compartido entre
    peticiones simultáneas, y reintenta.
  - Otros 401 (p. ej. contraseña actual incorrecta) se tratan como errores normales.
  - Si el refresh falla, vuelve al login del mismo rol con el aviso «Tu sesión ha caducado».
  - Un 403 `MUST_CHANGE_PASSWORD` lleva al perfil.

  Efecto conocido: la consola del navegador muestra un 401 de `/api/auth/refresh` en cada visita
  anónima, que es la comprobación de sesión.

- **Estado:** Aceptada.

### D-044 · Guards del frontend

- **Decisión:** reflejan las reglas del servidor, que es quien protege de verdad (fix #4):
  - `roleGuard` (`canMatch`) para `/patient` y `/pro`: sin sesión, al login de ese rol; con el
    otro rol, a su propia área.
  - `passwordChangedGuard`: con contraseña temporal solo se puede abrir el perfil.
  - `guestGuard`: un usuario con sesión se salta el login de su rol.
  - `userTypeParamGuard`: solo `patient` o `professional`.
  - `unsavedChangesGuard`: «¿Salir sin guardar?». No se muestra en el logout, que el usuario ya
    confirmó, ni con la sesión caducada.
- **Estado:** Aceptada.

### D-045 · Textos, marca y material gráfico

- **Decisión:** `apps/frontend/src/app/i18n/es.ts` es el único fichero de textos. Incluye la
  traducción de todos los códigos de error de la API y de validación de `shared`; un test
  comprueba que no falte ninguno. El nombre visible (D-001), el logotipo de la app y el del
  hospital son _placeholders_ originales en `public/assets/branding/`, sustituibles sin tocar
  código.
- **Estado:** Aceptada.

### D-046 · Tema visual y accesibilidad base

- **Decisión:** paleta inspirada en las capturas del diseño original: verde azulado de marca y botones
  anchos redondeados en azul y verde claros. Todos los pares texto/fondo verificados ≥ 4,5:1
  (AA); por ejemplo, el blanco sobre el color de marca da 4,7:1 y el texto normal 14,9:1. Botones
  grandes de ≥ 56 px y texto de lectura de ≥ 18 px. Foco visible para teclado, respeto a
  `prefers-reduced-motion`, `aria-label` en los botones de icono y título de documento por ruta.
  La auditoría automática (axe) llega en la Fase 7.
- **Estado:** Aceptada.

### D-047 · Pantalla de perfil

- **Decisión:** el paciente ve sus datos como en la figura 10 del diseño original (nombre, sexo,
  nacimiento, email, teléfono, profesional responsable, último test, fecha de alta). **No se le
  muestra la EDSS**: es un dato clínico que el diseño original no enseña al paciente, coherente con no
  mostrarle detalles que puedan afectar a su ánimo. El profesional ve además su número de
  pacientes. Las contraseñas tecleadas se borran del formulario tras un intento fallido.
- **Estado:** Aceptada.

### D-048 · Pruebas del frontend

- **Decisión:**
  - Tests unitarios con Vitest a través de `ng test` (jsdom): errores de API, literales,
    `AuthService`, interceptor, guards y la lógica de las páginas de login y perfil. Las páginas
    se prueban sustituyendo la plantilla, sin renderizar Ionic.
  - Además, prueba de humo en un navegador real con Playwright (instalado ya, se usará en la
    Fase 7). Recorrido: home → login del paciente → menú → perfil → recarga con la sesión
    restaurada → contraseña actual errónea → logout → login profesional erróneo y correcto →
    redirección entre roles → vista móvil.
- **Estado:** Aceptada.

### D-034 (actualización) · Mitigación del cierre nativo en los tests del backend

- `npm test -w @esclerosismedicion/backend` pasa por `apps/backend/scripts/run-tests.mjs`. En
  Windows, y **solo** si la salida contiene la firma exacta del cierre nativo
  (`exit code 3221226505`), repite la ejecución hasta dos veces avisándolo en pantalla. Los
  fallos reales de tests no se reintentan. En otros sistemas Vitest se ejecuta una vez.
- **Fase 13:** con 11 ficheros de tests, el cierre se da en la mayoría de las ejecuciones
  completas, en ficheros distintos cada vez (`mfa.test.ts`, `password-reset.test.ts`). Se
  admiten hasta cuatro repeticiones. Los tests que llegan a ejecutarse siguen pasando siempre, y
  en el CI (Linux) no ocurre.
- **Fase 14, medición:**
  - un fichero solo nunca ha fallado (11 ejecuciones);
  - con dos ficheros falla 1 de cada 4 veces, en paralelo o en serie.
  - No es `nodemailer`: cargarlo solo al enviar el primer email (los tests nunca lo cargan) no
    cambia la frecuencia.
- **Fase 15:**
  - Con 12 ficheros abortaron las cinco repeticiones seguidas.
  - Con el _pool_ de _threads_ de Vitest el aborto tumba el proceso entero, así que tampoco sirve.
  - **Mitigación:** en Windows, `run-tests.mjs` ejecuta cada fichero en su propio proceso, uno
    detrás de otro, y repite hasta dos veces solo el que aborta. Tarda unos 60 s en vez de 20,
    pero sale en verde siempre (3 de 3 ejecuciones, con un aborto repetido).
  - Con argumentos (un fichero, `--coverage`) y en Linux, Vitest se ejecuta una vez como
    siempre.

---

## Fase 4 — Profesional: gestión de pacientes

### D-049 · Lista de pacientes: búsqueda, orden y actualización

- **Decisión:** el orden (nombre y apellidos por defecto, o última actividad) lo aplica el
  servidor. La búsqueda se hace en el cliente sobre la lista ya cargada: es instantánea y no
  lanza una petición por tecla.
  - Cada palabra escrita debe aparecer en el nombre, los apellidos o el ID, sin distinguir
    mayúsculas ni tildes: «jose castro» encuentra a «María José Ficticia Castro». El parámetro
    `q` del servidor se ha alineado con el mismo criterio.
  - La lista se recarga al volver a la pantalla, al tirar hacia abajo (`ion-refresher`) y con
    el botón «Actualizar».
  - Botones flotantes para crear paciente, abrir el perfil y refrescar.
  - El aviso «BVMT-R pendiente de corregir» va debajo del nombre para que sea legible en móvil.
- **Estado:** Aceptada.

### D-050 · Formulario de alta

- **Decisión:**
  - **EDSS:** se elige en un selector de 0 a 10 en pasos de 0,5, mostrados con coma decimal; así
    no se puede teclear un valor imposible.
  - **Fecha de nacimiento:** `ion-datetime` con ruedas en un modal, dentro de un componente de
    formulario reutilizable (`em-date-field`) que guarda `YYYY-MM-DD`.
  - **Campos:** obligatorios nombre, apellidos, sexo, fecha, EDSS y contraseña temporal; email,
    teléfono y anotaciones son opcionales (D-023).
  - **Contraseña temporal:** se ve en claro (el profesional tiene que comunicarla) y tiene botón
    «Generar». El generador evita caracteres confusos al dictarla o escribirla en papel
    (0/O, 1/l/I, `*`, `+`, `=`).
  - **Validación:** con el esquema compartido antes de enviar. Tras el primer intento, los errores
    se recalculan al escribir y desaparecen en cuanto se corrige cada campo. Lo mismo en el perfil
    y en la modificación.
- **Estado:** Aceptada.

### D-051 · Diálogo de credenciales

- **Decisión:** tras el alta, y tras restablecer credenciales, un diálogo muestra el usuario y la
  contraseña en letra grande y monoespaciada, una sola vez. Incluye «Copiar», «Imprimir» (los
  estilos de impresión ocultan todo lo demás) y el recordatorio de que el paciente deberá cambiar
  la contraseña. Al cerrarlo se vuelve a la lista (alta) o a la ficha (restablecimiento).
- **Estado:** Aceptada.

### D-052 · Ficha del paciente

- **Decisión:** datos generales, con la edad calculada y un aviso si el paciente aún no ha
  cambiado su contraseña temporal. El selector de pruebas es una lista de elementos grandes en
  lugar de un desplegable: menos interacciones. Muestra **solo** los tipos con al menos un test,
  con su número de tests y, en el BVMT-R, el aviso de los pendientes de corregir. Hasta la Fase 6,
  cada prueba lleva a la página temporal «En preparación».
- **Estado:** Aceptada.

### D-053 · Modificación del paciente

- **Decisión:** como en el diseño original, todos los campos empiezan vacíos, con su valor actual debajo
  («Actual: …»), y solo se envían los rellenados. Si no se rellena nada, se avisa «No has
  cambiado ningún dato».
  - La sección «Restablecer credenciales» permite un usuario y/o una contraseña nuevos y pide
    confirmación, porque se cierran las sesiones del paciente y deberá cambiar la contraseña.
  - Limitación consecuente con el criterio «campo vacío = sin cambios»: un dato opcional (email,
    teléfono, anotaciones) se puede cambiar pero no borrar desde esta pantalla.
- **Estado:** Aceptada.

### D-054 · Detalles de implementación con Ionic

- **Decisión:**
  - `provideIonicAngular({ useSetInputAPI: true })`, para que los componentes abiertos en
    modales reciban sus datos como _signal inputs_.
  - Ningún componente de modal puede tener una propiedad llamada `modal`, que Ionic reserva.
  - Los botones que navegan (`routerLink`) se renderizan como enlaces (`<a>`), que es la
    semántica accesible correcta.
- **Estado:** Aceptada.

---

## Fase 5 — Pruebas del paciente

### D-055 · Material provisional de las pruebas y manifiestos

- **Contexto:** no se pueden usar los estímulos comerciales de MACFIMS, pero el
  hospital debe poder sustituir el material sin recompilar.
- **Decisión:**
  - Material **original y provisional** en SVG: 9+9 símbolos SDMT (prueba real y de práctica),
    6+6 figuras BVMT-R y 42 imágenes CLNT-II (40 reales y 2 de práctica).
  - SDMT y BVMT-R se cargan al empezar desde `assets/sdmt/manifest.json` y
    `assets/bvmt/manifest.json` (`real` y `trial`, cada elemento con `id` y `file`). Se comprueba
    que cada juego tiene el número exacto de elementos distintos; si no, el test no empieza y se
    explica que no se ha podido preparar.
  - Las imágenes CLNT-II se enlazan desde el manifiesto de `packages/shared` (D-020), porque el
    backend lo necesita para corregir. Se precargan antes de la cuenta atrás para que el tiempo
    de respuesta no incluya la descarga.
  - Las imágenes CLNT-II no llevan título y su texto alternativo es genérico («Imagen de la
    prueba»): nombrarlas daría la respuesta.
  - Los simuladores de `shared/testing` usan los mismos ids que los manifiestos (`sdmt-01…`,
    `bvmt-01…`), con lo que queda resuelto el pendiente anotado en la Fase 2.
- **Estado:** Aceptada. El material definitivo lo aporta el hospital.

### D-056 · Voz y audio intercambiables; _fakes_ para E2E

- **Decisión:**
  - El reconocimiento de voz (`SPEECH_RECOGNIZER`) y el audio (`DIGIT_AUDIO`) son servicios
    inyectables. Las pruebas no llaman directamente a la Web Speech API ni a Web Audio.
  - Disponibilidad (aplica D-014): primero reconocimiento local en es-ES (`available()` y, si
    hace falta, `install()` del paquete de idioma). Si no hay, el servicio del navegador solo si
    `environment.allowCloudSpeechRecognition` lo permite (falso en producción, verdadero en
    desarrollo). Si no, la página de instrucciones lo explica y desactiva los botones.
  - **E2E:** los _fakes_ solo se activan si la compilación es de desarrollo
    (`environment.e2eFakeSpeech`) **y** la página define `window.__EM_E2E__ = true`. Playwright
    habla con `window.__emFakeSpeech.say(texto, esFinal)` y consulta `isListening()`; los sonidos
    quedan anotados en `window.__emAudio` (`digits`, `beeps`). En producción no existen.
  - **COWAT:** reconocimiento continuo con resultados provisionales. Si el navegador lo corta
    (silencio, red) mientras queda tiempo, se vuelve a arrancar. Al acabar el minuto se espera
    hasta 1,5 s la última transcripción, y la palabra que aún se estaba transcribiendo también
    cuenta. Se respetan los límites del esquema (fragmentos por categoría y longitud).
  - **CLNT-II:** RESPONDER → pitido → una sola escucha. Si no se entiende nada, se pide repetir y
    el reloj sigue corriendo. `hintShown` se toma al pulsar RESPONDER. A los 60 s se registra
    respuesta vacía (D-019).
  - Errores de micrófono (`not-allowed`, `service-not-allowed`, `audio-capture`): se muestra un
    aviso y se deja de escuchar.
- **Estado:** Aceptada.

### D-057 · Audios de los dígitos del PASAT

- **Contexto:** se necesitan grabaciones de «uno» a «nueve». Las voces sintéticas del sistema
  tienen licencias poco claras para redistribuir sus audios.
- **Decisión:**
  - `apps/frontend/scripts/generate-pasat-audio.ps1` genera los 9 WAV en local con una voz
    española de Windows (22 050 Hz, mono). Los WAV **no se versionan** (`.gitignore`); el
    manifiesto `assets/audio/pasat/manifest.json` sí.
  - Los audios se descargan y decodifican con Web Audio antes de la cuenta atrás, para que el
    ritmo sea exacto.
  - Si falta el manifiesto o algún fichero, los dígitos se dicen con `speechSynthesis` en es-ES. El pitido de
    CLNT-II es un tono generado (880 Hz), sin fichero.
- **Estado:** Aceptada. El hospital debería aportar grabaciones validadas.

### D-058 · COWAT de práctica más corto

- **Decisión:** la prueba de práctica tiene una sola categoría («Palabras que empiezan por D») de
  30 s (`COWAT_CONFIG.trialCategorySeconds`) en vez de 60. Solo sirve para enseñar el
  funcionamiento y comprobar el micrófono.
- **Estado:** Aceptada.

### D-059 · Periodicidad de los tests: solo preparada

- **Decisión:** la página de selección usa `testAvailability` de `shared` y, si un test no está
  disponible, lo muestra desactivado con la fecha. Con `PERIODICITY_CONFIG.enabled = false` (por
  defecto) no consulta nada y todo está disponible. El servidor **no** aplica la regla: quien la
  active debe añadir también la comprobación en `POST /api/me/tests/:type` (desde D-085, al
  empezar la sesión: `POST /api/me/test-sessions`).
- **Estado:** Sustituida por D-086.

### D-060 · Ejecución de un test (`/patient/tests/:type/run?mode=trial|real`)

- **Decisión:**
  - Estados: preparación (voz, audio, material) → cuenta atrás de 3 s → test → guardado (solo
    real) → resultado. Una URL con test o modo desconocido vuelve a la selección.
  - El resultado de un test real es el que **calcula el servidor**; el de la práctica, el que
    calcula el cliente con los mismos algoritmos de `shared`. La práctica lo indica con una
    etiqueta «Prueba de práctica» y una nota.
  - Si falla el guardado, las respuestas se conservan en memoria y se ofrece «Reintentar».
  - Salir a mitad (botón Volver, navegador) pide confirmación («Se perderá el progreso de este
    test»). Recargar o cerrar la pestaña también avisa (`beforeunload`).
  - Ionic conserva las páginas en su pila, así que al salir (`ionViewWillLeave`) se retira el
    componente del test. Así se paran temporizadores, sonido y micrófono, y la página queda como
    «test interrumpido, no guardado».
  - BVMT-R: en la práctica se muestran las figuras junto a los dibujos para comparar. En el test
    real solo se informa de que lo corregirá el profesional, para no volver a mostrar las figuras
    reales.
- **Estado:** Aceptada.

### D-061 · Interacción de cada prueba

- **Decisión:**
  - **JLO:** cada línea del abanico es una casilla accesible (clic, Intro o Espacio) con zona de
    pulsación ancha. Los dos fragmentos se dibujan en recuadros separados, en orden aleatorio.
    CONTINUAR avisa si no hay exactamente dos líneas marcadas. Sin límite de tiempo.
  - **SDMT:** las casillas se rellenan en orden con un teclado numérico en pantalla (o el teclado
    físico). Solo se puede corregir la última casilla rellena. Termina a los 120 s (30 s en la
    práctica) o al completar todas.
  - **PASAT:** todos los eventos se programan desde el instante de inicio, para que no se
    acumulen retrasos. Solo cuenta la primera pulsación de cada suma. Los botones parpadean al
    empezar cada suma.
  - **BVMT-R:** 10 s de memorización y después dibujo libre (lápiz, goma, borrar todo) con dedo o
    ratón; se envían dos JPEG compuestos.
  - JLO y BVMT-R caben en una pantalla de ordenador sin desplazarse durante la prueba.
- **Estado:** Aceptada.

### D-062 · «Mis resultados» del paciente

- **Decisión:**
  - Una tarjeta por cada test realizado, en el orden de la selección. Se pasa de una a otra
    deslizando (≥ 50 px) o con los botones Anterior / Siguiente.
  - Cada tarjeta lista los intentos del más reciente al más antiguo, numerados cronológicamente,
    con fecha y puntuación («17 de 36»; COWAT sin máximo). Un BVMT-R sin corregir aparece como
    «Pendiente de corrección por tu profesional».
  - Sin gráficas.
- **Estado:** Aceptada.

## Fase 6 — Resultados del profesional

### D-063 · Gráficas con un envoltorio propio de Chart.js

- **Contexto:** el encargo pide Chart.js. `ng2-charts` añadiría `@angular/cdk` y otra capa que
  seguir actualizando.
- **Decisión:**
  - Única dependencia nueva: `chart.js` 4.6 (licencia MIT; una dependencia transitiva,
    `@kurkle/color`). Se registran solo las piezas usadas (líneas, barras, escalas lineal y de
    categorías, leyenda, tooltip) la primera vez que se dibuja una gráfica.
  - Componente `em-chart` (`shared/chart/chart-figure.ts`): título, `<canvas role="img">` con
    descripción accesible y botón «Ver datos en tabla» con los mismos valores. Crea la gráfica
    tras pintarse (`afterRenderEffect`), la rehace si cambian los datos y la destruye con el
    componente. Los tests sustituyen la creación con el token `CHART_FACTORY` (jsdom no tiene
    canvas).
  - Solo se pinta la pestaña activa, así que las gráficas se crean al abrirla.
  - Chart.js va en el _chunk_ diferido de la página de resultados (unos 75 kB comprimidos); no
    lo descarga el paciente.
  - El eje X de la evolución es de categorías («PASAT 2» y la fecha de ese test), no temporal:
    los tests son puntos discretos y así no hace falta un adaptador de fechas.
- **Estado:** Aceptada.

### D-064 · Colores y estilo de las gráficas

- **Decisión:**
  - Colores fijos por significado: aciertos `#00a88a` (verde azulado), no
    respuestas `#257de0` (azul), errores `#ec4647` (rojo).
  - Series ordenadas (minutos 1–3, tipos de respuesta del CLNT-II y del BVMT-R, tests
    superpuestos): rampa de verde azulado de claro a oscuro, `#5cc8b0` → `#00a88a` → `#007d6a`
    → `#004d42`. Las respuestas incorrectas o erróneas siguen en rojo. Con más de cuatro tests
    superpuestos, los antiguos van en gris y solo los tres últimos llevan la rampa.
  - Categorías del COWAT: `#257de0`, `#d9480f`, `#00a88a`.
  - Todas las combinaciones se han validado contra el fondo blanco de las gráficas:
    distinguibles con daltonismo (protanopia y deuteranopia), con visión normal y con contraste
    ≥ 3:1. La única excepción es el tono más claro de la rampa (2:1), con la tabla de datos como
    alternativa. Solo hay tema claro, como en el resto de la app.
  - Marcas finas: líneas de 2 px con puntos de 5 px y borde blanco; barras de 24 px como máximo,
    redondeadas solo en el extremo. Rejilla gris de 1 px. Leyenda solo con dos o más series
    (punto para líneas, cuadrado para barras); el texto nunca va en el color de la serie.
    Tooltip con todos los valores de un mismo test.
- **Estado:** Aceptada.

### D-065 · Página de resultados por tipo de test

- **Decisión:**
  - Una página común (`/pro/patients/:recordId/results/:type`) con cabecera del paciente (nombre,
    ID, edad, sexo, EDSS), pestañas «Evolución» + una por test («PASAT 1», «PASAT 2», …) y la
    tarjeta «Información general»: ID y fecha del test, o número de tests y fechas del primero y
    el último en la evolución. Debajo, una vista propia de cada uno de los seis tests.
  - Un tipo de test desconocido en la URL vuelve a la ficha; un paciente ajeno o inexistente
    muestra «No se ha encontrado el paciente» y vuelve a la lista (el servidor responde 404).
  - El eje Y llega a la puntuación máxima cuando es alcanzable: PASAT 36, CLNT-II 40, JLO 60 y
    BVMT-R 12. En SDMT (110 casillas, inalcanzables en 120 s) y COWAT (sin máximo) es
    automático.
  - Curvas de aciertos acumulados: un punto por respuesta en su instante; la tabla da el
    acumulado cada 30 s.
  - Además de lo pedido en el encargo:
    - CLNT-II muestra la miniatura de cada imagen, tomada del manifiesto.
    - SDMT dibuja los símbolos desde su manifiesto; si no carga, muestra su identificador.
    - COWAT indica el orden en que se hicieron las categorías. Las palabras descartadas
      (plegables) son todo lo dicho menos las válidas, repeticiones incluidas.
    - JLO tiene un detalle plegable de los 30 ítems: líneas correctas, marcadas y aciertos.
  - Las pestañas con un BVMT-R pendiente o con aviso clínico del SDMT llevan un icono, con su
    texto para lectores de pantalla.
  - Se elimina la página temporal «En preparación»: ya no la usa ninguna ruta.
- **Estado:** Aceptada.

### D-066 · Aviso clínico del SDMT

- **Decisión:**
  - Se marca cada SDMT cuyo resultado baja **4 puntos o más** respecto al SDMT inmediatamente
    anterior por `test_id` (`detectSdmtDrops` de `shared`, umbral en
    `RESULTS_CONFIG.sdmtClinicalDropThreshold`).
  - En «Evolución», un aviso destacado lista todas las bajadas con un botón «Ver SDMT n». En la
    pestaña de ese test se repite el aviso.
  - Es una ayuda para el profesional, no un diagnóstico; el texto habla de un posible
    empeoramiento cognitivo.
- **Estado:** Aceptada.

### D-067 · Corrección del BVMT-R

- **Decisión:**
  - El formulario tiene, para cada tipo de respuesta, una fila de botones 0–6: un clic por tipo.
    Son botones de opción nativos, usables con teclado. Debajo se actualizan en vivo las figuras
    clasificadas («Faltan 2 figuras») y la puntuación (x/12) con las funciones de `shared`.
  - «Corregir» valida con `bvmtCorrectionSchema` (deben sumar 6) y pide confirmación, porque una
    corrección no se puede cambiar: el servidor rechaza una segunda con `ALREADY_CORRECTED`.
    Solo se envían los cuatro números; el servidor calcula el resultado.
  - Al guardar, el test corregido que devuelve el servidor sustituye al pendiente en la misma
    vista, que pasa a mostrar el resultado como los ya corregidos, y aparece un aviso
    «Corrección guardada». Si otro usuario ya lo había corregido, se avisa y se recargan los
    tests.
  - «Ampliar imágenes» abre un diálogo grande con la referencia y el dibujo, uno al lado del
    otro, y zoom de 100 % a 300 %.
  - La evolución solo usa tests corregidos. Si hay pendientes, un aviso los lista con un botón
    «Corregir BVMT-R n». La ficha del paciente actualiza su aviso al volver.
- **Estado:** Aceptada.

### D-068 · Presupuesto del bundle inicial

- **Contexto:** los literales de los resultados (unos 6 kB) llevaron el bundle inicial a
  604 kB, por encima del aviso de 600 kB. Todos los textos están en un único fichero, que se
  carga al inicio.
- **Decisión:** el aviso sube a 650 kB; el error sigue en 1 MB. La Fase 7 revisará el
  rendimiento y los presupuestos.
- **Estado:** Aceptada.

## Fase 7 — Calidad

### D-069 · Pruebas E2E con Playwright

- **Decisión:**
  - `npm run e2e` compila `shared` y una build **de desarrollo** del frontend en
    `apps/frontend/www-e2e` (configuración `e2e` de `angular.json`). Es la única con los _fakes_
    de voz y audio (D-056).
  - Playwright arranca `npm run e2e:server` (`apps/backend/src/scripts/e2e-server.ts`):
    - MongoDB efímero (`mongodb-memory-server`, nada en disco) con el seed de desarrollo y unas
      cuentas reservadas para E2E (`pro.e2e`, `paciente.e2e`, `credenciales.e2e`). Así las
      pruebas que cambian datos no afectan a las que leen el seed.
    - API y aplicación web en el mismo origen (`http://localhost:4300`), como Nginx en
      producción.
  - Un solo navegador (Chromium) y un _worker_, porque todos los specs comparten la base de
    datos. Se reintenta una vez en el CI.
  - Los recorridos del encargo se hacen por la interfaz, con el reloj simulado de Playwright
    para no esperar los minutos reales. Cada prueba se responde de forma controlada, de modo que
    la puntuación esperada es exacta: el JLO deduce las líneas por la orientación de los
    fragmentos, el SDMT lee la clave, el PASAT suma los dígitos que registra el audio simulado,
    el CLNT-II responde con el manifiesto y el COWAT dice listas de palabras ya comprobadas.
  - Auditoría axe-core (WCAG 2.1 A/AA) de todas las pantallas del paciente, incluida cada prueba
    en curso y su resultado, y de las principales del profesional: cero infracciones graves o
    críticas.
  - Job `e2e` en el CI tras el de calidad, con el informe de Playwright como artefacto.
  - Nueva dependencia de desarrollo `@axe-core/playwright` (MPL-2.0, solo para pruebas; no se
    distribuye).
  - `mongod` puede tardar más de 10 s en arrancar en Windows: el servidor E2E y `dev:db` esperan
    hasta 60 s.
- **Estado:** Aceptada.

### D-070 · Duración máxima de la sesión

- **Contexto:** cada renovación del token creaba una sesión nueva con 7 días más, así que una
  sesión usada al menos una vez por semana no caducaba nunca. ASVS pide una duración máxima
  absoluta.
- **Decisión:** las sesiones recuerdan cuándo empezó su familia (el login). Una renovación dura
  `JWT_REFRESH_TTL` (7 días por inactividad), pero nunca más allá de `SESSION_MAX_AGE` (30 días)
  desde el login; pasado ese plazo hay que volver a entrar. Las sesiones anteriores al cambio
  cuentan desde su creación.
- **Estado:** Aceptada. El hospital puede acortar ambos plazos por configuración.

### D-071 · Retención del registro de auditoría

- **Decisión:** índice TTL en `audit_logs.at` con `AUDIT_LOG_RETENTION_DAYS` días (730 por
  defecto; 0 = sin caducidad). Lo crea o actualiza `applyAuditRetention` al arrancar el servidor,
  así que cambiar la variable basta para cambiar el plazo.
- **Plazo:** el responsable del proyecto fija **730 días** (dos años), el valor por defecto.
- **Estado:** Aceptada.

### D-072 · Longitud mínima de las contraseñas

- **Contexto:** el diseño original fija un mínimo de 7 caracteres con una mayúscula y un símbolo. ASVS 5.0
  pide al menos 8 (recomienda 15) y desaconseja las reglas de composición; NIST SP 800-63B pide
  15 si no hay segundo factor.
- **Decisión:** se mantiene la política del diseño original y se documenta la diferencia en
  `docs/SEGURIDAD.md`. Cambiarla es tocar solo `PASSWORD_POLICY` en `shared`.
- El responsable del proyecto decide mantener esta política y acepta la diferencia con ASVS y NIST.
- **Mitigación:** segundo factor obligatorio para los profesionales (D-080).
- **Estado:** Aceptada (riesgo aceptado).

### D-073 · Correcciones de accesibilidad

- **Decisión:** la auditoría axe encontró tres problemas de contraste, corregidos:
  - El texto de las tarjetas usaba el gris por defecto de Ionic, por debajo de 4,5:1 sobre los
    fondos tintados (pasos de las instrucciones, etiqueta de la puntuación). Ahora todas las
    tarjetas usan el color de texto de la app.
  - Los textos de ayuda de los desplegables («Elige una opción») eran semitransparentes. Ahora
    son gris oscuro opaco (5,6:1).
  - El botón «Ver SDMT n» del aviso clínico pasa a rojo, legible sobre el fondo rosado.
- **Estado:** Aceptada.

### D-074 · Rendimiento y presupuestos

- **Contexto:** análisis del bundle inicial de producción (`ng build --stats-json`): 604 kB
  (154 kB comprimidos). De él, Ionic y Angular (core, router, forms, common) suponen unos 600 kB
  de los 740 kB sin minificar; la app aporta los estilos globales, los literales (28 kB) y la
  autenticación.
- **Decisión:**
  - Las 14 páginas se cargan de forma diferida y sin precarga, para que el paciente nunca descargue
    las páginas del profesional ni Chart.js.
  - Presupuestos en `angular.json`:
    - bundle inicial: aviso a 650 kB y error a 1 MB (D-068);
    - estilos de un componente: aviso a 6 kB y error a 10 kB;
    - nuevo: el _chunk_ de resultados del profesional (con Chart.js; 272 kB): aviso a 300 kB y
      error a 400 kB.
  - Las 40 miniaturas de la tabla del CLNT-II se cargan en diferido y con tamaño fijo (sin saltos
    de maquetación).
  - Caché de larga duración para los ficheros con _hash_ y compresión en Nginx: Fase 8.
- **Estado:** Aceptada.

## Fase 8 — Despliegue y documentación

### D-075 · Despliegue con Docker

- **Decisión:**
  - Dos imágenes _multi-stage_ construidas desde la raíz del monorepo:
    - `docker/backend.Dockerfile`: compila `shared` y la API e instala solo las dependencias de
      producción. Corre como el usuario `node`, con el código propiedad de root y un _healthcheck_
      sobre `/api/health`.
    - `docker/web.Dockerfile`: build de producción de Angular servida por
      `nginx-unprivileged` (puertos 8080 y 8443 dentro del contenedor, publicados como 80 y 443).
  - `docker-compose.yml`:
    - MongoDB 8 en una red interna sin salida y sin puertos publicados; la API entra con un
      usuario con `readWrite` solo sobre su base de datos (`docker/mongo-init`).
    - API y web sin capacidades, con `no-new-privileges` y el sistema de ficheros en solo lectura
      (con `tmpfs` en `/tmp`).
    - Certificados TLS montados en solo lectura (`docker/certs`).
    - Logs que rotan a los 10 MB × 5.
    - El material de las pruebas se puede montar como volumen sin reconstruir.
  - Nginx: redirige HTTP a HTTPS, usa TLS 1.2 y 1.3, aplica las cabeceras de seguridad (D-076),
    reenvía `/api` a la API (que confía en un salto de proxy, `TRUST_PROXY=1`), sirve `index.html`
    a las rutas del cliente (`try_files`), cachea un año los ficheros con _hash_ y una hora el
    material de las pruebas, y comprime.
  - Como Docker no está en la máquina de desarrollo (D-006), el job `docker` del CI construye las
    imágenes, arranca la pila con secretos desechables y un certificado autofirmado, y comprueba:
    salud, redirección a HTTPS, cabeceras, la API a través del proxy, que MongoDB no se publica y
    que la API no corre como root.
  - Actualizaciones: con Docker, la API está sin servicio unos segundos al sustituir el
    contenedor. Mientras se cierra responde 503 a `/api/health`, y un test que se guarde en ese
    momento se conserva en el navegador con «Reintentar» (D-060).
  - Para no tener ningún corte, el despliegue clásico usa pm2 en modo _cluster_ con una instancia:
    `pm2 reload` arranca el proceso nuevo antes de parar el viejo. Así se mantiene una sola
    instancia y el límite de intentos sigue siendo exacto (D-032).
  - La configuración de Apache y pm2 (`deploy/`) no se ha podido probar en la máquina de
    desarrollo: está documentada como pendiente de verificar en un entorno del hospital.
- **Estado:** Aceptada.

### D-076 · Política de seguridad de contenidos (CSP) estricta

- **Decisión:**
  - CSP sin `unsafe-inline` ni `eval` para los _scripts_.
  - Para cumplirla, la build de producción ya no incrusta el CSS crítico
    (`inlineCritical: false`, que añadía un `<script>` en línea en `index.html`).
  - zod funciona en modo `jitless` (sin `new Function`). Se activa en `src/zod-config.ts`, el
    primer import de `main.ts`, a través de su configuración global, sin cargar zod en el bundle
    inicial.
  - Se permiten los estilos en línea (los necesita Ionic) y `data:` en imágenes y conexiones (los
    iconos de Ionicons y las imágenes del BVMT-R).
  - Comprobado en Chrome con la build de producción y estas cabeceras: ninguna violación de la CSP
    en las pantallas del paciente (incluida una prueba con dibujo) ni en las del profesional
    (gráficas, imágenes y zoom).
- **Estado:** Aceptada.

### D-077 · Comprobación del reconocimiento de voz con límite de tiempo

- **Contexto:** al probar la build de producción en Chrome real, `available()` responde
  «downloadable» y `install()` (descargar el paquete de idioma) no terminaba. La pantalla de
  instrucciones del CLNT-II y del COWAT se quedaba indefinidamente en «Comprobando el
  reconocimiento de voz…».
- **Decisión:**
  - `available()` tiene un límite de 5 s e `install()` de 30 s. Si se agota el de `install()` y la
    nube no está permitida, el resultado es un nuevo estado, «preparando». La pantalla explica que
    el dispositivo se está preparando (solo la primera vez) y ofrece «Comprobar de nuevo».
  - La descarga puede seguir en segundo plano para una visita posterior.
  - Edge, sin reconocimiento local, muestra al instante que la prueba no está disponible.
- **Estado:** Aceptada.

### D-078 · Arranque local en un comando

- **Decisión:**
  - `npm run dev` (`scripts/dev.mjs`, sin dependencias):
    - arranca el MongoDB sin Docker de `dev:db`, si no hay otro escuchando en el puerto de
      `MONGO_URI`;
    - crea los datos ficticios si la base de datos está vacía;
    - levanta la API y la web, y para todo con Ctrl+C.
  - `.env.example` apunta ahora por defecto a ese MongoDB local sin autenticación. El Compose de
    producción construye su propia conexión y no usa esa línea; para `npm run db:up` hay una
    alternativa comentada.
  - Arranque desde cero: `npm install`, `cp .env.example .env`, `npm run dev`.
- **Estado:** Aceptada.

### D-079 · Rama única `main` y repositorio remoto

- **Decisión del responsable del proyecto:** se trabaja solo en `main`, en local y en el remoto
  `origin` (repositorio privado en GitHub). La rama `develop` de D-008 se renombra a `main`,
  conservando toda la historia, y deja de existir.
- El CI se ejecuta en cada _push_ a `main` y en cada _pull request_.
- **Estado:** Aceptada.

## Fase 9 — Segundo factor de autenticación (TOTP)

### D-080 · Segundo factor obligatorio para los profesionales

- **Contexto:**
  - D-072 mantiene una política de contraseñas por debajo de lo que piden ASVS y NIST.
  - Los profesionales acceden a datos de salud de muchos pacientes.
  - ASVS 5.0 (nivel 2) pide un segundo factor.
- **Decisión:**
  - **Algoritmo:** TOTP (RFC 6238) con HMAC-SHA1, 6 cifras y periodos de 30 s, que admiten
    todas las aplicaciones de autenticación habituales. Se acepta un periodo de desfase en cada
    sentido. Implementado con `node:crypto`, sin dependencias en el servidor.
  - **Quién:** obligatorio para todos los profesionales. Los pacientes no lo tienen: sería una
    barrera para personas con posible deterioro cognitivo, y solo acceden a sus propias pruebas y
    resultados.
  - **Login en dos pasos:**
    - La contraseña correcta de un profesional con segundo factor devuelve un desafío y no una
      sesión. El desafío es un JWT de 5 minutos con otra audiencia, que no sirve como token de
      acceso (ni al revés).
    - `POST /api/auth/login/mfa`, con el desafío y un código, abre la sesión.
  - **Un código nunca se acepta dos veces** (RFC 6238 §5.2): se guarda el último periodo usado y
    se actualiza de forma condicional, así que de dos peticiones simultáneas con el mismo código
    solo pasa una. Tampoco se acepta un código de un periodo anterior al último usado.
  - **Límites:** 5 códigos erróneos por profesional cada 15 minutos, sea cual sea el desafío o
    la IP, además de los 30 fallos por IP del login. Los fallos se auditan (`mfa_failed`).
  - **Alta obligatoria:**
    - Un profesional sin segundo factor entra solo con la contraseña, pero hasta configurarlo
      solo puede ver su perfil, cambiar sus credenciales y configurarlo. Las demás rutas
      responden 403 `MUST_SETUP_MFA`. Si la contraseña es temporal, primero se cambia (D-029).
    - El secreto nuevo queda pendiente hasta confirmarlo con uno de sus códigos, en 15 minutos
      como máximo.
    - Al activarlo se cierran las demás sesiones del profesional: una abierta antes solo con la
      contraseña no hereda el segundo factor.
  - **Códigos de recuperación:**
    - 10 códigos de un solo uso, de 10 caracteres sin 0/O, 1/I/L ni U (unos 49 bits).
    - Se guardan con bcrypt (coste 10 como máximo, suficiente para códigos aleatorios) y se
      muestran una sola vez.
    - Se pueden generar otros nuevos con un código actual; los anteriores dejan de servir.
  - **Cambio de móvil:** con un código actual (o uno de recuperación). El móvil anterior sigue
    sirviendo hasta que se confirma el nuevo.
  - **Pérdida del móvil y de los códigos:** soporte técnico, tras comprobar la identidad, ejecuta
    `reset-mfa`. Se cierran todas las sesiones del profesional y lo configura de nuevo en su
    siguiente acceso.
  - **Riesgo residual:** quien conozca la contraseña de un profesional que todavía no lo ha
    configurado podría configurarlo con su propio móvil, igual que puede usar una contraseña
    temporal. Por eso conviene que cada profesional lo active nada más desplegarse.
- **Estado:** Aceptada.

### D-081 · Secretos TOTP cifrados en la base de datos

- **Decisión:**
  - Los secretos se cifran con AES-256-GCM. La clave se deriva con HKDF-SHA256 de
    `MFA_ENCRYPTION_KEY`, una variable propia que debe ser distinta de los secretos JWT.
  - El `record_id` del profesional va como dato autenticado: un secreto copiado a otra cuenta no
    se descifra. Formato `v1.<iv>.<tag>.<datos>`.
  - Así, una copia de la base de datos o de un backup no revela los secretos.
  - Si un secreto no se puede descifrar (por ejemplo, porque la clave cambió), la respuesta es un
    error 500 que queda registrado; nunca se trata como «sin segundo factor». Los códigos de
    recuperación (bcrypt) no dependen de la clave y siguen sirviendo.
  - Cambiar la clave anula todos los segundos factores. Solo es necesario si se ha filtrado:
    `reset-mfa --all` los elimina y cada profesional lo configura de nuevo (docs/DESPLIEGUE.md).
- **Estado:** Aceptada.

### D-082 · Código QR en el navegador con `uqr`

- **Decisión:**
  - Dependencia nueva del frontend: `uqr` 0.1.3 (MIT, sin dependencias, ESM, del proyecto unjs).
  - Solo se usa para codificar el QR. El dibujo es un único `path` SVG propio, sin `canvas` ni
    _scripts_ en línea, así que la CSP estricta (D-076) no cambia.
  - Solo se carga con la página de configuración.
  - Alternativas descartadas: generar el QR en el servidor (también necesita una librería) o
    mostrar solo la clave en texto (poco usable desde un ordenador).
  - Los códigos de recuperación se pueden copiar o imprimir, pero no descargar: un fichero se
    quedaría en un ordenador compartido del hospital.
- **Estado:** Aceptada.

### D-083 · Segundo factor en desarrollo, tests y E2E

- **Decisión:**
  - **Seed:** los profesionales ficticios tienen el segundo factor activo con secretos fijos,
    públicos y claramente ficticios (`SEED_TOTP_SECRETS`). `npm run dev:totp` muestra sus códigos
    actuales; también se pueden añadir a una aplicación de autenticación.
  - **E2E:**
    - `pro.e2e` tiene un secreto conocido; `pro.alta.e2e` y `pro.a11y.e2e` empiezan sin segundo
      factor para probar el alta.
    - La suite calcula los códigos con su propia implementación de la RFC 6238, para comprobar el
      servidor contra el estándar y no contra su propio código.
    - Nunca repite un código: si hace falta, usa el del periodo siguiente o espera.
  - **Tests del backend:** `createApp` admite un reloj inyectable para los códigos, que avanza
    30 s con cada código pedido.
  - El `global-setup` de los tests del backend espera hasta 60 s a que arranque `mongod`, igual
    que el servidor E2E y `dev:db`.
- **Estado:** Aceptada.

## Fase 10 — Exportación de los datos de un paciente

### D-084 · Exportación para los derechos de acceso y portabilidad

- **Contexto:** el paciente tiene derecho a recibir sus datos (acceso, art. 15 RGPD) en un
  formato estructurado, de uso común y de lectura mecánica (portabilidad, art. 20).
  `docs/RGPD.md` lo tenía como línea futura.
- **Decisión:**
  - **Quién:** el profesional del paciente, desde su ficha («Exportar datos»), cuando el paciente
    lo pide por el procedimiento que fije el hospital. El paciente no lo descarga desde su
    aplicación, porque su vista de resultados es deliberadamente sencilla, sin detalle, y la
    interpretación corresponde al profesional. Si el DPD decide que el paciente lo descargue él
    mismo, se puede ofrecer la misma exportación en `/api/me` con un cambio pequeño.
  - **Qué:** un fichero JSON con:
    - identificador de formato y versión (`esclerosismedicion/patient-export`, 1) y fecha;
    - una descripción en español del contenido, para quien reciba el fichero;
    - el perfil del paciente sin credenciales ni estado de la cuenta (ni usuario, ni contraseña,
      ni `must_change_password`);
    - todos sus tests de cada tipo, del más antiguo al más reciente, con los mismos campos que
      las páginas de resultados del profesional, incluidas las imágenes del BVMT-R en base64.
      Son puntuaciones brutas, sin baremos.
  - **Cómo:**
    - `GET /api/patients/:recordId/export`: solo pacientes propios (404 si no), auditado
      (`patient_exported`), con `Content-Disposition: attachment`.
    - Antes de descargar, la aplicación avisa de que el fichero contiene datos de salud.
    - El navegador guarda el JSON (indentado, también legible por una persona) desde memoria,
      sin pasar por ningún otro servicio.
  - **Fuera de alcance:** CSV u hojas de cálculo, PDF y exportaciones de varios pacientes.
  - El procedimiento (quién lo pide, cómo se comprueba la identidad y por qué canal se entrega)
    lo fija el DPD del hospital.
- **Estado:** Aceptada.

## Fase 11 — Estímulos emitidos por el servidor

### D-085 · Sesiones de test: el servidor fija los estímulos de cada test real

- **Contexto:** el servidor recalculaba la puntuación a partir de las respuestas brutas, pero los
  estímulos los generaba el navegador. Un cliente modificado podía enviar estímulos inventados o
  elegidos a medida de sus respuestas, y el servidor no lo notaba (riesgo 3 de `docs/PLAN.md`).
- **Decisión:**
  - **Sesión de test:** al empezar un test real, el paciente pide una sesión
    (`POST /api/me/test-sessions`). El servidor guarda en `test_sessions` una semilla aleatoria
    de 32 bits y la devuelve.
  - **Estímulos solo de la semilla:** `REAL_STIMULI` de `shared` genera los estímulos de cada
    prueba real a partir de la semilla. Lo usan el componente de la prueba y el servidor, siempre
    como primer uso del generador aleatorio.
    - SDMT y BVMT-R dependen de los manifiestos del material, que el servidor no tiene: los
      identificadores se ordenan antes de barajar, así que el orden del manifiesto no influye, y
      el servidor toma el conjunto del envío. La semilla fija la disposición (clave, ítems,
      rejilla).
  - **Comprobación:** `POST /api/me/test-sessions/:id/result` valida el envío con el esquema del
    tipo de la sesión, regenera los estímulos y los compara con los enviados. Si no coinciden,
    responde 400 `STIMULI_MISMATCH` y no guarda nada.
  - **Un solo uso e idempotencia:** cada sesión guarda un test como mucho, con una reserva
    atómica. Reenviar el resultado de una sesión ya guardada (respuesta perdida, «Reintentar» de
    D-060) devuelve el mismo resultado con 200, sin duplicar el test.
  - **Caducidad:** 24 horas, para que un «Reintentar» tras perder la conexión siga funcionando;
    un índice TTL borra las sesiones caducadas. Una sesión desconocida, caducada o de otro
    paciente da 409 `TEST_SESSION_EXPIRED`, y la aplicación pide repetir el test en lugar de
    ofrecer un reintento inútil.
  - **Límite:** 30 sesiones por paciente y hora, de sobra para un paciente. Impide que un cliente
    modificado pida semillas hasta dar con unos estímulos que le convengan.
  - Se elimina `POST /api/me/tests/:type`: si siguiera existiendo, la garantía no serviría de
    nada. La API pasa a la versión 2.0.0.
  - **Por qué no un token firmado:** guardar la sesión en el servidor da lo mismo que una firma y
    además permite el uso único, la idempotencia y caducar las sesiones sin estado en el cliente.
  - Las prácticas no tienen sesión: no se guardan.
- **Límites que quedan:**
  - El servidor garantiza qué estímulos se puntúan, no que el paciente los viera ni que
    respondiera él: un cliente modificado aún puede inventar las respuestas.
  - Los datos ya guardados antes de esta fase, y los importados del prototipo, no tienen sesión.
- **Estado:** Aceptada.

## Fase 12 — Periodicidad de los tests

### D-086 · Periodicidad aplicada en el servidor y configurable por el hospital

- **Contexto:** el diseño original dice que estos tests «normalmente se hacen una vez al año», que la
  aplicación permitirá hacerlos más a menudo y que el periodo se fijará en el futuro. D-059 solo
  dejaba la regla preparada en el frontend, compilada y desactivada, y el servidor no la
  aplicaba.
- **Decisión:**
  - `TEST_PERIOD_DAYS`: días mínimos entre dos tests **reales** del mismo tipo, contados desde el
    último; 0 no pone límite. Es una decisión clínica y se cambia sin recompilar. Sustituye a
    `PERIODICITY_CONFIG`.
  - **El servidor la aplica:**
    - al empezar la sesión de un test real (D-085), con 409 `TEST_NOT_AVAILABLE` si aún no le
      toca;
    - al guardar, si otra sesión del mismo test se guardó después de que empezara esta (dos
      pestañas a la vez).
  - **`GET /api/me/test-availability`:** dice al paciente qué tests puede empezar y desde
    cuándo. La aplicación ya no calcula la regla por su cuenta.
  - **Las prácticas no se limitan:** no se guardan ni cuentan como tests. Por eso, a diferencia de
    D-059, un test no disponible no se desactiva en la selección: dice «Solo práctica: el test, a
    partir del…», y en sus instrucciones se puede practicar pero no empezar el test.
  - Un mismo periodo para las seis pruebas. El profesional puede fijar otro para un paciente y
    una prueba desde la Fase 15 (D-089).
- **Límite:** si dos tests del mismo tipo se guardan en el mismo instante desde dos pestañas,
  podrían guardarse los dos.
- **Plazo:** el responsable del proyecto fija **365 días**, el valor por defecto: un test real
  de cada prueba al año, como dice el diseño original. Las prácticas siguen libres. Los tests de API y
  el E2E usan 0, porque repiten tests reales con los mismos pacientes.
- **Estado:** Aceptada.

## Fase 13 — Recuperación de credenciales por email

### D-087 · Recuperación de la contraseña con un enlace al email de la ficha

- **Contexto:** el diseño original propone como línea futura recuperar las credenciales por email o SMS.
  Hasta ahora solo el profesional podía restablecer las de sus pacientes, y no había forma de
  restablecer la de un profesional. El SMS necesita un proveedor de pago, así que se hace solo
  por email. El responsable del proyecto lo aprueba con el envío desactivado hasta que el
  hospital configure su servidor de correo.
- **Decisión:**
  - **Petición:** en «¿Has olvidado tu usuario o tu contraseña?» se escribe el email de la ficha.
    Se buscan las cuentas de ese rol con ese email (hasta 5: un familiar puede ayudar a varios
    pacientes). Se envía un solo mensaje con el usuario y un enlace de cada una. Así se
    recupera también un usuario olvidado.
  - **Sin enumeración:** la respuesta es siempre 202 y el email sale después, en segundo plano.
    Ni la respuesta ni su duración dicen si el email está en alguna ficha. Los límites cuentan lo
    escrito: 20 peticiones por IP cada 15 minutos y 3 por email y rol cada hora.
  - **Enlace:** `APP_PUBLIC_URL/reset-password#<token>`, con 256 bits aleatorios.
    - En la base de datos solo se guarda su SHA-256, en `password_resets`, con índice TTL.
    - Caduca en 60 minutos y sirve una vez: se consume de forma atómica.
    - Pedir otro anula el anterior, y cualquier cambio de contraseña anula los pendientes.
    - Va en el fragmento de la URL: el navegador no lo envía al servidor, no aparece en los logs
      ni en el `Referer`. La página lo quita de la barra de direcciones al abrirse.
  - **Al usarlo:**
    - la política de contraseñas se comprueba antes de consumir el enlace;
    - la contraseña deja de ser temporal y se cierran todas las sesiones;
    - se audita como `password_reset`, y la petición como `password_reset_requested`, sin el
      email.
    - **El segundo factor de los profesionales no cambia:** el enlace no basta para entrar.
  - **Avisos:** cada cambio de contraseña se notifica por email si la ficha tiene uno: por
    enlace, desde el perfil, por el profesional o por soporte (ASVS: avisar de los cambios de
    credenciales).
  - **Mensajes neutros, solo texto:** no nombran la aplicación, la enfermedad ni al paciente,
    porque el buzón puede ser compartido. El remitente (`MAIL_FROM`) y el dominio de los enlaces
    los elige el hospital.
  - **Configuración:**
    - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` y
      `APP_PUBLIC_URL`;
    - `SMTP_REQUIRE_TLS`, a `true` por defecto, nunca envía sin cifrar;
    - sin `SMTP_HOST` la función está desactivada: la pantalla solo dice a quién pedir ayuda y
      las rutas responden 404 `PASSWORD_RESET_DISABLED`.
    - Nueva dependencia: `nodemailer`, sin dependencias propias y con sus tipos.
  - **Fallos de envío:** se registran en el log solo con su código, porque el mensaje del
    servidor de correo suele citar la dirección. La respuesta no cambia y el apagado espera a los
    envíos en curso.
  - **Soporte:** `reset-password --username <u>` da una contraseña temporal a un profesional sin
    email (antes no había forma), tras comprobar su identidad. Los pacientes sin email siguen
    pidiéndoselo a su profesional.
  - La importación del prototipo guarda los emails en minúsculas, como la API, para que se
    encuentren.
- **Límites:**
  - quien controle el buzón controla la contraseña de las cuentas sin segundo factor (los
    pacientes);
  - un email mal escrito en la ficha envía el enlace a otra persona: conviene comprobarlo al dar
    de alta;
  - no hay recuperación por SMS.
- **Estado:** Aceptada. El hospital decide si configura el servidor de correo.

## Fase 14 — Baja de pacientes

### D-088 · Baja del seguimiento sin borrar al paciente

- **Contexto:** los pacientes no se pueden borrar: sus datos forman parte de la
  documentación clínica. Hasta ahora un paciente que dejaba el seguimiento seguía activo: podía
  entrar, hacer tests y recibir enlaces de recuperación, y aparecía entre los pacientes del
  profesional.
- **Decisión:**
  - `patients.fecha_baja` (`Date | null`). `null`, o el campo ausente en las fichas anteriores,
    significa que el paciente está en seguimiento.
  - **Dar de baja:** lo hace el profesional desde la ficha, tras confirmarlo
    (`POST /api/patients/:id/deactivate`).
    - El paciente deja de poder entrar: con la contraseña correcta recibe 403 `ACCOUNT_DISABLED`;
      con una incorrecta, el error de siempre, así que no se descubre nada sin la contraseña.
    - Se cierran sus sesiones (también la renovación) y se anulan sus enlaces de recuperación.
    - Deja de recibir enlaces y avisos por email (D-087).
    - Se conservan su ficha, sus tests y la exportación (que incluye `fecha_baja`).
    - El profesional puede seguir viéndolo, modificarlo y corregir sus BVMT-R.
  - **Reactivar** (`POST /api/patients/:id/reactivate`) le devuelve el acceso con las mismas
    credenciales.
  - Ambas acciones son idempotentes, solo para el profesional del paciente (404 para otro) y se
    auditan (`patient_deactivated`, `patient_reactivated`) cuando cambian el estado.
  - **Lista:** por defecto solo los pacientes en seguimiento. «Mostrar: Dados de baja» enseña los
    otros con la fecha de baja (`?status=inactive`).
  - El número de pacientes del perfil del profesional sigue contándolos todos: siguen asignados a
    él.
  - No se guarda el motivo de la baja (minimización): si hace falta, va en la historia clínica
    del hospital.
- **Límite:** la baja no es la supresión del RGPD. Borrar o anonimizar sigue esperando a que el DPD
  fije el plazo y el procedimiento.
- **Estado:** Aceptada.

## Fase 15 — Periodicidad por prueba y por paciente

### D-089 · El profesional ajusta la periodicidad de cada prueba para un paciente

- **Contexto:** D-086 fija un solo periodo, `TEST_PERIOD_DAYS` (365 días), para todas las pruebas
  y todos los pacientes. Clínicamente puede convenir repetir una prueba más a menudo con un
  paciente (por ejemplo, el SDMT cada 3 meses si se sospecha un deterioro) o no limitarla.
- **Decisión:**
  - `patients.periodicidad`: días por tipo de test (`{ sdmt: 90, jlo: 0 }`), de 0 a 3650; 0 sin
    límite. Una prueba que no aparece sigue el periodo del hospital, así que cambiar
    `TEST_PERIOD_DAYS` sigue afectando a todos los pacientes que no tienen uno propio.
  - **Dónde:** en la ficha del paciente, en una tarjeta «Periodicidad de los tests», con una
    lista para cada prueba: «Como el hospital», «Sin límite» o cada 1, 3, 6 o 12 meses. Se guarda
    al elegir. No está en el formulario de modificación: allí un campo vacío significa «no
    cambiar», y elegir «como el hospital» sería ambiguo.
  - **Qué ve el profesional:** al lado de cada prueba, si el paciente puede hacerla ya o desde
    qué día (`disponibilidad` en `GET /api/patients/:id/summary`; D-091).
  - **API:** `PUT /api/patients/:id` con `periodicidad` sustituye la periodicidad entera (`{}` =
    la del hospital); se audita como `patient_updated`.
  - **El servidor la aplica:**
    - la disponibilidad del paciente y la comprobación al empezar y al guardar un test (D-086)
      usan el periodo de cada prueba;
    - `GET /api/me/test-availability` lo devuelve por prueba (`dias`, D-091) en lugar de uno
      general.
  - Al dar de alta un paciente todas las pruebas siguen al hospital; se ajusta después en la
    ficha.
- **Estado:** Aceptada.

## Fase 16 — Avisos por email cuando vuelve a tocar un test

### D-090 · Recordatorios de tests, desactivados por defecto y desactivables por paciente

- **Contexto:** con la periodicidad (D-086, D-089) un paciente puede tardar meses en volver a
  hacer un test, y nada se lo recuerda. Ya existe el envío de emails (D-087).
- **Decisión** (el responsable del proyecto elige desactivados por defecto y desactivables por
  paciente):
  - `TEST_REMINDERS`, `false` por defecto. Solo funcionan con `TEST_REMINDERS=true` y servidor de
    correo; sin servidor, el backend lo avisa al arrancar y no envía nada.
  - **A quién:** pacientes en seguimiento (D-088), con email en la ficha y con
    `patients.recordatorios` a `true` (por defecto). El profesional lo desactiva en la ficha
    («Avisarle por email cuando le vuelva a tocar un test»); sin email, el interruptor aparece
    desactivado y lo explica. Solo aparece si el hospital envía avisos (`recordatorios_hospital` en el
    resumen del paciente).
  - **Cuándo:** cuando una prueba que el paciente ya hizo vuelve a estar disponible con su
    periodo (D-089). Las pruebas nunca hechas y las que no tienen límite no avisan.
    - Un solo aviso por cada vez que algo vuelve a tocar (`patients.recordatorio_enviado`): no
      se repite aunque el paciente no haga el test.
    - Como mucho uno por semana, y solo entre las 10:00 y las 19:00, hora peninsular.
  - **Cómo:** el servidor lo comprueba cada hora, en segundo plano. Reserva cada aviso en la base
    de datos antes de enviarlo, así que dos instancias no lo duplican; si el envío falla, deshace
    la reserva y lo intenta en la siguiente comprobación. Se audita como `test_reminder_sent`, por
    `system`.
  - **Mensaje neutro:** «Ya puedes volver a hacer tus tests», con el usuario y el enlace de
    acceso. No dice qué pruebas ni nombra la aplicación o la enfermedad (D-087), e indica que los
    avisos se quitan pidiéndoselo al profesional.
- **Límite:** el paciente no podía desactivarlos por sí mismo; resuelto en la Fase 18 (D-092).
- **Estado:** Aceptada.

## Fase 17 — Campos de datos en español

### D-091 · Los campos de datos que añadimos, en español; los técnicos, en inglés

- **Contexto:** los campos del diseño original están en español (`nombre`, `medico`, `fecha_app`…),
  salvo unos pocos en inglés (`username`, `last_activity`, `record_id`, los de los tests). Los
  que se añadieron después mezclaban los dos idiomas: `fecha_baja` o `periodicidad`, pero
  `pendingBvmt`, `completedTypes` o `remindersEnabled`.
- **Decisión** (el responsable del proyecto elige solo los campos de datos):
  - **Español, en `snake_case`:** los campos que describen pacientes, tests, resultados,
    disponibilidad y avisos. Cambian en la API:

    | Antes                                                  | Ahora                                              |
    | ------------------------------------------------------ | -------------------------------------------------- |
    | `pendingBvmt` (lista de pacientes)                     | `bvmt_pendiente`                                   |
    | `completedTypes`, `counts`, `pendingBvmt`              | `tipos_realizados`, `num_tests`, `bvmt_pendientes` |
    | `periodicity` (`defaultDays`, `tests`)                 | `disponibilidad` (`dias_hospital`, `tests`)        |
    | `available`, `nextAvailableAt`, `periodDays`, `custom` | `disponible`, `disponible_desde`, `dias`, `propio` |
    | `remindersEnabled`                                     | `recordatorios_hospital`                           |
    | `score`, `maxScore`, `pending` (resultados)            | `puntuacion`, `puntuacion_maxima`, `pendiente`     |
    | `format`, `generated_at`, `patient` (exportación)      | `formato`, `fecha_exportacion`, `paciente`         |

  - **Siguen en inglés:**
    - los técnicos: autenticación (`accessToken`, `expiresIn`, `userType`), segundo factor
      (`mfa`, `mfaToken`, `recoveryCodes`, `must_setup_mfa`), sesiones de test, enlaces de
      recuperación y colecciones internas (`sessions`, `test_sessions`, `password_resets`,
      `audit_logs`);
    - los códigos de error y de validación;
    - el discriminador `type` y los parámetros de consulta (`sort`, `status`, `q`);
    - los nombres que la especificación ya daba en inglés (`username`, `last_activity`,
      `must_change_password`, `corrected_by` y los campos de los tests).
  - El código interno sigue en inglés (`testTotal`, `testAvailability`, tipos y variables): el
    backend traduce al construir la respuesta.
  - Rompe la API, que pasa a la versión 3.0.0. Ninguna instalación la usaba todavía, así que la
    versión del formato de exportación sigue en 1.
- **Estado:** Aceptada.

## Fase 18 — Avisos desde el perfil del paciente

### D-092 · El paciente activa o desactiva sus propios avisos

- **Contexto:** con D-090 solo el profesional podía quitar los avisos de un paciente. Recibir
  emails es una preferencia del propio paciente, y quitarlos no debería depender de pedírselo a
  nadie.
- **Decisión:**
  - En «Mi perfil», si el hospital envía avisos, el paciente tiene el interruptor «Avisarme por
    email cuando pueda volver a hacer mis tests». Cambia el mismo campo que el profesional
    (`patients.recordatorios`), así que los dos ven siempre lo mismo.
  - Sin email en la ficha aparece desactivado y le explica que se lo pida a su profesional (el
    paciente no puede cambiar su email). Con contraseña temporal no aparece: primero tiene que
    elegir una.
  - `PATCH /api/me/reminders` (`{ recordatorios }`), solo para pacientes; se audita como
    `reminders_changed`. `GET /api/me` le dice si el hospital envía avisos
    (`recordatorios_hospital`).
  - El email de aviso dice ahora que se pueden desactivar en «Mi perfil» o pidiéndoselo al
    profesional.
- **Estado:** Aceptada.

## Fase 19 — Ficheros locales

### D-093 · Documentos de trabajo solo locales

- **Contexto:** el responsable del proyecto decide que dos documentos de trabajo (la
  especificación del encargo y las instrucciones para el asistente de programación) no se
  publiquen en GitHub.
- **Decisión:**
  - Se retiran del repositorio y se excluyen en `.git/info/exclude`, que es local, así que ningún
    fichero versionado los nombra. Siguen en la copia local, igual que el PDF del diseño
    original (D-012).
  - Nada del código ni de los tests los lee, y la documentación y los comentarios ya no citan sus
    secciones.
  - Prettier los deja intactos con un fichero de exclusiones también local
    (`.prettierignore.local`), que los scripts `format` y `format:check` leen si existe.
- **Límite:** las versiones anteriores siguen en el historial de Git ya publicado; quitarlas de
  ahí exigiría reescribirlo.
- **Estado:** Aceptada.

## Fase 20 — Dibujos del BVMT-R en los datos ficticios

### D-094 · El seed dibuja las figuras y los dibujos del BVMT-R

- **Contexto:** los BVMT-R del seed guardaban una imagen JPEG en blanco de 8 × 8 píxeles, así que
  en la vista del profesional no se veían ni las figuras ni los dibujos, y no se podía probar ni
  enseñar la corrección con los datos ficticios.
- **Decisión:**
  - El seed compone las dos imágenes como el frontend (2 × 3 celdas de 300 × 240 px): la
    cuadrícula con las seis figuras provisionales en el orden del test y unos dibujos «a mano»
    (trazos algo torcidos, desplazados y de otro tamaño) que cuadran con la corrección guardada:
    las correctas bien copiadas en su celda, las mal colocadas en la celda de otra figura, las
    parecidas sin una de sus partes (nunca el contorno) y los errores en blanco o con una forma
    que no está en el test. Los BVMT-R pendientes se dibujan con una corrección inventada que no
    se guarda.
  - Las figuras copian los SVG provisionales de `apps/frontend/public/assets/bvmt/real`; si el
    hospital los sustituye, solo dejan de coincidir los dibujos del seed.
  - Las imágenes se codifican con un codificador JPEG mínimo propio (escala de grises, tablas
    estándar), sin añadir dependencias; solo lo usan los scripts de desarrollo.
  - Los dibujos usan su propio generador aleatorio, así que el resto de los datos ficticios
    (puntuaciones, avisos clínicos) no cambia.
- **Estado:** Aceptada.
