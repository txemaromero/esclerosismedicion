# Plan de trabajo detallado

Desarrollo del plan de fases del encargo. Cada fase termina con `npm run check` en
verde, actualización de `docs/DECISIONES.md` y de este fichero, commit en `main` y un resumen
para validación. No se avanza con tests en rojo.

| Fase | Contenido                            | Estado        |
| ---- | ------------------------------------ | ------------- |
| 0    | Preparación del monorepo             | ✅ Completada |
| 1    | `packages/shared`                    | ✅ Completada |
| 2    | Backend                              | ✅ Completada |
| 3    | Frontend base                        | ✅ Completada |
| 4    | Profesional: gestión pacientes       | ✅ Completada |
| 5    | Pruebas del paciente                 | ✅ Completada |
| 6    | Resultados del profesional           | ✅ Completada |
| 7    | Calidad (E2E, a11y, seguridad, RGPD) | ✅ Completada |
| 8    | Despliegue y documentación           | ✅ Completada |
| 9    | Segundo factor (TOTP) profesionales  | ✅ Completada |
| 10   | Exportación de datos del paciente    | ✅ Completada |
| 11   | Estímulos emitidos por el servidor   | ✅ Completada |
| 12   | Periodicidad de los tests            | ✅ Completada |
| 13   | Recuperación de credenciales (email) | ✅ Completada |
| 14   | Baja de pacientes                    | ✅ Completada |
| 15   | Periodicidad por prueba y paciente   | ✅ Completada |
| 16   | Avisos por email de tests            | ✅ Completada |
| 17   | Campos de datos en español           | ✅ Completada |
| 18   | Avisos desde el perfil del paciente  | ✅ Completada |
| 19   | Ficheros locales                     | ✅ Completada |
| 20   | Dibujos del BVMT-R en el seed        | ✅ Completada |

---

## Fase 0 — Preparación ✅

- Monorepo npm workspaces (`packages/*`, `apps/*`), TypeScript 6.0 estricto, ESM.
- ESLint 10 (flat config, reglas _type-aware_ `strictTypeChecked`) + Prettier; Husky
  (`pre-commit` con lint-staged, `commit-msg` con Conventional Commits).
- CI en GitHub Actions: formato → build → lint → typecheck → tests con cobertura.
- `docker-compose.dev.yml` (MongoDB 8 en loopback, usuario de aplicación con `readWrite` creado por
  `docker/mongo-init`), `.env.example`.
- Esqueletos de `shared` (tipos de test) y `backend` (validación del entorno con zod) con tests.
- `docs/DECISIONES.md` (D-001…D-013), este plan.

## Fase 1 — `packages/shared` ✅

**Objetivo:** todo lo que deben compartir frontend y backend, sin dependencias de plataforma.

```
packages/shared/src/
├── constants.ts            TEST_TYPES, roles, sexo, rangos EDSS
├── test-config.ts          TODAS las constantes de las pruebas (duraciones, nº ítems, umbrales, trial)
├── random.ts               RNG con semilla (mulberry32) + utilidades (shuffle, pick, randomInt)
├── time.ts                 formato mm:ss y conversión segundos ↔ mm:ss
├── text.ts                 normalización (minúsculas, sin tildes, sin artículos, sin puntuación)
├── schemas/                zod: auth, password-policy, patient, professional, query params,
│                           envíos brutos de cada test, corrección BVMT-R, respuestas de la API
├── scoring/
│   ├── pasat.ts            generar estímulos; puntuar → aciertos/errores/no respuestas, totales y por minuto, times/result_increment
│   ├── sdmt.ts             generar clave e ítems; puntuar → aciertos, errores, curva, symbol_mistakes (confusión = símbolo con ese número)
│   ├── clnt.ts             clasificar respuesta (lt5 / 5to20 / indication / incorrect, compensación 1 s), totales
│   ├── cowat.ts            limpiar transcripción, deduplicar, validar por categoría (animales, P, P sin E, D trial), raíz opcional
│   ├── bvmt.ts             validar suma = 6 y calcular resultado (2·correctas + mal colocadas + similares)
│   └── jlo.ts              generar ítems (11 líneas a 18°, 2 fragmentos), puntuar (líneas /60, ítems completos /30)
└── data/
    ├── animales.json            ≥ 270 animales en español, singular y plural
    ├── nombres-propios-p.json   nombres propios y topónimos con P
    └── clnt-manifest.json       manifiesto CLNT-II (id, categoría, pregunta, imagen, respuesta, aceptadas)
```

