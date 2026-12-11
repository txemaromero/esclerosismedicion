# Despliegue

Guía para el equipo técnico del hospital. Hay dos formas de desplegar **esclerosismedicion**:

- **Docker** (recomendada): tres contenedores con `docker-compose.yml`.
- **Clásica**, equivalente a la del prototipo original: Apache, pm2 y MongoDB instalados en el servidor.

> **Los datos se quedan en el hospital.** Base de datos, aplicación y copias de seguridad deben
> estar dentro de la infraestructura del hospital. Nunca se pueden guardar datos reales de
> pacientes fuera, ni en equipos de desarrollo ni en servicios en la nube.

## Arquitectura

```mermaid
flowchart LR
    navegador["Navegador<br/>(paciente o profesional)"] -- "HTTPS 443" --> web
    subgraph servidor["Servidor del hospital"]
        web["web: Nginx<br/>app + TLS + cabeceras"] -- "/api (red web)" --> backend["backend: API Node.js<br/>usuario sin privilegios"]
        backend -- "red interna db" --> mongo[("mongo: MongoDB 8<br/>sin puertos publicados")]
    end
```

- **Nginx** sirve la aplicación web, reenvía `/api` a la API, termina TLS con los certificados del
  hospital y añade las cabeceras de seguridad (CSP, HSTS…). Es el único contenedor con puertos
  publicados (80, que redirige a 443).
- La **API** solo es accesible desde Nginx. La **base de datos** está en una red interna sin
  salida y la API entra con un usuario con permisos solo sobre su base de datos.
- La URL de la API es relativa (`/api`): no hay que configurar direcciones IP antes de compilar.

## Requisitos

- Servidor Linux del hospital (Ubuntu 22.04 o 24.04), con al menos 2 vCPU, 4 GB de RAM y espacio
  para la base de datos y las copias.
- Un nombre DNS interno y un certificado TLS para él (cadena completa y clave privada).
- Solo los puertos 80 y 443 abiertos hacia los usuarios. Si los pacientes acceden desde casa, la
  publicación a Internet la decide y protege el hospital (proxy inverso, WAF…).

## 1. Despliegue con Docker

Necesita Docker Engine con el plugin Compose v2.

### 1.1 Configuración

```bash
git clone <repositorio> /opt/esclerosismedicion && cd /opt/esclerosismedicion
cp .env.example .env && chmod 600 .env
```

Rellena en `.env` todos los valores `change-me`. Para generar secretos:

```bash
openssl rand -hex 32
```

