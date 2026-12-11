# API REST

Guía de la API de **esclerosismedicion** para quien la mantenga o la integre. La referencia
completa (todos los campos, códigos y respuestas) está en [`openapi.yaml`](openapi.yaml)
(OpenAPI 3.1); los campos guardados se describen en [`MODELO_DATOS.md`](MODELO_DATOS.md).

## Convenciones

- Todas las rutas empiezan por `/api` y usan JSON. En producción la API comparte origen con la
  aplicación web (Nginx o Apache reenvían `/api`), así que no hay CORS.
- Las fechas son cadenas ISO 8601. Los identificadores (`record_id`, `test_id`) son enteros que
  genera el servidor.
- Las respuestas llevan `Cache-Control: no-store`: contienen datos personales.
- No existe ningún endpoint `DELETE`: los pacientes no se pueden borrar.

### Errores

Toda respuesta de error tiene la misma forma:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Hay datos incorrectos o incompletos en el formulario.",
    "details": [{ "path": "nacimiento", "code": "REQUIRED" }]
  }
}
```

- `message` es texto en español listo para mostrar.
- `details` (solo en validación) da el campo y un **código** que comparten cliente y servidor
  (`REQUIRED`, `PASSWORD_NO_SYMBOL`, `BVMT_SUM_MUST_BE_6`…). El frontend traduce esos códigos.

| HTTP | `code`                                | Cuándo                                                                                                             |
| ---- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 400  | `VALIDATION_ERROR`                    | Datos que no cumplen el esquema (`details` dice cuáles).                                                           |
| 400  | `RESET_LINK_INVALID`                  | Enlace para elegir contraseña desconocido, ya usado, sustituido por otro o caducado (D-087).                       |
| 401  | `INVALID_CREDENTIALS`                 | Usuario o contraseña incorrectos (el mismo error en ambos casos).                                                  |
| 401  | `UNAUTHENTICATED`, `TOKEN_EXPIRED`    | Sin sesión, sesión cerrada o token caducado.                                                                       |
| 401  | `INVALID_MFA_CODE`                    | Código del segundo factor incorrecto o ya usado.                                                                   |
| 401  | `MFA_CHALLENGE_EXPIRED`               | El desafío del segundo paso del login caducó (5 minutos) o no es válido: hay que volver a empezar.                 |
| 403  | `FORBIDDEN`                           | Rol incorrecto, falta la cabecera anti-CSRF o contraseña temporal sin cambiar (`details`: `MUST_CHANGE_PASSWORD`). |
| 403  | `FORBIDDEN`                           | Profesional sin segundo factor (`details`: `MUST_SETUP_MFA`).                                                      |
| 403  | `ACCOUNT_DISABLED`                    | Paciente dado de baja por su profesional (D-088); solo con la contraseña correcta.                                 |
| 404  | `NOT_FOUND`                           | No existe o **no es tuyo** (un paciente de otro profesional da 404, no 403).                                       |
| 404  | `PASSWORD_RESET_DISABLED`             | Recuperación por email sin servidor de correo configurado (D-087).                                                 |
| 409  | `USERNAME_TAKEN`, `ALREADY_CORRECTED` | Usuario ya en uso; BVMT-R ya corregido.                                                                            |
| 409  | `MFA_SETUP_NOT_STARTED`               | Se confirma un segundo factor sin configuración en curso (o pasados 15 minutos).                                   |
| 409  | `TEST_SESSION_EXPIRED`                | Se guarda el resultado de una sesión de test caducada, desconocida o de otro paciente.                             |
| 409  | `TEST_NOT_AVAILABLE`                  | Se empieza un test real antes de que acabe su periodo (`TEST_PERIOD_DAYS`, D-086).                                 |
| 413  | `PAYLOAD_TOO_LARGE`                   | Cuerpo de más de 2 MB.                                                                                             |
| 429  | `TOO_MANY_REQUESTS`                   | Demasiados intentos fallidos de acceso o de cambio de credenciales, o demasiadas peticiones de recuperación.       |
| 500  | `INTERNAL_ERROR`                      | Error inesperado: se registra en el servidor y el cliente no recibe detalles.                                      |
| 503  | `SERVICE_UNAVAILABLE`                 | Base de datos caída o servidor cerrándose.                                                                         |

## Autenticación

1. `POST /api/auth/login` con `{ "userType": "patient" | "professional", "username", "password" }`
   devuelve un **token de acceso** (JWT de 15 minutos) y deja el **token de renovación** en la
   cookie `em_refresh` (`HttpOnly; Secure; SameSite=Strict; Path=/api/auth`).
2. Cada petición lleva `Authorization: Bearer <token de acceso>`. El cliente guarda ese token
   solo en memoria.
3. `POST /api/auth/refresh` (con la cookie y la cabecera `X-Requested-With: esclerosismedicion`)
   da un token de acceso nuevo y rota la cookie. Reutilizar una cookie ya rotada cierra todas las
   sesiones de esa familia. Una sesión dura como mucho `SESSION_MAX_AGE` desde el login.
4. `POST /api/auth/logout` (con la misma cabecera) cierra la sesión.

El rol y el `record_id` salen siempre del token, nunca de la URL ni del cuerpo.

### Segundo factor de los profesionales (D-080)

- Si el profesional tiene activa la verificación en dos pasos, el login con la contraseña
  correcta no abre sesión: devuelve `{ "mfaRequired": true, "mfaToken", "expiresIn": 300 }`.
- `POST /api/auth/login/mfa` con `{ "mfaToken", "code" }` abre la sesión como el paso 1. `code`
  es el de 6 cifras de la aplicación de autenticación (TOTP) o un código de recuperación
  (`ABCDE-FGHJK`; se ignoran espacios, guiones y mayúsculas).
- Cada código sirve una sola vez. Se admiten 5 códigos erróneos por profesional cada 15 minutos.
- Un profesional sin segundo factor entra solo con la contraseña (`user.must_setup_mfa: true`),
  pero hasta configurarlo el resto de rutas de profesional responden 403 `MUST_SETUP_MFA`.

```bash
curl -H 'Content-Type: application/json' \
  -d '{"userType":"professional","username":"dra.prueba","password":"Prueba#2026"}' \
  https://<host>/api/auth/login