- Los listados de palabras y el manifiesto CLNT-II viven en `shared` porque **el backend los
  necesita para recalcular** COWAT y CLNT-II. El frontend los copia a `assets/` en el build
  (`assets/clnt/manifest.json`, como pide el encargo) → una sola fuente de verdad.
- **Línea temporal del PASAT** (decisión a registrar): dígito _i_ (0…36) en _t_ = 5·_i_ s; la
  ventana de la suma _i_ es [5·_i_, 5·_i_+5). El reloj «tiempo restante 3:00» arranca al aparecer
  la matriz (2.º dígito). Minuto 1 = sumas 1–12, minuto 2 = 13–24, minuto 3 = 25–36.
- Tests: cobertura ≥ 90 % (umbral ya configurado), casos frontera de cada umbral, política de
  contraseñas (≥ 7 caracteres, ≥ 1 mayúscula, ≥ 1 símbolo = carácter no alfanumérico Unicode).

**Resultado:** 184 tests, cobertura 99,6 % de líneas y 93,8 % de ramas. Además de lo previsto:
`scoring/records.ts` (`computeTestRecordFields`, lo que usará el backend para recalcular),
`scoring/summary.ts` (total del paciente, alerta SDMT, totales BVMT-R, periodicidad desactivada),
`types/` (registros y DTO de la API) y el subpaquete `@esclerosismedicion/shared/testing` con
envíos sintéticos válidos para tests de API y `seed-dev`. Decisiones D-014 a D-026.

## Fase 2 — Backend ✅

- Dependencias previstas: `express` 5, `mongoose` 9, `helmet`, `express-rate-limit`, `pino` +
  `pino-http`, `cookie-parser`, `compression`, `jose` (JWT, sin dependencias), `bcrypt`. Dev:
  `supertest`, `mongodb-memory-server`, `tsx`.
- Modelos Mongoose del encargo con `timestamps`, índices únicos (`record_id`, `username`,
  `{record_id, test_id}`), `password` con `select: false`. Colecciones `counters` y `audit_logs`
  (+ `sessions` para refresh tokens, ver abajo).
- Auth: access token JWT corto (en memoria del cliente) + refresh token rotatorio en cookie
  `httpOnly; Secure; SameSite=Strict; Path=/api/auth`, guardado con hash en `sessions` para poder
  revocarlo (logout, cambio de contraseña, detección de reutilización).
- Middlewares: `requireAuth`, `requireRole`, `ownsPatient` (404 si no es suyo), `validate(zod)`,
  `errorHandler` (`{error:{code,message}}` en español), `rateLimit` (login 5/15 min por IP+usuario),
  `audit`.
- Servicios: alta de paciente (counter atómico, hash, `num_patients`), guardado de tests (counter
  `<type>:<record_id>`, **recalcular** con `shared`, `last_activity`), corrección BVMT-R.
  `num_patients` se mantiene con `$inc` y además se recalcula con `countDocuments` al leer (D-…).
- Scripts: `create-professional` (CLI interactivo), `seed-dev` (2 profesionales, 6 pacientes, ≥ 2
  tests de cada tipo, datos claramente ficticios), `import-legacy` (mongodump del prototipo →
  fechas String→Date, re-hash, `telefono`→String, relleno de `counters`), `dev-db`
  (mongodb-memory-server persistente, alternativa a Docker).