| Variable                                     | Qué es                                                                                                                                                                                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGO_ROOT_USERNAME`, `MONGO_ROOT_PASSWORD` | Cuenta de administración de MongoDB (solo la usa el contenedor y las copias de seguridad).                                                                                                                                                                                 |
| `MONGO_APP_USERNAME`, `MONGO_APP_PASSWORD`   | Cuenta de la aplicación, con permisos solo sobre su base de datos. La contraseña debe ir en la URL de conexión: usa solo letras, números y `- _ . ~` (por ejemplo, la salida de `openssl rand -hex 32`).                                                                   |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`    | Firmas de las sesiones: al menos 32 caracteres y distintos entre sí.                                                                                                                                                                                                       |
| `MFA_ENCRYPTION_KEY`                         | Cifra los secretos del segundo factor de los profesionales (D-081): al menos 32 caracteres, distinta de los anteriores. Guárdala también fuera del servidor: sin ella, nadie puede usar su segundo factor.                                                                 |
| `SESSION_MAX_AGE`, `JWT_REFRESH_TTL`         | Duración máxima de una sesión (30 días) y por inactividad (7 días).                                                                                                                                                                                                        |
| `AUDIT_LOG_RETENTION_DAYS`                   | Días que se conserva el registro de auditoría (730, fijado en D-071).                                                                                                                                                                                                      |
| `TEST_PERIOD_DAYS`                           | Días mínimos entre dos tests reales del mismo tipo (D-086): 365 por defecto, fijado por el responsable del proyecto; 0, sin límite. El profesional puede fijar otro para un paciente y una prueba (D-089). Las prácticas nunca se limitan.                                 |
| `APP_PUBLIC_URL`                             | Dirección pública de la aplicación (`https://…`): los enlaces de los emails apuntan a ella. Obligatoria con `SMTP_HOST`.                                                                                                                                                   |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`      | Servidor de correo para recuperar la contraseña y avisar de cada cambio (D-087). Sin `SMTP_HOST` no se envían emails y la pantalla de acceso solo dice a quién pedir ayuda. Puerto 587 con STARTTLS o 465 con `SMTP_SECURE=true`.                                          |
| `SMTP_USER`, `SMTP_PASSWORD`                 | Cuenta del servidor de correo, si la pide.                                                                                                                                                                                                                                 |
| `SMTP_REQUIRE_TLS`                           | `true` por defecto: no envía nada sin cifrar. Solo un relé interno sin TLS justifica ponerlo a `false`.                                                                                                                                                                    |
| `MAIL_FROM`                                  | Remitente, por ejemplo `Hospital Ejemplo <no-responder@hospital.example>`. Con un nombre neutro: el buzón puede ser compartido y los mensajes no nombran la aplicación ni la enfermedad.                                                                                   |
| `TEST_REMINDERS`                             | `false` por defecto. Con `true` y servidor de correo, avisa por email a cada paciente cuando le vuelve a tocar un test que ya hizo: como mucho uno por semana, entre las 10:00 y las 19:00 (hora peninsular). El profesional puede desactivarlos para un paciente (D-090). |
| `HTTP_PORT`, `HTTPS_PORT`                    | Puertos publicados (80 y 443 por defecto).                                                                                                                                                                                                                                 |

En producción no se usan `MONGO_URI` ni `CORS_ORIGINS` del `.env`: el Compose fija la conexión
interna y la API comparte origen con la web.

### 1.2 Certificados

Copia en `docker/certs/` la cadena completa y la clave privada con estos nombres:

```bash
cp cadena-completa.pem docker/certs/fullchain.pem
cp clave-privada.pem   docker/certs/privkey.pem
# Nginx corre en el contenedor con el usuario 101: solo él debe poder leer la clave.
sudo chown 101:101 docker/certs/privkey.pem && sudo chmod 600 docker/certs/privkey.pem
```

### 1.3 Material de las pruebas

El material incluido es **provisional** (D-055). Para usar el definitivo:

- **Audios del PASAT:** coloca en `apps/frontend/public/assets/audio/pasat/` los ficheros del 1 al
  9 y su `manifest.json` antes de construir, o móntalos sin reconstruir descomentando el volumen
  `docker/material/pasat` de `docker-compose.yml`. Sin audios, el navegador dice los números con
  su propia voz (D-057).
- **Símbolos del SDMT y figuras del BVMT-R:** se sustituyen los SVG y los manifiestos de
  `apps/frontend/public/assets/sdmt` y `.../bvmt` (o se montan como el PASAT). Los identificadores
  deben mantenerse una vez haya tests reales.
- **Imágenes del CLNT-II:** su manifiesto se compila con la aplicación
  (`packages/shared/src/data/clnt-manifest.json`): cambiarlo exige reconstruir.

### 1.4 Arranque

```bash
docker compose up -d --build
docker compose ps                       # los tres servicios «healthy»
curl -fsS https://<host>/api/health     # {"status":"ok","database":"up"}
```

El primer arranque crea la base de datos y el usuario de la aplicación
(`docker/mongo-init`).

### 1.5 Primer profesional

No hay registro público: los profesionales los crea soporte técnico con la herramienta
interactiva, que pide los datos y una contraseña temporal (obligará a cambiarla al entrar):

```bash
docker compose exec backend node apps/backend/dist/scripts/create-professional.js
```

Los pacientes los da de alta cada profesional desde la aplicación.

En su primer acceso, después de cambiar la contraseña temporal, cada profesional configura la
**verificación en dos pasos** con una aplicación de autenticación del móvil (Google
Authenticator, Microsoft Authenticator, FreeOTP…) y guarda sus códigos de recuperación (D-080).
Hasta hacerlo no puede ver pacientes. Conviene que todos la activen en cuanto se despliegue la
aplicación: hasta entonces, quien conozca su contraseña podría configurarla en su lugar.

### 1.6 Datos del prototipo (opcional)

Para importar un `mongodump` del prototipo original (convierte fechas, cifra contraseñas, rellena
contadores), primero en modo de prueba:

```bash
docker compose run --rm -v /ruta/al/dump:/dump:ro backend \
  node apps/backend/dist/scripts/import-legacy.js --dump /dump --dry-run