# → {"mfaRequired":true,"mfaToken":"eyJ…","expiresIn":300}

curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"mfaToken":"eyJ…","code":"123456"}' https://<host>/api/auth/login/mfa
# → {"accessToken":"eyJ…","expiresIn":900,"user":{"role":"professional","record_id":1,…}}

curl -H "Authorization: Bearer $TOKEN" https://<host>/api/patients?sort=activity
```

### Recuperación de la contraseña por email (D-087)

Solo si el hospital ha configurado su servidor de correo (`GET /api/auth/password-reset` →
`{ "enabled", "linkTtlMinutes" }`); si no, las demás rutas responden 404
`PASSWORD_RESET_DISABLED`.

1. `POST /api/auth/password-reset` con `{ "userType", "email" }` responde siempre 202. Si el
   email está en la ficha de alguna cuenta de ese rol (hasta 5), le llega un mensaje con el
   usuario y el enlace `<APP_PUBLIC_URL>/reset-password#<token>` de cada una. Caduca en 60
   minutos y pedir otro anula el anterior. Límites: 20 peticiones por IP cada 15 minutos y 3
   por email y rol cada hora.
2. `POST /api/auth/password-reset/check` con `{ "token" }` dice para qué cuenta es:
   `{ "userType", "username" }`, o 400 `RESET_LINK_INVALID`.
