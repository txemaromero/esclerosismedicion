# Modelo de datos

Base de datos MongoDB (7 o superior), esquemas definidos con Mongoose en
`apps/backend/src/models/`. Los nombres de colecciones y campos son los del diseño original
(tablas 2–9 y diagrama 5), con las correcciones del encargo y las decisiones de
`docs/DECISIONES.md`.

Convenciones comunes:

- Todas las colecciones tienen `_id` (ObjectId) y, salvo `counters` y `audit_logs`,
  `createdAt`/`updatedAt` (`timestamps`). No se guarda `__v`.
- Las fechas son `Date` (en la API, ISO 8601). El formato `dd/MM/yyyy HH:mm` es solo de la UI.
- Los esquemas son estrictos (`strict: 'throw'`): un campo desconocido es un error, no se ignora.
- Las contraseñas son hashes bcrypt (coste ≥ 12) con `select: false`: nunca salen de la BD si no
  se piden explícitamente, y nunca llegan al cliente.

## Diagrama

```mermaid
erDiagram
    professionals ||--o{ patients : "medico → record_id"
    patients ||--o{ pasats : "record_id"
    patients ||--o{ sdmts : "record_id"
    patients ||--o{ clnts : "record_id"
    patients ||--o{ cowats : "record_id"
    patients ||--o{ bvmts : "record_id"
    patients ||--o{ jlos : "record_id"
    professionals ||--o{ bvmts : "corrected_by → record_id"
    patients ||--o{ sessions : "userType=patient, record_id"
    professionals ||--o{ sessions : "userType=professional, record_id"
    patients ||--o{ password_resets : "userType=patient, record_id"
    professionals ||--o{ password_resets : "userType=professional, record_id"

    professionals {
        Number record_id UK
        String username UK
        String password "hash, select:false"
        String nombre
        String apellidos
        String sexo
        Date nacimiento
        String email
        String telefono
        Number num_patients
        Boolean must_change_password
        Object mfa "segundo factor (D-080)"
    }
    patients {
        Number record_id UK
        String username UK
        String password "hash, select:false"
        Date fecha_app
        String nombre
        String apellidos
        String sexo "Hombre|Mujer|Otro"
        Date nacimiento
        Number EDSS "0-10, paso 0.5"
        String email
        String telefono
        String med_responsable
        Number medico FK
        String otros_sintomas
        Date last_activity
        Boolean must_change_password
        Date fecha_baja
        Object periodicidad
        Boolean recordatorios
        Date recordatorio_enviado
    }
    pasats {
        Number record_id FK
        Number test_id
        Date date
        Number total_result
        String_array times
        Number_array result_increment
        Number sums_1min_2min_3min
        Number no_responses_total_y_por_minuto
        Number mistakes_total_y_por_minuto
        Number_array stimuli
        Number_array answers
    }
    sdmts {
        Number record_id FK
        Number test_id
        Date date
        Number total_result
        Number total_mistakes
        String_array times
        Number_array result_increment
        Object_array symbolNumberMap
        Object_array symbol_mistakes
        String_array items
        Number_array answers
    }
    clnts {
        Number record_id FK
        Number test_id
        Date date
        Number total_result
        Number responses_les_5s
        Number responses_les_20s
        Number indications
        Number errors
        Object_array responses
    }
    cowats {
        Number record_id FK
        Number test_id
        Date date
        Object responses
        String_array animales
        Number animalesCount
        String_array palabrasP
        Number palabrasPCount
        String_array palabrasPsinE
        Number palabrasPsinECount
        String_array categoryOrder
    }
    bvmts {
        Number record_id FK
        Number test_id
        Date date
        Object grid_image "data Buffer, contentType"
        Object result_image "data Buffer, contentType"
        String_array figureIds
        Boolean corrected
        Number correct
        Number correct_badPlaced
        Number similar_correctPlaced
        Number errors
        Number result
        Number corrected_by FK
        Date corrected_at
    }
    jlos {
        Number record_id FK
        Number test_id
        Date date
        Number result "0-60"
        Number fully_correct_items "0-30"
        Array totalSelectedLines
        Array totalCorrectLines
    }
    counters {
        String _id "patient | professional | type:record_id"
        Number seq
    }
    sessions {
        String userType
        Number record_id
        String tokenHash UK "HMAC-SHA256"
        String family
        Date familyStartedAt
        Date expiresAt "TTL"
        Date revokedAt
        String revokedReason
    }
    password_resets {
        String tokenHash UK "SHA-256"
        String userType
        Number record_id
        Date expiresAt "TTL"
    }
    audit_logs {
        String actorType
        Number actorRecordId
        String action
        String targetType
        Number targetRecordId
        Date at "TTL configurable"
        String ip
    }
```