```

Y después sin `--dry-run`.

### 1.7 Logs

```bash
docker compose logs -f backend   # JSON, sin datos personales ni clínicos
docker compose logs -f web       # accesos (IP y URL)
```

Los logs de los contenedores rotan a partir de 10 MB y se guardan como mucho cinco ficheros por
servicio. Los accesos de Nginx contienen IPs y URLs con identificadores numéricos de pacientes:
si se envían a un sistema central, aplica su misma política de conservación.

### 1.8 Actualizar

```bash
cd /opt/esclerosismedicion
git pull
docker compose up -d --build
```

- Se reconstruyen las imágenes y se sustituyen los contenedores. La API está sin servicio unos
  segundos: mientras se cierra responde 503 a `/api/health`. Si un paciente termina un test en ese
  momento, su resultado se conserva en el navegador y puede pulsar «Reintentar» (D-060). Conviene
  actualizar fuera del horario habitual (D-075).
- Los navegadores cargan la versión nueva en su siguiente visita (`index.html` no se guarda en
  caché).
- Reconstruye cada mes aunque no haya cambios, para incorporar los parches de las imágenes base:
  `docker compose build --pull && docker compose up -d`.

## 2. Despliegue clásico (sin Docker)

Equivalente al del prototipo original, en Ubuntu 22.04 o 24.04. Los ficheros de ejemplo están en `deploy/`.
**No se ha podido probar en la máquina de desarrollo** (no hay Apache ni pm2): revísalo en un
entorno de pruebas del hospital antes de usarlo.

### 2.1 MongoDB

Instala MongoDB 8 Community desde el repositorio oficial. En `/etc/mongod.conf` limita la escucha
a la propia máquina y activa la autenticación:

```yaml
net:
  bindIp: 127.0.0.1
security:
  authorization: enabled
```

Crea un administrador y el usuario de la aplicación (con `mongosh`, antes de activar
`authorization` o con el administrador):

```javascript
use admin
db.createUser({ user: 'admin', pwd: passwordPrompt(), roles: ['root'] })
use esclerosismedicion
db.createUser({ user: 'esclerosis_app', pwd: passwordPrompt(), roles: [{ role: 'readWrite', db: 'esclerosismedicion' }] })
```

### 2.2 Aplicación

Con Node.js 24 LTS y un usuario de sistema propio (`esclerosis`):

```bash
sudo useradd --system --create-home esclerosis
sudo git clone <repositorio> /opt/esclerosismedicion && sudo chown -R esclerosis /opt/esclerosismedicion
cd /opt/esclerosismedicion
npm ci && npm run build
sudo mkdir -p /var/www/esclerosismedicion
sudo rsync -a --delete apps/frontend/www/ /var/www/esclerosismedicion/
```

Variables de la API en `/etc/esclerosismedicion/backend.env` (las de `.env.example`, con
`NODE_ENV=production`, `CORS_ORIGINS=` vacío y
`MONGO_URI=mongodb://esclerosis_app:<contraseña>@127.0.0.1:27017/esclerosismedicion?authSource=esclerosismedicion`):

```bash
sudo chown esclerosis /etc/esclerosismedicion/backend.env && sudo chmod 600 /etc/esclerosismedicion/backend.env
```

### 2.3 pm2

```bash
sudo npm install -g pm2
sudo -u esclerosis pm2 start /opt/esclerosismedicion/deploy/pm2/ecosystem.config.cjs
sudo -u esclerosis pm2 save
sudo env PATH=$PATH pm2 startup systemd -u esclerosis --hp /home/esclerosis
```

La configuración usa el modo _cluster_ con una sola instancia: `pm2 reload` arranca el proceso
nuevo antes de parar el anterior, así que las actualizaciones no cortan el servicio. `pm2 save`
guarda las variables en `~esclerosis/.pm2`: ese directorio debe ser accesible solo por el usuario
del servicio. Si la versión instalada de pm2 no admitiera módulos ES en modo _cluster_, usa
`exec_mode: 'fork'`: `pm2 reload` pasa a ser un reinicio con unos segundos sin servicio.