3. `POST /api/auth/password-reset/confirm` con `{ "token", "newPassword", "newPasswordRepeat" }`
   cambia la contraseña (204). El enlace deja de servir y se cierran todas las sesiones. El
   segundo factor de un profesional sigue haciendo falta al entrar.

Cada cambio de contraseña (por enlace, en el perfil, por el profesional o por soporte) se avisa
por email si la ficha tiene uno.

## Endpoints

### Sistema y cuenta (ambos roles)

| Método y ruta                                                            | Descripción                                                                                                                                                                       |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                                                        | Estado de la base de datos (sin autenticación). 503 si está caída o el servidor se está cerrando.                                                                                 |
| `POST /api/auth/login`, `/refresh`, `/logout`                            | Sesión (ver arriba).                                                                                                                                                              |
| `GET`, `POST /api/auth/password-reset`, `POST …/check`, `POST …/confirm` | Recuperación de la contraseña por email (ver arriba). Sin autenticación.                                                                                                          |
| `GET /api/me`                                                            | Perfil propio: paciente con `med_responsable`, profesional con `num_patients`. Al paciente le dice además si el hospital envía avisos de tests (`recordatorios_hospital`, D-090). |
| `PATCH /api/me/username`                                                 | `{ currentUsername, currentPassword, newUsername }`. 409 si el usuario ya existe.                                                                                                 |
| `PATCH /api/me/password`                                                 | `{ currentUsername, currentPassword, newPassword, newPasswordRepeat }`. Cierra las demás sesiones.                                                                                |
| `POST /api/me/mfa/setup`                                                 | Profesionales. Secreto nuevo (`secret` en base32 y `otpauthUri` para el QR). Si ya tiene uno activo, pide `{ code }` actual.                                                      |
| `POST /api/me/mfa/enable`                                                | Profesionales. `{ code }` de la aplicación con el secreto nuevo: lo activa, devuelve 10 códigos de recuperación (una sola vez) y cierra las demás sesiones.                       |
| `POST /api/me/mfa/recovery-codes`                                        | Profesionales. `{ code }` actual: 10 códigos de recuperación nuevos; los anteriores dejan de servir.                                                                              |

Contraseñas: mínimo 7 caracteres, una mayúscula y un símbolo (política del diseño original; ver D-072).
Con una contraseña temporal solo se puede usar el perfil y cambiar las credenciales.

### Paciente