- Tests de API (Supertest + mongodb-memory-server): todos los del encargo.
- `docs/openapi.yaml` y primera versión de `docs/MODELO_DATOS.md` (Mermaid).

**Resultado:** 105 tests de API (Supertest + mongodb-memory-server) que cubren todo lo pedido:
login correcto/incorrecto, rate limit, cambio de credenciales y unicidad, aislamiento entre
profesionales (404), roles (403), totales manipulados rechazados, `test_id` secuencial bajo
concurrencia, inexistencia de borrado, rotación/revocación de sesiones, auditoría sin datos
personales, seed e importación del prototipo. Probado además de extremo a extremo con `dev:db`

- `seed:dev` + API compilada. Cambios respecto a lo previsto: `must_change_password` también
  para profesionales (D-033); sin `pino-http`, `cors` ni `cookie-parser` (D-037). Incidencia
  abierta D-034 (cierre nativo intermitente de Node en Windows durante los tests).
  Los ids de símbolos SDMT y figuras BVMT-R de los simuladores se alinearon con los manifiestos
  del frontend en la Fase 5 (D-055).

## Fase 3 — Frontend base ✅

- `apps/frontend` con Angular CLI 22 (standalone, signals, control flow) + `@ionic/angular` 9 +
  Capacitor (solo configuración). angular-eslint añadido a la configuración raíz.
- Tema: cabecera con marca y hueco para logotipo del hospital (`assets/branding/`), tarjetas verde
  claro, botones grandes redondeados, tipografía ≥ 18 px en instrucciones, contraste AA.
- `src/app/i18n/es.ts`: **único fichero de literales**.
- Núcleo: `AuthService` (token en memoria, sesión restaurada con `/api/auth/refresh` al arrancar),
  interceptores (bearer, 401 → refresh → reintento único, mapeo de errores), guards (`roleGuard`,
  `mustChangePasswordGuard`, `canDeactivate` genérico).
- Pantallas: Home, Login (`/api/health` al cargar, `ion-loading`, alertas), Perfil (compartido por
  ambos roles), menú principal del paciente y del profesional (cascarón).
- Rutas lazy por rol, como en el encargo.

**Resultado:** app Ionic 9 + Angular 22 sin zone.js. Pantallas Home, Login, Perfil (ambos roles),
menú del paciente y estructura del menú profesional; las entradas «Mis resultados» y «Realizar
tests» llevaban a una página temporal «En preparación» (retirada en la Fase 6). 46 tests unitarios y una
prueba de humo en Chromium con Playwright contra el backend real. Bundle inicial de 572 kB
(145 kB comprimidos) tras optimizar los imports de Ionic y zod (D-040, D-042). Capacitor solo
con configuración (D-041). Decisiones D-040 a D-048.

## Fase 4 — Profesional ✅

- Lista de pacientes: `ion-searchbar` (nombre/apellidos/ID, mantiene orden), `ion-select` de orden
  (nombre por defecto / última actividad), badge «BVMT-R pendiente», `ion-refresher` + botón,
  `ion-fab` (crear, perfil, refrescar).
- Alta: formulario completo con `ion-datetime`, generador de contraseña conforme a la política,
  aviso de salida con cambios, modal de credenciales (copiar/imprimir), toast.
- Ficha: datos, selector de tests **solo con tipos completados**, aviso BVMT-R pendiente.
- Modificación: valores actuales visibles, solo se envían campos cambiados, reseteo de
  usuario/contraseña (`must_change_password`).

**Resultado:** lista con búsqueda instantánea por palabras, orden, aviso de BVMT-R pendiente,
_pull-to-refresh_, botón de refrescar y botones flotantes. Alta con selector de EDSS, fecha con
`ion-datetime`, contraseña generada y diálogo de credenciales para copiar o imprimir. Ficha con
solo las pruebas realizadas. Modificación parcial y restablecimiento de credenciales. 72 tests
unitarios del frontend. Recorrido completo en Chromium contra el backend real sin errores de
consola: búsqueda, orden, alta con validación y aviso al salir, ficha, cambio de un campo,
restablecimiento y vista móvil. Decisiones D-049 a D-054.