### 2.4 Apache

```bash
sudo a2enmod ssl headers proxy proxy_http expires deflate
sudo cp deploy/apache/esclerosismedicion.conf /etc/apache2/sites-available/
# Edita ServerName y las rutas de los certificados.
sudo a2ensite esclerosismedicion && sudo apachectl configtest && sudo systemctl reload apache2
```

Añade `ServerTokens Prod` y `ServerSignature Off` en `/etc/apache2/conf-available/security.conf`.

### 2.5 Primer profesional

```bash
cd /opt/esclerosismedicion
sudo -u esclerosis bash -c 'set -a; . /etc/esclerosismedicion/backend.env; node apps/backend/dist/scripts/create-professional.js'
```

El resto de herramientas de soporte (sección 7) se ejecutan igual, cambiando el nombre del script.

### 2.6 Actualizar sin interrupción

```bash
cd /opt/esclerosismedicion
sudo -u esclerosis git pull
sudo -u esclerosis npm ci && sudo -u esclerosis npm run build
sudo rsync -a apps/frontend/www/ /var/www/esclerosismedicion/   # primero los ficheros nuevos…
sudo -u esclerosis pm2 reload esclerosismedicion-api
sudo rsync -a --delete apps/frontend/www/ /var/www/esclerosismedicion/   # …luego se borran los viejos
```

Copiar sin borrar y borrar al final evita que quien tenga la aplicación abierta pida ficheros
que ya no existen.

## 3. Copias de seguridad

`deploy/backup/backup.sh` hace un `mongodump` comprimido de la base de datos y borra las copias
más antiguas que `RETENTION_DAYS` (30). Programa una copia diaria, por ejemplo en
`/etc/cron.d/esclerosismedicion`:

```cron
# Docker
30 2 * * * root MODE=docker COMPOSE_DIR=/opt/esclerosismedicion /opt/esclerosismedicion/deploy/backup/backup.sh >> /var/log/esclerosismedicion-backup.log 2>&1
# Instalación clásica (MONGO_URI con una cuenta con permiso de lectura)
# 30 2 * * * root MODE=local MONGO_URI='mongodb://…' /opt/esclerosismedicion/deploy/backup/backup.sh >> /var/log/esclerosismedicion-backup.log 2>&1
```

- Las copias contienen datos de salud: se guardan en `/var/backups/esclerosismedicion` solo
  legibles por root (`umask 077`). Llévalas al sistema de copias del hospital, cifradas según su
  política, y **nunca fuera del hospital**.
- La retención de las copias forma parte de la política de conservación (`docs/RGPD.md`): una
  copia puede contener datos ya borrados de la base de datos.
- Prueba una restauración al menos cada trimestre en un entorno aparte.

## 4. Restauración

1. Para la API: `docker compose stop backend` (o `pm2 stop esclerosismedicion-api`).
2. Restaura (reemplaza los datos actuales):

   ```bash
   MODE=docker COMPOSE_DIR=/opt/esclerosismedicion deploy/backup/restore.sh \
     /var/backups/esclerosismedicion/esclerosismedicion-AAAAMMDD-HHMMSS.archive.gz --yes
   ```

3. Arranca la API: `docker compose start backend` (o `pm2 start esclerosismedicion-api`).
4. Comprueba `/api/health`, entra con un profesional y revisa que estén sus pacientes y sus
   últimos resultados. Las sesiones abiertas antes de la copia pueden haber caducado: los usuarios
   solo tienen que volver a entrar.

## 5. Rotación de secretos

