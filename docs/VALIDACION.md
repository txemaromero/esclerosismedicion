# Guía de validación manual

Checklists para que los profesionales del Servicio de Neurología validen **esclerosismedicion**
antes de usarla con pacientes. Se basan en los del diseño original. Los mismos
recorridos se ejecutan automáticamente con Playwright (`npm run e2e`); esta guía sirve para la
validación con personas, que además debe juzgar lo que una prueba automática no ve: claridad de
los textos, facilidad de uso y validez clínica.

## Preparación

- **Entorno de pruebas** con datos ficticios (`npm run seed:dev -- --reset`). Nunca datos reales
  de pacientes fuera de la infraestructura del hospital.
- **Cuentas del seed** (contraseñas: profesionales `Prueba#2026`, pacientes `Paciente#2026`):
  - Profesionales: `dra.prueba` (pacientes 1, 3 y 5) y `dr.prueba` (pacientes 2, 4 y 6). Tienen
    la verificación en dos pasos activa: `npm run dev:totp` da su código, o se añaden sus claves
    (README) a una aplicación de autenticación.
  - Pacientes: `paciente1` … `paciente6`, con 3 tests ficticios de cada tipo. El último BVMT-R de
    los pacientes 1 y 4 está pendiente de corregir.
- **Equipos:** un ordenador y una tableta, con una versión reciente de Google Chrome o Microsoft
  Edge, micrófono y altavoces. Probar también en un móvil para la parte del profesional.
- **Audios del PASAT:** generarlos antes en el servidor
  (`apps/frontend/scripts/generate-pasat-audio.ps1`) o usar las grabaciones validadas del
  hospital. Sin ellos se usa la voz del navegador (D-057).
- **Cómo anotar:** marcar cada punto con ✅ (correcto) o ❌ (fallo) y escribir en «Observaciones»
  qué se esperaba y qué ocurrió, con el equipo y el navegador usados.

## 1. Paciente

### 1.1 Acceso y perfil

- [ ] Desde la pantalla inicial, «Soy paciente» lleva al acceso de pacientes.
- [ ] Con un usuario inexistente o una contraseña incorrecta se muestra un aviso y no se entra.
- [ ] Con los datos correctos se entra y se ve «Hola, {nombre}» y la fecha de hoy.
- [ ] «Mi perfil» muestra nombre, usuario, sexo, fecha de nacimiento, profesional responsable y
      último test realizado.
- [ ] Cambiar el usuario: con los datos actuales correctos se cambia y aparece un aviso de
      confirmación; con un usuario que ya existe se muestra un aviso.
- [ ] Cambiar la contraseña: la nueva debe tener al menos 7 caracteres, una mayúscula y un
      símbolo; si las dos copias no coinciden o no cumple la política, se avisa.
- [ ] Tras cambiar usuario y contraseña, recargar la página, cerrar sesión y entrar con los datos
      nuevos. Los antiguos ya no sirven.
- [ ] Un paciente con contraseña temporal (alta o restablecimiento) debe cambiarla antes de usar
      la aplicación.
- [ ] **Avisos por email** (solo con `TEST_REMINDERS=true` y servidor de correo, D-092): en «Mi
      perfil» se pueden desactivar y volver a activar, y el profesional ve el cambio en la ficha.
      Sin email en la ficha, el interruptor está desactivado y lo explica.
- [ ] **Recuperar el acceso** (solo con servidor de correo, D-087): en el acceso, «¿Has olvidado
      tu usuario o tu contraseña?» pide el email de la ficha. Con un email que no está en ninguna
      ficha dice lo mismo y no llega nada. Con el de la ficha llega un mensaje neutro (sin el
      nombre de la aplicación ni de la enfermedad) con el usuario y un enlace. El enlace permite
      elegir otra contraseña y entrar con ella. Usado o pasados 60 minutos, dice que no sirve.
      Llega además el aviso del cambio.
- [ ] Sin servidor de correo, la misma pantalla solo dice que se pida ayuda al profesional.

### 1.2 Instrucciones y pruebas de práctica

Para **cada** test (PASAT, SDMT, CLNT-II, COWAT, BVMT-R, JLO):

- [ ] La pantalla de instrucciones se entiende sin ayuda: ilustración, pasos y duración.
- [ ] En CLNT-II y COWAT se avisa de que hace falta micrófono y el navegador pide permiso.
- [ ] «Hacer una prueba» empieza con la cuenta atrás de 3 círculos y la versión corta del test.
- [ ] Al terminar, la tarjeta «Resultado del test» indica que era una prueba y que no se ha
      guardado. «VOLVER» vuelve a las instrucciones.
- [ ] La práctica se puede repetir cuantas veces se quiera y no aparece en «Mis resultados».

### 1.3 Tests reales

Hacer **cada** test real **dos veces**, respondiendo de forma distinta, y comprobar:

- [ ] **PASAT:** se oyen los números cada 5 s; los botones 1–18 parpadean al empezar cada suma y
      solo cuenta la primera pulsación. La barra inferior muestra el tiempo restante.
- [ ] **SDMT:** la clave está siempre visible; las casillas se rellenan en orden y se puede
      corregir la última. Termina a los 2 minutos.
- [ ] **CLNT-II:** tras pulsar RESPONDER suena un aviso y se reconoce la respuesta dicha. A los
      20 s aparece la pista con la primera letra. Sin respuesta en 60 s pasa a la siguiente.
- [ ] **COWAT:** en cada categoría (1 minuto) se ven las palabras entendidas mientras se hablan.
- [ ] **BVMT-R:** las figuras se ven 10 s; después se dibuja con el dedo o el ratón (lápiz, goma,
      borrar todo) sin que la página se desplace. Al enviar se pide confirmación.
- [ ] **JLO:** se marcan y desmarcan líneas; CONTINUAR avisa si no hay exactamente dos.
- [ ] Al terminar se muestra la puntuación (salvo BVMT-R: «Tu profesional corregirá tus
      dibujos») y la confirmación de que se ha guardado.
- [ ] La puntuación es **coherente** con lo respondido (por ejemplo, todas las sumas bien = 36
      de 36; JLO con todas las líneas bien = 60 de 60).
- [ ] Salir a mitad de un test pide confirmación; si se sale, el test se detiene (sin sonido ni
      micrófono) y no se guarda.

- [ ] **Periodicidad** (`TEST_PERIOD_DAYS`, 365 días por defecto): tras un test real, la
      selección indica desde qué día se puede repetir; en sus instrucciones se puede practicar
      pero «Empezar test» está desactivado y explica la fecha.

### 1.4 Mis resultados

- [ ] Una tarjeta por test realizado, que se pasa deslizando o con «Siguiente».
- [ ] Cada tarjeta lista los intentos con fecha y puntuación, sin gráficas.
- [ ] El BVMT-R sin corregir aparece como «Pendiente de corrección por tu profesional»; una vez
      corregido muestra la puntuación.

## 2. Profesional

### 2.1 Acceso y perfil

- [ ] «Soy profesional» lleva al acceso de profesionales; los errores de acceso se avisan.
- [ ] «Mi perfil» muestra sus datos y el número de pacientes.
- [ ] Cambiar usuario y contraseña con las mismas comprobaciones que el paciente; recargar y
      entrar con los datos nuevos.
- [ ] **Verificación en dos pasos** (con un profesional nuevo, creado con `create-professional`):
      tras cambiar la contraseña temporal pide configurarla; el QR se lee con la aplicación del
      móvil, se activa con su código y se muestran 10 códigos de recuperación (copiar e
      imprimir funcionan). Hasta activarla no se ven pacientes.
- [ ] Al volver a entrar se pide el código; uno incorrecto o ya usado se rechaza con un aviso.
      Un código de recuperación sirve una vez y el perfil cuenta los que quedan.
- [ ] En el perfil, «Generar nuevos códigos de recuperación» y «Usar otro móvil» piden el código
      actual y funcionan.
- [ ] **Recuperar el acceso** (con servidor de correo): como el paciente; después de elegir la
      contraseña nueva, entrar sigue pidiendo el código de la aplicación. Sin email en la ficha,
      soporte da una contraseña temporal con `reset-password` (`docs/DESPLIEGUE.md`).

### 2.2 Lista y ficha de pacientes

- [ ] La lista muestra **solo sus pacientes**, con nombre, ID, última actividad y el aviso
      «BVMT-R pendiente de corregir» cuando corresponde.
- [ ] La búsqueda filtra por nombre, apellidos o ID, manteniendo el orden elegido.
- [ ] El orden se puede cambiar entre «Nombre y apellidos» y «Última actividad».
- [ ] Arrastrar hacia abajo y el botón de actualizar recargan la lista.
- [ ] La ficha muestra los datos generales y solo los tipos de test realizados, con el aviso de
      BVMT-R pendiente.
- [ ] Al escribir en la barra de direcciones el ID de un paciente de otro profesional se muestra
      «No se ha encontrado el paciente».
- [ ] «Exportar datos» avisa de que el fichero contiene datos de salud y descarga un JSON con los
      datos del paciente (sin su usuario ni contraseña) y todos sus tests.

### 2.3 Resultados (dos pacientes con al menos dos tests de cada tipo)

Para **cada** tipo de test de dos pacientes:

- [ ] La cabecera muestra los datos básicos del paciente y la pestaña «Evolución» más una
      pestaña por test.
- [ ] Las gráficas tienen los colores esperados (aciertos verde azulado, no respuestas azul,
      errores rojo), leyenda y valores al pasar el ratón; «Ver datos en tabla» muestra los mismos
      valores.