## Fase 5 — Pruebas del paciente ✅

- Selección (6 botones grandes; lógica de periodicidad preparada tras _flag_ desactivado) e
  instrucciones por test con ilustración/animación y botones Volver / Hacer una prueba / Empezar.
- Cascarón común de ejecución: máquina de estados `countdown → running → finished → saving → done`,
  cuenta atrás de 3 círculos verdes, barra «TIEMPO RESTANTE DE TEST», tarjeta de resultado,
  aviso de trial, `canDeactivate`, limpieza en `ngOnDestroy`.
- Servicios abstraídos e inyectables: audio, síntesis de voz, reconocimiento de voz, reloj → se
  sustituyen por _fakes_ en tests y en E2E (`environment.e2eFakeSpeech`).
- Orden: JLO → SDMT → PASAT → BVMT-R → COWAT → CLNT-II.
- Material original provisional: 9+9 símbolos SDMT y 6+6 figuras BVMT-R en SVG con manifiestos,
  audios de dígitos del PASAT (con _fallback_ `speechSynthesis` es-ES), 40+2 imágenes CLNT-II.
- Resultados del paciente: tarjetas deslizables por tipo de test, sin gráficas, BVMT-R pendiente.

**Resultado:** selección de tests, instrucciones con ilustración original y aviso de voz, y
ejecución de las seis pruebas en modo práctica y real: cuenta atrás, barra de tiempo, guardado
con reintento y tarjeta de resultado con la puntuación del servidor. Al salir a mitad se pide
confirmación y el test se detiene. «Mis resultados» con tarjetas deslizables. Voz y audio
inyectables con _fakes_ para E2E (D-056). Material SVG provisional cargado desde manifiestos;
los audios del PASAT se generan en local y no se versionan (D-057). 107 tests unitarios del
frontend. Recorrido completo en Chromium contra el backend real, con los _fakes_ y reloj
simulado: las seis pruebas en práctica y real, salida a mitad del PASAT, resultados y vista
móvil, sin errores de consola. Sin dependencias nuevas. Decisiones D-055 a D-062.

## Fase 6 — Resultados del profesional ✅

- Envoltorio propio y mínimo de Chart.js (evita `ng2-charts`, que arrastra `@angular/cdk`).
- Página de resultados común: cabecera del paciente, `ion-segment` «Evolución» + una pestaña por
  test, gráficas creadas al activar la pestaña, colores consistentes.
- Las 6 páginas del encargo, alerta clínica SDMT (caída ≥ 4 puntos), formulario de corrección
  BVMT-R con total en vivo y refresco automático.

**Resultado:** página de resultados por tipo de test con cabecera del paciente, pestañas
«Evolución» + una por test e «Información general». Seis vistas con las gráficas pedidas y,
junto a cada gráfica, una tabla con sus datos. Colores validados para daltonismo y contraste
(D-064). Aviso clínico del SDMT. Corrección del BVMT-R con botones 0–6, total en vivo,
confirmación y vista actualizada al guardar, más un diálogo de zoom para comparar la referencia
con el dibujo. Única dependencia nueva: `chart.js` (D-063), en el _chunk_ diferido de los
resultados. 140 tests unitarios del frontend. Recorrido en Chromium contra el backend real con
los datos del seed: las seis páginas y sus pestañas, tablas de datos, aviso clínico, corrección
de un BVMT-R dibujado por un paciente, paciente de otro profesional y vista móvil. Decisiones
D-063 a D-068.

## Fase 7 — Calidad ✅

- Playwright: checklists completos de paciente y profesional contra backend real
  con BD en memoria y _fakes_ de voz/audio. axe-core sin violaciones serias en pantallas del
  paciente. Job de E2E en CI.