| Qué                                                 | Cómo                                                                                                                                                                                                                                     | Efecto                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET`          | Genera valores nuevos, cámbialos en `.env` y `docker compose up -d backend` (o edita `backend.env` y `pm2 reload`).                                                                                                                      | Se cierran todas las sesiones: todos vuelven a entrar.                                           |
| `MFA_ENCRYPTION_KEY`                                | Solo si se ha filtrado. Cambia el valor, reinicia la API y ejecuta `reset-mfa.js --all` (sección 7).                                                                                                                                     | Todos los profesionales configuran de nuevo la verificación en dos pasos en su siguiente acceso. |
| Contraseña de la cuenta de la aplicación de MongoDB | `docker compose exec mongo mongosh -u <root> -p --authenticationDatabase admin`, luego `use esclerosismedicion` y `db.changeUserPassword('esclerosis_app', '<nueva>')`. Actualiza `MONGO_APP_PASSWORD` y `docker compose up -d backend`. | Sin cortes, salvo el reinicio de la API.                                                         |
| Contraseña de root de MongoDB                       | `db.getSiblingDB('admin').changeUserPassword(...)` y actualiza `MONGO_ROOT_PASSWORD` (la usan las copias).                                                                                                                               | Ninguno.                                                                                         |
| Certificado TLS                                     | Sustituye `docker/certs/*.pem` y `docker compose exec web nginx -s reload` (o `systemctl reload apache2`).                                                                                                                               | Ninguno.                                                                                         |

Cambia los secretos si sospechas una filtración y, en todo caso, cuando lo marque la política del
hospital. `MONGO_ROOT_*` y `MONGO_APP_*` del `.env` solo se aplican al crear el volumen de datos;
después, las contraseñas se cambian como en la tabla.

## 6. Comprobaciones tras desplegar

- [ ] `https://<host>` carga la aplicación y `http://<host>` redirige a HTTPS.
- [ ] `/api/health` responde `{"status":"ok","database":"up"}`.
- [ ] `curl -sI https://<host>/` incluye `Content-Security-Policy`, `Strict-Transport-Security`,
      `X-Frame-Options` y `Permissions-Policy`.
- [ ] MongoDB no es accesible desde fuera del servidor (`nc -z <host> 27017` falla).
- [ ] La copia de seguridad diaria se genera y se ha probado una restauración.
- [ ] Se ha hecho la validación de `docs/VALIDACION.md`.
- [ ] Cada profesional ha activado la verificación en dos pasos y guardado sus códigos de
      recuperación.
- [ ] Con servidor de correo: desde «¿Has olvidado tu usuario o tu contraseña?», una cuenta de
      prueba con email recibe el mensaje y el enlace abre `https://<host>/reset-password`. Si no
      llega, el log del backend registra `Background task failed` con el código del error (nunca
      la dirección).

El CI construye las imágenes y arranca la pila completa con un certificado de prueba en cada
cambio (job `docker`), con estas mismas comprobaciones.

## 7. Verificación en dos pasos: soporte

- **Móvil perdido, pero conserva códigos de recuperación:** el profesional entra con uno de ellos y,
  en «Mi perfil», elige «Usar otro móvil». No hace falta soporte.
- **Móvil y códigos perdidos:** comprueba primero, por un canal de confianza (en persona o
  llamando al teléfono que conste en el hospital), que quien lo pide es el profesional. Después:

  ```bash
  docker compose exec backend node apps/backend/dist/scripts/reset-mfa.js --username <usuario>
  ```

  Se cierran todas sus sesiones y la configura de nuevo en su siguiente acceso. Queda registrado
  en `audit_logs` (`mfa_reset`).

- **Clave `MFA_ENCRYPTION_KEY` filtrada:** cámbiala (sección 5) y ejecuta el mismo script con
  `--all` en lugar de `--username`.
- En la instalación clásica, con `node apps/backend/dist/scripts/reset-mfa.js` como en la
  sección 2.5.

## 8. Contraseñas olvidadas: soporte

- **Con servidor de correo** (D-087): pacientes y profesionales con un email en su ficha piden
  desde la pantalla de acceso su usuario y un enlace para elegir otra contraseña. Caduca en 60
  minutos y sirve una vez. No hace falta soporte. La verificación en dos pasos de los
  profesionales no cambia: sigue haciendo falta el código.
- **Pacientes sin email, o sin servidor de correo:** su profesional les restablece las
  credenciales desde la ficha del paciente.
- **Profesionales sin email, o sin servidor de correo:** comprueba primero, por un canal de
  confianza, que quien lo pide es el profesional. Después:

  ```bash
  docker compose exec backend node apps/backend/dist/scripts/reset-password.js --username <usuario>
  ```

  Muestra una contraseña temporal para dársela; al entrar tendrá que cambiarla. Se cierran sus
  sesiones y queda registrado en `audit_logs` (`password_reset`, por `system`). Si su ficha tiene
  email y hay servidor de correo, recibe además el aviso del cambio.
