# Revisión de seguridad

Revisión de la Fase 7 tomando como referencia el nivel 1 de **OWASP ASVS 5.0**. Está
organizada por los capítulos de ASVS y resume qué hace la aplicación, qué se ha corregido en esta
revisión y qué queda pendiente o necesita una decisión. Las decisiones citadas están en
`docs/DECISIONES.md`.

**Alcance:** API (`apps/backend`), aplicación web (`apps/frontend`) y código compartido
(`packages/shared`), y desde la Fase 8 el despliegue (Nginx, Docker, Apache; ver
`docs/DESPLIEGUE.md`). La Fase 9 añade el segundo factor de los profesionales y la Fase 13, la
recuperación de la contraseña por email.

## Resumen

| Estado                     | Puntos                                                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cumple                     | Autorización en servidor, sesiones, validación de entradas, gestión de errores, registro sin datos personales, criptografía de contraseñas y tokens, dependencias sin vulnerabilidades conocidas. |
| Corregido en esta revisión | Duración máxima absoluta de la sesión (D-070); retención configurable de `audit_logs` (D-071); auditoría de dependencias en el CI.                                                                |
| Riesgo aceptado            | Longitud mínima de contraseña: se mantiene la política del diseño original (D-072), con el segundo factor de los profesionales como mitigación.                                                   |
| Configurado en la Fase 8   | TLS, cabeceras de seguridad y CSP estricta en Nginx y Apache (D-076); contenedores sin privilegios y MongoDB sin puertos publicados (D-075).                                                      |
| Añadido en la Fase 9       | Segundo factor obligatorio para profesionales: TOTP, códigos de recuperación y secretos cifrados (D-080, D-081).                                                                                  |
| Añadido en la Fase 13      | Recuperación de la contraseña con un enlace de un solo uso al email de la ficha, sin enumeración, y aviso por email de cada cambio de contraseña (D-087).                                         |

## Detalle por capítulo

### V1 Codificación y saneamiento · V3 Seguridad del frontend

- Angular escapa todo lo que se pinta en las plantillas. No se usa `innerHTML`,
  `bypassSecurityTrust*` ni `eval` (comprobado en el código).
- Las imágenes del BVMT-R se muestran como `data:image/jpeg`, que Angular permite.
- **Configurado (Fase 8, D-076):** Nginx (y el ejemplo de Apache) envían una CSP sin
  `unsafe-inline` ni `eval` para los _scripts_ (`default-src 'self'`, `img-src 'self' data:`,
  `frame-ancestors 'none'`, `object-src 'none'`), además de `Referrer-Policy`,
  `X-Content-Type-Options`, `X-Frame-Options`, HSTS y `Permissions-Policy: microphone=(self)` (el
  micrófono solo lo usan CLNT-II y COWAT). Para ello la build no incrusta _scripts_ en
  `index.html` y zod no usa `eval`. Comprobado en Chrome con la build de producción: ninguna
  violación de la CSP en las pantallas del paciente y del profesional.
- Los estilos en línea siguen permitidos (`style-src 'unsafe-inline'`): los necesitan los
  componentes de Ionic.

### V2 Validación y lógica de negocio

- Toda entrada se valida en el servidor con los mismos esquemas zod que usa el cliente, en modo
  estricto (los campos desconocidos se rechazan). Los errores devuelven códigos, no datos.
- El servidor recalcula siempre las puntuaciones a partir de las respuestas brutas y nunca acepta
  totales del cliente. La corrección del BVMT-R se valida (deben sumar 6) y solo se puede hacer
  una vez (`ALREADY_CORRECTED`).
- Los identificadores (`record_id`, `test_id`) los genera el servidor con contadores atómicos.
- **Integridad de los tests (Fase 11, D-085):** cada test real empieza con una sesión cuya
  semilla, guardada en el servidor, fija los estímulos. Al guardar, el servidor los regenera y
  rechaza otros (`STIMULI_MISMATCH`). Cada sesión guarda un test (reenviarlo devuelve el mismo
  resultado), caduca a las 24 horas y un paciente puede empezar 30 por hora.
- **Límite que queda:** el servidor no puede saber si las respuestas las dio el paciente: un
  cliente modificado podría inventarlas.

### V4 API y servicios web

- JSON con límite de tamaño (`BODY_LIMIT`, 2 MB): un cuerpo mayor responde 413 y uno mal
  formado, 400.
- CORS solo para los orígenes de `CORS_ORIGINS`; en producción frontend y API comparten origen y
  la lista queda vacía.