## Colecciones

### `professionals` (tabla 3)

| Campo                  | Tipo          | Notas                                                                                          |
| ---------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `record_id`            | Number, único | Asignado por el contador `professional`                                                        |
| `username`             | String, único | Minúsculas (D-017); solo dígitos no permitido (D-030)                                          |
| `password`             | String        | Hash bcrypt, `select: false`                                                                   |
| `nombre`, `apellidos`  | String        |                                                                                                |
| `sexo`                 | String\|null  | `Hombre`, `Mujer`, `Otro`                                                                      |
| `nacimiento`           | Date\|null    |                                                                                                |
| `email`, `telefono`    | String\|null  | Teléfono como texto (conserva `+34` y ceros)                                                   |
| `num_patients`         | Number        | Mantenido por el servidor (`$inc` al crear paciente); la API informa del recuento real (D-031) |
| `must_change_password` | Boolean       | **Añadido** (D-033): soporte técnico conoce la contraseña inicial                              |
| `mfa`                  | Object        | **Añadido** (D-080): segundo factor, ver abajo. No existe en documentos anteriores a la Fase 9 |

Subcampos de `mfa` (los marcados con `select: false` nunca salen en las consultas normales ni en
la API):

| Campo                | Tipo         | Notas                                                                                          |
| -------------------- | ------------ | ---------------------------------------------------------------------------------------------- |
| `secret`             | String\|null | Secreto TOTP activo, cifrado con AES-256-GCM (`v1.<iv>.<tag>.<datos>`, D-081); `select: false` |
| `enabled_at`         | Date\|null   | Fecha de activación; `null` = sin segundo factor                                               |
| `last_used_step`     | Number       | Último periodo TOTP aceptado: un código nunca se acepta dos veces                              |
| `recovery_codes`     | [String]     | Hashes bcrypt de los códigos de recuperación sin usar; `select: false`                         |
| `pending_secret`     | String\|null | Secreto en configuración, cifrado, hasta confirmarlo (15 min); `select: false`                 |
| `pending_created_at` | Date\|null   | Inicio de la configuración en curso                                                            |

### `patients` (tabla 2)