| Método y ruta                           | Descripción                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/me/test-sessions`            | Empieza un test real: `{ type }` ∈ `pasat`, `sdmt`, `clnt`, `cowat`, `bvmt`, `jlo`. Devuelve `{ id, type, seed, expiresAt }`; los estímulos salen solo de `seed` (`realStimuliFor` en `shared`, D-085). Como mucho 30 por hora. Las prácticas no tienen sesión ni se envían.                                                                                                                                                                                                                                   |
| `POST /api/me/test-sessions/:id/result` | Guarda el test de la sesión. El cuerpo son las **respuestas brutas** (por ejemplo, PASAT: dígitos, respuestas y tiempos). El servidor comprueba que los estímulos son los de la semilla (400 `STIMULI_MISMATCH` si no), asigna `test_id` y fecha, **recalcula la puntuación** y devuelve el resultado (201). Cualquier total que envíe el cliente se rechaza. Reenviar el resultado de una sesión ya guardada devuelve el mismo (200); una sesión caducada (24 h) o desconocida da 409 `TEST_SESSION_EXPIRED`. |
| `GET /api/me/results`                   | Una puntuación por intento y tipo de test, sin detalle. Cada intento lleva `puntuacion` y `puntuacion_maxima`; un BVMT-R sin corregir aparece con `pendiente: true`.                                                                                                                                                                                                                                                                                                                                           |
| `GET /api/me/test-availability`         | Qué tests reales se pueden empezar ahora: `{ tests: { <tipo>: { disponible, disponible_desde, dias } } }`. Un test espera `dias` días desde el último de su tipo: el periodo que su profesional fijó para esa prueba (D-089) o, si no, `TEST_PERIOD_DAYS` (D-086). Empezarlo antes da 409 `TEST_NOT_AVAILABLE`.                                                                                                                                                                                                |
| `PATCH /api/me/reminders`               | Pacientes. `{ recordatorios }`: activa o desactiva sus propios avisos por email (D-092).                                                                                                                                                                                                                                                                                                                                                                                                                       |

### Profesional (solo sus pacientes)

| Método y ruta                                                      | Descripción                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/patients?sort=name\|activity&status=active\|inactive&q=` | Sus pacientes en seguimiento (`active`, por defecto) o dados de baja (`inactive`, D-088), con `bvmt_pendiente` si tienen un BVMT-R por corregir.                                                                                                                                                                                                                            |
| `POST /api/patients`                                               | Alta. El servidor asigna `record_id`, usuario (= `record_id`), profesional responsable y fecha de alta, y guarda el hash de la contraseña temporal. Devuelve las credenciales una sola vez.                                                                                                                                                                                 |
| `GET /api/patients/:recordId`                                      | Ficha completa.                                                                                                                                                                                                                                                                                                                                                             |
| `PUT /api/patients/:recordId`                                      | Cambia solo los campos enviados. Enviar usuario o contraseña los restablece: cierra las sesiones del paciente y le obliga a cambiar la contraseña. `periodicidad` (`{ <tipo>: días }`, de 0 a 3650) sustituye la periodicidad entera del paciente; `{}` vuelve a la del hospital (D-089). `recordatorios` (`true`/`false`) activa o desactiva sus avisos por email (D-090). |
| `GET /api/patients/:recordId/summary`                              | `tipos_realizados`, `num_tests` de cada tipo, `bvmt_pendientes` y `disponibilidad`: el periodo del hospital (`dias_hospital`) y, por prueba, el periodo de este paciente (`dias`), si es propio (`propio`) y desde cuándo puede hacerla (`disponible`, `disponible_desde`; D-089). `recordatorios_hospital` dice si el hospital envía avisos por email (D-090).             |
| `GET /api/patients/:recordId/export`                               | Todos sus datos y tests en un JSON para descargar (derechos de acceso y portabilidad, D-084): perfil sin credenciales y cada test con todos sus campos. Queda auditado.                                                                                                                                                                                                     |
| `POST /api/patients/:recordId/deactivate`, `/reactivate`           | Baja del seguimiento y reactivación (D-088). De baja no puede entrar (403 `ACCOUNT_DISABLED` con la contraseña correcta), se cierran sus sesiones y se anulan sus enlaces de recuperación; sus datos y tests se conservan. Reactivado, entra con las mismas credenciales.                                                                                                   |
| `GET /api/patients/:recordId/tests/:type`                          | Todos los tests de ese tipo con su detalle, por `test_id`.                                                                                                                                                                                                                                                                                                                  |
| `POST /api/patients/:recordId/tests/bvmt/:testId/correct`          | `{ correct, correct_badPlaced, similar_correctPlaced, errors }`, que deben sumar 6. El servidor calcula `result` (sobre 12). Solo se puede corregir una vez.                                                                                                                                                                                                                |

Los profesionales no se dan de alta por la API: los crea soporte técnico con
`create-professional`, y quita el segundo factor a quien pierda el móvil y los códigos con
`reset-mfa` (ver `DESPLIEGUE.md`).

## Auditoría

Las altas, modificaciones, consultas de resultados, exportaciones, correcciones, accesos,
cambios de credenciales y eventos del segundo factor (activación, códigos erróneos, uso y
renovación de códigos de recuperación, restablecimiento) quedan en `audit_logs` (quién, qué,
sobre qué registro, cuándo y desde qué IP), sin nombres ni datos clínicos. Se borran solos
pasados `AUDIT_LOG_RETENTION_DAYS` días.