- Las respuestas de la API llevan `Cache-Control: no-store` y las cabeceras de Helmet; no se
  envía `X-Powered-By`.
- No existe ningún endpoint para borrar pacientes.

### V5 Ficheros

- Las únicas «subidas» son las dos imágenes del BVMT-R: JPEG en base64 comprobado por sus bytes
  iniciales, con tamaño máximo, guardado en la base de datos (nunca en disco ni con nombres del
  cliente).

### V6 Autenticación

- Contraseñas con bcrypt (coste ≥ 12, obligatorio fuera de los tests), nunca enviadas al cliente
  (`select: false`).
- El login responde igual y tarda lo mismo exista o no el usuario: se compara contra un hash
  ficticio (sin enumeración de usuarios).
- Límite de intentos fallidos: 5 por cuenta e IP y 30 por IP cada 15 minutos; también para los
  cambios de credenciales.
- No hay registro público: los profesionales los crea soporte técnico (CLI) y los pacientes, su
  profesional. Las contraseñas temporales obligan a cambiarlas en el primer acceso.
- **Riesgo aceptado (D-072):** la política de contraseñas del diseño original exige solo 7
  caracteres, una mayúscula y un símbolo. ASVS 5.0 pide al menos 8 caracteres (recomienda 15) y
  desaconseja las reglas de composición; NIST SP 800-63B pide 15 si no hay segundo factor. El
  responsable del proyecto decide mantener la política del diseño original. Si se revisa, el cambio se
  hace en un solo sitio (`PASSWORD_POLICY` de `shared`). Lo mitiga el segundo factor de los
  profesionales, que son quienes acceden a datos de varios pacientes.
- **Segundo factor (Fase 9, D-080):** obligatorio para los profesionales.
  - TOTP de la RFC 6238 (aplicación de autenticación del móvil); sin el código no hay sesión.
  - Cada código se acepta una sola vez. Se admiten 5 códigos erróneos por profesional cada 15
    minutos, y los fallos se auditan.
  - 10 códigos de recuperación de un solo uso, guardados con bcrypt.
  - Cambiar de móvil o generar códigos nuevos exige un código actual.
  - Activarlo cierra las demás sesiones.
  - Si se pierden el móvil y los códigos, soporte técnico lo restablece tras comprobar la
    identidad.
  - **Riesgo residual:** hasta que un profesional lo configura, quien conozca su contraseña
    podría configurarlo antes. Conviene que todos lo activen al desplegar.
  - Los pacientes no tienen segundo factor (D-080).
- **Recuperación de la contraseña (Fase 13, D-087):** solo si el hospital configura su servidor
  de correo.
  - Con el email de la ficha se recibe el usuario y un enlace para elegir otra contraseña.
  - El enlace lleva 256 bits aleatorios y en la base de datos solo se guarda su SHA-256. Sirve
    una vez y caduca en 60 minutos. Pedir otro, o cambiar la contraseña por cualquier vía, lo
    anula.
  - Va en el fragmento de la URL, así que no llega a los logs ni al `Referer`, y la página lo
    quita de la barra de direcciones.
  - **Sin enumeración:** la respuesta es siempre la misma y el email se envía después, así que
    ni la respuesta ni su duración dicen si el email está en una ficha. Límites de 20 peticiones
    por IP cada 15 minutos y 3 por email cada hora.
  - Al usarlo se cierran todas las sesiones. El segundo factor de los profesionales sigue siendo
    necesario: el enlace no basta para entrar en su cuenta.
  - Cada cambio de contraseña se avisa por email si la ficha tiene uno.
  - SMTP con TLS obligatorio por defecto. Los fallos de envío se registran sin la dirección.
  - **Riesgo residual:** quien controle el buzón de un paciente controla su contraseña (los
    pacientes no tienen segundo factor). Un email mal escrito en la ficha manda el enlace a otra
    persona.
  - Los profesionales sin email los atiende soporte con `reset-password`, tras comprobar su
    identidad (`docs/DESPLIEGUE.md`).

### V7 Gestión de sesiones

- El token de acceso (JWT de 15 min) solo vive en memoria; el de renovación va en una cookie
  `httpOnly`, `Secure`, `SameSite=Strict`, limitada a `/api/auth`, y en la base de datos solo se
  guarda su HMAC.
- Rotación en cada renovación con detección de reutilización: si se reutiliza un token ya
  rotado, se revoca toda la familia (D-028).