| Campo                                   | Tipo                | Notas                                                                                                                                                    |
| --------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record_id`                             | Number, único       | Contador `patient`                                                                                                                                       |
| `username`                              | String, único       | Por defecto igual al `record_id`; minúsculas                                                                                                             |
| `password`                              | String              | Hash bcrypt, `select: false`                                                                                                                             |
| `fecha_app`                             | Date                | Fecha de alta                                                                                                                                            |
| `nombre`, `apellidos`                   | String              |                                                                                                                                                          |
| `sexo`                                  | String              | `Hombre`, `Mujer`, `Otro`                                                                                                                                |
| `nacimiento`                            | Date                | Medianoche UTC del día indicado                                                                                                                          |
| `EDSS`                                  | Number              | 0–10 en pasos de 0,5                                                                                                                                     |
| `email`, `telefono`                     | String\|null        | Opcionales (minimización, D-023)                                                                                                                         |
| `med_responsable`                       | String              | Nombre del profesional en el alta                                                                                                                        |
| `medico`                                | Number, indexado    | `record_id` del profesional. **Base del aislamiento**                                                                                                    |
| `otros_sintomas`                        | String\|null        | En el diseño original aparece como `otros_síntomas`; se normaliza                                                                                        |
| `last_activity`                         | Date\|null          | Fecha del último test; la actualiza el servidor al guardarlo                                                                                             |
| `must_change_password`                  | Boolean             | `true` tras el alta o un reseteo de credenciales                                                                                                         |
| `fecha_baja`                            | Date\|null          | **Añadido** (D-088): baja del seguimiento. No puede entrar; sus datos se conservan. `null` (o ausente) = activo                                          |
| `periodicidad`                          | Object              | **Añadido** (D-089): días mínimos entre dos tests reales de cada prueba para este paciente (`{ sdmt: 90 }`); una prueba ausente sigue `TEST_PERIOD_DAYS` |
| `recordatorios`, `recordatorio_enviado` | Boolean, Date\|null | **Añadidos** (D-090): avisos por email cuando le vuelve a tocar un test (`true` por defecto) y fecha del último aviso                                    |

### Colecciones de tests

Campos comunes: `record_id` (Number, indexado), `test_id` (Number, secuencial por paciente y
tipo desde 1, contador `<tipo>:<record_id>`) y `date` (Date, la fija el servidor). Índice único
`{record_id: 1, test_id: 1}`. Todos los resultados los **recalcula el servidor** a partir de los
datos brutos con `packages/shared` (`computeTestRecordFields`).

| Colección          | Campos del diseño original                                                                                                                                                                  | Añadidos por trazabilidad                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `pasats` (tabla 4) | `total_result`, `times` (`mm:ss`), `result_increment`, `sums_1min…3min`, `total_no_responses`, `no_responses_1min…3min`, `total_mistakes`, `mistakes_1min…3min`                             | `stimuli` (37 dígitos), `answers` (36, `null` = sin respuesta) |
| `sdmts` (tabla 5)  | `total_result`, `total_mistakes`, `times`, `result_increment`, `symbolNumberMap` [{symbol, number}], `symbol_mistakes` [{symbol, expected, entered, confusedWith}]                          | `items` (110 símbolos), `answers`                              |
| `clnts` (tabla 6)  | `total_result`, `responses_les_5s`, `responses_les_20s`, `indications`, `errors`, `responses` [{imageId, category, question, correctAnswer, acceptedAnswers, patientAnswer, seconds, type}] | —                                                              |
| `cowats` (tabla 8) | `responses` {animales, palabrasP, palabrasPsinE} (todo lo dicho), `animales`, `animalesCount`, `palabrasP`, `palabrasPCount`, `palabrasPsinE`, `palabrasPsinECount`                         | `categoryOrder`                                                |
| `bvmts` (tabla 7)  | `grid_image`, `result_image` ({data: Buffer, contentType}), `corrected`, `correct`, `correct_badPlaced`, `similar_correctPlaced`, `errors`, `result` (nulos hasta corregir)                 | `figureIds`, `corrected_by`, `corrected_at`                    |
| `jlos` (tabla 9)   | `result` (líneas acertadas, máx. 60), `totalSelectedLines`, `totalCorrectLines`                                                                                                             | `fully_correct_items` (0–30)                                   |

Los campos añadidos son opcionales en el esquema para que los tests importados del prototipo,
que no los tenían, sigan siendo válidos.

### `counters`

`{_id, seq}`. `_id` es `patient`, `professional` o `<tipo>:<record_id>` (p. ej. `pasat:12`). Se
incrementa con `findOneAndUpdate({_id}, {$inc: {seq: 1}}, {upsert: true})`, atómico incluso con
peticiones simultáneas.

### `sessions` (añadida, D-028)

Una por refresh token: `userType`, `record_id`, `tokenHash` (HMAC-SHA256 con
`JWT_REFRESH_SECRET`; el token en claro solo vive en la cookie), `family` (cadena de rotaciones),
`familyStartedAt` (login que inició la familia: ninguna rotación pasa de esta fecha más
`SESSION_MAX_AGE`, D-070), `expiresAt` (índice TTL: MongoDB las borra al caducar), `revokedAt`,
`revokedReason` (`rotated`, `logout`, `credentials`, `reuse`).

### `test_sessions` (añadida, D-085)

Una por test real empezado: `record_id`, `type`, `seed` (semilla de 32 bits de los estímulos),
`expiresAt` (24 h; índice TTL: MongoDB la borra al caducar), `usedAt` (reservada o usada para
guardar el resultado) y `test_id` (el test que guardó; reenviar el resultado devuelve ese mismo),
`createdAt`. No guarda respuestas: solo permite comprobar que los estímulos de un test son los de
su semilla.

### `password_resets` (añadida, D-087)

Un enlace vivo por cuenta para elegir otra contraseña: `tokenHash` (SHA-256 del token; el token
en claro solo va en el email), `userType`, `record_id`, `expiresAt` (60 minutos; índice TTL) y
`createdAt`. Se borra al usarse, al pedir otro o al cambiar la contraseña por cualquier vía. No
guarda el email.

### `audit_logs` (añadida, RGPD)

`actorType` (`patient`, `professional`, `anonymous`, `system`), `actorRecordId`, `action`,
`targetType` (`patient`, `professional`, `test:<tipo>`), `targetRecordId`, `at`, `ip`. Acciones:
`login`, `login_failed`, `logout`, `username_changed`, `password_changed`,
`password_reset_requested`, `password_reset`, `mfa_enabled`,
`mfa_failed`, `mfa_recovery_used`, `mfa_recovery_codes_regenerated`, `mfa_reset`,
`patient_list_viewed`, `patient_created`, `patient_viewed`, `patient_updated`,
`patient_credentials_reset`, `patient_exported`, `patient_deactivated`, `patient_reactivated`,
`results_viewed`, `test_submitted`, `test_reminder_sent`, `reminders_changed`,
`bvmt_corrected`, `professional_created`, `legacy_import`. **Nunca** contiene nombres, datos
clínicos ni credenciales. Retención: el índice de `at` es TTL y MongoDB borra las entradas pasados
`AUDIT_LOG_RETENTION_DAYS` días (730 por defecto; 0 = sin caducidad), D-071.

## Índices

| Colección                   | Índice                                | Tipo        |
| --------------------------- | ------------------------------------- | ----------- |
| `professionals`             | `record_id`, `username`               | únicos      |
| `patients`                  | `record_id`, `username`               | únicos      |
| `patients`                  | `medico`                              | simple      |
| `professionals`, `patients` | `email` (para la recuperación, D-087) | simple      |
| tests (×6)                  | `record_id`                           | simple      |
| tests (×6)                  | `{record_id, test_id}`                | único       |
| `bvmts`                     | `corrected`                           | simple      |
| `sessions`                  | `tokenHash`                           | único       |
| `sessions`                  | `family`; `{userType, record_id}`     | simples     |
| `sessions`                  | `expiresAt`                           | TTL         |
| `test_sessions`             | `{record_id, type}`                   | simple      |
| `test_sessions`             | `expiresAt`                           | TTL         |
| `password_resets`           | `tokenHash`                           | único       |
| `password_resets`           | `{userType, record_id}`; `expiresAt`  | simple; TTL |
| `audit_logs`                | `at`                                  | TTL         |
| `audit_logs`                | `{targetType, targetRecordId, at}`    | simple      |

## Diferencias con el prototipo

| Prototipo                                       | Ahora                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Contraseñas en claro                            | Hash bcrypt, `select: false`                                                             |
| Fechas `String`                                 | `Date`                                                                                   |
| `telefono` `Number`                             | `String`                                                                                 |
| `record_id`/`test_id` calculados en el cliente  | Contadores atómicos en `counters` + índices únicos                                       |
| `num_patients`/`last_activity` desde el cliente | Los actualiza el servidor                                                                |
| Puntuaciones del cliente                        | Recalculadas en el servidor                                                              |
| —                                               | `must_change_password`, `mfa`, `sessions`, `password_resets`, `audit_logs`, trazabilidad |

La importación de un volcado del prototipo (`import-legacy`) aplica estas conversiones; ver
`docs/DESPLIEGUE.md` (Fase 8) y D-038.