- Rendimiento: lazy loading por ruta, presupuestos de bundle en `angular.json`.
- Revisión de seguridad con OWASP ASVS nivel 1 y revisión RGPD (minimización, logs, retención de
  `audit_logs` con índice TTL configurable, tratamiento de voz por el navegador).
- `docs/VALIDACION.md` con los checklists para validación manual con el hospital.

**Resultado:** suite E2E con Playwright (23 pruebas, unos 9 minutos) contra el backend real con
MongoDB efímero y los _fakes_ de voz y audio. Cubre:

- los checklists completos de paciente y profesional, con puntuaciones esperadas exactas en cada
  prueba;
- los accesos indebidos entre profesionales y de pacientes a pantallas del profesional;
- una auditoría axe-core de todas las pantallas del paciente y las principales del profesional,
  con cero infracciones graves tras corregir tres problemas de contraste.

Job de E2E y auditoría de dependencias en el CI. La revisión de seguridad (ASVS 5.0 nivel 1)
añade una duración máxima absoluta de la sesión y la retención configurable de `audit_logs`.
Documentos `docs/SEGURIDAD.md`, `docs/RGPD.md` y `docs/VALIDACION.md`. Presupuesto para el
_chunk_ con Chart.js. Decisiones D-069 a D-074. El responsable del proyecto cerró después D-071 (730
días de retención) y D-072 (se mantiene la política de contraseñas del diseño original).

## Fase 8 — Despliegue y documentación ✅

- Dockerfiles multi-stage (backend con usuario no root; web con Nginx), `docker-compose.yml`
  (mongo sin puerto expuesto, backend, web con TLS por volumen, cabeceras de seguridad,
  `try_files`), job de CI que construye las imágenes.
- `docs/DESPLIEGUE.md` (Docker; alternativa Apache + pm2 con `pm2 reload`; backups con
  `mongodump`/`mongorestore`; restauración; rotación de secretos; datos dentro del hospital).
- `README.md` (arranque local en < 5 comandos con `seed-dev`, líneas futuras), `docs/API.md`,
  `docs/MODELO_DATOS.md`, `docs/openapi.yaml` final.

**Resultado:**

- **Docker:** imágenes _multi-stage_ de la API y de la web, que corren sin privilegios, y
  `docker-compose.yml` con MongoDB en una red interna sin puertos, TLS por volumen, cabeceras de
  seguridad, CSP estricta y logs que rotan (D-075, D-076). Como aquí no hay Docker, un job del CI
  construye las imágenes y arranca la pila entera para comprobarla.
- **Alternativa clásica:** configuración de Apache y pm2 en `deploy/`, que no se ha podido probar
  en esta máquina.
- **Operación:** scripts de copia y restauración, y `docs/DESPLIEGUE.md` con actualizaciones,
  restauración y rotación de secretos.
- **Desarrollo:** arranque local en tres comandos con `npm run dev` (D-078).
- **Documentación:** `README.md`, `docs/API.md` y `docs/openapi.yaml` 1.0.0, con un test que
  comprueba que documenta exactamente las rutas de la API.
- **Hallazgo y corrección:** al probar la build de producción en Chrome real, la comprobación del
  reconocimiento de voz podía quedarse colgada. Ahora tiene límites de tiempo y un estado
  «preparando» (D-077).

Decisiones D-075 a D-078.

## Fase 9 — Segundo factor de los profesionales (TOTP) ✅

Primera línea futura tras el plan original, decidida por el responsable del proyecto: compensa la
política de contraseñas del diseño original (D-072), ya que los profesionales acceden a datos de salud
de muchos pacientes.

**Resultado:**

- **Login en dos pasos** para los profesionales: contraseña y código de 6 cifras de una
  aplicación de autenticación (TOTP, RFC 6238), o un código de recuperación. Cada código sirve
  una sola vez; 5 errores por cuenta cada 15 minutos (D-080).
- **Obligatorio:** tras la contraseña (y su cambio, si es temporal), el profesional configura el
  segundo factor con un QR y guarda 10 códigos de recuperación. Hasta entonces solo accede a su
  perfil. Activarlo cierra las demás sesiones.
