# esclerosismedicion

Aplicación web para que pacientes con **esclerosis múltiple** hagan desde casa seis pruebas
neuropsicológicas adaptadas de la batería MACFIMS y para que sus **profesionales sanitarios**
gestionen a sus pacientes y analicen los resultados.

| Prueba  | Qué mide                                        | Corrección                            |
| ------- | ----------------------------------------------- | ------------------------------------- |
| PASAT   | Velocidad de procesamiento y memoria de trabajo | Automática                            |
| SDMT    | Velocidad de procesamiento de la información    | Automática                            |
| CLNT-II | Denominación (respuesta hablada)                | Automática, con reconocimiento de voz |
| COWAT   | Fluidez verbal (respuesta hablada)              | Automática, con reconocimiento de voz |
| BVMT-R  | Memoria visuoespacial (dibujo)                  | Manual, por el profesional            |
| JLO     | Orientación espacial                            | Automática                            |

Basada en un prototipo anterior, con sus defectos de seguridad y arquitectura corregidos. La
aplicación **no diagnostica**: da puntuaciones brutas que interpreta el profesional.

> **Material provisional.** Los estímulos de las pruebas (símbolos, figuras, imágenes, audios) son
> originales y provisionales, no los comerciales de MACFIMS. El hospital debe sustituirlos por el
> material licenciado o validado (`docs/DESPLIEGUE.md`).

## Demo

Recorrido guiado por toda la aplicación, con datos ficticios (9 minutos, sin sonido, con
subtítulos). Primero, la paciente: entrada y recuperación de la contraseña, perfil, las seis
pruebas y sus resultados. Después, la profesional: verificación en dos pasos, lista y ficha de
pacientes, periodicidad de las pruebas, resultados con gráficas, aviso clínico y corrección del
BVMT-R, exportación, alta, edición, baja y reactivación de pacientes.

![Recorrido guiado por esclerosismedicion](demo.webp)

## Arranque en local

Con Node.js 24 LTS (no hace falta Docker ni instalar MongoDB):

```bash
npm install
cp .env.example .env
npm run dev
```

`npm run dev` arranca un MongoDB local (datos en `.data/`), crea datos ficticios la primera vez y
levanta la API y la web. Abre <http://localhost:4200>.

**Cuentas ficticias** (las crea el seed):

| Rol         | Usuarios                  | Contraseña      |
| ----------- | ------------------------- | --------------- |
| Profesional | `dra.prueba`, `dr.prueba` | `Prueba#2026`   |
| Paciente    | `paciente1` … `paciente6` | `Paciente#2026` |

Los profesionales tienen activa la **verificación en dos pasos** (D-080): tras la contraseña se
pide un código. `npm run dev:totp` muestra el código actual de cada uno; también puedes añadir
sus claves ficticias a una aplicación de autenticación (`dra.prueba`:
`FICTICIADRAPRUEBASEMILLADETOTPAA`, `dr.prueba`: `FICTICIODRPRUEBASEMILLADETOTPBBB`).

Para el reconocimiento de voz (CLNT-II y COWAT) usa una versión reciente de Google Chrome o
Microsoft Edge con micrófono.

## Comandos

```bash
npm run check          # build + lint + tipos + tests unitarios y de API (lo que hace el CI)
npm run e2e            # pruebas E2E con Playwright y auditoría de accesibilidad (~10 min)
npm run seed:dev -- --reset          # vacía la base de datos local y vuelve a crear los datos ficticios
npm run dev:db | dev:backend | dev:frontend   # las piezas de `npm run dev` por separado
npm run dev:totp       # códigos del segundo factor de los profesionales ficticios
npm run create-professional -w @esclerosismedicion/backend   # alta de un profesional (CLI)
npm run reset-mfa -w @esclerosismedicion/backend -- --username <u>   # quita su segundo factor
npm run reset-password -w @esclerosismedicion/backend -- --username <u>   # contraseña temporal de un profesional
```

La primera vez que se ejecuta `npm run e2e` hay que instalar el navegador:
`npx playwright install chromium`.

## Estructura

```
apps/frontend      Ionic + Angular: pantallas del paciente y del profesional
apps/backend       API REST: Express + Mongoose
packages/shared    Tipos, esquemas zod, configuración de las pruebas y algoritmos de puntuación
e2e/               Pruebas Playwright (checklists de paciente y profesional, accesibilidad)
docker/            Dockerfiles, Nginx, inicialización de MongoDB, certificados (no versionados)
deploy/            Despliegue clásico (Apache, pm2) y copias de seguridad
scripts/           Arranque local (`npm run dev`)
docs/              Decisiones, plan y documentación (API, despliegue, seguridad, RGPD)
```

## Documentación

| Documento                                                               | Contenido                                                                                      |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md)                              | Despliegue con Docker o clásico, actualizaciones, copias, restauración y rotación de secretos. |
| [`docs/API.md`](docs/API.md) y [`docs/openapi.yaml`](docs/openapi.yaml) | API REST.                                                                                      |
| [`docs/MODELO_DATOS.md`](docs/MODELO_DATOS.md)                          | Colecciones de MongoDB y sus campos.                                                           |
| [`docs/VALIDACION.md`](docs/VALIDACION.md)                              | Checklists de validación manual con el hospital.                                               |
| [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md)                                | Revisión de seguridad (OWASP ASVS nivel 1).                                                    |
| [`docs/RGPD.md`](docs/RGPD.md)                                          | Protección de datos y decisiones pendientes del DPD.                                           |
| [`docs/DECISIONES.md`](docs/DECISIONES.md)                              | Decisiones y desviaciones respecto al diseño original.                                         |
| [`docs/PLAN.md`](docs/PLAN.md)                                          | Plan por fases y estado.                                                                       |

## Líneas futuras

Fuera del alcance actual, con la arquitectura preparada para añadirlas:

- **D-KEFS** y otras pruebas: cada prueba es un componente con su esquema y su algoritmo en
  `packages/shared`.
- **Recuperación de credenciales por SMS.** La recuperación por email ya existe (D-087) y se
  activa al configurar el servidor de correo del hospital.
- **Autocorrección del BVMT-R** con aprendizaje automático, a partir de las imágenes y las
  correcciones guardadas.
- **Integración con Kafka** y un **panel de Power BI** para el análisis agregado.