- Cerrar sesión, cambiar o recuperar la contraseña o restablecer credenciales revoca las
  sesiones.
- Las rutas que usan la cookie exigen además la cabecera `X-Requested-With`, que obliga a un
  _preflight_ CORS en cualquier intento desde otro sitio.
- **Corregido (D-070):** antes, una sesión renovada al menos una vez por semana no caducaba nunca.
  Ahora tiene una duración máxima absoluta desde el login (`SESSION_MAX_AGE`, 30 días por defecto)
  además del límite por inactividad (`JWT_REFRESH_TTL`, 7 días). El hospital puede acortar ambos.

### V8 Autorización

- Toda la autorización está en el servidor: rol, contraseña cambiada y propiedad del paciente
  (`patient.medico === token.record_id`). La identidad sale siempre del token, nunca de la URL.
- Un profesional que pide un paciente ajeno recibe 404, igual que si no existiera.
- Los _guards_ del frontend solo orientan la navegación. Lo comprueban los tests de API y los E2E:
  un profesional no ve pacientes de otro y un paciente no entra en las pantallas del profesional.

### V9 Tokens autocontenidos · V11 Criptografía

- JWT HS256 con la biblioteca `jose`: algoritmo fijado, emisor, audiencia y caducidad
  comprobados, y el `alg: none` rechazado. Secretos de al menos 32 caracteres, distintos para
  acceso y renovación (validado al arrancar).
- Los tokens de renovación son 32 bytes aleatorios; las contraseñas generadas también usan
  `crypto`.
- El desafío del segundo paso del login es un JWT de 5 minutos con otra audiencia: no sirve como
  token de acceso, ni al revés.
- **Secretos TOTP (D-081):** cifrados con AES-256-GCM, con una clave propia
  (`MFA_ENCRYPTION_KEY`, derivada con HKDF) y el `record_id` como dato autenticado. Una copia de
  la base de datos o de un backup no los revela.

### V12 Comunicaciones seguras

- **Configurado (Fase 8):** Nginx termina TLS (1.2 y 1.3) con los certificados del hospital,
  redirige HTTP a HTTPS y envía HSTS. La cookie es `Secure`, así que la sesión no funciona sin
  HTTPS (salvo en `localhost`).
- La API y MongoDB no son accesibles desde fuera: MongoDB está en una red interna sin puertos
  publicados y entra con un usuario con permisos solo sobre su base de datos. Los contenedores
  corren sin privilegios, sin capacidades y con el sistema de ficheros en solo lectura.

### V13 Configuración

- La configuración se valida al arrancar (zod); un error nombra la variable sin mostrar su
  valor. No hay secretos en el repositorio (`.env` ignorado, `.env.example` con valores
  ficticios).
- `npm audit` sin vulnerabilidades en las dependencias de producción. **Añadido:** el CI lo
  comprueba en cada cambio (nivel alto o crítico).

### V14 Protección de datos

- Ver `docs/RGPD.md`: minimización, resultados del paciente sin detalle, voz procesada por el
  navegador, retención del registro de auditoría y datos dentro del hospital.

### V16 Registro de seguridad y errores

- Logs estructurados (pino) con la **ruta patrón**, no la URL (que puede llevar IDs o búsquedas),
  y redacción de cabeceras, cuerpos y contraseñas por si acaso.
- `audit_logs` registra accesos, altas, modificaciones, consultas de resultados y correcciones,
  sin datos clínicos ni nombres. **Corregido (D-071):** su retención es configurable.
- Los errores inesperados se registran en el servidor y el cliente solo recibe un código y un
  mensaje genérico, sin trazas.

## Pruebas que lo respaldan

- Tests de API: aislamiento entre profesionales, roles, ausencia de borrado, cabeceras, CORS,
  límites de tamaño, intentos fallidos, rotación y reutilización de tokens, duración máxima de la
  sesión, retención de auditoría. Del segundo factor: vectores de la RFC 6238, códigos repetidos o
  antiguos, desafíos caducados o falsificados, límite por cuenta, alta, cambio de móvil, códigos
  de recuperación, cifrado y restablecimiento. De la recuperación por email: uso único,
  caducidad, sustitución, roles, varias cuentas, segundo factor, anulación, avisos, límites y
  fallo del servidor de correo.
- E2E (Playwright): los recorridos del encargo y los accesos indebidos desde la interfaz;
  el login de los profesionales con código y el alta del segundo factor con un código de
  recuperación; la recuperación de la contraseña con el enlace del email, de un solo uso.