- **Perfil:** estado, códigos de recuperación restantes, generar códigos nuevos y pasar a otro
  móvil (con un código actual).
- **Soporte:** `reset-mfa --username <u>` (móvil y códigos perdidos) o `--all` (clave filtrada).
- **Secretos cifrados** con AES-256-GCM y una clave propia, `MFA_ENCRYPTION_KEY` (D-081).
- **QR** dibujado en SVG con `uqr`, la única dependencia nueva (D-082).
- **Desarrollo y pruebas:** secretos ficticios fijos en el seed y `npm run dev:totp`; reloj
  inyectable en los tests de la API; la suite E2E calcula los códigos con su propia
  implementación de la RFC (D-083).
- **Tests:** vectores de la RFC, 19 tests de API del segundo factor, specs del login, la
  configuración, el perfil y los componentes, y E2E del alta, el login con código y con código de
  recuperación, con auditoría de accesibilidad de las pantallas nuevas.

Decisiones D-080 a D-083.

## Fase 10 — Exportación de los datos de un paciente ✅

Segunda línea futura: atiende los derechos de acceso y portabilidad del paciente (arts. 15 y 20
del RGPD), que `docs/RGPD.md` tenía pendientes.

**Resultado:**

- **«Exportar datos»** en la ficha del paciente: tras avisar de que el fichero contiene datos de
  salud, descarga un JSON con el perfil (sin credenciales) y todos los tests de cada tipo con su
  detalle, incluidas las imágenes del BVMT-R.
- **API:** `GET /api/patients/:recordId/export`, solo para pacientes propios y auditado
  (`patient_exported`). Formato con identificador y versión, y una descripción en español para
  quien reciba el fichero.
- **Tests:** API (contenido, sin credenciales, igual que las páginas de resultados, paciente sin
  tests, aislamiento, auditoría), specs de la página y de la descarga, y un E2E que descarga el
  fichero en Chromium y lo comprueba.

Decisión D-084. El procedimiento (identidad del solicitante y canal de entrega) lo fija el DPD.

## Fase 11 — Estímulos emitidos por el servidor ✅

Tercera línea futura: cierra el riesgo 3 (estímulos generados en el cliente).

**Resultado:**

- **Sesiones de test:** cada test real empieza con una sesión que guarda una semilla aleatoria.
  Los estímulos salen solo de esa semilla, con una función de `shared` que usan el navegador y
  el servidor.
- **Comprobación en el servidor:** al guardar, regenera los estímulos y rechaza el envío si no
  coinciden. Cada sesión guarda un test; reenviarlo devuelve el mismo resultado, sin duplicarlo.
- **Caducidad de 24 horas** y como mucho 30 sesiones por paciente y hora.
- **API 2.0.0:** sale `POST /api/me/tests/:type` y entran `POST /api/me/test-sessions` y
  `POST /api/me/test-sessions/:id/result`.
- **Aplicación:** el paciente no nota nada. Si un test ya no se puede guardar, se explica y se
  ofrece repetirlo en lugar de un reintento inútil.
- **Tests:** `shared` (determinismo, independencia del manifiesto, manipulación de cada prueba),
  API (estímulos ajenos, uso único, envíos simultáneos, sesiones caducadas o de otro paciente,
  límite), specs de los componentes (lo que emiten es lo que aceptaría el servidor) y de la
  página, y la suite E2E con los tests reales del paciente.

Decisión D-085.

## Fase 12 — Periodicidad de los tests ✅

Cuarta línea futura: la regla del diseño original (un test cada cierto tiempo), que D-059 dejó solo
preparada en el frontend.

**Resultado:**

- **Regla en el servidor:** `TEST_PERIOD_DAYS` fija los días mínimos entre dos tests reales del
  mismo tipo: 365 por defecto, y 0 no pone límite. Se comprueba al empezar la sesión del test y, para
  dos pestañas a la vez, al guardarlo.
