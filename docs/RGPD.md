# Protección de datos (RGPD y LOPDGDD)

Revisión de la Fase 7 de cómo trata **esclerosismedicion** los datos personales. Es una base
técnica para el delegado de protección de datos (DPD) del hospital, que es quien debe validar las
decisiones marcadas como **«A decidir»**. No sustituye al registro de actividades de tratamiento
ni a la evaluación de impacto.

## Marco

- **Responsable del tratamiento:** el hospital. La aplicación se instala y sus datos se guardan
  **dentro de su infraestructura**. No hay encargados externos, salvo el proveedor de
  reconocimiento de voz del navegador si se activa (ver «Voz»).
- **Datos de salud:** los resultados de las pruebas, el EDSS y los síntomas son categoría
  especial (art. 9 RGPD). **A decidir:** la base jurídica, previsiblemente la asistencia
  sanitaria (art. 9.2.h RGPD y LOPDGDD).
- **Evaluación de impacto (art. 35):** recomendable antes de usar la aplicación con pacientes,
  por tratar datos de salud con tecnologías nuevas (reconocimiento de voz) y evaluar capacidades
  cognitivas.

## Qué datos se guardan

| Colección                        | Datos                                                                                                                                                                                   | Observaciones                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `professionals`                  | Usuario, hash de la contraseña, nombre, apellidos, sexo, nacimiento, email y teléfono (opcionales), número de pacientes; segundo factor (D-080).                                        | Solo los crea soporte técnico. Secreto TOTP cifrado y códigos de recuperación con hash. |
| `patients`                       | Usuario, hash de la contraseña, nombre, apellidos, sexo, nacimiento, EDSS, email y teléfono (opcionales), otros síntomas, profesional responsable, fecha de alta y de última actividad. | No se piden DNI, número de historia ni dirección.                                       |
| `pasats`, `sdmts`, `jlos`        | Respuestas y puntuaciones.                                                                                                                                                              | Sin datos identificativos: se enlazan por `record_id`.                                  |
| `clnts`                          | Transcripción de cada respuesta hablada y su tiempo.                                                                                                                                    | Texto, nunca audio.                                                                     |
| `cowats`                         | Transcripción de todo lo reconocido durante cada minuto.                                                                                                                                | Ver «Voz».                                                                              |
| `bvmts`                          | Imágenes JPEG de la rejilla y de los dibujos del paciente; corrección.                                                                                                                  |                                                                                         |
| `sessions`                       | HMAC del token de renovación, fechas, rol y `record_id`.                                                                                                                                | Se borran solos al caducar (índice TTL).                                                |
| `test_sessions`                  | `record_id`, tipo de test, semilla de los estímulos y fechas (D-085).                                                                                                                   | Se borran solas a las 24 h (índice TTL). Sin respuestas.                                |
| `password_resets`                | SHA-256 del token de cada enlace para elegir contraseña, rol, `record_id` y fechas (D-087).                                                                                             | Se borran al usarse o a los 60 minutos (índice TTL). Sin el email.                      |
| `audit_logs`                     | Quién (rol e ID), qué acción, sobre qué registro (tipo e ID), cuándo y desde qué IP.                                                                                                    | Sin nombres ni datos clínicos. La IP es un dato personal.                               |
| Logs del servidor                | Método, ruta patrón, estado y duración.                                                                                                                                                 | Sin URL, IDs, cuerpos ni cabeceras.                                                     |
| Logs de acceso de Nginx o Apache | IP, fecha, URL (con IDs numéricos de pacientes) y navegador.                                                                                                                            | Rotan a los 10 MB × 5 en Docker; seguir la política del hospital si se centralizan.     |

## Minimización

- Los campos de contacto son opcionales y no se piden identificadores sanitarios.
- El paciente solo ve sus puntuaciones totales, sin gráficas ni detalle, y el
  profesional solo sus pacientes.
- El audio no se guarda nunca: el navegador lo convierte en texto y solo se envía el texto.
- Los datos de desarrollo, el seed y las pruebas automáticas son ficticios; los E2E usan una base
  de datos en memoria que desaparece al terminar.
- **Observación:** el COWAT guarda todo lo reconocido durante cada minuto (el diseño original lo exige
  para revisar las palabras descartadas), así que podría incluir frases ajenas a la prueba. La
  pantalla de instrucciones avisa de que se escucha; el texto tiene un tamaño máximo por
  categoría.

## Voz

- La Web Speech API puede procesar la voz **en el propio dispositivo** o **enviarla a su
  proveedor** (Google en Chrome, Microsoft en Edge).
- La aplicación pide primero el reconocimiento local. El de la nube solo se usa si la build lo
  permite (`allowCloudSpeechRecognition`). En producción está **desactivado**: en un navegador sin
  reconocimiento local, CLNT-II y COWAT no se pueden hacer y la pantalla lo explica (D-014,
  D-056). Si el dispositivo todavía está descargando el reconocimiento local, la pantalla pide
  volver a comprobarlo más tarde (D-077).
