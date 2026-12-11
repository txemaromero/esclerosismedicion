/**
 * EVERY user-facing text of the app, in Spanish (es-ES), in one place so clinical staff can
 * review it without reading code. Components never hard-code visible text.
 *
 * Functions are used for texts with variables. Error and validation codes come from the API and
 * from the shared zod schemas (packages/shared); their texts live in `apiErrors` and
 * `validation`.
 */
import { type ApiErrorCode } from '@esclerosismedicion/shared';

export const ES = {
  brand: {
    /** Visible product name (D-001). Replace to rebrand. */
    name: 'esclerosismedicion',
    hospitalLogoAlt: 'Logotipo del hospital',
    appLogoAlt: 'Logotipo de esclerosismedicion',
  },

  common: {
    back: 'Volver',
    accept: 'Aceptar',
    cancel: 'Cancelar',
    continue: 'Continuar',
    save: 'Guardar',
    logout: 'Cerrar sesión',
    loading: 'Cargando…',
    retry: 'Reintentar',
    notProvided: 'No indicado',
  },

  home: {
    welcome: '¡Bienvenido!',
    intro: 'Elige cómo quieres entrar.',
    patient: 'Soy paciente',
    professional: 'Soy profesional sanitario',
  },

  login: {
    title: {
      patient: 'Acceso de pacientes',
      professional: 'Acceso de profesionales',
    },
    username: 'Usuario',
    password: 'Contraseña',
    submit: 'Entrar',
    checking: 'Comprobando tus datos…',
    missingFields: 'Escribe tu usuario y tu contraseña.',
    patientHelp: 'Usa el usuario y la contraseña que te ha dado tu profesional sanitario.',
    professionalHelp: 'Usa las credenciales que te ha proporcionado el soporte técnico.',
    serverDownTitle: 'Sin conexión con el servidor',
    serverDown:
      'Ahora mismo no se puede conectar con el servidor. Comprueba tu conexión a Internet e inténtalo de nuevo en unos minutos.',
    sessionExpired: 'Tu sesión ha caducado. Vuelve a entrar.',
    mustChangePasswordTitle: 'Cambia tu contraseña',
    mustChangePassword:
      'Estás usando una contraseña temporal. Por tu seguridad, elige ahora una contraseña nueva.',
    mfaTitle: 'Verificación en dos pasos',
    mfaHelp: 'Escribe el código de 6 cifras que muestra tu aplicación de autenticación.',
    mfaRecoveryHelp: 'Si no tienes el móvil a mano, escribe uno de tus códigos de recuperación.',
    mfaCode: 'Código',
    mfaSubmit: 'Verificar',
    mfaRestart: 'Volver a empezar',
    mfaMissingCode:
      'Escribe el código de tu aplicación de autenticación o uno de tus códigos de recuperación.',
    mfaChecking: 'Comprobando el código…',
    forgot: '¿Has olvidado tu usuario o tu contraseña?',
  },

  /** Password reset by email (D-087). */
  recoverAccess: {
    title: 'Recuperar el acceso',
    intro:
      'Escribe el email que figura en tu ficha. Te enviaremos tu usuario y un enlace para elegir una contraseña nueva.',
    email: 'Email',
    submit: 'Enviar el enlace',
    sending: 'Enviando…',
    missingEmail: 'Escribe tu email.',
    sentTitle: 'Mira tu correo',
    sent: (minutes: number): string =>
      `Si ese email figura en tu ficha, en unos minutos recibirás un mensaje con tu usuario y un enlace para elegir una contraseña nueva. El enlace caduca en ${String(minutes)} minutos.`,
    spam: 'Si no lo ves, mira también en la carpeta de correo no deseado.',
    help: {
      patient:
        'Si no tienes un email en tu ficha o no te llega el mensaje, pide a tu profesional sanitario que restablezca tus credenciales.',
      professional:
        'Si no tienes un email en tu ficha o no te llega el mensaje, pide al soporte técnico que restablezca tu contraseña.',
    },
    off: {
      patient:
        'Pide a tu profesional sanitario que restablezca tus credenciales: te dará un usuario y una contraseña temporal.',
      professional:
        'Pide al soporte técnico que restablezca tu contraseña: te dará una contraseña temporal.',
    },
    backToLogin: 'Volver al acceso',
  },

  resetPassword: {
    title: 'Elige una contraseña nueva',
    checking: 'Comprobando el enlace…',
    forAccount: (username: string): string => `Para tu cuenta con el usuario «${username}».`,
    newPassword: 'Nueva contraseña',
    newPasswordRepeat: 'Repite la nueva contraseña',
    submit: 'Guardar la contraseña',
    saving: 'Guardando…',
    invalidTitle: 'Este enlace no sirve',
    invalid:
      'El enlace no es válido, ya se ha usado o ha caducado. Para pedir otro, ve a la pantalla de acceso y pulsa «¿Has olvidado tu usuario o tu contraseña?».',
    goHome: 'Ir al inicio',
    errorTitle: 'No se ha podido comprobar el enlace',
    doneTitle: 'Contraseña cambiada',
    done: (username: string): string =>
      `Ya puedes entrar con el usuario «${username}» y tu contraseña nueva. Por seguridad, se han cerrado las sesiones que tenías abiertas.`,
    goToLogin: 'Ir al acceso',
  },

  profile: {
    title: 'Mi perfil',
    myInfo: 'Mi información',
    fields: {
      recordId: 'ID',
      username: 'Usuario',
      nombre: 'Nombre',
      apellidos: 'Apellidos',
      sexo: 'Sexo',
      nacimiento: 'Fecha de nacimiento',
      edss: 'EDSS',
      email: 'Email',
      telefono: 'Teléfono',
      medResponsable: 'Profesional responsable',
      fechaApp: 'Fecha de alta en la aplicación',
      lastActivity: 'Último test realizado',
      numPatients: 'Número de pacientes',
    },
    changeCredentials: 'Cambiar datos de acceso',
    chooseAction: '¿Qué quieres cambiar?',
    actions: {
      password: 'Cambiar contraseña',
      username: 'Cambiar usuario',
    },
    currentUsername: 'Usuario actual',
    currentPassword: 'Contraseña actual',
    newUsername: 'Nuevo usuario',
    newPassword: 'Nueva contraseña',
    newPasswordRepeat: 'Repite la nueva contraseña',
    passwordRules:
      'Mínimo 7 caracteres, con al menos una letra mayúscula y un símbolo (por ejemplo ! # $ % & * ? @).',
    usernameRules:
      'Entre 3 y 40 caracteres: letras minúsculas, números, punto, guion o guion bajo.',
    submit: 'Guardar cambios',
    saving: 'Guardando…',
    mustChangeBanner:
      'Estás usando una contraseña temporal. Elige una contraseña nueva para poder usar la aplicación.',
    passwordChanged: 'Contraseña cambiada correctamente.',
    usernameChanged: 'Usuario cambiado correctamente.',
    reminders: {
      title: 'Avisos por email',
      label: 'Avisarme por email cuando pueda volver a hacer mis tests',
      help: 'Te escribiremos al email de tu ficha, como mucho una vez por semana.',
      noEmail:
        'No tienes email en tu ficha. Si quieres recibir avisos, pide a tu profesional sanitario que lo añada.',
      saving: 'Guardando…',
      on: 'Avisos por email activados.',
      off: 'Avisos por email desactivados.',
      error: 'No se han podido cambiar los avisos',
    },
    invalidCurrentTitle: 'Datos actuales incorrectos',
    invalidCurrent: 'El usuario o la contraseña actuales no son correctos.',
    formErrorsTitle: 'Revisa el formulario',
  },

  /** Second factor of professionals (D-080). */
  mfa: {
    title: 'Verificación en dos pasos',
    intro:
      'Para proteger los datos de tus pacientes, al entrar se te pedirá, además de la contraseña, un código que cambia cada 30 segundos y que solo conoce tu móvil.',
    needApp:
      'Necesitas una aplicación de autenticación en el móvil, por ejemplo Google Authenticator, Microsoft Authenticator o FreeOTP.',
    changeIntro:
      'Vas a configurar la verificación en dos pasos en otro móvil. Hasta que termines, el móvil actual sigue funcionando.',
    currentCode: 'Código actual de la aplicación, o un código de recuperación',
    start: 'Empezar',
    preparing: 'Preparando…',
    scanTitle: '1. Escanea el código QR',
    scanHelp: 'En la aplicación, elige añadir una cuenta y escanea este código con la cámara.',
    qrLabel: 'Código QR para añadir la cuenta a la aplicación de autenticación',
    manualHelp: '¿No puedes escanearlo? Elige introducir una clave y escribe esta:',
    confirmTitle: '2. Escribe el código que muestra la aplicación',
    code: 'Código de 6 cifras',
    activate: 'Activar',
    activating: 'Activando…',
    missingCode: 'Escribe el código de 6 cifras que muestra la aplicación.',
    enabled: 'Verificación en dos pasos activada.',
    codesTitle: 'Tus códigos de recuperación',
    codesIntro:
      'Si pierdes el móvil, podrás entrar con uno de estos códigos. Cada uno sirve una sola vez.',
    codesWarning:
      'Guárdalos en un lugar seguro, por ejemplo impresos o en un gestor de contraseñas. No se volverán a mostrar.',
    copy: 'Copiar',
    copied: 'Códigos copiados.',
    print: 'Imprimir',
    saved: 'Ya los he guardado',
    leaveTitle: '¿Has guardado los códigos?',
    leaveMessage:
      'Los códigos de recuperación no se volverán a mostrar. Si los pierdes, podrás generar otros desde tu perfil.',
    profileEnabledSince: 'Activada desde',
    profileNotEnabled: 'Todavía no está activada.',
    codesLeft: 'Códigos de recuperación sin usar',
    fewCodesLeft: 'Te quedan pocos códigos de recuperación: genera otros nuevos.',
    newCodes: 'Generar nuevos códigos de recuperación',
    changePhone: 'Usar otro móvil',
    setUp: 'Activar',
    newCodesTitle: 'Nuevos códigos de recuperación',
    newCodesIntro:
      'Escribe el código actual de tu aplicación. Los códigos de recuperación anteriores dejarán de funcionar.',
    generate: 'Generar',
    generating: 'Generando…',
    close: 'Cerrar',
  },

  patientMain: {
    greeting: (nombre: string) => `Hola, ${nombre}`,
    today: (date: string) => `Hoy es ${date}`,
    profile: 'Mi perfil',
    results: 'Mis resultados',
    tests: 'Realizar tests',
  },

  proMain: {
    greeting: (nombre: string) => `Hola, ${nombre}`,
    patientsTitle: 'Mis pacientes',
    profile: 'Mi perfil',
    actions: 'Acciones',
    newPatient: 'Nuevo paciente',
    refresh: 'Actualizar lista',
    refreshed: 'Lista actualizada.',
    search: 'Buscar por nombre, apellidos o ID',
    sortLabel: 'Ordenar por',
    sortName: 'Nombre y apellidos',
    sortActivity: 'Última actividad',
    statusLabel: 'Mostrar',
    statusActive: 'En seguimiento',
    statusInactive: 'Dados de baja',
    discharged: (date: string) => `De baja desde el ${date}`,
    patientCount: (n: number) => (n === 1 ? '1 paciente' : `${n} pacientes`),
    idLabel: (id: number) => `ID ${id}`,
    lastActivity: (date: string) => `Última actividad: ${date}`,
    noActivity: 'Sin tests realizados',
    pendingBvmt: 'BVMT-R pendiente de corregir',
    empty: 'Todavía no tienes pacientes. Pulsa «Nuevo paciente» para dar de alta el primero.',
    emptyInactive: 'No tienes pacientes dados de baja.',
    noMatches: 'Ningún paciente coincide con la búsqueda.',
    loadError: 'No se ha podido cargar la lista de pacientes.',
  },

  /** Names of the six tests. */
  tests: {
    names: {
      pasat: 'PASAT',
      sdmt: 'SDMT',
      clnt: 'CLNT-II',
      cowat: 'COWAT',
      bvmt: 'BVMT-R',
      jlo: 'JLO',
    },
    fullNames: {
      pasat: 'Paced Auditory Serial Addition Test',
      sdmt: 'Symbol Digit Modalities Test',
      clnt: 'Cross-Linguistic Naming Test II',
      cowat: 'Controlled Oral Word Association Test',
      bvmt: 'Brief Visuospatial Memory Test-Revised',
      jlo: 'Judgment of Line Orientation',
    },
  },

  testSelection: {
    title: 'Realizar tests',
    intro:
      'Elige la prueba que quieres hacer. Antes de empezar verás cómo funciona y podrás practicar todas las veces que quieras.',
    descriptions: {
      pasat: 'Escucha números y súmalos.',
      sdmt: 'Relaciona símbolos con números.',
      clnt: 'Di en voz alta lo que ves en cada imagen.',
      cowat: 'Di en voz alta todas las palabras que se te ocurran.',
      bvmt: 'Memoriza unas figuras y dibújalas.',
      jlo: 'Encuentra la dirección de unas líneas.',
    },
    availableFrom: (date: string) => `Solo práctica: el test, a partir del ${date}`,
  },

  testInfo: {
    howItWorks: 'Cómo funciona',
    duration: 'Duración',
    durations: {
      pasat: '3 minutos',
      sdmt: '2 minutos',
      clnt: 'unos 10 minutos',
      cowat: '3 minutos',
      bvmt: 'unos 5 minutos',
      jlo: 'unos 10 minutos',
    },
    back: 'Volver',
    trial: 'Hacer una prueba',
    start: 'Empezar test',
    trialNote: 'La prueba no se guarda: puedes repetirla tantas veces como quieras.',
    realNote: 'Al empezar el test de verdad, el resultado se guardará y lo verá tu profesional.',
    notAvailableYet: (date: string) =>
      `Has hecho este test hace poco. Podrás volver a hacerlo a partir del ${date}; mientras tanto, puedes practicar.`,
    microphone: 'Necesitarás un micrófono. El navegador te pedirá permiso para usarlo.',
    cloudNotice:
      'Para entender lo que dices, el navegador puede enviar tu voz a su proveedor de reconocimiento de voz.',
    speechUnsupported:
      'Tu navegador no puede reconocer la voz. Usa una versión reciente de Google Chrome o Microsoft Edge en un ordenador o una tableta.',
    speechNotAllowed:
      'Esta prueba necesita reconocimiento de voz dentro de tu propio dispositivo y tu navegador no lo ofrece. Prueba con una versión reciente de Google Chrome o Microsoft Edge, o consulta a tu profesional.',
    speechChecking: 'Comprobando el reconocimiento de voz…',
    speechPreparing:
      'Tu dispositivo se está preparando para reconocer la voz (solo pasa la primera vez). Vuelve a comprobarlo dentro de unos minutos.',
    speechRetry: 'Comprobar de nuevo',
    illustrationLabel: 'Ejemplo de la prueba',
    illustration: {
      answer: '«sol»',
      words: ['perro', 'gato', 'vaca', 'león', 'oveja', 'pato'],
    },
    steps: {
      pasat: [
        'Vas a oír números del 1 al 9, uno cada 5 segundos.',
        'Cada vez que oigas un número, súmalo con el número que oíste justo antes.',
        'Pulsa en la pantalla el botón con el resultado de esa suma.',
        'Ejemplo: si oyes 3 y después 5, pulsa 8. Si después oyes 2, pulsa 7 (5 + 2). Suma siempre los dos últimos números que has oído, no el resultado anterior.',
        'Solo cuenta tu primera respuesta de cada suma. Si no te da tiempo, no pasa nada: espera al siguiente número.',
        'Los botones parpadean cada vez que empieza una suma nueva.',
        'Sube el volumen antes de empezar.',
      ],
      sdmt: [
        'Arriba verás una clave: nueve símbolos, cada uno con un número del 1 al 9.',
        'Debajo hay filas de símbolos con una casilla vacía bajo cada uno.',
        'Pulsa la siguiente casilla vacía y elige en el teclado el número que corresponde a ese símbolo según la clave.',
        'Las casillas se rellenan en orden, sin saltarse ninguna. Si te equivocas, puedes corregir la última casilla antes de pasar a la siguiente.',
        'Rellena todas las que puedas antes de que se acabe el tiempo. Ve rápido, pero intenta no equivocarte.',
      ],
      clnt: [
        'Verás imágenes de una en una, con una pregunta.',
        'Cuando sepas la respuesta, pulsa el botón RESPONDER. Oirás un pitido: entonces di la respuesta en voz alta, con una sola palabra.',
        'Tu respuesta aparecerá escrita: en verde si es correcta y en rojo si no lo es.',
        'Si pasan 20 segundos sin que respondas, verás la primera letra de la respuesta como pista.',
        'Responde lo más rápido que puedas.',
      ],
      cowat: [
        'Verás una categoría en letras grandes, por ejemplo «Animales».',
        'Durante 1 minuto, di en voz alta todas las palabras de esa categoría que se te ocurran. Las verás aparecer escritas en el recuadro.',
        'No repitas palabras ni digas nombres propios de personas o lugares.',
        'Habrá tres categorías seguidas: animales, palabras que empiezan por P y palabras que empiezan por P y no tienen la letra E.',
        'Habla claro y haz una pequeña pausa entre palabra y palabra.',
      ],
      bvmt: [
        'Verás seis figuras durante 10 segundos. Intenta recordar cómo es cada una y dónde está.',
        'Después desaparecerán y verás seis recuadros vacíos en las mismas posiciones.',
        'Dibuja en cada recuadro la figura que estaba en ese lugar, con el dedo o con el ratón. Tómate el tiempo que necesites.',
        'Con la goma puedes borrar un trozo, y con «Borrar todo» empezar de nuevo.',
        'Cuando termines, pulsa «Enviar respuesta». Tu profesional corregirá los dibujos.',
      ],
      jlo: [
        'Abajo verás un abanico de 11 líneas negras numeradas.',
        'Arriba verás dos trozos de línea en rojo. Cada uno tiene la misma inclinación que una línea del abanico.',
        'Pulsa las dos líneas del abanico que tienen la misma dirección que los trozos rojos. Se marcarán en rojo; si te equivocas, vuelve a pulsarla para quitarla.',
        'Cuando tengas exactamente dos líneas marcadas, pulsa CONTINUAR.',
        'No hay límite de tiempo.',
      ],
    },
  },

  runner: {
    preparing: 'Preparando el test…',
    getReady: 'Prepárate. El test empieza en',
    timeLeft: 'TIEMPO RESTANTE DE TEST',
    resultTitle: 'Resultado del test',
    trialNote: 'Esto era una prueba; el resultado no se ha guardado.',
    savedNote: 'Tu resultado se ha guardado correctamente.',
    saving: 'Guardando el resultado…',
    saveFailed:
      'No se ha podido guardar el resultado. Comprueba tu conexión a Internet e inténtalo de nuevo.',
    retry: 'Reintentar',
    back: 'VOLVER',
    score: (score: number, max: number | null) =>
      max === null ? `${score}` : `${score} de ${max}`,
    scoreLabels: {
      pasat: 'Sumas correctas',
      sdmt: 'Respuestas correctas',
      clnt: 'Respuestas correctas',
      cowat: 'Palabras válidas',
      bvmt: 'Resultado',
      jlo: 'Líneas acertadas',
    },
    bvmtPending:
      'Tu profesional corregirá tus dibujos. Verás el resultado en «Mis resultados» cuando lo haya corregido.',
    bvmtTarget: 'Figuras que tenías que recordar',
    bvmtDrawing: 'Tus dibujos',
    leaveTitle: '¿Seguro que quieres salir?',
    leaveMessage: 'Se perderá el progreso de este test.',
    unavailableTitle: 'Prueba no disponible',
    loadFailed:
      'No se ha podido preparar el test. Comprueba tu conexión a Internet e inténtalo de nuevo.',
    interrupted: 'El test se ha interrumpido y no se ha guardado. Puedes empezarlo de nuevo.',
    notSaved: 'No se ha podido guardar este test. Vuelve a hacerlo, por favor.',
    trialBadge: 'Prueba de práctica',
    bvmtCompare: 'Compara tus dibujos con las figuras.',
  },

  jlo: {
    instruction:
      'Haga clic en las líneas del abanico negro que se corresponden a los fragmentos de las líneas que aparecen en rojo y pulse CONTINUAR',
    counter: (n: number, total: number) => `${n}/${total}`,
    continue: 'CONTINUAR',
    selectTwo: 'Marca exactamente dos líneas antes de continuar.',
    line: (n: number) => `Línea ${n}`,
    fragments: 'Trozos de línea en rojo',
    fan: 'Abanico de líneas numeradas',
  },

  sdmt: {
    key: 'Clave',
    symbol: 'Símbolo',
    cell: (n: number) => `Casilla ${n}`,
    emptyCell: 'vacía',
    keypadTitle: 'Elige el número',
    close: 'Cerrar',
  },

  pasat: {
    instruction: 'Pulsa la suma de los dos últimos números que has oído.',
    listen: 'Escucha el primer número…',
    answered: 'Respuesta registrada',
  },

  bvmt: {
    memorize: 'Memoriza las figuras y dónde está cada una',
    draw: 'Dibuja cada figura en su recuadro',
    pencil: 'Lápiz',
    eraser: 'Goma',
    clearAll: 'Borrar todo',
    send: 'Enviar respuesta',
    confirmTitle: 'Enviar respuesta',
    confirmReal: 'Si continúas, el test quedará registrado.',
    confirmTrial: 'Si continúas, verás tus dibujos junto a las figuras.',
    keepDrawing: 'Seguir dibujando',
    canvas: (n: number) => `Recuadro ${n} para dibujar`,
  },

  cowat: {
    categories: {
      animales: 'Animales',
      palabrasP: 'Palabras que empiezan por P',
      palabrasPsinE: 'Palabras que empiezan por P y sin la letra E',
      palabrasD: 'Palabras que empiezan por D',
    },
    say: 'Di en voz alta todas las palabras que se te ocurran',
    listening: 'Escuchando…',
    progress: (i: number, n: number) => `Categoría ${i} de ${n}`,
    words: 'Palabras que he entendido',
    micError:
      'No se puede usar el micrófono. Revisa los permisos del navegador y vuelve a intentarlo.',
  },

  clnt: {
    respond: 'RESPONDER',
    listening: 'Te escucho: di tu respuesta',
    hint: (letter: string) => `Pista: empieza por «${letter}»`,
    correct: 'Correcto',
    incorrect: 'No es correcto',
    noSpeech: 'No te he entendido. Pulsa RESPONDER e inténtalo de nuevo.',
    progress: (i: number, n: number) => `Imagen ${i} de ${n}`,
    imageAlt: 'Imagen de la prueba',
    micError:
      'No se puede usar el micrófono. Revisa los permisos del navegador y vuelve a intentarlo.',
  },

  patientResults: {
    title: 'Mis resultados',
    intro: 'Aquí puedes ver la puntuación de cada test que has hecho.',
    none: 'Todavía no has hecho ningún test.',
    attempt: (n: number) => `Intento ${n}`,
    pending: 'Pendiente de corrección por tu profesional',
    previous: 'Anterior',
    next: 'Siguiente',
    slide: (i: number, n: number) => `Test ${i} de ${n}`,
    loadError: 'No se han podido cargar tus resultados.',
  },

  /** Fields of the patient forms (create and edit). */
  patientForm: {
    sections: {
      personal: 'Datos personales',
      clinical: 'Datos clínicos',
      contact: 'Contacto (opcional)',
      access: 'Datos de acceso',
    },
    nombre: 'Nombre',
    apellidos: 'Apellidos',
    sexo: 'Sexo',
    sexoPlaceholder: 'Elige una opción',
    nacimiento: 'Fecha de nacimiento',
    edss: 'EDSS',
    edssHelp: 'Expanded Disability Status Scale, de 0 a 10 en pasos de 0,5.',
    email: 'Email',
    telefono: 'Teléfono',
    otrosSintomas: 'Otros síntomas o anotaciones',
    password: 'Contraseña temporal',
    passwordHelp:
      'Mínimo 7 caracteres, con una mayúscula y un símbolo. El paciente deberá cambiarla en su primer acceso.',
    generate: 'Generar',
    generateLabel: 'Generar una contraseña segura',
    required: '(obligatorio)',
    current: (value: string) => `Actual: ${value}`,
    pickDate: 'Elegir fecha',
    changeDate: 'Cambiar fecha',
    clearDate: 'Quitar',
    noDate: 'Sin elegir',
    dateDone: 'Aceptar',
  },

  createPatient: {
    title: 'Nuevo paciente',
    submit: 'Crear paciente',
    creating: 'Creando paciente…',
    created: 'Paciente creado correctamente.',
    missingTitle: 'Faltan datos',
  },

  credentials: {
    title: 'Credenciales del paciente',
    intro: 'Apunta o imprime estos datos y entrégaselos al paciente:',
    username: 'Usuario',
    password: 'Contraseña',
    passwordUnchanged: 'La contraseña no ha cambiado.',
    reminder:
      'Al entrar por primera vez, la aplicación le pedirá que elija una contraseña nueva. Estos datos no se volverán a mostrar.',
    copy: 'Copiar',
    copied: 'Credenciales copiadas.',
    print: 'Imprimir',
    done: 'Hecho',
  },

  patientDetail: {
    title: 'Ficha del paciente',
    generalData: 'Datos generales',
    fields: {
      recordId: 'ID',
      username: 'Usuario',
      sexo: 'Sexo',
      nacimiento: 'Fecha de nacimiento',
      edad: 'Edad',
      edss: 'EDSS',
      email: 'Email',
      telefono: 'Teléfono',
      fechaApp: 'Alta en la aplicación',
      lastActivity: 'Última actividad',
      otrosSintomas: 'Otros síntomas',
    },
    discharge: 'Dar de baja',
    dischargeTitle: 'Dar de baja al paciente',
    dischargeMessage:
      'Dejará de poder entrar en la aplicación y se cerrarán sus sesiones. Sus datos y resultados se conservan, y puedes reactivarlo cuando quieras con las mismas credenciales.',
    discharging: 'Dando de baja…',
    dischargedToast: 'Paciente dado de baja.',
    dischargedBanner: (date: string) =>
      `Dado de baja el ${date}. No puede entrar en la aplicación; sus datos y resultados se conservan.`,
    reactivate: 'Reactivar',
    reactivateTitle: 'Reactivar al paciente',
    reactivateMessage: 'Podrá volver a entrar con su usuario y contraseña de siempre.',
    reactivating: 'Reactivando…',
    reactivatedToast: 'Paciente reactivado.',
    periodicity: {
      title: 'Periodicidad de los tests',
      help: 'Tiempo mínimo entre dos tests de cada prueba para este paciente. Las prácticas no tienen límite.',
      hospital: (label: string) =>
        `Como el hospital: ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
      noLimit: 'Sin límite',
      everyMonth: 'Cada mes (30 días)',
      everyThreeMonths: 'Cada 3 meses (90 días)',
      everySixMonths: 'Cada 6 meses (180 días)',
      everyYear: 'Cada año (365 días)',
      everyDays: (days: number) => `Cada ${String(days)} días`,
      availableNow: 'Puede hacerlo ya',
      availableFrom: (date: string) => `A partir del ${date}`,
      saving: 'Guardando la periodicidad…',
      saved: 'Periodicidad guardada.',
      saveError: 'No se ha podido guardar la periodicidad',
      reminders: 'Avisarle por email cuando le vuelva a tocar un test',
      remindersNoEmail: 'No tiene email en su ficha: no recibirá avisos.',
      lastReminder: (date: string) => `Último aviso: ${date}`,
      remindersOn: 'Avisos por email activados.',
      remindersOff: 'Avisos por email desactivados.',
      remindersError: 'No se han podido cambiar los avisos por email',
    },
    years: (n: number) => `${n} años`,
    temporaryPassword: 'Todavía no ha cambiado su contraseña temporal.',
    results: 'Resultados',
    resultsHelp: 'Elige una prueba para ver su evolución y el detalle de cada test.',
    testCount: (n: number) => (n === 1 ? '1 test' : `${n} tests`),
    pendingCorrection: (n: number) =>
      n === 1 ? 'Test pendiente de corregir' : `${n} tests pendientes de corregir`,
    noTests: 'Este paciente todavía no ha realizado ningún test.',
    edit: 'Modificar paciente',
    notFound: 'No se ha encontrado el paciente.',
    exportData: 'Exportar datos',
    exportTitle: 'Exportar los datos del paciente',
    exportMessage:
      'Se descargará un fichero con todos sus datos y resultados, para atender su derecho de acceso o de portabilidad. Contiene datos de salud: entrégaselo por un medio seguro y bórralo de este ordenador cuando ya no lo necesites.',
    exportConfirm: 'Descargar',
    exporting: 'Preparando los datos…',
    exported: 'Datos exportados.',
  },

  /** Professional's results pages. */
  proResults: {
    title: (test: string) => `Resultados del ${test}`,
    loadError: 'No se han podido cargar los resultados.',
    none: 'Este paciente todavía no ha hecho ningún test de esta prueba.',
    tabs: 'Evolución y tests realizados',
    evolution: 'Evolución',
    testName: (test: string, id: number) => `${test} ${id}`,
    pendingMark: 'pendiente de corregir',
    dropMark: 'aviso clínico',
    generalInfo: 'Información general',
    testId: 'ID del test',
    date: 'Fecha',
    testsDone: 'Tests realizados',
    firstTest: 'Primer test',
    lastTest: 'Último test',
    status: 'Estado',
    chart: {
      showTable: 'Ver datos en tabla',
      hideTable: 'Ocultar tabla',
      test: 'Test',
      category: 'Tipo',
      value: 'Valor',
      lines: (n: number) =>
        `Gráfica de líneas con ${n === 1 ? 'un test' : `${n} tests`}. Los valores están en la tabla de datos.`,
      bars: 'Gráfica de barras. Los valores están en la tabla de datos.',
      curves: (n: number) =>
        `Curvas de aciertos acumulados de ${n === 1 ? 'un test' : `${n} tests`}. La tabla de datos da los acumulados por minuto.`,
      at: (time: string) => `A los ${time}`,
    },
    series: {
      correct: 'Aciertos',
      noResponses: 'No respuestas',
      errors: 'Errores',
      result: 'Resultado',
      minute: (n: number) => `Minuto ${n}`,
    },
    axes: {
      answers: 'Número de respuestas',
      cumulative: 'Aciertos acumulados',
      time: 'Tiempo del test (m:ss)',
      score: 'Puntuación',
      words: 'Palabras válidas',
      figures: 'Número de figuras',
      lines: 'Líneas acertadas',
    },
    outOf: (value: number, max: number) => `${value}/${max}`,
    pasat: {
      outcome: 'Aciertos, no respuestas y errores',
      minutes: 'Aciertos por minuto',
      curves: 'Aciertos acumulados a lo largo del test',
      totals: 'Totales',
      byMinute: 'Desglose por minuto',
      minute: 'Minuto',
    },
    sdmt: {
      outcome: 'Aciertos y errores',
      curves: 'Aciertos acumulados a lo largo del test',
      totals: 'Totales',
      key: 'Clave símbolo–número usada',
      errorSummaryAll: 'Resumen de errores de todos los tests',
      errorSummaryTest: 'Resumen de errores del test',
      noErrors: 'No hubo errores.',
      symbol: 'Símbolo',
      timesWrong: 'Veces fallado',
      confusedWith: 'Confundido con',
      times: (n: number) => (n === 1 ? '1 vez' : `${n} veces`),
      symbolAlt: (id: string) => `Símbolo ${id}`,
      number: 'Número',
      dropTitle: 'Aviso clínico',
      dropHelp:
        'El resultado ha bajado 4 puntos o más respecto al SDMT anterior, lo que puede indicar un empeoramiento cognitivo.',
      drop: (test: string, date: string, current: number, previous: number, drop: number) =>
        `${test} (${date}): ${current} aciertos, ${drop} menos que en el test anterior (${previous}).`,
      openTest: (test: string) => `Ver ${test}`,
    },
    clnt: {
      outcome: 'Aciertos y errores',
      types: 'Respuestas por tipo',
      totals: 'Totales',
      typeNames: {
        lt5: 'Menos de 5 s',
        '5to20': 'Entre 5 y 20 s',
        indication: 'Con pista',
        incorrect: 'Incorrecta',
      },
      responses: 'Respuesta a cada imagen',
      image: 'Imagen',
      correctAnswer: 'Respuesta correcta',
      patientAnswer: 'Respuesta del paciente',
      seconds: 'Tiempo',
      type: 'Tipo',
      noAnswer: 'Sin respuesta',
      secondsValue: (seconds: number) => `${seconds.toLocaleString('es-ES')} s`,
    },
    cowat: {
      evolution: 'Palabras válidas por categoría',
      test: 'Palabras válidas por categoría',
      words: 'Palabras dichas',
      order: 'Orden en que se hicieron las categorías',
      valid: (n: number) => `Válidas (${n})`,
      discarded: (n: number) => `Descartadas (${n})`,
      discardedHelp: 'Repetidas o que no cumplen la consigna de la categoría.',
      none: 'Ninguna',
    },
    bvmt: {
      total: 'Resultado total',
      types: 'Figuras por tipo de respuesta',
      accumulated: 'Total acumulado por tipo de respuesta',
      noneCorrected: 'Todavía no hay ningún test corregido.',
      pendingTitle: 'Tests pendientes de corregir',
      pendingHelp: 'Elige un test para corregirlo.',
      correctTest: (test: string) => `Corregir ${test}`,
      categories: {
        correct: 'Correcta y bien colocada',
        correct_badPlaced: 'Correcta pero mal colocada',
        similar_correctPlaced: 'Similar y bien colocada',
        errors: 'Errónea',
      },
      points: (n: number) => (n === 1 ? '1 punto' : `${n} puntos`),
      reference: 'Figuras originales',
      drawing: 'Dibujo del paciente',
      zoom: 'Ampliar imágenes',
      zoomTitle: 'Comparar imágenes',
      zoomIn: 'Acercar',
      zoomOut: 'Alejar',
      close: 'Cerrar',
      zoomLevel: (percent: number) => `Zoom ${percent} %`,
      corrected: 'Corregido',
      pending: 'Pendiente de corregir',
      result: 'Resultado',
      correctedAt: (date: string) => `Corregido el ${date}.`,
      formTitle: 'Corrección',
      formHelp:
        'Indica cuántas de las 6 figuras corresponden a cada tipo de respuesta. Entre los cuatro tipos deben sumar 6.',
      classified: (n: number) => `Figuras clasificadas: ${n} de 6`,
      missing: (n: number) => (n === 1 ? 'Falta 1 figura.' : `Faltan ${n} figuras.`),
      excess: (n: number) => (n === 1 ? 'Sobra 1 figura.' : `Sobran ${n} figuras.`),
      liveTotal: 'Puntuación calculada',
      submit: 'Corregir',
      invalidTitle: 'Corrección incompleta',
      confirmTitle: 'Guardar la corrección',
      confirmMessage: (score: number) =>
        `La puntuación será ${score}/12. Una vez guardada, la corrección no se puede cambiar.`,
      saving: 'Guardando la corrección…',
      saved: 'Corrección guardada.',
      alreadyCorrected: 'Este test ya estaba corregido. Se muestran los datos actualizados.',
      saveFailed: 'No se ha podido guardar la corrección',
    },
    jlo: {
      evolution: 'Líneas acertadas',
      result: 'Líneas acertadas',
      fullyCorrect: 'Ítems con las dos líneas correctas',
      items: 'Detalle de los ítems',
      item: 'Ítem',
      correctLines: 'Líneas correctas',
      selectedLines: 'Líneas marcadas',
      hits: 'Aciertos',
      pair: (a: number, b: number) => `${a} y ${b}`,
    },
  },

  editPatient: {
    title: 'Modificar paciente',
    intro: 'Rellena solo los datos que quieras cambiar. Los campos vacíos se mantienen como están.',
    submit: 'Guardar cambios',
    saving: 'Guardando cambios…',
    saved: 'Paciente modificado correctamente.',
    noChanges: 'No has cambiado ningún dato.',
    resetSection: 'Restablecer credenciales',
    resetHelp:
      'Úsalo si el paciente ha olvidado su usuario o su contraseña. Se cerrarán sus sesiones abiertas y tendrá que elegir una contraseña nueva al entrar.',
    newUsername: 'Nuevo usuario',
    newPassword: 'Nueva contraseña temporal',
    confirmResetTitle: 'Restablecer credenciales',
    confirmReset:
      'El paciente tendrá que volver a entrar con los datos nuevos y elegir una contraseña. ¿Continuar?',
  },

  unsavedChanges: {
    title: '¿Salir sin guardar?',
    message: 'Has escrito datos que todavía no se han guardado. Si sales, se perderán.',
    leave: 'Salir',
    stay: 'Seguir aquí',
  },

  logoutConfirm: {
    title: 'Cerrar sesión',
    message: '¿Seguro que quieres cerrar la sesión?',
  },

  /** Texts for the API error codes (`error.code`). */
  apiErrors: {
    VALIDATION_ERROR: 'Hay datos incorrectos o incompletos.',
    INVALID_CREDENTIALS: 'Usuario o contraseña incorrectos.',
    UNAUTHENTICATED: 'Tu sesión no es válida. Vuelve a entrar.',
    TOKEN_EXPIRED: 'Tu sesión ha caducado. Vuelve a entrar.',
    FORBIDDEN: 'No tienes permiso para hacer esto.',
    NOT_FOUND: 'No se ha encontrado lo que buscas.',
    USERNAME_TAKEN: 'Ese nombre de usuario ya está en uso. Elige otro.',
    ALREADY_CORRECTED: 'Este test ya estaba corregido.',
    INVALID_MFA_CODE:
      'El código no es correcto o ya se ha usado. Espera al siguiente código de la aplicación.',
    MFA_CHALLENGE_EXPIRED:
      'Ha pasado demasiado tiempo. Vuelve a escribir tu usuario y tu contraseña.',
    MFA_SETUP_NOT_STARTED:
      'La configuración de la verificación en dos pasos ha caducado. Empieza de nuevo.',
    TEST_SESSION_EXPIRED:
      'Este test ya no se puede guardar porque ha pasado demasiado tiempo desde que empezó. Vuelve a hacerlo.',
    TEST_NOT_AVAILABLE:
      'Todavía no puedes repetir este test. En «Realizar tests» verás desde qué día estará disponible.',
    RESET_LINK_INVALID: 'El enlace no es válido, ya se ha usado o ha caducado. Pide otro.',
    PASSWORD_RESET_DISABLED:
      'La recuperación por email no está disponible. Pide ayuda a tu profesional sanitario o al soporte técnico.',
    ACCOUNT_DISABLED:
      'Tu cuenta está dada de baja. Si crees que es un error, habla con tu profesional sanitario.',
    TOO_MANY_REQUESTS: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.',
    PAYLOAD_TOO_LARGE: 'Los datos enviados son demasiado grandes.',
    SERVICE_UNAVAILABLE:
      'No se puede conectar con el servidor. Comprueba tu conexión a Internet e inténtalo de nuevo.',
    INTERNAL_ERROR: 'Se ha producido un error inesperado. Inténtalo de nuevo más tarde.',
  } satisfies Record<ApiErrorCode, string>,

  /** Texts for validation issue codes (shared zod schemas and API `error.details`). */
  validation: {
    REQUIRED: 'Este dato es obligatorio.',
    TOO_LONG: 'El texto es demasiado largo.',
    ID_INVALID: 'El identificador no es válido.',
    USERNAME_INVALID:
      'El usuario debe tener entre 3 y 40 caracteres: letras minúsculas, números, punto, guion o guion bajo.',
    USERNAME_RESERVED: 'Un usuario formado solo por números está reservado. Añade alguna letra.',
    PASSWORD_TOO_SHORT: 'La contraseña debe tener al menos 7 caracteres.',
    PASSWORD_TOO_LONG: 'La contraseña es demasiado larga.',
    PASSWORD_NO_UPPERCASE: 'La contraseña debe tener al menos una letra mayúscula.',
    PASSWORD_NO_SYMBOL:
      'La contraseña debe tener al menos un símbolo (por ejemplo ! # $ % & * ? @).',
    PASSWORDS_DO_NOT_MATCH: 'Las dos contraseñas nuevas no coinciden.',
    PASSWORD_UNCHANGED: 'La contraseña nueva debe ser distinta de la actual.',
    MUST_CHANGE_PASSWORD: 'Antes de continuar tienes que cambiar tu contraseña temporal.',
    MUST_SETUP_MFA: 'Antes de continuar tienes que activar la verificación en dos pasos.',
    MFA_CODE_INVALID:
      'El código no es válido: son 6 cifras, o un código de recuperación de 10 caracteres.',
    EMAIL_INVALID: 'El email no es válido.',
    RESET_LINK_INVALID: 'El enlace no es válido.',
    PHONE_INVALID: 'El teléfono no es válido.',
    EDSS_INVALID: 'La EDSS debe estar entre 0 y 10, en pasos de 0,5.',
    DATE_INVALID: 'La fecha no es válida.',
    BIRTHDATE_OUT_OF_RANGE: 'La fecha de nacimiento no es válida.',
    SEXO_INVALID: 'Elige una opción.',
    SORT_INVALID: 'Orden no válido.',
    STATUS_INVALID: 'Filtro no válido.',
    REMINDERS_INVALID: 'Elige si recibe avisos o no.',
    PERIOD_INVALID: 'El periodo debe estar entre 0 y 3650 días.',
    NO_CHANGES: 'No has cambiado ningún dato.',
    USER_TYPE_INVALID: 'Tipo de usuario no válido.',
    BVMT_SUM_MUST_BE_6: 'Las cuatro cantidades deben sumar 6 figuras.',
    STIMULI_MISMATCH: 'El test no coincide con el que se preparó.',
    TEST_TYPE_INVALID: 'Esa prueba no existe.',
    UNRECOGNIZED_KEYS: 'El formulario contiene datos no permitidos.',
    INVALID_JSON: 'Los datos enviados no son válidos.',
  } as Record<string, string>,

  /** Fallback when a validation code has no text. */
  validationFallback: 'Hay un dato que no es válido.',

  dates: {
    locale: 'es-ES',
    /** Angular DatePipe format used in the UI. */
    dateTime: 'dd/MM/yyyy HH:mm',
    date: 'dd/MM/yyyy',
  },
};

export type Literals = typeof ES;