- **API:** `GET /api/me/test-availability` dice qué tests se pueden empezar y desde cuándo.
- **Paciente:** la selección indica desde qué día vuelve a estar disponible un test hecho hace
  poco. En sus instrucciones se puede practicar pero no empezar el test. Las prácticas no se
  limitan nunca.
- **Tests:** `shared`, API (sin límite por defecto, con 30 días, dos sesiones a la vez, solo
  pacientes) y specs de la selección, las instrucciones y el runner.

Decisión D-086. El periodo es una decisión clínica: el responsable del proyecto fija 365 días.

## Fase 13 — Recuperación de credenciales por email ✅

Quinta línea futura: recuperar el acceso sin pasar por el profesional ni por soporte. Solo por
email: el SMS necesita un proveedor de pago.

**Resultado:**

- **Paciente o profesional:** en «¿Has olvidado tu usuario o tu contraseña?» escribe el email de
  su ficha y recibe su usuario y un enlace de un solo uso, que caduca en 60 minutos, para elegir
  otra contraseña. La pantalla dice siempre lo mismo, esté o no el email en alguna ficha, y
  explica a quién pedir ayuda si no tiene email.
- **Servidor:**
  - enlaces guardados como hash, consumidos de forma atómica y anulados por cualquier cambio de
    contraseña;
  - sesiones cerradas al usarlos, y aviso por email de cada cambio de contraseña;
  - el segundo factor de los profesionales sigue haciendo falta;
  - envío en segundo plano y límites por IP y por email.
- **Configuración:** `SMTP_*`, `MAIL_FROM` y `APP_PUBLIC_URL`. Sin servidor de correo, desactivada.
- **Soporte:** `reset-password` para profesionales sin email, que antes no tenían forma de
  recuperar la contraseña.
- **Tests:**
  - `shared`: esquemas;
  - entorno y API: enlace, uso único, caducidad, varias cuentas, roles, segundo factor, anulación,
    avisos, límites, fallo del servidor de correo y script;
  - specs de las dos páginas;
  - E2E del recorrido completo con un buzón en memoria, y auditoría de accesibilidad de las
    pantallas nuevas.

Decisión D-087. Activarla es decisión del hospital: necesita su servidor de correo.

## Fase 14 — Baja de pacientes ✅

Primera de las mejoras propuestas después de las líneas futuras: los pacientes no se pueden
borrar, pero sí dejar de seguir.

**Resultado:**

- **Profesional:** «Dar de baja» y «Reactivar» en la ficha del paciente, con confirmación. La
  lista muestra por defecto los pacientes en seguimiento y, aparte, los dados de baja con su
  fecha.
- **Paciente de baja:**
  - no puede entrar, y se lo explica la pantalla de acceso;
  - sus sesiones y enlaces de recuperación se anulan, y no recibe emails;
  - sus datos y tests se conservan.
- **Tests:** API (acceso, sesiones, lista, conservación de los datos, idempotencia, aislamiento,
  enlaces), specs de la lista y la ficha, y E2E de baja y reactivación.

Decisión D-088.

## Fase 15 — Periodicidad por prueba y por paciente ✅

Segunda mejora: el periodo de D-086 era el mismo para todas las pruebas y todos los pacientes.

**Resultado:**

- **Profesional:** en la ficha, «Periodicidad de los tests» elige para cada prueba «Como el
  hospital», «Sin límite» o cada 1, 3, 6 o 12 meses, y muestra desde cuándo puede hacerla el
  paciente.
- **Servidor:** la disponibilidad y las comprobaciones de los tests reales usan el periodo de
  cada prueba para ese paciente, o el del hospital si no tiene uno propio.
- **Tests:** `shared` (esquema y periodo efectivo), API (periodos propios, vuelta al del
  hospital, validación), specs de la tarjeta y E2E: el profesional fija un periodo y el paciente
  solo puede practicar esa prueba.

Decisión D-089.

## Fase 16 — Avisos por email cuando vuelve a tocar un test ✅