- **A decidir:** si se permite el reconocimiento en la nube. Implicaría un tercero que trata la
  voz (dato de salud en este contexto) y posibles transferencias internacionales: hace falta
  contrato de encargo, análisis de la transferencia e información al paciente. La pantalla de
  instrucciones ya muestra un aviso cuando se usa la nube.

## Conservación

- **Registro de auditoría:** `audit_logs` se borra solo pasados `AUDIT_LOG_RETENTION_DAYS` días
  (índice TTL en MongoDB; 0 = sin caducidad) (D-071). **Plazo fijado por el responsable del
  proyecto:** 730 días (dos años), una referencia habitual para los registros de acceso a datos de
  salud.
- **Sesiones:** se borran al caducar; duran como mucho `SESSION_MAX_AGE` desde el login (D-070).
- **Enlaces para elegir contraseña:** se borran al usarse, al pedir otro o a los 60 minutos
  (D-087). Los emails enviados quedan en el servidor de correo del hospital, con su política.
- **Pacientes y resultados:** la aplicación no permite borrarlos, porque forman
  parte de la información clínica. La Ley 41/2002 obliga a conservar la documentación clínica al
  menos cinco años desde el alta de cada proceso asistencial. **A decidir:** el plazo y el
  procedimiento de borrado o anonimización, que hoy haría un administrador directamente en la
  base de datos.
- **Copias de seguridad:** `deploy/backup/backup.sh` (`mongodump` diario, 30 días por defecto;
  `docs/DESPLIEGUE.md`). Heredan los mismos plazos: una copia puede contener datos ya borrados.
- **Logs de acceso del servidor web:** contienen IPs y URLs; en Docker rotan solos y, si se
  centralizan, siguen la política del hospital.

## Derechos de los interesados

| Derecho                          | Cómo se atiende hoy                                                                                                                                                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acceso                           | El paciente ve sus datos de perfil y sus puntuaciones. El detalle completo se lo entrega su profesional exportándolo (D-084).                                                                                                    |
| Rectificación                    | El profesional modifica los datos del paciente; cada uno cambia su usuario y contraseña.                                                                                                                                         |
| Supresión, limitación, oposición | Procedimiento manual del hospital, ponderado con la obligación de conservar la documentación clínica. La baja del seguimiento (D-088) impide al paciente entrar y deja de tratar sus datos para nuevos tests, pero los conserva. |
| Portabilidad                     | El profesional exporta desde la ficha todos los datos y tests del paciente en un JSON estructurado (D-084).                                                                                                                      |

## Seguridad del tratamiento (art. 32)

Resumen; el detalle está en `docs/SEGURIDAD.md`:

- Autorización en servidor: cada profesional solo accede a sus pacientes y cada paciente a sus
  datos.
- Contraseñas con bcrypt; sesiones revocables y con duración máxima; límite de intentos
  fallidos.
- Segundo factor obligatorio para los profesionales (Fase 9, D-080), con su secreto cifrado en la
  base de datos (D-081).
- Registro de auditoría de accesos y cambios, útil para investigar una brecha (la notificación es
  un procedimiento del hospital).
- **Email (Fase 13, D-087):** si el hospital configura su servidor de correo, el email de la
  ficha se usa también para recuperar la contraseña y para avisar de cada cambio de contraseña.
  Los mensajes llevan solo el usuario y el enlace, sin nombres, datos clínicos ni el nombre de la
  aplicación o de la enfermedad: el buzón puede ser compartido. Se envían cifrados (TLS
  obligatorio por defecto) y la dirección nunca se escribe en los logs ni en la auditoría.
- **Avisos de tests (Fase 16, D-090):** desactivados salvo que el hospital los active
  (`TEST_REMINDERS`). Avisan al paciente de que puede volver a hacer sus tests, sin decir cuáles.
  El paciente puede desactivarlos en «Mi perfil» (D-092), y también su profesional.
- TLS en Nginx y MongoDB en una red interna sin puertos publicados (Fase 8).
- **A cargo del hospital:** cifrado en reposo de la base de datos y de las copias, según su
  política. Si el hospital es un organismo público, aplica además el Esquema Nacional de
  Seguridad.

## Puntos a decidir por el DPD

1. Base jurídica del tratamiento y texto informativo para pacientes y profesionales.
2. Evaluación de impacto.
3. Reconocimiento de voz en la nube: sí o no y, si sí, con qué proveedor y garantías.
4. Plazo de conservación de pacientes y resultados, y procedimiento de borrado o anonimización.
5. Procedimiento para atender los derechos de supresión y portabilidad: quién lo pide, cómo se
   comprueba la identidad y por qué canal se entrega el fichero exportado (D-084).
6. Si se activan la recuperación por email (D-087) o los avisos de tests (D-090): informar a pacientes y profesionales de este
   uso del email de su ficha, y, si el servidor de correo es de un tercero, contar con su
   contrato de encargado del tratamiento.