- [ ] Cada pestaña de test muestra «Información general» (ID y fecha) y su detalle:
  - PASAT: barras, curva acumulada y desglose por minuto.
  - SDMT: barras, curva, clave símbolo–número y resumen de errores. Si el resultado baja 4 puntos
    o más respecto al anterior aparece el **aviso clínico** en la evolución y en ese test.
  - CLNT-II: respuestas por tipo y tabla de cada imagen con la respuesta del paciente.
  - COWAT: palabras válidas por categoría y, plegadas, las descartadas.
  - JLO: resultado sobre 60 e ítems con las dos líneas bien.
- [ ] Los resultados coinciden con lo que hizo el paciente en el apartado 1.3.

### 2.4 Corrección del BVMT-R (dos pacientes)

- [ ] La referencia y el dibujo se ven juntos; «Ampliar imágenes» permite compararlos con zoom.
- [ ] Hay que clasificar las 6 figuras: correcta y bien colocada (2 puntos), correcta pero mal
      colocada (1), similar y bien colocada (1) y errónea (0). Si no suman 6 se avisa.
- [ ] La puntuación (sobre 12) se actualiza al elegir. Al pulsar «Corregir» se pide confirmación.
- [ ] Al guardar, la vista se actualiza sola y muestra el resultado; el aviso de pendiente
      desaparece de la ficha y de la lista. El paciente ve la puntuación en «Mis resultados».

### 2.5 Alta y modificación de pacientes (dos de cada)

- [ ] **Alta:** intentar salir con datos escritos pide confirmación; enviar el formulario
      incompleto avisa de lo que falta; «Generar» crea una contraseña que cumple la política.
- [ ] Tras crearlo se muestran una sola vez el usuario (ID) y la contraseña temporal, con opción
      de copiar o imprimir, y el recordatorio de cambiarla en el primer acceso.
- [ ] El paciente nuevo aparece en la lista tras actualizarla y puede entrar con esos datos.
- [ ] **Modificación:** cambiar todos los campos de un paciente y solo uno de otro; los campos
      vacíos se mantienen. Salir con cambios pide confirmación.
- [ ] Restablecer usuario o contraseña cierra las sesiones del paciente y le obliga a elegir una
      contraseña nueva.
- [ ] No existe ninguna forma de borrar un paciente.
- [ ] **Periodicidad** (D-089): en la ficha, «Periodicidad de los tests» muestra para cada prueba
      el periodo y desde cuándo puede hacerla el paciente. Cambiar una (por ejemplo, el SDMT a
      «Cada 3 meses») se guarda al momento; el paciente ve en «Realizar tests» la fecha nueva de
      esa prueba y el resto sigue igual. «Como el hospital» vuelve al periodo general.
- [ ] **Avisos por email** (solo con `TEST_REMINDERS=true` y servidor de correo, D-090): la
      ficha muestra «Avisarle por email…», que se puede desactivar y volver a activar; sin email
      en la ficha está desactivado y lo explica. Un paciente con email cuyo test vuelve a tocar
      recibe, entre las 10:00 y las 19:00, un único mensaje neutro con su usuario y el enlace de
      acceso.
- [ ] **Baja** (D-088): en la ficha, «Dar de baja» pide confirmación. Después el paciente
      desaparece de la lista, aparece en «Mostrar: Dados de baja» con la fecha, y al intentar
      entrar se le dice que su cuenta está de baja. Sus resultados siguen visibles. «Reactivar»
      le devuelve el acceso con sus credenciales de siempre.

## 3. Validación clínica (a decidir por el servicio)

- [ ] **Material provisional:** los símbolos del SDMT, las figuras del BVMT-R, las imágenes del
      CLNT-II y los audios del PASAT son originales y provisionales. Deben sustituirse por el
      material licenciado o validado por el hospital (D-055, D-057).
- [ ] **Adaptaciones:** PASAT a 5 s por suma y 36 sumas; SDMT de 2 minutos; COWAT de 1 minuto
      por categoría; reglas de validez de palabras del COWAT y umbrales de tiempo del CLNT-II.
- [ ] **Reconocimiento de voz:** comprobar con pacientes reales que entiende bien las respuestas
      (acentos, voz baja) y decidir si se permite el servicio en la nube del navegador (D-014).
- [ ] **Aviso clínico del SDMT** (bajada de 4 o más puntos) y criterios de corrección del BVMT-R.
- [ ] La aplicación no hace diagnósticos: solo da puntuaciones brutas.

## 4. Accesibilidad y uso sin ayuda

- [ ] Un paciente puede completar cada prueba sin ayuda, solo con las instrucciones.
- [ ] Botones grandes, texto legible (≥ 18 px en las instrucciones) y buen contraste.
- [ ] Todo se puede manejar con teclado; un lector de pantalla anuncia los controles.

## Registro

| Fecha | Persona | Equipo y navegador | Apartados | Resultado | Observaciones |
| ----- | ------- | ------------------ | --------- | --------- | ------------- |
|       |         |                    |           |           |               |