Tercera mejora: avisar al paciente cuando puede volver a hacer sus tests.

**Resultado:**

- **Hospital:** `TEST_REMINDERS`, desactivado por defecto; necesita el servidor de correo.
- **Profesional:** en la ficha, un interruptor para desactivar los avisos de un paciente y la
  fecha del último.
- **Servidor:**
  - cada hora busca pacientes en seguimiento con email y avisos activados a los que les ha
    vuelto a tocar una prueba ya hecha;
  - un aviso por cada vez que algo toca, como mucho uno por semana y en horario de día;
  - sin duplicados entre instancias, y reintento si falla el envío.
- **Tests:** API (cuándo se avisa y cuándo no, semana mínima, horario, fallos, interruptor),
  specs del interruptor y E2E: el profesional desactiva y reactiva los avisos de un paciente.

Decisión D-090.

## Fase 17 — Campos de datos en español ✅

Los campos de datos añadidos después del diseño original mezclaban inglés y español. Ahora los de
datos están en español y `snake_case`, como los del diseño original, y los técnicos siguen en inglés,
como el resto del código.

**Resultado:** API 3.0.0 con los campos renombrados (tabla en D-091), el frontend y los tests
adaptados, y la documentación (`API.md`, `openapi.yaml`) al día.

Decisión D-091.

## Fase 18 — Avisos desde el perfil del paciente ✅

El paciente ya no tiene que pedir a su profesional que le quite los avisos por email.

**Resultado:** en «Mi perfil», un interruptor para activar o desactivar sus avisos (si el hospital
los envía), el mismo que ve el profesional en su ficha. Tests de `shared`, de API (cambio, efecto en
los avisos, auditoría, solo pacientes), specs del perfil y E2E.

Decisión D-092.

## Fase 19 — Ficheros locales ✅

Dos documentos de trabajo (la especificación del encargo y las instrucciones para el asistente)
dejan de estar en el repositorio: siguen en la copia local, excluidos solo en `.git/info/exclude`.
Ningún fichero versionado los nombra ni cita sus secciones.

Decisión D-093.

## Fase 20 — Dibujos del BVMT-R en los datos ficticios ✅

Los BVMT-R del seed guardaban una imagen en blanco: el profesional no veía qué corregir.

**Resultado:** el seed dibuja la cuadrícula de figuras y unos dibujos ficticios hechos «a mano» que
cuadran con la corrección guardada, codificados en JPEG sin dependencias nuevas. Tests del
codificador, de las imágenes y del seed.

Decisión D-094.

---

## Riesgos y limitaciones conocidas

1. **Reconocimiento de voz y privacidad.** En Chrome, la Web Speech API envía el audio a
   servidores de Google salvo que se use reconocimiento local (`processLocally`, disponible solo
   en versiones recientes y con paquete de idioma instalado). Es un tratamiento de datos de salud
   (voz del paciente) por un tercero: requiere decisión del responsable del tratamiento / DPD.
   Propuesta: pedir reconocimiento local cuando exista y, si no, permitir el servicio del
   navegador solo si un _flag_ de configuración lo autoriza, con aviso en las instrucciones.
2. **Sin Docker local** (D-006): Compose y Dockerfiles se validan en CI, no en esta máquina.
3. **Integridad de los tests.** Resuelto en la Fase 11 (D-085): el servidor fija los estímulos
   de cada test real y rechaza otros. Sigue sin poder garantizar que las respuestas las diera el
   paciente: un cliente modificado podría inventarlas.
4. **Validez clínica.** Las adaptaciones (PASAT a 5 s, SDMT a 120 s, material provisional) no
   tienen baremos; la aplicación solo da puntuaciones brutas y la interpretación es del
   profesional.
5. **Audio provisional del PASAT.** Se generarán con la síntesis de voz disponible en la máquina
   de desarrollo; si no hay voz es-ES, se usará `speechSynthesis` en el navegador hasta tener
   grabaciones definitivas.
