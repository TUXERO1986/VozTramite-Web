/**
 * VozTrámite · main.js (un solo archivo, sin dependencias ni build)
 * Orden: 1 configuración · 2 datos · 3 asistente y voz · 4 modo prueba · 5 interfaz y vistas.
 * La trazabilidad con las historias de usuario vive en los atributos data-hu del HTML y en docs/trazabilidad-hu.md.
 */

/* ==========================================================================
 * 1. CONFIGURACIÓN
 * Lo único que normalmente se edita. Para conectar la IA pega aquí la URL de tu Cloudflare Worker.
 * ========================================================================== */
/**
 * iaEndpoint: URL del Cloudflare Worker (proxy de IA). "" = solo análisis local, sin enviar nada a internet.
 * La IA solo recibe lo que la persona dice al elegir el trámite y sus preguntas libres («Tengo una duda»);
 * nunca sus datos, ni en Identidad, Datos o Confirmación.
 */
window.VT_CONFIG = Object.assign({
  iaEndpoint: "https://voztramite-ia.gegecam29.workers.dev",
  inactividadMs: 45000   // tras este tiempo sin tocar nada, el asistente dice «Tómate tu tiempo» (HU-047)
}, window.VT_CONFIG || {});

/* ==========================================================================
 * 2. DATOS
 * Trámites (data-driven), requisitos, preguntas de identidad y datos, ayuda y glosario. Fuentes en docs/fuentes-tramites.md.
 * ========================================================================== */
(function (global) {
  "use strict";

  var VT = global.VT = global.VT || {};

  VT.PASOS_BASE = ["Trámite", "Requisitos", "Identidad", "Datos", "Confirmación", "Constancia"];

  /* Persona de ejemplo para la verificación de identidad (datos de ejemplo) */
  VT.PERSONA = { madre: "Rosa", distrito: "Cusco", altMadre: ["rosa"], altDistrito: ["cusco", "cuzco"] };

  VT.PREGUNTAS_ID = [
    { id: "madre", pregunta: "¿Cuál es el primer nombre de tu madre?", ejemplo: "«Rosa»", ok: ["rosa"], pista1: "Pista: es un nombre corto de mujer, de 4 letras.", pista: "Prueba con «Rosa»." },
    { id: "distrito", pregunta: "¿En qué distrito naciste?", ejemplo: "«Cusco»", ok: ["cusco", "cuzco"], pista1: "Pista: es una ciudad del sur andino, de 5 letras.", pista: "Prueba con «Cusco»." }
  ];

  VT.REQUISITOS = [
    { t: "Tu DNI actual, aunque esté vencido", g: "DNI" },
    { t: "El recibo de pago por derecho de tramitación", g: "Derecho de tramitación" },
    { t: "Un número de celular para recibir avisos" },
    { t: "Confirmar que tu dirección sigue siendo la misma" },
    { t: "Si cambiaste de domicilio, tenlo a la mano para actualizarlo" }
  ];

  VT.PREGUNTAS_DATOS = [
    { id: "nacimiento", etiqueta: "Fecha de nacimiento", pregunta: "¿Cuál es tu fecha de nacimiento?", ayuda: "Dila como la dirías normalmente.", ejemplo: "«15 de mayo de 1960»", tipo: "fecha", privado: true },
    { id: "agencia", etiqueta: "Agencia para recoger tu DNI", etCons: "Agencia de recojo", etEnt: "Agencia de recojo", pregunta: "¿En qué agencia quieres recoger tu nuevo DNI?", ayuda: "Elige o di el nombre de una ciudad.", ejemplo: "«Cusco»", tipo: "agencia",
      opciones: ["Lima", "Cusco", "Arequipa", "Piura", "Huancayo"] },
    { id: "celular", etiqueta: "Celular para avisos", pregunta: "¿A qué número de celular te avisamos?", ayuda: "Son 9 números y empiezan con 9. Dilos de uno en uno.", ejemplo: "«nueve uno dos tres cuatro cinco seis siete ocho»", tipo: "celular", privado: true }
  ];

  /* Preguntas reutilizables */
  var P_CORREO = { id: "correo", etiqueta: "Correo para avisos", pregunta: "¿Cuál es tu correo electrónico?", ayuda: "Di «arroba» para @ y «punto» para el punto. No hace falta decir espacios.", ejemplo: "«rosa punto quispe arroba gmail punto com»", tipo: "correo", privado: true };
  var P_MODALIDAD = { id: "modalidad", etiqueta: "Cómo lo harás", pregunta: "¿Lo harás en línea o presencial?", ayuda: "Elige una opción o dila con tu voz.", ejemplo: "«En línea»", tipo: "opcion",
    opciones: [{ v: "en-linea", t: "En línea", sin: ["linea", "en linea", "internet", "virtual", "digital", "online", "computadora"] },
               { v: "presencial", t: "Presencial", sin: ["presencial", "en persona", "oficina", "ir", "personalmente"] }] };

  VT.TRAMITES = [
    { id: "renovar-dni", nombre: "Renovar mi DNI", entidad: "RENIEC", icono: "id", activo: true,
      formal: "Renovación de DNI por caducidad", titulo: "Prepara tu renovación de DNI",
      fuertes: ["dni", "documento nacional", "documento de identidad", "carnet de identidad"],
      claves: ["documento", "renovar", "renovacion", "caduc", "venci", "carnet", "carné", "identidad"],
      simple: "«Renovar el DNI» es pedir un DNI nuevo porque el que tienes ya venció.",
      pasos: VT.PASOS_BASE,
      req: VT.REQUISITOS,
      identidad: { modo: "biograficas" },
      datos: VT.PREGUNTAS_DATOS,
      canal: "gob.pe, en la sección de RENIEC",
      que: function () { return [
        "Paga el derecho de tramitación en el Banco de la Nación o con un agente autorizado.",
        "Lleva tu DNI actual a la agencia que elegiste.",
        "Muestra este código para recordar lo que preparaste."]; },
      hablarQue: function (d) { return "Paga el derecho de tramitación, lleva tu DNI a la agencia " + ((d.agencia || {}).valor || "") + " y muestra este código."; } },

    { id: "antecedentes", nombre: "Certificado de antecedentes", entidad: "Policía / Poder Judicial", icono: "doc", activo: true,
      formal: "Certificado de antecedentes", titulo: "Prepara tu certificado de antecedentes",
      fuertes: ["antecedente", "policial", "penal", "judicial", "buena conducta", "pnp"],
      claves: ["certificado", "policia", "condena"],
      simple: "Es un papel que dice si tienes registros policiales o condenas por delitos.",
      pasos: ["Certificado", "Requisitos", "Identidad", "Datos", "Confirmación", "Constancia"],
      identidad: { modo: "biograficas" },
      variantePregunta: "¿Necesitas el certificado policial o el penal?",
      varianteAyuda: "El policial dice si la policía tiene registros a tu nombre. El penal dice si tienes condenas.",
      variantes: [
        { id: "policial", nombre: "Policial", detalle: "Policía Nacional (PNP)", sin: ["policial", "policiales", "policia", "pnp", "buena conducta"],
          formal: "Certificado de antecedentes policiales", entidad: "Policía Nacional (PNP)",
          simple: "Es un documento que dice si la policía tiene registros a tu nombre.",
          req: [
            { t: "Ser peruano y mayor de edad" },
            { t: "Tu DNI vigente", g: "DNI" },
            { t: "Hacer el trámite en persona; un tercero solo con tu autorización" },
            { t: "Pagar en Págalo.pe o en el Banco de la Nación", g: "Págalo.pe" },
            { t: "Recoger el certificado en la CERAP o descargarlo en PDF", g: "CERAP" }],
          costo: { t: "S/ 5.40 en línea · S/ 8.50 presencial", ref: true },
          vigencia: { t: "Vale 90 días desde que se emite", ref: true },
          datos: [
            { id: "uso", etiqueta: "Para qué lo usarás", pregunta: "¿Para qué usarás el certificado?", ayuda: "Elige una opción o dila con tu voz.", ejemplo: "«Para un trabajo»", tipo: "opcion",
              opciones: [{ v: "trabajo", t: "Trabajo", sin: ["trabajo", "empleo", "laboral", "chamba"] }, { v: "tramite", t: "Trámite", sin: ["tramite", "gestion"] },
                         { v: "viaje", t: "Viaje", sin: ["viaje", "viajar", "visa"] }, { v: "otro", t: "Otro", sin: ["otro", "otra cosa"] }] },
            P_MODALIDAD, P_CORREO],
          canal: "gob.pe/309",
          que: function (d) { return [
            ((d.modalidad || {}).valor === "presencial" ? "Ve a una CERAP con tu DNI vigente." : "Entra a certificados.policia.gob.pe desde tu navegador."),
            "Paga en Págalo.pe o en el Banco de la Nación (referencial: S/ 5.40 en línea, S/ 8.50 presencial).",
            "Descarga el PDF o recoge el certificado. Vale 90 días.",
            "Si lo hace un tercero, necesita tu autorización."]; },
          hablarQue: function () { return "Paga en Págalo punto pe o en el Banco de la Nación, y recoge o descarga tu certificado. Vale 90 días."; } },
        { id: "penal", nombre: "Penal", detalle: "Poder Judicial", sin: ["penal", "penales", "judicial", "poder judicial", "condena", "condenas"],
          formal: "Certificado de antecedentes penales", entidad: "Poder Judicial",
          simple: "Es un documento que dice si tienes condenas por delitos.",
          req: [
            { t: "El comprobante de pago de la tasa", g: "tasa" },
            { t: "Tu DNI (o pasaporte o carné de extranjería)", g: "DNI" },
            { t: "Si lo hace otra persona: poder notarial y DNI del apoderado", g: "apoderado" },
            { t: "Hacerlo en línea desde una computadora, o ir a la sede" },
            { t: "Pagar solo en canales oficiales: hay sitios falsos que cobran S/ 120 a 140" }],
          costo: { t: "S/ 40.40", ref: false, fuente: "pj.gob.pe" },
          vigencia: { t: "Vale 90 días desde que se emite", ref: true },
          datos: [
            P_MODALIDAD,
            { id: "quien", etiqueta: "Quién lo pide", pregunta: "¿Lo pides tú o lo hará un apoderado?", ayuda: "Elige una opción o dila con tu voz.", ejemplo: "«Yo mismo»", tipo: "opcion",
              opciones: [{ v: "yo", t: "Yo mismo", sin: ["yo mismo", "yo", "personalmente", "mismo"] },
                         { v: "apoderado", t: "Por apoderado", sin: ["apoderado", "representante", "otra persona", "mi hijo", "mi hija", "un tercero"] }] },
            P_CORREO],
          canal: "gob.pe/326",
          que: function (d) { return [
            ((d.modalidad || {}).valor === "presencial" ? "Ve a la sede del Poder Judicial con tu DNI y tu comprobante." : "Entra a cape.pj.gob.pe desde una computadora."),
            "Paga S/ 40.40 solo en canales oficiales: hay sitios falsos que cobran S/ 120 a 140.",
            ((d.quien || {}).valor === "apoderado" ? "Tu apoderado lleva su DNI y el poder notarial." : "Ten tu DNI a la mano."),
            "El certificado vale 90 días (referencial)."]; },
          hablarQue: function () { return "Paga 40 soles con 40 céntimos solo en canales oficiales y haz el trámite en el Poder Judicial. Vale 90 días."; } }
      ] },

    { id: "ruc", nombre: "Activar o inscribir RUC", entidad: "SUNAT", icono: "building", activo: true,
      formal: "Inscripción o activación de RUC", titulo: "Prepara tu inscripción de RUC",
      fuertes: ["ruc", "sunat", "clave sol"],
      claves: ["negocio", "emprend", "factura", "boleta", "contribuyente", "vender", "tributari"],
      simple: "Es tu número para SUNAT. Se forma con tu DNI: 10, tu DNI y un dígito más.",
      pasos: ["Inscripción", "Requisitos", "Validación", "Datos", "Confirmación", "Constancia"],
      req: [
        { t: "Tu DNI vigente", g: "DNI" },
        { t: "Celular y correo para tus avisos" },
        { t: "Tu Clave SOL, la contraseña de SUNAT", g: "Clave SOL" },
        { t: "Tu actividad económica y la fecha en que empiezas" },
        { t: "Tu domicilio fiscal; si no es el del DNI, un recibo de luz o agua", g: "domicilio fiscal", gt: "Domicilio fiscal" }],
      costo: { t: "Gratuito", ref: true },
      vigencia: null,
      identidad: { modo: "info", titulo: "Cómo valida SUNAT quién eres",
        explica: "SUNAT valida tu DNI al inscribirte. Para enviar el trámite en línea usas tu Clave SOL. VozTrámite no te pide claves.",
        term: "Clave SOL",
        pregunta: "¿Ya tienes Clave SOL?", ejemplo: "«Sí» o «No»",
        si: "Perfecto. La usarás al enviar tu inscripción en SUNAT Virtual.",
        no: "No hay problema. Puedes pedirla en gob.pe/393 o en un Centro de Servicios al Contribuyente. Hoy seguimos preparando tus datos." },
      datos: [
        { id: "actividad", etiqueta: "Actividad", pregunta: "¿Qué actividad harás?", ayuda: "Elige una opción o dila con tu voz.", ejemplo: "«Comercio»", tipo: "opcion",
          opciones: [{ v: "sin-negocio", t: "Sin negocio", sin: ["sin negocio", "ninguna", "no tengo negocio", "solo empleo"] },
                     { v: "comercio", t: "Comercio", sin: ["comercio", "vender", "venta", "tienda", "bodega"] },
                     { v: "servicios", t: "Servicios", sin: ["servicio", "servicios", "taller", "consultoria"] },
                     { v: "otro", t: "Otro", sin: ["otro", "otra"] }] },
        { id: "domicilio", etiqueta: "Domicilio fiscal", pregunta: "¿Tu domicilio fiscal es el de tu DNI?", ayuda: "Elige una opción o dila con tu voz.", ejemplo: "«El de mi DNI»", tipo: "opcion",
          opciones: [{ v: "dni", t: "El de mi DNI", sin: ["el de mi dni", "mi dni", "dni", "igual", "el mismo", "mismo", "si"] },
                     { v: "otro", t: "Otro", sin: ["otro", "no", "distinto", "diferente", "otra direccion", "cambio"] }] },
        { id: "inicio", etiqueta: "Inicio de actividades", etCons: "Inicio de actividades", pregunta: "¿Desde qué fecha empiezas tu actividad?", ayuda: "Dila como la dirías normalmente.", ejemplo: "«1 de marzo de 2026»", tipo: "fecha" },
        P_CORREO],
      canal: "gob.pe/284",
      que: function (d) { return [
        "Ten lista tu Clave SOL. Si no la tienes, pídela en gob.pe/393.",
        "Entra a SUNAT Virtual o a la App Personas, o ve a un Centro de Servicios al Contribuyente.",
        ((d.domicilio || {}).valor === "otro" ? "Lleva un recibo de luz o agua de tu domicilio fiscal." : "Usa el domicilio de tu DNI."),
        "Pregunta qué régimen tributario te conviene.",
        "La inscripción es gratuita (referencial): confírmalo en gob.pe."]; },
      hablarQue: function () { return "Ten lista tu Clave SOL y entra a SUNAT Virtual o a un Centro de Servicios al Contribuyente. Es gratuito, confírmalo en gob.pe."; } },

    { id: "licencia", nombre: "Revalidar licencia de conducir", entidad: "MTC", icono: "id", activo: true,
      formal: "Revalidación de licencia de conducir A-I", titulo: "Prepara tu revalidación de licencia",
      fuertes: ["licencia", "brevete", "conducir", "manejar", "revalid"],
      claves: ["carro", "auto", "papeleta"],
      simple: "Es volver a validar tu brevete con un examen médico y un pago.",
      pasos: ["Revalidación", "Requisitos", "Identidad", "Datos", "Confirmación", "Constancia"],
      identidad: { modo: "biograficas" },
      req: [
        { t: "Examen médico aprobado en un centro autorizado por el MTC" },
        { t: "El pago del derecho de trámite" },
        { t: "No tener multas, papeletas ni sanciones pendientes", g: "papeletas", gt: "Papeleta" },
        { t: "Tu DNI vigente", g: "DNI" },
        { t: "Tu licencia actual, para revalidarla", g: "revalidarla", gt: "Revalidación" }],
      costo: { t: "S/ 6.70 electrónica · S/ 14.70 física (el examen médico lo cobra cada centro)", ref: true },
      vigencia: { t: "El examen médico vale 6 meses. La licencia vale 10 años si no tienes sanciones.", ref: true },
      datos: [
        { id: "categoria", etiqueta: "Categoría", pregunta: "¿Tu licencia es A-I particular o profesional?", ayuda: "Elige una opción o dila con tu voz.", ejemplo: "«Particular»", tipo: "opcion",
          opciones: [{ v: "particular", t: "A-I particular", sin: ["particular", "a-i", "a i", "a1", "normal", "carro", "auto"] },
                     { v: "profesional", t: "Profesional", sin: ["profesional", "taxi", "trabajo", "transporte"] }] },
        { id: "examen", etiqueta: "Examen médico", pregunta: "¿Qué día te hiciste el examen médico?", ayuda: "Dila como la dirías normalmente.", ejemplo: "«10 de noviembre de 2026»", tipo: "fecha" },
        { id: "papeletas", etiqueta: "Papeletas o sanciones", pregunta: "¿Tienes papeletas o sanciones pendientes?", ayuda: "Responde sí o no.", ejemplo: "«No»", tipo: "sino" }],
      canal: "gob.pe/191",
      que: function (d) { return [
        "Haz tu examen médico en un centro autorizado por el MTC. Vale 6 meses (referencial).",
        "Paga el derecho de trámite: S/ 6.70 electrónica o S/ 14.70 física (referencial).",
        ((d.papeletas || {}).valor === "si" ? "Primero regulariza tus papeletas o sanciones: sin eso no se revalida." : "Verifica que no tengas papeletas ni sanciones."),
        "Presenta tu solicitud en licencias.mtc.gob.pe o en la oficina que corresponda."]; },
      hablarQue: function () { return "Haz tu examen médico, paga el derecho de trámite y presenta tu solicitud. Confirma los costos en gob.pe."; } },

    { id: "partida", nombre: "Partida de nacimiento", entidad: "RENIEC", icono: "doc", activo: false,
      fuertes: ["partida", "acta de nacimiento"], claves: ["nacimiento"], simple: "Es el papel que prueba cuándo y dónde naciste." },
    { id: "pension65", nombre: "Pensión 65", entidad: "MIDIS", icono: "landmark", activo: false,
      fuertes: ["pension 65", "pension65"], claves: ["pension", "jubilacion", "adulto mayor"], simple: "Es un apoyo económico del Estado para adultos mayores en pobreza." }
  ];

  /* Preguntas frecuentes de «Usar VozTrámite» (#/ayuda). Las de cada trámite se arman con VT.TRAMITES en main.js */
  VT.AYUDA = [
    { p: "¿Cómo uso la voz?", r: "Toca <b>Hablar</b>, espera a que diga «Escuchando» y responde con frases cortas. Toca de nuevo para terminar. Si no te entiende, escribe con <b>Teclado</b>." },
    { p: "¿Qué navegador necesito para la voz?", r: "Chrome o Edge, en el celular o en la computadora. Abre VozTrámite desde internet, no como archivo, y permite el micrófono cuando te lo pregunte." },
    { p: "¿Puedo usarlo solo con el teclado?", r: "Sí. Toca <b>Teclado</b> y escribe tu respuesta. También puedes moverte con la tecla Tab y elegir con Enter." },
    { p: "¿Qué hago si tengo poca señal?", r: "Activa el <b>modo ligero</b> en <a href=\"#/conexion\">Conexión</a>. Tu avance se guarda en este equipo. Si te quedas sin señal, sigue escribiendo: tu respuesta queda guardada en este equipo." },
    { p: "¿Qué es el modo simple?", r: "Una sola columna con letra más grande y sin paneles a los lados. Lo activas en <a href=\"#/ajustes\">Ajustes</a>." },
    { p: "¿Se pierde mi avance si cierro la página?", r: "No. Tu avance se guarda en este equipo y, al volver, retomas donde quedaste. Si usas otro equipo u otro navegador, no lo verás." },
    { p: "¿Cobran algo?", r: "No. VozTrámite es gratis y no cobra trámites. Los costos que ves son los de la entidad y se pagan solo en sus canales oficiales." },
    { p: "¿VozTrámite presenta mi trámite?", r: "No. Te ayuda a preparar tu solicitud y a saber qué llevar. Tú la presentas en la entidad." },
    { p: "No entendí una pregunta. ¿Qué hago?", r: "Toca <b>Repetir</b> para escucharla otra vez o <b>Tengo una duda</b> para preguntar con tus palabras. Las palabras difíciles están en el <a href=\"#/glosario\">Glosario</a>." },
    { p: "¿Cómo borro mis datos?", r: "En <a href=\"#/perfil\">Perfil</a>, toca «Borrar mis datos y mi historial». Mira también <a href=\"#/privacidad\">Privacidad</a>." }
  ];

  VT.GLOSARIO = [
    { t: "Captcha", s: "Una comprobación para saber que eres una persona y no un programa.", e: "Como cuando te piden marcar las fotos que tienen un semáforo." },
    { t: "Constancia de orientación", s: "Un comprobante de que usaste VozTrámite. No es un documento oficial de la entidad.", e: "Es como la nota que te llevas de una cita informativa; el trámite aún no está hecho." },
    { t: "DNI electrónico (DNIe)", s: "Un DNI con un chip que permite comprobar quién eres por internet.", e: "Es como una llave digital que va dentro de tu documento." },
    { t: "DNI", s: "Tu Documento Nacional de Identidad. Con él compruebas quién eres ante el Estado.", e: "Lo muestras cuando abres una cuenta o votas." },
    { t: "Derecho de tramitación", s: "El pago que se hace a la entidad por atender tu trámite.", e: "Como pagar el pasaje antes de subir al bus." },
    { t: "Autenticación", s: "Demostrar que tú eres tú antes de seguir con el trámite.", e: "Como cuando el banco te pide tu clave antes de entregarte dinero." },
    { t: "Trámite", s: "Una gestión que haces ante una oficina del Estado para obtener un papel o un permiso.", e: "Pedir una partida de nacimiento es un trámite." },
    { t: "RUC", s: "Número que identifica tu negocio ante la SUNAT.", e: "Es como el DNI, pero de tu negocio." },
    { t: "Agencia", s: "La oficina donde puedes recoger o presentar tu documento.", e: "La sucursal más cercana a tu casa." },
    { t: "CERAP", s: "La oficina de la policía que emite el certificado de antecedentes.", e: "Es la ventanilla donde recoges tu certificado policial." },
    { t: "Vigencia", s: "El tiempo en que tu papel sirve.", e: "Un certificado con vigencia de 90 días vale hasta tres meses." },
    { t: "Págalo.pe", s: "La página del Estado para pagar trámites.", e: "Como una caja virtual donde pagas con tarjeta." },
    { t: "Apoderado", s: "La persona a la que das permiso para hacer un trámite por ti.", e: "Tu hijo, con un poder notarial, puede recoger tu certificado." },
    { t: "Tasa", s: "El pago que se hace al Estado por un servicio.", e: "Como la tarifa que pagas por sacar un certificado." },
    { t: "Clave SOL", s: "La contraseña de SUNAT para hacer trámites en línea.", e: "Es como la clave de tu banca por internet, pero para SUNAT." },
    { t: "Domicilio fiscal", s: "La dirección que tienes registrada en SUNAT.", e: "Donde SUNAT te envía sus avisos." },
    { t: "Régimen tributario", s: "La forma en que pagas tus impuestos.", e: "Algunos negocios pequeños pagan una cuota fija cada mes." },
    { t: "Revalidación", s: "Renovar tu licencia sin volver a rendir todo.", e: "Como renovar el carné de la biblioteca: solo actualizas lo necesario." },
    { t: "Papeleta", s: "Una multa de tránsito.", e: "Por ejemplo, la que te ponen por estacionar donde no se puede." },
    { t: "SNC", s: "El registro nacional de conductores.", e: "Ahí figuran tu licencia y tus sanciones." }
  ];

  /* ¿Por qué lo pido? (HU-015 CA-02 y HU-016 CA-01): una frase por pregunta, antes de pedir el dato */
  VT.PORQUE = {
    nacimiento: "Lo pido para ubicar tu registro y preparar tu solicitud.",
    agencia: "Lo pido para anotar dónde recogerás tu documento.",
    celular: "Lo pido para que la entidad pueda avisarte.",
    uso: "Lo pido porque el certificado se prepara según el uso que le darás.",
    modalidad: "Lo pido porque los pasos cambian si lo haces en línea o en persona.",
    quien: "Lo pido porque, si lo hace otra persona, necesita un poder.",
    correo: "Lo pido para que la entidad pueda enviarte avisos.",
    actividad: "Lo pido porque tu inscripción depende de lo que harás.",
    domicilio: "Lo pido porque la entidad te envía sus avisos a ese domicilio.",
    inicio: "Lo pido porque tu inscripción se registra desde esa fecha.",
    categoria: "Lo pido porque la revalidación depende de la categoría de tu licencia.",
    examen: "Lo pido porque el examen médico tiene una vigencia limitada.",
    papeletas: "Lo pido porque con sanciones pendientes no se puede revalidar."
  };
  /* Qué debe hacer la persona (HU-023 CA-03): se suma a la explicación de cada término del glosario */
  var HACER = { "Captcha": "Marca lo que te pidan para continuar.", "Constancia de orientación": "Guárdala y llévala como recordatorio; no la presentes como documento oficial.",
    "DNI electrónico (DNIe)": "Aquí no necesitas usarlo; solo responde tus preguntas.", "DNI": "Tenlo a la mano y revisa que no esté vencido.", "Derecho de tramitación": "Págalo solo en los canales oficiales y guarda el recibo.",
    "Autenticación": "Responde las preguntas con los datos de ejemplo de esta demostración.", "Trámite": "Elige el que necesitas y sigue los pasos.", "RUC": "Ten tu DNI a la mano para inscribirte.",
    "Agencia": "Elige la más cercana a tu casa.", "CERAP": "Si lo haces en persona, ve a esta oficina con tu DNI.", "Vigencia": "Revisa la fecha para no usar un papel vencido.",
    "Págalo.pe": "Paga solo desde la página oficial.", "Apoderado": "Si alguien lo hará por ti, prepara el poder notarial.", "Tasa": "Paga solo en canales oficiales y guarda el comprobante.",
    "Clave SOL": "Ten tu clave a la mano; si no la tienes, pídela en gob.pe.", "Domicilio fiscal": "Ten a la mano un recibo de luz o agua si es distinto al del DNI.",
    "Régimen tributario": "Pregunta en SUNAT cuál te conviene.", "Revalidación": "Haz tu examen médico y paga el derecho de trámite.", "Papeleta": "Si tienes una pendiente, regularízala primero.", "SNC": "Verifica que no tengas sanciones antes de empezar." };
  VT.GLOSARIO.forEach(function (g) { g.h = HACER[g.t] || ""; });

})(window);

/* ==========================================================================
 * 3. ASISTENTE Y VOZ
 * Comprensión local, voz (Web Speech API), mensajes de error por causa e integración opcional de IA.
 * ========================================================================== */
(function (global) {
  "use strict";

  var VT = global.VT = global.VT || {};

  /* ----------------------------------------------------------- utilidades */
  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9ñ\s\/\-]/g, " ").replace(/\s+/g, " ").trim();
  }

  var UNI = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
    diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
    veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
    veintisiete: 27, veintiocho: 28, veintinueve: 29 };
  var DEC = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
  var CEN = { cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500,
    seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var MESES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  function esNum(t) { return t in UNI || t in DEC || t in CEN || t === "mil"; }

  /* Convierte una corrida de palabras-número («mil novecientos sesenta y dos») a número */
  function palabrasANumero(tokens) {
    var total = 0, actual = 0;
    tokens.forEach(function (t) {
      if (t === "y") return;
      if (t === "mil") { total += (actual || 1) * 1000; actual = 0; }
      else if (t in CEN) actual += CEN[t];
      else if (t in DEC) actual += DEC[t];
      else if (t in UNI) actual += UNI[t];
    });
    return total + actual;
  }

  /* Reemplaza las corridas de palabras-número por cifras dentro de un texto */
  function numerosADigitos(texto) {
    var tk = norm(texto).split(" "), out = [], i = 0;
    while (i < tk.length) {
      if (esNum(tk[i])) {
        var run = [tk[i]], j = i + 1;
        while (j < tk.length && (esNum(tk[j]) || (tk[j] === "y" && j + 1 < tk.length && esNum(tk[j + 1])))) { run.push(tk[j]); j++; }
        out.push(String(palabrasANumero(run))); i = j;
      } else { out.push(tk[i]); i++; }
    }
    return out.join(" ");
  }

  /* ------------------------------------------------------------ análisis */
  /* Extrae día, mes y año dichos (sin validar). null si no hay tres partes */
  function extraerFecha(texto) {
    var t = norm(texto), d, m, y;
    var r = t.match(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{4})/);
    if (r) { d = +r[1]; m = +r[2]; y = +r[3]; }
    else {
      var conDigitos = numerosADigitos(t);
      var mm = conDigitos.match(/(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+|del\s+)?(\d{4})/);
      if (mm) { d = +mm[1]; m = MESES.indexOf(mm[2]) + 1; y = +mm[3]; }
    }
    return d && m && y ? { d: d, m: m, y: y } : null;
  }
  /* Mensajes específicos para cada causa (HE-11) */
  var MSG_FECHA = {
    incompleta: "Dime día, mes y año, por ejemplo «15 de mayo de 1960».",
    "no-existe": "Ese día no existe en el calendario. Revisa el día y el mes.",
    futura: "Esa fecha aún no llega. Dime una fecha que ya pasó.",
    rango: "Revisa el año: debe estar entre 1900 y el año actual."
  };
  /** Devuelve {ok:true, fecha:{iso, leido}} o {ok:false, causa, msg} */
  function diagnosticarFecha(texto) {
    var x = extraerFecha(texto);
    if (!x) return { ok: false, causa: "incompleta", msg: MSG_FECHA.incompleta };
    return validarFecha(x.d, x.m, x.y);
  }
  function validarFecha(d, m, y) {
    var hoy = new Date(), f = new Date(y, m - 1, d);
    if (m < 1 || m > 12 || f.getFullYear() !== y || f.getMonth() !== m - 1 || f.getDate() !== d) return { ok: false, causa: "no-existe", msg: MSG_FECHA["no-existe"] };
    if (y < 1900) return { ok: false, causa: "rango", msg: MSG_FECHA.rango };
    if (f > hoy) return { ok: false, causa: "futura", msg: MSG_FECHA.futura };
    return { ok: true, fecha: { iso: y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"), leido: d + " de " + MESES_LARGO[m - 1] + " de " + y } };
  }
  function parseFecha(texto) { var r = diagnosticarFecha(texto); return r.ok ? r.fecha : null; }
  /* Dictado por partes (HU-002): cada parte se interpreta sola. Devuelve {valor, leido} o null */
  function parseParteFecha(parte, texto) {
    var t = numerosADigitos(norm(texto)), n;
    if (parte === "mes") {
      for (var i = 0; i < MESES.length; i++) if (t.indexOf(MESES[i]) >= 0) return { valor: i + 1, leido: MESES_LARGO[i] };
      n = t.match(/\b(\d{1,2})\b/); if (n && +n[1] >= 1 && +n[1] <= 12) return { valor: +n[1], leido: MESES_LARGO[+n[1] - 1] };
      return null;
    }
    if (parte === "dia") { n = t.match(/\b(\d{1,2})\b/); return n && +n[1] >= 1 && +n[1] <= 31 ? { valor: +n[1], leido: String(+n[1]) } : null; }
    n = t.match(/\b(\d{4})\b/); return n && +n[1] >= 1900 && +n[1] <= new Date().getFullYear() ? { valor: +n[1], leido: n[1] } : null;
  }

  var DIG = { cero: "0", uno: "1", un: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9" };
  function parseCelular(texto) {
    var s = norm(texto).split(" ").map(function (w) { return w in DIG ? DIG[w] : w; }).join("");
    var digs = s.replace(/\D/g, "");
    if (/^9\d{8}$/.test(digs)) return { valor: digs, leido: digs.split("").join(" ") };
    return null;
  }

  function parseAgencia(texto, opciones) {
    var t = norm(texto);
    for (var i = 0; i < opciones.length; i++) if (t.indexOf(norm(opciones[i])) >= 0) return { valor: opciones[i], leido: "agencia de " + opciones[i] };
    return null;
  }

  function coincide(texto, aceptadas) {
    var t = " " + norm(texto) + " ";
    return aceptadas.some(function (a) { return t.indexOf(" " + norm(a) + " ") >= 0; });
  }

  /* Coincidencia por inicio de palabra: «antecedente» reconoce «antecedentes»; «ruc» no se cuela en «estructura» */
  function tiene(t, clave) { return (" " + t + " ").indexOf(" " + norm(clave)) >= 0; }
  function puntaje(t, o) {
    var p = 0;
    (o.fuertes || []).forEach(function (c) { if (tiene(t, c)) p += 3; });
    (o.claves || []).forEach(function (c) { if (tiene(t, c)) p += 1; });
    return p;
  }
  /* Palabra o frase que dijo la persona y que coincidió con una clave (para explicar «por qué lo entendí»).
   * Busca la clave en las palabras del texto original y devuelve esas palabras tal como se dijeron. */
  function frase(texto, clave) {
    var orig = String(texto || "").split(/\s+/).filter(Boolean), nt = orig.map(norm), k = norm(clave).split(" ");
    for (var i = 0; i + k.length <= nt.length; i++) {
      var ok = true;
      for (var j = 0; j < k.length; j++) { if (j < k.length - 1 ? nt[i + j] !== k[j] : nt[i + j].indexOf(k[j]) !== 0) { ok = false; break; } }
      if (ok) return orig.slice(i, i + k.length).join(" ").replace(/^[^\wÁÉÍÓÚÜÑáéíóúüñ]+|[^\wÁÉÍÓÚÜÑáéíóúüñ]+$/g, "");
    }
    return "";
  }
  /** Devuelve {tramite, motivo}: el trámite que mejor coincide y la palabra o frase dicha que lo explica (o null). */
  function interpretarTramite(texto) {
    var t = norm(texto);
    if (!t) return { tramite: null, motivo: "" };
    var mejor = null, puntos = 0;
    VT.TRAMITES.forEach(function (tr) { var p = puntaje(t, tr); if (p > puntos) { puntos = p; mejor = tr; } });
    if (!mejor) return { tramite: null, motivo: "" };
    var motivo = "";
    (mejor.fuertes || []).concat(mejor.claves || []).some(function (c) { if (!tiene(t, c)) return false; motivo = frase(texto, c); return !!motivo; });
    return { tramite: mejor, motivo: motivo };
  }
  /* Variante (p. ej. policial o penal) dicha dentro de la frase; null si no queda clara */
  function interpretarVariante(texto, tramite) {
    if (!tramite || !tramite.variantes) return null;
    var t = norm(texto), mejor = null, puntos = 0, empate = false;
    tramite.variantes.forEach(function (v) {
      var p = 0; (v.sin || []).forEach(function (c) { if (tiene(t, c)) p += norm(c).length; });
      if (p > puntos) { puntos = p; mejor = v; empate = false; } else if (p === puntos && p > 0) empate = true;
    });
    return empate ? null : mejor;
  }

  var SI = ["si", "claro", "correcto", "confirmo", "confirmar", "esta bien", "asi es", "ok", "dale", "acepto", "listo"];
  var NO = ["no", "corregir", "cambiar", "incorrecto", "esta mal", "otra vez"];
  function esSi(t) { return coincide(t, SI); }
  function esNo(t) { return coincide(t, NO) && !esSi(t); }

  /* Opción de una lista con sinónimos: gana la coincidencia más larga. Acepta cadenas u objetos {v, t, sin} */
  function parseOpcion(texto, opciones) {
    var t = norm(texto), mejor = null, puntos = 0, empate = false;
    (opciones || []).forEach(function (o) {
      var op = typeof o === "string" ? { v: o, t: o, sin: [] } : o, p = 0;
      [op.t].concat(op.sin || []).forEach(function (c) {
        var k = norm(c); if (!k) return;
        if (tiene(t, k) && (" " + t + " ").indexOf(" " + k) >= 0) p = Math.max(p, k.length);
      });
      if (p > puntos) { puntos = p; mejor = op; empate = false; } else if (p === puntos && p > 0) empate = true;
    });
    return mejor && !empate ? { valor: mejor.v, leido: mejor.t } : null;
  }

  function parseSiNo(texto) {
    var s = coincide(texto, SI), n = coincide(texto, NO);
    if (n && !s) return { valor: "no", leido: "No" };
    if (s && !n) return { valor: "si", leido: "Sí" };
    if (!s && !n && coincide(texto, ["tengo", "ya tengo", "tuve"])) return { valor: "si", leido: "Sí" };
    return null;
  }

  /* Correo: acepta «rosa@gmail.com» tal cual (teclado) o dictado: «arroba» → @, «punto» → «.», sin espacios */
  function parseCorreo(texto) {
    var t = String(texto || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
    t = t.replace(/^(mi |el )?(correo|email|e-mail)( electronico)?( es| seria)?[:,]?\s+/, "");
    t = t.replace(/\b(guion bajo|guion_bajo|subrayado)\b/g, "_").replace(/\bguion\b/g, "-")
      .replace(/\barroba\b/g, "@").replace(/\bpunto\b/g, ".")
      .replace(/\b(cero|uno|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g, function (w) { return DIG[w]; })
      .replace(/\s+/g, "");
    if (/^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)*\.[a-z]{2,}$/.test(t) && t.indexOf("..") < 0) return { valor: t, leido: t };
    return null;
  }

  /* Un solo punto de entrada: interpreta lo dicho según el tipo de pregunta. Devuelve {valor, leido} o null */
  function parsePregunta(q, texto) {
    switch (q.tipo) {
      case "fecha": var f = parseFecha(texto); return f ? { valor: f.iso, leido: f.leido } : null;
      case "celular": return parseCelular(texto);
      case "agencia": return parseAgencia(texto, q.opciones);
      case "opcion": return parseOpcion(texto, q.opciones);
      case "sino": return parseSiNo(texto);
      case "correo": return parseCorreo(texto);
    }
    return null;
  }
  /* Cómo se lee en voz alta un valor (el correo se deletrea con «arroba» y «punto») */
  function leerValor(q, v) {
    var x = (v && (v.leido || v.valor)) || "";
    if (q.tipo === "correo") return String(x).replace(/@/g, " arroba ").replace(/\./g, " punto ").replace(/_/g, " guion bajo ").replace(/-/g, " guion ");
    return x;
  }

  /* ------------------------------------------------- servicio de IA (opcional) */
  /* Privacidad: la IA SOLO recibe texto en el paso «tramite» y en las preguntas libres («Tengo una duda»).
   * Nunca durante identidad, datos ni confirmación, y nunca con los datos guardados: solo viaja {texto, contexto:{paso, tramiteId}}. */
  var KEY_IA_USO = "voztramite:ia:v1";
  var API = { endpoint: (global.VT_CONFIG && global.VT_CONFIG.iaEndpoint) || null, timeoutMs: 6000, activa: true };
  /* «Usar IA»: encendida por defecto si hay endpoint; la elección se guarda en este equipo. Apagada = solo análisis local, sin llamadas a la red. */
  try { var uso = JSON.parse(localStorage.getItem(KEY_IA_USO) || "null"); if (uso && uso.usar === false) API.activa = false; } catch (e) { /* almacenamiento bloqueado */ }
  function iaActiva() { return !!API.endpoint && API.activa; }
  function setIA(v) {
    API.activa = v !== false;
    try { if (v === null) localStorage.removeItem(KEY_IA_USO); else localStorage.setItem(KEY_IA_USO, JSON.stringify({ usar: API.activa })); } catch (e) { /* almacenamiento bloqueado */ }
    setEstadoIA(iaEstado);
  }
  /* Confianza calibrada: si la IA habla de costos, requisitos o plazos, siempre recuerda confirmar en la fuente oficial */
  function calibrar(r) {
    if (!r) return r;
    if (/S\/|soles|costo|cuesta|precio|requisit|plazo/i.test(r) && !/gob\.pe/i.test(r)) return r.replace(/\s*$/, "") + (/[.!?…]$/.test(r.trim()) ? " " : ". ") + "Confírmalo en gob.pe.";
    return r;
  }
  var iaEstado = "sin-probar", escuchasIA = [];
  function setEstadoIA(e) { iaEstado = e; escuchasIA.forEach(function (f) { try { f(e); } catch (x) { /* nada */ } }); }
  /** "no-configurado" | "apagada" | "sin-probar" | "conectado" | "sin-respuesta" */
  function estadoIA() { return !API.endpoint ? "no-configurado" : !API.activa ? "apagada" : iaEstado; }

  /* Llama al servicio. Resuelve {tramiteId, respuesta} o null si no hay endpoint, no es un paso permitido o falló. */
  function llamarIA(texto, contexto, libre) {
    var paso = contexto && contexto.paso;
    if (!iaActiva() || navigator.onLine === false) return Promise.resolve(null);
    if (!(paso === "tramite" || libre === true)) return Promise.resolve(null);
    var ctl = ("AbortController" in global) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, API.timeoutMs);
    return fetch(API.endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ texto: String(texto || "").slice(0, 500), contexto: { paso: paso || null, tramiteId: (contexto && contexto.tramiteId) || null } })
    }).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) { clearTimeout(timer); setEstadoIA("conectado"); return { tramiteId: (j && j.tramiteId) || null, respuesta: (j && typeof j.respuesta === "string" && j.respuesta.trim()) ? calibrar(j.respuesta.trim()) : null }; })
      .catch(function () { clearTimeout(timer); setEstadoIA("sin-respuesta"); return null; });
  }

  /** Interpreta lo que dijo la persona al elegir el trámite. Usa la IA si está configurada y hay red;
   *  si falla, siempre responde con el análisis local (tolerancia a fallos). */
  function ask(texto, contexto) {
    var l = interpretarTramite(texto);
    var local = { fuente: "local", tramite: l.tramite, motivo: l.motivo, respuesta: null, tramiteIA: false };
    return llamarIA(texto, contexto, false).then(function (j) {
      if (!j) return local;
      var tr = j.tramiteId ? VT.TRAMITES.filter(function (x) { return x.id === j.tramiteId; })[0] : null;
      return { fuente: "ia", tramite: tr || local.tramite, motivo: tr ? "" : local.motivo, respuesta: j.respuesta, tramiteIA: !!tr };
    });
  }

  /** Pregunta libre («Tengo una duda»). Resuelve {fuente:"ia"|"local"|"ninguna", respuesta}.
   *  opts.tramite: configuración del trámite activo, para buscar en sus requisitos si no hay IA. */
  function preguntar(texto, contexto, opts) {
    var cfg = opts && opts.tramite;
    // Por privacidad, una pregunta que parece traer datos personales nunca sale del equipo
    var personal = /\d{6,}|@/.test(String(texto || "").replace(/\s+/g, ""));
    var p = personal ? Promise.resolve(null) : llamarIA(texto, contexto, true);
    return p.then(function (j) {
      if (j && j.respuesta) return { fuente: "ia", respuesta: j.respuesta, tramiteId: j.tramiteId };
      var loc = respuestaLocal(texto, cfg);
      if (loc) return { fuente: "local", respuesta: loc };
      return { fuente: "ninguna", respuesta: "No tengo esa respuesta. Puedes confirmarlo en gob.pe.", personal: personal };
    });
  }

  var PARADAS = ["que", "como", "cual", "cuales", "cuanto", "cuanta", "donde", "para", "por", "una", "uno", "los", "las", "del", "con", "mis", "mas", "esta", "este", "eso", "esto", "hay", "tengo", "puedo", "necesito", "quiero", "sobre", "ser", "tiene", "tienen"];
  function claves(t) { return norm(t).split(" ").filter(function (w) { return w.length > 3 && PARADAS.indexOf(w) < 0; }); }
  /* Respuesta sin internet: busca en el glosario y en los datos del trámite activo. null si no encuentra nada */
  function respuestaLocal(texto, cfg) {
    var t = norm(texto); if (!t) return null;
    var ks = claves(texto);
    // 1) Datos del trámite: costo, vigencia, requisitos, canal
    if (cfg) {
      var nom = cfg.formal || cfg.nombre;
      if (/cuest|costo|cuanto (pago|cobr|vale|sale)|precio|pagar|tarifa/.test(t) && cfg.costo)
        return "El costo de «" + nom + "»: " + cfg.costo.t + (cfg.costo.ref ? " (referencial · confírmalo en gob.pe)." : " (según " + (cfg.costo.fuente || "la entidad") + ").");
      if (/vigen|dura|vence|cuanto tiempo|plazo|caduca/.test(t) && cfg.vigencia)
        return cfg.vigencia.t + (cfg.vigencia.ref ? " (referencial · confírmalo en gob.pe)." : ".");
      if (/requisit|necesit|llevar|documento|papeles/.test(t) && cfg.req)
        return "Para «" + nom + "» necesitas: " + cfg.req.slice(0, 3).map(function (r) { return r.t; }).join("; ") + ".";
      if (/donde|canal|presentar|en linea|oficina/.test(t) && cfg.canal) return "Puedes ver el canal oficial en " + cfg.canal + ".";
    }
    // 2) Glosario: el término aparece en la pregunta
    var g = VT.GLOSARIO.filter(function (x) {
      var base = norm(x.t.replace(/\s*\(.*\)\s*/, ""));
      return base && (" " + t + " ").indexOf(" " + base + " ") >= 0;
    }).sort(function (a, b) { return b.t.length - a.t.length; })[0];
    if (g) return g.t.replace(/\s*\(.*\)\s*/, "") + ": " + g.s + " " + g.e;
    // 3) Requisitos del trámite por palabras en común
    if (cfg && cfg.req && ks.length) {
      var mejor = null, pts = 0;
      cfg.req.forEach(function (r) { var rt = norm(r.t), p = ks.filter(function (k) { return rt.indexOf(k) >= 0; }).length; if (p > pts) { pts = p; mejor = r; } });
      if (mejor) return "Sobre eso: " + mejor.t + ".";
    }
    return null;
  }


  /* ----------------------------------------------------------------- voz */
  var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
  var enArchivo = !!(global.location && global.location.protocol === "file:");
  var rec = null, voces = [], vozSilenciada = false, rate = 0.92, hablando = false, escuchasHabla = [];
  function setHablando(v) { if (hablando === v) return; hablando = v; escuchasHabla.forEach(function (f) { try { f(v); } catch (e) { /* nada */ } }); }
  var permisoOk = false, cancelPend = false, noSpeech = 0, IDIOMA = "es-PE";

  var SILENCIO_LENTO = 6000, INICIO_LENTO = 15000;
  var KEY_VOZ = "voztramite:voz:v1", escuchasVoces = [];
  function cargarVoces() {
    if (!("speechSynthesis" in global)) return;
    try { voces = global.speechSynthesis.getVoices() || []; } catch (e) { voces = []; }
  }
  function alCambiarVoces(f) { escuchasVoces.push(f); }
  if ("speechSynthesis" in global) {
    cargarVoces();
    global.speechSynthesis.onvoiceschanged = function () { cargarVoces(); escuchasVoces.forEach(function (f) { try { f(); } catch (e) { /* nada */ } }); };
  }

  var REGIONES = { "es-es": "España", "es-us": "Estados Unidos", "es-mx": "México", "es-pe": "Perú", "es-419": "Latinoamérica", "es-ar": "Argentina", "es-co": "Colombia",
    "es-cl": "Chile", "es-ve": "Venezuela", "es-uy": "Uruguay", "es-bo": "Bolivia", "es-ec": "Ecuador", "es-py": "Paraguay", "es-cr": "Costa Rica", "es-gt": "Guatemala",
    "es-cu": "Cuba", "es-do": "República Dominicana", "es-hn": "Honduras", "es-ni": "Nicaragua", "es-pa": "Panamá", "es-pr": "Puerto Rico", "es-sv": "El Salvador", "es": "español" };
  function langNorm(l) { return String(l || "").replace("_", "-").toLowerCase(); }
  function idVoz(v) { return v.voiceURI || (v.name + "|" + v.lang); }
  /* «Microsoft Helena - Spanish (Spain)» → «Helena»; «Google español de Estados Unidos» → «Google español» */
  function nombreLimpio(v) {
    var n = String(v.name || "").replace(/^Microsoft\s+/i, "").replace(/\s+-\s+.*$/, "").replace(/\s+Online\s*\(Natural\)/i, "").replace(/\s*\(.*$/, "")
      .replace(/\s+de\s+(Estados Unidos|España|México|Perú|Argentina|Colombia|Chile|Venezuela)$/i, "").trim();
    return n || v.name;
  }
  function etiquetaVoz(v) { var l = langNorm(v.lang); return nombreLimpio(v) + " · " + (REGIONES[l] || REGIONES[l.slice(0, 2)] || v.lang); }
  /* Voces en español disponibles: [{id, etiqueta, voz}] */
  function vocesEs() {
    cargarVoces();
    return voces.filter(function (v) { return langNorm(v.lang).indexOf("es") === 0; })
      .map(function (v) { return { id: idVoz(v), etiqueta: etiquetaVoz(v), voz: v }; })
      .sort(function (a, b) { return a.etiqueta.localeCompare(b.etiqueta, "es"); });
  }
  var NOMBRES_FEM = ["helena", "laura", "sabina", "dalia", "elvira", "paloma", "camila", "paulina", "monica", "google espanol de estados unidos", "google espanol"];
  /* Voz femenina por defecto: primero por nombre y, a igual nombre, es-PE > es-419/es-US/es-MX > es-ES. Si no hay, vozEs() */
  function vozPorDefecto() {
    var lista = vocesEs().map(function (x) { return x.voz; });
    function rango(v) { var l = langNorm(v.lang); return l.indexOf("es-pe") === 0 ? 0 : (l.indexOf("es-419") === 0 || l.indexOf("es-us") === 0 || l.indexOf("es-mx") === 0) ? 1 : l.indexOf("es-es") === 0 ? 2 : 3; }
    for (var i = 0; i < NOMBRES_FEM.length; i++) {
      var c = lista.filter(function (v) { return norm(v.name).indexOf(NOMBRES_FEM[i]) >= 0; }).sort(function (a, b) { return rango(a) - rango(b); });
      if (c.length) return c[0];
    }
    return vozEs();
  }
  function idVozGuardada() { try { var o = JSON.parse(localStorage.getItem(KEY_VOZ) || "null"); return o && o.id ? o.id : null; } catch (e) { return null; } }
  /* La voz que se usa: la elegida (si sigue disponible) o la femenina por defecto */
  function vozActual() {
    var id = idVozGuardada();
    if (id) { var h = vocesEs().filter(function (x) { return x.id === id; })[0]; if (h) return h.voz; }
    return vozPorDefecto();
  }
  function elegirVoz(id) { try { if (id) localStorage.setItem(KEY_VOZ, JSON.stringify({ id: id })); else localStorage.removeItem(KEY_VOZ); } catch (e) { /* almacenamiento bloqueado */ } }
  function etiquetaActual() { var v = vozActual(); return v ? etiquetaVoz(v) : null; }

  /* Mejor voz en español: es-PE primero y, si no hay, la mejor es-* disponible */
  function vozEs() {
    var pref = ["es-PE", "es-419", "es-MX", "es-US", "es-ES"];
    for (var i = 0; i < pref.length; i++) {
      var v = voces.filter(function (x) { return x.lang && x.lang.replace("_", "-").indexOf(pref[i]) === 0; })[0];
      if (v) return v;
    }
    return voces.filter(function (x) { return x.lang && x.lang.toLowerCase().indexOf("es") === 0; })[0] || null;
  }

  var ultimoU = null;
  function speak(texto, o) {
    return new Promise(function (resolve) {
      var forzar = !!(o && o.forzar);
      if ((vozSilenciada && !forzar) || !("speechSynthesis" in global) || !texto) { resolve(); return; }
      try {
        global.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(texto);
        var v = vozActual(); if (v) { try { u.voice = v; } catch (e) { /* voz no válida */ } u.lang = v.lang; } else { u.lang = "es-PE"; }
        u.rate = rate;
        var hecho = false;
        function fin() { if (!hecho) { hecho = true; if (ultimoU === u) setHablando(false); resolve(); } }
        u.onend = fin; u.onerror = fin; ultimoU = u;
        setTimeout(fin, Math.min(30000, 2500 + texto.length * 90)); // por si el navegador no avisa
        setHablando(true);
        global.speechSynthesis.speak(u);
      } catch (e) { resolve(); }
    });
  }
  function cancelSpeech() { ultimoU = null; setHablando(false); try { global.speechSynthesis && global.speechSynthesis.cancel(); } catch (e) { /* nada */ } }

  /* Mensajes por causa: título, explicación, ícono y si ofrece «Intentar de nuevo» */
  var MSG_VOZ = {
    "archivo": { t: "La voz no funciona desde un archivo", d: "Abre VozTrámite desde un servidor o la página publicada.", ic: "alert" },
    "no-soportado": { t: "Tu navegador no reconoce voz", d: "Tu navegador no reconoce voz. Usa Chrome o Edge, o escribe con el teclado.", ic: "x-circle" },
    "sin-permiso": { t: "El micrófono está bloqueado", d: "Causa: no diste permiso al micrófono. Toca el ícono del candado junto a la dirección, elige Permitir en Micrófono y vuelve a intentarlo.", ic: "mic-off", reintentar: true },
    "sin-red": { t: "La voz no pudo conectarse", d: "Causa: sin internet o servicio bloqueado. El reconocimiento de voz de tu navegador necesita internet o está bloqueado (por ejemplo en Brave). Usa Chrome o Edge, o el teclado.", ic: "wifi-off" },
    "sin-microfono": { t: "No encontré un micrófono", d: "Causa: el equipo no tiene micrófono disponible. Conecta uno y vuelve a intentarlo, o escribe con el teclado.", ic: "mic-off", reintentar: true },
    "no-escuche": { t: "No te escuché", d: "Acércate al micrófono e inténtalo otra vez.", ic: "alert", reintentar: true },
    "no-escuche-2": { t: "Sigo sin escucharte", d: "Prueba con el teclado: escribe tu respuesta y toca Enviar.", ic: "alert" },
    "sin-lectura": { t: "Tu navegador no lee en voz alta", d: "No puedo leerte las preguntas en este navegador. Puedes leerlas en pantalla.", ic: "mute" },
    "error": { t: "No pude usar la voz", d: "La voz falló por un problema del navegador que no pude identificar. Inténtalo de nuevo o escribe con el teclado.", ic: "alert", reintentar: true }
  };
  function mensajeVoz(c) { return MSG_VOZ[c] || MSG_VOZ.error; }

  /* Pide permiso de micrófono de forma explícita y suelta el micrófono enseguida.
   * Resuelve "concedido" (o "omitido" si el navegador no ofrece getUserMedia). Rechaza con {codigo}. */
  function pedirPermiso() {
    return new Promise(function (resolve, reject) {
      var md = navigator.mediaDevices;
      if (!md || !md.getUserMedia) { resolve("omitido"); return; }
      md.getUserMedia({ audio: true }).then(function (stream) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* nada */ }
        permisoOk = true; resolve("concedido");
      }, function (e) {
        var n = e && e.name;
        reject({ codigo: (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "OverconstrainedError") ? "sin-microfono"
          : (n === "NotAllowedError" || n === "PermissionDeniedError" || n === "SecurityError") ? "sin-permiso" : "error" });
      });
    });
  }
  /* "concedido" | "denegado" | "sin-preguntar" | "desconocido" (la API de permisos no siempre existe) */
  function estadoPermiso() {
    return new Promise(function (resolve) {
      try {
        if (!navigator.permissions || !navigator.permissions.query) { resolve("desconocido"); return; }
        navigator.permissions.query({ name: "microphone" }).then(function (r) {
          resolve(r.state === "granted" ? "concedido" : r.state === "denied" ? "denegado" : "sin-preguntar");
        }, function () { resolve("desconocido"); });
      } catch (e) { resolve("desconocido"); }
    });
  }
  function compat() {
    return { archivo: enArchivo, reconocimiento: !!SR, lectura: ("speechSynthesis" in global) && ("SpeechSynthesisUtterance" in global), seguro: global.isSecureContext !== false };
  }

  /** Escucha una respuesta. Resuelve {texto}. Rechaza con {codigo, veces}.
   *  opts: onParcial(txt), onPidiendo() antes de pedir el permiso, onInicio() cuando ya escucha. */
  function listen(opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      if (enArchivo) { reject({ codigo: "archivo" }); return; }
      if (!SR) { reject({ codigo: "no-soportado" }); return; }
      if (navigator.onLine === false) { reject({ codigo: "sin-red" }); return; }
      cancelSpeech(); cancelPend = false;
      if (permisoOk) { arrancar(IDIOMA); return; }
      if (opts.onPidiendo) opts.onPidiendo();
      pedirPermiso().then(function () {
        if (cancelPend) { reject({ codigo: "cancelado" }); return; }
        arrancar(IDIOMA);
      }, function (e) { reject({ codigo: e.codigo }); });

      function arrancar(lang) {
        var r, final = "", parcial = "", terminado = false, wd = null, wd2 = null;
        try { r = new SR(); } catch (e) { reject({ codigo: "error" }); return; }
        rec = r;
        var lento = !!opts.lento, maxMs = opts.maxMs || (lento ? 40000 : 10000), ts = null;
        r.lang = lang; r.interimResults = true; r.continuous = lento; r.maxAlternatives = 1;
        /* «Hablo despacio»: el silencio se mide con un temporizador propio (6 s tras hablar, 15 s al empezar) */
        function armar(ms) { if (!lento) return; clearTimeout(ts); ts = setTimeout(function () { try { r.stop(); } catch (e) { /* nada */ } }, ms); }
        function limpiar() { clearTimeout(wd); clearTimeout(wd2); clearTimeout(ts); }
        function sinTexto() { noSpeech++; reject({ codigo: "no-escuche", veces: noSpeech }); }
        r.onresult = function (ev) {
          parcial = "";
          for (var i = ev.resultIndex; i < ev.results.length; i++) {
            var tx = ev.results[i][0].transcript;
            if (ev.results[i].isFinal) final += tx; else parcial += tx;
          }
          armar(SILENCIO_LENTO);
          if (opts.onParcial) opts.onParcial((final + " " + parcial).trim());
        };
        r.onerror = function (ev) {
          if (terminado) return;
          terminado = true; limpiar(); if (rec === r) rec = null;
          if (ev.error === "language-not-supported" && lang !== "es-ES") { IDIOMA = "es-ES"; arrancar("es-ES"); return; }
          var c = ev.error === "not-allowed" || ev.error === "service-not-allowed" ? "sin-permiso"
            : ev.error === "no-speech" ? "no-escuche" : ev.error === "network" ? "sin-red"
            : ev.error === "audio-capture" ? "sin-microfono" : ev.error === "aborted" ? "cancelado" : "error";
          if (c === "no-escuche") { sinTexto(); return; }
          if (c !== "cancelado") noSpeech = 0;
          reject({ codigo: c });
        };
        r.onend = function () {
          if (terminado) return;
          terminado = true; limpiar(); if (rec === r) rec = null;
          var txt = (final || parcial).trim();
          if (txt) { noSpeech = 0; resolve({ texto: txt }); } else sinTexto();
        };
        try { r.start(); } catch (e) { terminado = true; rec = null; reject({ codigo: "error" }); return; }
        if (opts.onInicio) opts.onInicio();
        armar(INICIO_LENTO);
        // Perro guardián: si en ~10 s no llega onend se detiene; si aun así no responde, se cierra a la fuerza
        wd = setTimeout(function () {
          try { r.stop(); } catch (e) { /* nada */ }
          wd2 = setTimeout(function () {
            if (terminado) return;
            terminado = true; try { r.abort(); } catch (e) { /* nada */ } if (rec === r) rec = null;
            var txt = (final || parcial).trim();
            if (txt) { noSpeech = 0; resolve({ texto: txt }); } else sinTexto();
          }, 3000);
        }, maxMs);
      }
    });
  }
  function stopListen() { cancelPend = true; try { rec && rec.stop(); } catch (e) { /* nada */ } }
  function abortListen() { cancelPend = true; try { rec && rec.abort(); } catch (e) { /* nada */ } }

  VT.assistant = {
    endpoint: API,
    soportaVoz: !!SR,
    enArchivo: enArchivo,
    soportaHabla: "speechSynthesis" in global,
    speak: speak, cancelSpeech: cancelSpeech, listen: listen, stopListen: stopListen, abortListen: abortListen,
    pedirPermiso: pedirPermiso, estadoPermiso: estadoPermiso, compat: compat, mensajeVoz: mensajeVoz, vozEs: vozEs,
    silenciar: function (v) { vozSilenciada = !!v; if (v) cancelSpeech(); },
    setRate: function (r) { rate = r; }, getRate: function () { return rate; }, alHablar: function (f) { escuchasHabla.push(f); }, hablando: function () { return hablando; },
    ask: ask, preguntar: preguntar, iaActiva: iaActiva, setIA: setIA, calibrar: calibrar, respuestaLocal: respuestaLocal, estadoIA: estadoIA, alCambiarEstadoIA: function (f) { escuchasIA.push(f); },
    vocesEs: vocesEs, vozActual: vozActual, vozPorDefecto: vozPorDefecto, elegirVoz: elegirVoz, idVozActual: function () { var v = vozActual(); return v ? idVoz(v) : ""; },
    etiquetaVozActual: etiquetaActual, alCambiarVoces: alCambiarVoces,
    interpretarTramite: interpretarTramite, interpretarVariante: interpretarVariante,
    parseOpcion: parseOpcion, parseSiNo: parseSiNo, parseCorreo: parseCorreo, parsePregunta: parsePregunta, leerValor: leerValor,
    parseFecha: parseFecha, diagnosticarFecha: diagnosticarFecha, validarFecha: validarFecha, parseParteFecha: parseParteFecha, MESES: MESES_LARGO, parseCelular: parseCelular, parseAgencia: parseAgencia,
    coincide: coincide, esSi: esSi, esNo: esNo, norm: norm
  };
})(window);

/* ==========================================================================
 * 4. MODO PRUEBA
 * Registro por trámite, SUS y exportación CSV/JSON para quien modera las sesiones de validación.
 * ========================================================================== */
(function (global) {
  "use strict";
  var VT = global.VT = global.VT || {};
  var KEY = "voztramite:pruebas:v1";

  /* Los 3 segmentos del informe */
  var SEGMENTOS = [
    "Adulto mayor con baja alfabetización digital",
    "Zona rural o con baja conectividad",
    "No familiarizado con la autenticación digital del Estado"
  ];

  /* System Usability Scale (Brooke, 1986) en la traducción al español de uso común. Impares: positivos; pares: negativos */
  var SUS_ITEMS = [
    "Creo que me gustaría utilizar este sistema con frecuencia.",
    "Encontré el sistema innecesariamente complejo.",
    "Pensé que el sistema era fácil de usar.",
    "Creo que necesitaría el apoyo de un experto para poder utilizar este sistema.",
    "Encontré que las diversas funciones de este sistema estaban bien integradas.",
    "Pensé que había demasiada inconsistencia en este sistema.",
    "Imagino que la mayoría de las personas aprenderían a utilizar este sistema muy rápidamente.",
    "Encontré el sistema muy complicado de usar.",
    "Me sentí muy seguro/a utilizando el sistema.",
    "Necesité aprender muchas cosas antes de poder empezar a usar el sistema."
  ];
  var SUS_ESCALA = ["Totalmente en desacuerdo", "En desacuerdo", "Ni de acuerdo ni en desacuerdo", "De acuerdo", "Totalmente de acuerdo"];

  function vacio() { return { activo: false, participante: "", segmento: "", sesiones: [], actual: null, pendienteSus: null }; }
  function leer() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!v || typeof v !== "object") return vacio();
      return Object.assign(vacio(), v, { sesiones: Array.isArray(v.sesiones) ? v.sesiones : [] });
    } catch (e) { return vacio(); }
  }
  var D = leer();
  function guardar() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { /* almacenamiento lleno o bloqueado */ } }

  /* «P-03», «p3» y «03» se aceptan y se guardan como P-03; devuelve "" si no es un código válido */
  function codigo(v) {
    var m = /^p?-?\s*(\d{1,3})$/i.exec(String(v || "").trim());
    if (!m) return "";
    var n = m[1]; if (n.length < 2) n = "0" + n;
    return "P-" + n;
  }

  /* Puntaje SUS: impares (r−1), pares (5−r), suma × 2.5. Devuelve null si faltan respuestas */
  function susPuntaje(r) {
    if (!r || r.length !== 10) return null;
    var s = 0;
    for (var i = 0; i < 10; i++) {
      var v = Number(r[i]); if (!(v >= 1 && v <= 5)) return null;
      s += (i % 2 === 0) ? v - 1 : 5 - v;
    }
    return s * 2.5;
  }
  function susInterpreta(p) {
    return p >= 68 ? { ok: true, t: "Por encima del promedio (68): la facilidad de uso se percibe como buena." }
      : { ok: false, t: "Por debajo del promedio (68): hay cosas que mejorar en la facilidad de uso." };
  }

  /* ----------------------------------------------------------- sesión en curso */
  function nueva() {
    return { id: "s" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36), participante: D.participante, segmento: D.segmento,
      tramiteId: null, tramite: "", t0: Date.now(), inicio: new Date().toISOString(), fin: null, tiempo_seg: null,
      pasos: 0, errores: 0, ayudas: 0, voz: 0, teclado: 0, exito: false, sus: null, sus_total: null };
  }
  function asegurar() { if (!D.actual) D.actual = nueva(); return D.actual; }
  function cerrarActual(exito) {
    var a = D.actual; if (!a) return null;
    D.actual = null;
    if (!a.tramiteId) { guardar(); return null; }   // no llegó a elegir ningún trámite: no hay nada que registrar
    a.fin = new Date().toISOString(); a.tiempo_seg = Math.max(0, Math.round((Date.now() - a.t0) / 1000)); a.exito = !!exito;
    D.sesiones.push(a);
    if (exito) D.pendienteSus = a.id;
    guardar();
    return a;
  }

  var P = {
    SEGMENTOS: SEGMENTOS, SUS_ITEMS: SUS_ITEMS, SUS_ESCALA: SUS_ESCALA, susPuntaje: susPuntaje, susInterpreta: susInterpreta, codigo: codigo,
    on: function () { return !!D.activo; },
    estado: function () { return { activo: !!D.activo, participante: D.participante, segmento: D.segmento, sesiones: D.sesiones.length }; },
    hayDatos: function () { return D.sesiones.length > 0; },
    activar: function (cod, seg) {
      D.activo = true; D.participante = cod; D.segmento = seg; D.actual = null; guardar();
    },
    /* Cierra la sesión de la persona (si había un trámite a medias, queda como no completado) y apaga el modo */
    terminar: function () {
      var a = cerrarActual(false); D.activo = false; D.participante = ""; D.segmento = ""; guardar(); return a;
    },
    /* Eventos: error, ayuda, voz y teclado. El primero abre la sesión (la hora de inicio es la del primer gesto) */
    evento: function (tipo) {
      if (!D.activo) return;
      var a = asegurar();
      if (tipo === "error") a.errores++; else if (tipo === "ayuda") a.ayudas++; else if (tipo === "voz") a.voz++; else if (tipo === "teclado") a.teclado++;
      guardar();
    },
    /* La persona eligió (o cambió) de trámite. Cambiar a otro trámite cierra el anterior como no completado */
    tramite: function (id, nombre) {
      if (!D.activo || !id) return;
      if (D.actual && D.actual.tramiteId && D.actual.tramiteId !== id) cerrarActual(false);
      var a = asegurar(); a.tramiteId = id; a.tramite = nombre || id; guardar();
    },
    /* Paso del asistente al que se llegó (1 a 6): solo actualiza una sesión ya abierta */
    paso: function (n) {
      if (!D.activo || !D.actual || !(n > D.actual.pasos)) return;
      D.actual.pasos = n; guardar();
    },
    /* Llegó a la constancia (éxito) o se abandonó (reiniciar) */
    finalizar: function (exito) { if (!D.activo) return null; return cerrarActual(exito); },
    pendienteSus: function () {
      if (!D.activo || !D.pendienteSus) return null;
      return D.sesiones.filter(function (s) { return s.id === D.pendienteSus; })[0] || null;
    },
    guardarSus: function (resp) {
      var s = P.pendienteSus(); var p = susPuntaje(resp);
      if (!s || p == null) return null;
      s.sus = resp.map(Number); s.sus_total = p; D.pendienteSus = null; guardar(); return p;
    },
    ultimoSus: function () { var l = D.sesiones.filter(function (s) { return s.sus_total != null; }); return l.length ? l[l.length - 1] : null; },
    sesiones: function () { return D.sesiones.slice(); },
    borrar: function () {
      var activo = D.activo, p = D.participante, s = D.segmento;
      D = vacio(); D.activo = activo; D.participante = p; D.segmento = s;
      try { if (activo) localStorage.setItem(KEY, JSON.stringify(D)); else localStorage.removeItem(KEY); } catch (e) { /* bloqueado */ }
    },

    /* ------------------------------------------------------------ exportación */
    COLUMNAS: ["participante", "segmento", "tramite", "fecha", "inicio", "fin", "tiempo_seg", "pasos", "errores", "ayudas", "usos_voz", "usos_teclado", "exito",
      "sus_1", "sus_2", "sus_3", "sus_4", "sus_5", "sus_6", "sus_7", "sus_8", "sus_9", "sus_10", "sus_total"],
    csv: function () {
      function celda(v) {
        if (v == null) return "";
        v = String(v);
        if (/^[=+\-@]/.test(v)) v = "'" + v;            // evita que una hoja de cálculo lo tome por fórmula
        return /[",\r\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }
      var filas = [P.COLUMNAS.join(",")];
      D.sesiones.forEach(function (s) {
        var f = [s.participante, s.segmento, s.tramite, (s.inicio || "").slice(0, 10), s.inicio, s.fin, s.tiempo_seg, s.pasos, s.errores, s.ayudas, s.voz, s.teclado, s.exito ? 1 : 0];
        for (var i = 0; i < 10; i++) f.push(s.sus ? s.sus[i] : "");
        f.push(s.sus_total);
        filas.push(f.map(celda).join(","));
      });
      return filas.join("\r\n") + "\r\n";
    },
    json: function (extra) {
      return JSON.stringify(Object.assign({ exportado: new Date().toISOString(), version: 1, sesiones: D.sesiones }, extra || {}), null, 2);
    }
  };
  VT.pruebas = P;
})(window);

/* ==========================================================================
 * 5. INTERFAZ Y VISTAS
 * Flujo del asistente (Trámite → Requisitos → Identidad → Datos → Confirmación → Constancia), vistas por hash y componentes.
 * ========================================================================== */
(function (global) {
  "use strict";

  var VT = global.VT, A = VT.assistant, PR = VT.pruebas;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ic(n, w) { return '<svg width="' + (w || 22) + '" height="' + (w || 22) + '" aria-hidden="true" focusable="false"><use href="#i-' + n + '"/></svg>'; }

  var PASOS = [
    { id: "tramite", t: "Trámite" }, { id: "requisitos", t: "Requisitos" }, { id: "identidad", t: "Identidad" },
    { id: "datos", t: "Datos" }, { id: "confirmacion", t: "Confirmación" }, { id: "constancia", t: "Constancia" }
  ];
  var SIGUIENTE = { tramite: "revisar requisitos", requisitos: "verificar tu identidad", identidad: "responder tus datos", datos: "confirmar tus datos", confirmacion: "recibir tu constancia", constancia: "llevar tu constancia a la agencia" };

  /* ------------------------------------------------------------- estado */
  var KEY = "voztramite:landing:v1";
  function ordenId() { return Math.random() < 0.5 ? [0, 1] : [1, 0]; }   // las preguntas se sortean (HU-012)
  function inicial() {
    return { step: "tramite", tramiteId: null, traducido: false, req: [], reqTodos: false,
      idFase: "intro", idIdx: 0, idIntentos: 0, idOrden: ordenId(), idPista: false, fp: null, despacio: false, velocidad: "normal", maxPaso: 0,
      variante: null, idInfo: null, datoIdx: 0, datos: {}, datoIntentos: 0, conf: {}, confIdx: 0, corrigiendo: null,
      codigo: null, emitido: null, cola: [], retomado: false,
      propuesta: false, verLista: false, via: "texto", motivo: "", msgTramite: "",
      privado: false, simple: false, texto: "normal", contraste: "normal", ligero: false, voz: true, teclado: false };
  }
  var S;
  try { S = Object.assign(inicial(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { S = inicial(); }
  function guardar() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* almacenamiento lleno o bloqueado */ } }

  /* Perfil e historial: solo en localStorage de este equipo, nada sale del navegador */
  var KEY_P = "voztramite:perfil:v1", KEY_H = "voztramite:historial:v1";
  var KEY_IA_AVISO = "voztramite:ia-aviso:v1", KEY_IA_VOTOS = "voztramite:ia-votos:v1";
  function leer(k, def) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? def : v; } catch (e) { return def; } }
  function escribir(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* almacenamiento lleno o bloqueado */ } }
  var PERFIL = leer(KEY_P, { nombre: "" }); if (!PERFIL || typeof PERFIL.nombre !== "string") PERFIL = { nombre: "" };
  var HIST = leer(KEY_H, []); if (!Array.isArray(HIST)) HIST = [];
  var FILTRO = "todos", vozFallo = null;

  /* ---------------------------------------------------------- conexión */
  var CONN = { nivel: "buena", origen: "auto", ligeroRechazado: false };
  var CONN_TXT = {
    buena: { chip: "ok", ic: "wifi", t: "Conexión buena", d: "Todo funciona con normalidad." },
    regular: { chip: "warn", ic: "wifi", t: "Conexión regular", d: "Puede tardar un poco. El modo ligero ayuda." },
    debil: { chip: "err", ic: "wifi", t: "Conexión débil", d: "La voz puede fallar. Puedes escribir y seguir." },
    sin: { chip: "err", ic: "wifi-off", t: "Sin conexión", d: "Tu avance está guardado en este equipo." }
  };
  function nivelAuto() {
    if (navigator.onLine === false) return "sin";
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (c) {
      if (c.saveData) return "regular";
      if (c.effectiveType === "slow-2g" || c.effectiveType === "2g") return "debil";
      if (c.effectiveType === "3g") return "regular";
    }
    return "buena";
  }
  function setConn(nivel, origen) {
    var cambio = CONN.nivel !== nivel;
    CONN.nivel = nivel; CONN.origen = origen || CONN.origen;
    var m = CONN_TXT[nivel];
    $$(".js-chip-conn").forEach(function (chip) {
      chip.classList.remove("ok", "warn", "err"); if (m.chip) chip.classList.add(m.chip);
      chip.innerHTML = ic(m.ic, 18) + '<span class="ct">' + m.t + "</span>";
      if (chip.tagName === "A") chip.setAttribute("aria-label", m.t + ". Abrir Conexión");
    });
    $("#conn-lado").innerHTML = '<span class="chip ' + m.chip + '">' + ic(m.ic, 18) + m.t + "</span><br><span class='muted'>" + m.d + "</span>";
    $$("[data-conn]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-conn") === nivel)); });
    $("#conn-auto").textContent = origen === "manual" ? "Estás probando una señal simulada." : "Detección automática de tu navegador.";
    if (cambio) {
      if (nivel === "sin") toast("Sin señal. Tu avance queda guardado en este equipo.");
      else if (CONN.prev === "sin") sincronizar();
      CONN.ligeroRechazado = false;
    }
    CONN.prev = nivel;
    var ce = $("#conn-esencial"); if (ce) { ce.classList.remove("ok", "warn", "err"); if (m.chip) ce.classList.add(m.chip); ce.innerHTML = ic(m.ic, 18) + "<span>" + m.t + "</span>"; }
    if (S && $("#conv-body")) render(true, true);
    pintarGuardado();
  }
  function sincronizar() {
    var n = S.cola.length;
    if (n) { S.cola = []; guardar(); toast("Volvió la señal. Tus " + n + " respuestas siguen guardadas en este equipo (en esta demostración no se envían a ningún servidor)."); }
    else toast("Volvió la señal.");
  }
  window.addEventListener("online", function () { if (CONN.origen === "auto") setConn(nivelAuto(), "auto"); });
  window.addEventListener("offline", function () { if (CONN.origen === "auto") setConn("sin", "auto"); });
  var nc = navigator.connection; if (nc && nc.addEventListener) nc.addEventListener("change", function () { if (CONN.origen === "auto") setConn(nivelAuto(), "auto"); });

  function bannerConexion() {
    var r = retomadoAviso();
    return r + bannerRed() + (S.step === "constancia" ? "" : bannerVoz());
  }
  /* Problema de voz (navegador sin reconocimiento, archivo local o fallo reciente): ícono + texto + color y salida por teclado */
  function alertaVoz(m, acciones) {
    return '<div class="alerta err" role="alert" data-nuevo data-hu="HU-030" data-voz="1">' + ic(m.ic) + "<div><b class=t>" + esc(m.t) + "</b>" + esc(m.d) +
      (acciones ? '<div class="acciones">' + (m.reintentar ? '<button class="btn btn-primary" data-acc="voz-reintentar">Intentar de nuevo</button>' : "") +
        '<button class="btn btn-outline" data-acc="teclado">' + ic("keyboard", 20) + "Escribir con el teclado</button></div>" : "") + "</div></div>";
  }
  function causaVoz() { return vozFallo || (!A.soportaVoz ? "no-soportado" : A.enArchivo ? "archivo" : null); }
  function bannerVoz() { var c = causaVoz(); return c ? alertaVoz(A.mensajeVoz(c), true) : ""; }
  function bannerRed() {
    if (CONN.nivel === "sin")
      return '<div class="alerta err" data-hu="HU-037">' + ic("wifi-off") + '<div><b class=t>Sin conexión</b>Tu avance está guardado. Puedes seguir escribiendo con el teclado; lo que respondas queda guardado en este equipo.</div></div>';
    if ((CONN.nivel === "regular" || CONN.nivel === "debil") && !S.ligero && !CONN.ligeroRechazado)
      return '<div class="alerta warn" data-hu="HU-009">' + ic("alert") + '<div><b class=t>Tu conexión está ' + (CONN.nivel === "debil" ? "débil" : "regular") + '</b>Si tarda, espera un momento: tu avance sigue guardado. ¿Quieres activar el modo ligero? Quita imágenes pesadas y animaciones.<div class="acciones"><button class="btn btn-primary" data-acc="ligero-si">Activar modo ligero</button><button class="btn btn-ghost" data-acc="ligero-no">Ahora no</button></div></div></div>';
    if (S.ligero && CONN.nivel !== "buena")
      return '<div class="alerta" data-hu="HU-009">' + ic("info") + "<div><b class=t>Modo ligero activado</b>Estás usando la versión liviana por tu señal.</div></div>";
    return "";
  }

  /* -------------------------------------------------------------- utilidades UI */
  var tToast;
  /* accion (opcional): {t: "Deshacer", fn} agrega un botón y deja el aviso 8 s en vez de 4,5 s */
  function toast(msg, accion) {
    var t = $("#toast"), s = document.createElement("span"); s.textContent = msg;
    t.textContent = ""; t.appendChild(s);
    if (accion) {
      var b = document.createElement("button"); b.type = "button"; b.className = "toast-btn"; b.textContent = accion.t;
      b.addEventListener("click", function () { t.hidden = true; clearTimeout(tToast); accion.fn(); });
      t.appendChild(b);
    }
    t.hidden = false;
    clearTimeout(tToast); tToast = setTimeout(function () { t.hidden = true; }, accion ? 8000 : 4500);
  }
  var interactuo = false;
  function hablar(texto) { if (interactuo && S.voz) return A.speak(texto); return Promise.resolve(); }
  function estado(tipo, txt, largo) {
    if (tipo === "error" && (txt === "No te entendí" || txt === "No coincide")) PR.evento("error");   // modo prueba: «No te entendí» o identidad incorrecta
    var c = $("#chip-estado"), m = { listo: ["", "mic"], escuchando: ["warn", "mic"], procesando: ["", "repeat"], ok: ["ok", "check-circle"], error: ["err", "alert"], sin: ["err", "wifi-off"] }[tipo];
    c.className = "chip " + m[0]; c.innerHTML = ic(m[1], 18) + "<span>" + esc(txt) + "</span>";
    if (largo) c.setAttribute("title", largo); else c.removeAttribute("title");
    var e = $("#estado-pie"); if (e) { e.className = "estado-pie " + m[0]; e.innerHTML = ic(m[1], 16) + "<span>" + esc(txt) + "</span>"; }   // móvil: el mismo estado, junto a Hablar
  }
  function ondas(modo) { var o = $("#onda-hero"); if (o) o.className = "onda" + (modo ? "" : " quieta"); }
  function tr() { return VT.TRAMITES.filter(function (t) { return t.id === S.tramiteId; })[0]; }
  /* Configuración efectiva del trámite elegido: la base más su variante (p. ej. policial o penal) */
  function cf() {
    var t = tr(); if (!t) return null;
    var v = (t.variantes || []).filter(function (x) { return x.id === S.variante; })[0];
    return v ? Object.assign({}, t, v, { nombre: t.nombre }) : t;
  }
  function actual() { return cf() || VT.TRAMITES[0]; }
  function DAT() { return actual().datos; }
  function REQ() { return actual().req; }
  function nombrePaso(i) { var t = cf(); return ((t && t.pasos) || VT.PASOS_BASE)[i]; }
  var PASO_OK = null, AYUDA_K = null;
  function idxPaso(id) { return PASOS.map(function (p) { return p.id; }).indexOf(id); }
  function irA(paso) {
    var antes = idxPaso(S.step), ahora = idxPaso(paso); RETO = false;
    PASO_OK = ahora > antes ? { paso: paso, t: "Paso completado: " + nombrePaso(antes) } : null;   // HU-025 CA-02
    S.step = paso; S.propuesta = false; modoDuda = false; RESP = null; S.fp = null; if (AVISO && AVISO.paso !== paso) AVISO = null; guardar(); render();
  }
  function enmascarar(v) { return S.privado ? '<span class="privado-mask" aria-label="dato oculto">••••••</span>' : esc(v); }

  /* --------------------------------------------------- progreso y lateral */
  function pintarProgreso() {
    var idx = PASOS.map(function (p) { return p.id; }).indexOf(S.step);
    $("#progreso").innerHTML = PASOS.map(function (p, i) {
      var cl = i < idx ? "ok" : i === idx ? "act" : "";
      return '<li class="' + cl + '"' + (i === idx ? ' aria-current="step"' : "") + '><span class="dot">' + (i < idx ? ic("check", 16) : i + 1) + '</span><span class="lbl">' + nombrePaso(i) + "</span></li>";
    }).join("");
    var h1 = $("#h-asist"); if (h1) h1.textContent = (tr() && tr().titulo) || "Prepara tu trámite";
    $("#barra").style.width = Math.round((idx / (PASOS.length - 1)) * 100) + "%";
    PR.paso(idx + 1);
    $("#conv-title").textContent = "Paso " + (idx + 1) + " de " + PASOS.length + " · " + nombrePaso(idx);
    var bf = $("#barra-fina");
    if (bf) { bf.setAttribute("aria-valuenow", String(idx + 1)); bf.setAttribute("aria-valuemax", String(PASOS.length)); bf.setAttribute("aria-valuetext", pasoTxt()); bf.firstElementChild.style.width = Math.round(((idx + 1) / PASOS.length) * 100) + "%"; }
  }
  function ejemplo(txt, titulo) { $("#ejemplo").innerHTML = txt; var h = $("#ejemplo-card .h-card"); if (h) h.textContent = titulo || "Ejemplo para decir"; }

  function hayAvance() { return S.step !== "tramite" || !!S.tramiteId; }
  function pasoTxt() {
    var idx = PASOS.map(function (p) { return p.id; }).indexOf(S.step);
    return "Paso " + (idx + 1) + " de " + PASOS.length + ": " + nombrePaso(idx);
  }
  /* «Lo que voy entendiendo»: resumen de lo que la persona ya dijo (respeta el modo privado) */
  function pintarEntendiendo() {
    var el = $("#entendiendo"); if (!el) return;
    var t = cf(), f = [];
    if (t) f.push(["Trámite", esc(t.formal || t.nombre)]);
    if (t && t.datos) t.datos.forEach(function (q) {
      var v = S.datos[q.id]; if (!v || !(v.leido || v.valor)) return;
      var x = txtDato(q, v);
      f.push([q.etEnt || q.etiqueta, q.privado ? enmascarar(x) : esc(x)]);
    });
    el.innerHTML = f.length ? '<ul class="entiende">' + f.map(function (x) { return '<li><span class="k">' + x[0] + '</span><span class="v">' + x[1] + "</span></li>"; }).join("") + "</ul>"
      : '<p class="muted mt6">Cuando me respondas, lo verás aquí.</p>';
  }
  /* Inicio: tarjeta «Continúa donde quedaste» (D08/M16) */
  function pintarContinuar() {
    var c = $("#card-continuar"); if (!c) return;
    c.hidden = !hayAvance();
    if (hayAvance()) $("#continuar-txt").textContent = pasoTxt() + ". Tu avance está guardado en este equipo.";
  }
  /* Conexión: avance guardado y pendientes (D07/D08) */
  function pintarGuardado() {
    var el = $("#conn-guardado"); if (!el) return;
    var n = S.cola.length;
    el.innerHTML = '<ul class="side-list"><li>' + ic("save") + "<span>" + (hayAvance() ? "Avance guardado: <b>" + esc(pasoTxt()) + "</b>." : "Aún no empiezas un trámite.") + "</span></li>" +
      "<li>" + ic(n ? "clock" : "check-circle") + "<span>" + (n ? "<b>" + n + "</b> respuesta" + (n > 1 ? "s" : "") + " guardada" + (n > 1 ? "s" : "") + " en este equipo, a la espera de que vuelva la señal." : "No tienes respuestas a la espera.") + "</span></li></ul>" +
      (hayAvance() ? '<a class="btn btn-outline mt12" href="#/tramite">Continuar mi trámite</a>' : "");
  }

  /* ------------------------------------------------------ términos (glosario) */
  function conTerminos(html) {
    return html.replace(/\[\[(.+?)\]\]/g, function (_, t) { return '<button class="term" data-term="' + esc(t) + '">' + esc(t) + "</button>"; });
  }
  function terminoInfo(t) {
    var g = VT.GLOSARIO.filter(function (x) { return A.norm(x.t) === A.norm(t); })[0];
    if (!g) return "";
    return '<div class="alerta" data-hu="HU-023" id="info-termino">' + ic("info") + "<div><b class=t>" + esc(g.t) + "</b>" + esc(g.s) + " <i>" + esc(g.e) + "</i>" + (g.h ? "<br><b>Qué hacer:</b> " + esc(g.h) : "") + '<div class="acciones"><button class="btn btn-outline" data-acc="cerrar-termino">Entendido</button></div></div></div>';
  }

  /* ------------------------------------------------------------ campo de texto */
  function vozPosible() { return A.soportaVoz && !A.enArchivo; }
  function mostrarTeclado() { return S.teclado || !vozPosible() || CONN.nivel === "sin" || CONN.nivel === "debil"; }
  function formRespuesta(etiqueta, ph, tipo, forzar) {
    if (!forzar && !mostrarTeclado()) return "";
    return '<form class="inline-form" id="form-resp" novalidate data-hu="HU-039"><div class="campo"><label for="resp">' + esc(etiqueta) + '</label><input id="resp" name="resp" type="' + (tipo || "text") + '" autocomplete="off" placeholder="' + esc(ph || "") + '" aria-describedby="resp-err" /><span class="error" id="resp-err" role="status"></span></div><button class="btn btn-primary btn-enviar" type="submit">Enviar</button></form>';
  }
  function errorCampo(msg) { var e = $("#resp-err"); if (e) { e.textContent = msg; var i = $("#resp"); if (i) { i.setAttribute("aria-invalid", "true"); i.focus(); } } }
  function eco(txt) {
    return '<div class="eco' + (txt ? "" : " eco-vacio") + '" id="eco" data-hu="HU-010"><span class="lab">Lo que escuché</span><div class="txt" id="eco-txt">' + (txt ? esc(txt) : '<span class="muted">Toca Hablar y responde cuando quieras.</span>') + "</div></div>";
  }
  function setEco(t) { var e = $("#eco-txt"); if (e) { e.textContent = t; if (t && e.parentNode) e.parentNode.classList.remove("eco-vacio"); } var r = $("#resp"); if (r && document.activeElement !== r) r.value = t; }

  /* ---------------------------------------- respuesta del asistente (burbuja) */
  var RESP = null, modoDuda = false, AVISO = null;   // RESP: {paso, pendiente, texto, ia, eligio, voto}; AVISO: «Elegiste: …» del paso siguiente
  var IA_EXPLICA = "Entiende lo que dices para elegir el trámite y responde tus dudas. No ve tus datos personales, no presenta trámites y puede equivocarse. Tu pregunta se envía a un servicio externo (Cloudflare) y no se guarda.";
  /* «¿Qué hace la IA?»: en Ajustes (fijo) y una vez en la primera respuesta de IA (descartable, se recuerda) */
  function bloqueQueHaceIA(descartable) {
    return '<div class="alerta" data-hu="HU-030"' + (descartable ? " data-nuevo" : "") + ">" + ic("sparkles") + "<div><b class=t>¿Qué hace la IA?</b>" + esc(IA_EXPLICA) +
      (descartable ? '<div class="acciones"><button class="btn btn-outline" type="button" data-acc="ia-aviso-cerrar">Entendido</button></div>' : "") + "</div></div>";
  }
  function feedbackIA() {
    var v = RESP.voto;
    return '<div class="feedback" role="group" aria-label="¿Te sirvió esta respuesta?" data-hu="HU-026"><span class="fb-q">¿Te sirvió?</span>' +
      '<button class="btn btn-outline" type="button" data-voto="si" aria-pressed="' + (v === "si") + '">' + ic("check", 20) + "Sí</button>" +
      '<button class="btn btn-outline" type="button" data-voto="no" aria-pressed="' + (v === "no") + '">' + ic("x", 20) + "No</button>" +
      (RESP.eligio ? '<button class="btn btn-ghost" type="button" data-acc="ia-no-quise">No es lo que quise decir</button>' : "") +
      '<span class="fb-ok" role="status">' + (v ? "Gracias. Lo guardé solo en este equipo." : "") + "</span></div>";
  }
  function bloqueRespuesta() {
    if (!RESP || RESP.paso !== S.step) return "";
    if (RESP.pendiente) return '<div class="alerta" role="status" aria-live="polite" id="pensando" data-nuevo data-hu="HU-030">' + ic("repeat") + "<div><b class=t>Pensando…</b>Un momento, estoy buscando la respuesta.</div></div>";
    var h = RESP.ia && !(leer(KEY_IA_AVISO, {}) || {}).visto ? bloqueQueHaceIA(true) : "";
    h += '<div class="burbuja' + (RESP.ia ? " ia" : "") + '" id="burbuja" data-nuevo data-hu="HU-026"><span class="b-ico" aria-hidden="true">' + ic("message") + "</span><div><p class=\"b-txt\">" + esc(RESP.texto) + "</p>" +
      (RESP.ia ? '<small class="ia-tag" id="ia-tag">' + ic("sparkles", 16) + "Respuesta generada con IA · puede equivocarse</small>" : "") + "</div></div>";
    return h + (RESP.ia ? feedbackIA() : "");
  }
  /* Voto «¿Te sirvió?»: se guarda en este equipo como {fecha, paso, util} */
  function votarIA(v) {
    if (!RESP) return;
    var votos = leer(KEY_IA_VOTOS, []); if (!Array.isArray(votos)) votos = [];
    var reg = { fecha: new Date().toISOString(), paso: RESP.paso, util: v === "si" };
    if (RESP.votoIdx != null && votos[RESP.votoIdx]) votos[RESP.votoIdx] = reg; else RESP.votoIdx = votos.push(reg) - 1;
    RESP.voto = v; escribir(KEY_IA_VOTOS, votos);
    $$("[data-voto]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-voto") === v)); });
    var o = $(".fb-ok"); if (o) o.textContent = "Gracias. Lo guardé solo en este equipo.";
  }
  function costoTxt(c) { return esc(c.t) + (c.ref ? ' <span class="ref">referencial · confírmalo en gob.pe</span>' : (c.fuente ? " <span class=\"ref\">según " + esc(c.fuente) + "</span>" : "")); }

  /* ------------------------------------------------ código QR mínimo (versión 2-L, hasta 32 bytes) */
  function qrSvg(texto) {
    var N = 25, DAT_CW = 34, EC_CW = 10, m = [], fn = [], i, j;
    for (i = 0; i < N; i++) { m.push([]); fn.push([]); for (j = 0; j < N; j++) { m[i].push(false); fn[i].push(false); } }
    function set(x, y, v) { m[y][x] = v; fn[y][x] = true; }
    var bytes = unescape(encodeURIComponent(String(texto))).split("").map(function (c) { return c.charCodeAt(0); }).slice(0, 32);
    var bits = []; function put(v, n) { for (var k = n - 1; k >= 0; k--) bits.push((v >>> k) & 1); }
    put(4, 4); put(bytes.length, 8); bytes.forEach(function (b) { put(b, 8); });
    for (i = 0; i < 4 && bits.length < DAT_CW * 8; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    var cw = []; for (i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (i = 0; cw.length < DAT_CW; i++) cw.push(i % 2 ? 0x11 : 0xEC);
    function mul(a, b) { var z = 0; for (var k = 7; k >= 0; k--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((b >>> k) & 1) * a; } return z; }
    var div = []; for (i = 0; i < EC_CW - 1; i++) div.push(0); div.push(1);
    var root = 1; for (i = 0; i < EC_CW; i++) { for (j = 0; j < div.length; j++) { div[j] = mul(div[j], root); if (j + 1 < div.length) div[j] ^= div[j + 1]; } root = mul(root, 2); }
    var rem = []; for (i = 0; i < EC_CW; i++) rem.push(0);
    cw.forEach(function (b) { var f = b ^ rem.shift(); rem.push(0); div.forEach(function (c, k) { rem[k] ^= mul(c, f); }); });
    var all = cw.concat(rem);
    for (i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [N - 4, 3], [3, N - 4]].forEach(function (c) { for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var d = Math.max(Math.abs(dx), Math.abs(dy)), x = c[0] + dx, y = c[1] + dy; if (x >= 0 && x < N && y >= 0 && y < N) set(x, y, d !== 2 && d !== 4); } });
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) set(18 + dx, 18 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    function formato(mask) {
      var d = (1 << 3) | mask, r = d; for (var k = 0; k < 10; k++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var b = ((d << 10) | r) ^ 0x5412; function g(k) { return ((b >>> k) & 1) !== 0; }
      for (var k = 0; k <= 5; k++) set(8, k, g(k)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for (k = 9; k < 15; k++) set(14 - k, 8, g(k));
      for (k = 0; k < 8; k++) set(N - 1 - k, 8, g(k)); for (k = 8; k < 15; k++) set(8, N - 15 + k, g(k)); set(8, N - 8, true);
    }
    formato(0);
    var n = 0;
    for (var right = N - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < N; vert++) for (j = 0; j < 2; j++) {
        var x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - vert : vert;
        if (!fn[y][x] && n < all.length * 8) { m[y][x] = ((all[n >>> 3] >>> (7 - (n & 7))) & 1) !== 0; n++; }
      }
    }
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (!fn[y][x] && (x + y) % 2 === 0) m[y][x] = !m[y][x];
    formato(0);
    var d = ""; for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (m[y][x]) d += "M" + (x + 4) + " " + (y + 4) + "h1v1h-1z";
    return '<svg class="qr-svg" viewBox="0 0 33 33" width="132" height="132" role="img" aria-label="Código QR de la constancia: ' + esc(texto) + '" shape-rendering="crispEdges"><rect width="33" height="33" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  /* ----------------------------------------------------------- pasos (render) */
  var VISTAS = {};

  function bloqueVariante() {
    var t = tr(); if (!t || !t.variantes || S.variante) return "";
    return '<div class="alerta" role="group" aria-label="Tipo de certificado" data-hu="HU-015">' + ic("help") + "<div><b class=t>" + esc(t.variantePregunta) + "</b>" + esc(t.varianteAyuda) +
      '<div class="acciones">' + t.variantes.map(function (v) { return '<button class="btn btn-primary" type="button" data-variante="' + v.id + '">' + esc(v.nombre) + " · " + esc(v.detalle) + "</button>"; }).join("") + "</div></div></div>";
  }
  function listaTramites() {
    return '<ul class="opciones" id="lista-opciones" data-hu="HU-015">' + VT.TRAMITES.map(function (t) {
      var sel = S.tramiteId === t.id;
      return '<li><button class="opcion' + (sel ? " sel" : "") + '" data-tramite="' + t.id + '" aria-pressed="' + sel + '"><span class="ico">' + ic(t.icono) + "</span><span><b>" + esc(t.nombre) + "</b><small>" + esc(t.entidad) + (t.activo ? "" : " · Próximamente") + "</small></span></button></li>";
    }).join("") + "</ul>";
  }
  /* Elegir por clic o toque es una decisión explícita (pasa a Requisitos). Por voz o texto libre el resultado reemplaza a la lista:
   * la confirmación queda arriba y la lista se colapsa en «Ver otros trámites». */
  VISTAS.tramite = function () {
    ejemplo("«Quiero renovar mi DNI», «necesito mis antecedentes» o «quiero sacar mi RUC».");
    var t = tr(), prop = S.propuesta && t && t.activo, h = bannerConexion();
    if (prop) {
      h += '<h2 class="sr-only">¿Qué trámite quieres hacer?</h2>' + msgEntendi() + bloqueVariante() + bloqueRespuesta() + eco(S.ultimoDicho);
      h += '<button class="btn btn-ghost btn-otros" type="button" data-acc="ver-otros" aria-expanded="' + !!S.verLista + '" aria-controls="lista-opciones">' + ic(S.verLista ? "x" : "arrow-r", 20) + (S.verLista ? "Ocultar los otros trámites" : "Ver otros trámites") + "</button>";
      if (S.verLista) h += listaTramites();
    } else {
      h += '<h2 class="pregunta">¿Qué trámite quieres hacer?</h2><p class="ayuda">Dímelo con tus palabras o elige uno de la lista.</p>';
      h += eco(S.ultimoDicho);
      if (S.msgTramite) h += S.msgTramite;
      h += bloqueRespuesta() + listaTramites();
    }
    h += formRespuesta("O escribe aquí lo que necesitas", "Por ejemplo: quiero renovar mi DNI");
    return h;
  };
  VISTAS.tramite.hablar = "¿Qué trámite quieres hacer? Dímelo con tus palabras o elige uno de la lista.";

  var RETO = false;   // «Retomaste donde quedaste» se ve hasta que la persona hace algo
  function retomadoAviso() {
    if (!S.retomado && !RETO) return "";
    return '<div class="alerta ok" data-hu="HU-032">' + ic("check-circle") + '<div><b class=t>Retomaste donde quedaste</b>Sigues en: ' + pasoTxt() + '. Tu avance estaba guardado en este equipo.</div></div>';
  }

  /* Un requisito con su término del glosario resaltado (botón [data-term]) */
  function reqHtml(r) {
    var s = esc(r.t);
    if (r.g) s = s.replace(esc(r.g), '<button class="term" data-term="' + esc(r.gt || r.g) + '">' + esc(r.g) + "</button>");
    return s;
  }
  /* Aviso «Elegiste: …» al llegar a Requisitos tras tocar un trámite (se lee y se anuncia con role=status) */
  function avisoEleccion() {
    if (!AVISO || AVISO.paso !== S.step) return "";
    return '<div class="alerta ok" role="status" data-nuevo data-hu="HU-015">' + ic("check-circle") + "<div><b class=t>" + esc(AVISO.t) + "</b>Si no es lo que querías, toca Atrás.</div></div>";
  }
  VISTAS.requisitos = function () {
    var t = actual(), req = REQ();
    ejemplo("Marca lo que ya tienes. Puedes seguir aunque te falte algo y volver después.");
    var lista = S.reqTodos ? req : req.slice(0, 3);
    var h = bannerConexion() + avisoEleccion();
    h += '<h2 class="pregunta">Para «' + esc(t.formal || t.nombre) + '», ten a la mano:</h2><p class="ayuda">Es una lista corta. ¿Qué ya tienes?</p>';
    h += '<ul class="checklist" data-hu="HU-031">' + lista.map(function (r, i) {
      return '<li><label><input type="checkbox" data-req="' + i + '"' + (S.req.indexOf(i) >= 0 ? " checked" : "") + " /><span>" + reqHtml(r) + "</span></label></li>";
    }).join("") + "</ul>";
    if (!S.reqTodos && req.length > 3) h += '<button class="btn btn-ghost" data-acc="req-todos" style="margin-top:8px">Ver los ' + req.length + " requisitos</button>";
    h += '<div id="slot-termino"></div>';
    if (t.costo || t.vigencia) {
      h += '<div class="alerta" data-hu="HU-031" id="costo-vig">' + ic("info") + "<div>" + (t.costo ? "<b class=t>Costo</b>" + costoTxt(t.costo) : "") +
        (t.vigencia ? "<b class=t" + (t.costo ? ' style="margin-top:8px"' : "") + ">Vigencia</b>" + esc(t.vigencia.t) + (t.vigencia.ref ? ' <span class="ref">referencial · confírmalo en gob.pe</span>' : "") : "") + "</div></div>";
    }
    var info = (t.identidad || {}).modo === "info";
    h += '<div class="alerta" data-hu="HU-034">' + ic("arrow-r") + "<div><b class=t>Después: " + (info ? "validar tu identidad" : "verificar tu identidad") + "</b>" + (info ? "Te explico cómo la valida la entidad y te hago una pregunta." : "Te haré dos preguntas sencillas para protegerte.") + "</div></div>";
    h += '<div class="paso-acc"><button class="btn btn-primary" data-acc="continuar">Continuar</button></div>';
    return h;
  };
  VISTAS.requisitos.hablar = function () {
    var t = actual();
    if (t.hablarReq) return t.hablarReq;
    return "Para este trámite necesitas: " + REQ().slice(0, 3).map(function (r) { return r.t; }).join(", ") + ". Marca lo que ya tienes y di continuar.";
  };

  function bloqueSimulacion() {
    return '<div class="alerta warn" id="aviso-simulado" data-hu="HU-003">' + ic("info") + "<div><b class=t>Esto es una demostración: la verificación es simulada</b>" +
      "VozTrámite no está conectado a RENIEC ni a ninguna entidad, así que no puede comprobar tus datos reales. Para que practiques, usa estos datos ficticios: madre «" + esc(VT.PERSONA.madre) + "» y distrito «" + esc(VT.PERSONA.distrito) + "». No escribas tus datos reales." +
      '<ul class="lista-sim"><li>Tienes <b>2 intentos</b> por pregunta.</li><li>Si te equivocas no se bloquea ninguna cuenta real ni se avisa a ninguna entidad.</li></ul></div></div>';
  }
  function vistaIdentidadInfo(t, idc) {
    var h = bannerConexion();
    var expl = esc(idc.explica);
    if (idc.term) expl = expl.replace(esc(idc.term), '<button class="term" data-term="' + esc(idc.term) + '">' + esc(idc.term) + "</button>");
    if (S.idFase === "ok") {
      var si = S.idInfo === "si";
      ejemplo("Ya puedes continuar con tus datos.");
      h += '<div class="alerta ok" role="status" data-nuevo data-hu="HU-021">' + ic("check-circle") + "<div><b class=t>" + (si ? "Anotado: ya tienes Clave SOL" : "Anotado: aún no tienes Clave SOL") + "</b>" + esc(si ? idc.si : idc.no) + "</div></div>";
      h += '<div id="slot-termino"></div>';
      h += '<div class="alerta" data-hu="HU-034">' + ic("arrow-r") + "<div><b class=t>Después: responder tus datos</b>Son " + DAT().length + " preguntas, una por una.</div></div>";
      h += '<div class="paso-sec"><button class="btn btn-outline" data-acc="id-cambiar">Cambiar mi respuesta</button></div>';
      h += '<div class="paso-acc"><button class="btn btn-primary" data-acc="continuar" data-foco-btn>Continuar</button></div>';
      return h;
    }
    ejemplo("Responde " + esc(idc.ejemplo) + ".");
    h += '<h2 class="pregunta" data-hu="HU-017">' + esc(idc.titulo) + '</h2><p class="ayuda" data-hu="HU-018">' + expl + "</p>";
    h += '<p class="ayuda" data-hu="HU-003"><b>Demostración:</b> aquí solo anoto tu respuesta; no se consulta a SUNAT.</p>';
    h += '<div id="slot-termino"></div>';
    h += '<p class="eyebrow mt20" data-hu="HU-013">Una pregunta</p><h2 class="pregunta" data-hu="HU-012">' + esc(idc.pregunta) + "</h2>";
    h += eco(S.ultimoDicho);
    h += '<div class="opciones op-130"><button class="opcion" data-idsino="si"><span><b>Sí</b></span></button><button class="opcion" data-idsino="no"><span><b>No</b></span></button></div>';
    h += formRespuesta("Tu respuesta", "Sí o no");
    return h;
  }
  VISTAS.identidad = function () {
    var t = actual(), idc = t.identidad || { modo: "biograficas" };
    if (idc.modo === "info") return vistaIdentidadInfo(t, idc);
    var h = bannerConexion();
    if (S.idFase === "intro") {
      ejemplo("Responde con los datos de ejemplo: «Rosa» y «Cusco».");
      h += '<h2 class="pregunta">Primero, verifico que eres tú</h2>' + bloqueSimulacion();
      h += '<p class="ayuda" data-hu="HU-017">Te haré <b>2 preguntas</b> que solo tú sabrías en una verificación real. No necesitas lector de tarjeta ni claves. Si te equivocas, puedes intentar de nuevo.</p>';
      h += '<div class="alerta" data-hu="HU-018">' + ic("id") + "<div><b class=t>¿Tengo DNI electrónico?</b>El <button class='term' data-term='DNI electrónico (DNIe)'>DNI electrónico</button> tiene un chip y sirve para comprobar quién eres por internet. <b>Aquí no lo necesitas</b>: basta con responder tus preguntas." +
        '<details class="det-dnie"><summary>Si algún día lo necesitas: paso a paso</summary><ol><li>Ten a la mano tu DNI electrónico, el que tiene un chip.</li><li>Conéctalo a la computadora con un lector de tarjetas.</li><li>Entra a gob.pe y sigue las instrucciones de RENIEC.</li></ol></details></div></div>';
      h += '<div id="slot-termino"></div>';
      h += '<div class="paso-acc"><button class="btn btn-primary" data-acc="id-empezar" data-foco-btn>Entendido, empezar</button></div>';
      return h;
    }
    if (S.idFase === "ok") {
      ejemplo("Ya puedes continuar con tus datos.");
      h += '<div class="alerta ok" role="status" data-nuevo data-hu="HU-021">' + ic("check-circle") + "<div><b class=t>Identidad verificada</b>Listo, ya sé que eres tú. Sigamos con tus datos.</div></div>";
      h += '<div class="alerta" data-hu="HU-034">' + ic("arrow-r") + "<div><b class=t>Después: responder tus datos</b>Son " + DAT().length + " preguntas, una por una.</div></div>";
      h += '<div class="paso-acc"><button class="btn btn-primary" data-acc="continuar" data-foco-btn>Continuar</button></div>';
      return h;
    }
    var q = VT.PREGUNTAS_ID[S.idOrden[S.idIdx]];
    ejemplo(esc(q.ejemplo) + " (dato de ejemplo)");
    var restan = 2 - S.idIntentos;
    h += '<p class="eyebrow m0" data-hu="HU-013">Pregunta ' + (S.idIdx + 1) + " de 2 · demostración</p>";
    h += '<h2 class="pregunta" data-hu="HU-012">' + esc(q.pregunta) + '</h2><p class="ayuda" data-hu="HU-003">Ejemplo de respuesta: ' + esc(q.ejemplo) + ". Es un dato ficticio de la demostración. Puedes hablar o escribir.</p>";
    h += eco(S.ultimoDicho);
    if (S.idFase === "error") {
      h += '<div class="alerta err" role="status" data-nuevo data-hu="HU-014">' + ic("x-circle") + "<div><b class=t>Esa respuesta no coincide</b>Revisa la pregunta " + (S.idIdx + 1) + " de 2. " + (restan > 0 ? "Te quedan " + restan + " intento" + (restan > 1 ? "s" : "") + ". Tómate tu tiempo." : "Probemos otra forma.") +
        '<p class="pista" data-hu="HU-003"><b>Pista 1:</b> ' + esc(q.pista1) + '</p><div class="acciones"><button class="btn btn-outline" data-acc="repetir">Repetir pregunta</button><button class="btn btn-outline" data-acc="teclado">Escribir en vez de hablar</button></div></div></div>';
    }
    if (S.idFase === "bloqueo") {
      h += '<div class="alerta warn" role="alert" data-nuevo data-hu="HU-014">' + ic("alert") + "<div><b class=t>No pude verificar esa respuesta</b>No pasa nada: es una demostración y no se bloquea nada. Elige cómo seguir:" +
        (S.idPista ? '<p class="pista" data-hu="HU-003"><b>Pista 2:</b> ' + esc(q.pista) + "</p>" : "") +
        '<div class="acciones"><button class="btn btn-primary" data-acc="id-reintentar">Intentar otra vez</button><button class="btn btn-outline" data-acc="id-pista">Ver la pista</button><button class="btn btn-outline" data-acc="salir">Salir y guardar mi avance</button></div>' +
        '<p class="mt8">En una verificación real también podrías hacerla en una agencia. Canal oficial: <b>' + esc(t.canal) + "</b>.</p></div></div>";
    }
    h += formRespuesta("Escribir mi respuesta", "Escribe aquí", "text", true);
    return h;
  };
  VISTAS.identidad.hablar = function () {
    var idc = actual().identidad || {};
    if (idc.modo === "info") return S.idFase === "ok" ? (S.idInfo === "si" ? idc.si : idc.no) : idc.explica + " Es una demostración. " + idc.pregunta;
    if (S.idFase === "intro") return "Primero verifico que eres tú. Es una demostración: la verificación es simulada. Usa los datos de ejemplo: madre Rosa y distrito Cusco. Tienes dos intentos y no se bloquea ninguna cuenta real. No necesitas lector de tarjeta ni claves.";
    if (S.idFase === "ok") return "Listo, tu identidad quedó verificada. Sigamos con tus datos.";
    return VT.PREGUNTAS_ID[S.idOrden[S.idIdx]].pregunta;
  };

  var SINO = [{ v: "si", t: "Sí" }, { v: "no", t: "No" }];
  function opcionesDe(q) {
    if (q.tipo === "sino") return SINO;
    return (q.opciones || []).map(function (o) { return typeof o === "string" ? { v: o, t: o } : o; });
  }
  function txtDato(q, v) { v = v || {}; return q.tipo === "agencia" ? (v.valor || "") : (v.leido || v.valor || ""); }

  var PARTES_TXT = { dia: "Primero el día. Dime solo el número, por ejemplo «quince».", mes: "Ahora el mes. Dime el nombre, por ejemplo «mayo».", anio: "Ahora el año. Por ejemplo «mil novecientos sesenta»." };
  function bloqueSelectorFecha() {
    var y = new Date().getFullYear(), d = "", m = "", a = "", i;
    for (i = 1; i <= 31; i++) d += "<option value=" + i + ">" + i + "</option>";
    A.MESES.forEach(function (n, k) { m += "<option value=" + (k + 1) + ">" + n + "</option>"; });
    for (i = y; i >= 1900; i--) a += "<option value=" + i + ">" + i + "</option>";
    return '<div class="alerta" id="sel-fecha" data-hu="HU-002">' + ic("clock") + '<div><b class=t>Elige la fecha con los controles</b>Toca cada lista y elige. Son grandes para que sea más fácil.' +
      '<div class="sel-fila"><label>Día<select id="sel-dia" class="sel-grande"><option value="">Día</option>' + d + '</select></label><label>Mes<select id="sel-mes" class="sel-grande"><option value="">Mes</option>' + m +
      '</select></label><label>Año<select id="sel-anio" class="sel-grande"><option value="">Año</option>' + a + '</select></label></div><div class="acciones"><button class="btn btn-primary" data-acc="fecha-sel">Usar esta fecha</button></div></div></div>';
  }
  VISTAS.datos = function () {
    var D = DAT(), q = D[S.datoIdx], prev = S.datos[q.id], fecha = q.tipo === "fecha";
    ejemplo("Puedes decir: " + esc(q.ejemplo));
    var h = bannerConexion();
    h += '<p class="eyebrow m0">Dato ' + (S.datoIdx + 1) + " de " + D.length + "</p>";
    h += '<h2 class="pregunta" data-hu="HU-042">' + esc(q.pregunta) + '</h2><p class="ayuda" data-hu="HU-027">' + (fecha && S.fp ? PARTES_TXT[S.fp.fase] : esc(q.ayuda) + " Ejemplo: " + esc(q.ejemplo) + ".") + "</p>";
    h += '<p class="porque" data-hu="HU-016"><b>¿Por qué lo pido?</b> ' + esc(VT.PORQUE[q.id] || "Lo pido para preparar tu solicitud.") + " Se usa solo para preparar tu solicitud ante " + esc(actual().entidad) + ".</p>";
    if (prev && (prev.leido || prev.valor)) h += '<div class="alerta" data-hu="HU-032">' + ic("save") + "<div><b class=t>Ya tengo tu respuesta: " + (q.privado ? enmascarar(txtDato(q, prev)) : esc(txtDato(q, prev))) + '</b><div class="acciones"><button class="btn btn-outline" data-acc="dato-mantener">Mantener y continuar</button></div></div></div>';
    if (fecha) {
      h += '<div class="acciones-fila" data-hu="HU-002"><button class="btn btn-outline" type="button" data-acc="fp-toggle" aria-pressed="' + !!S.fp + '">' + ic("clock", 20) + "Decir la fecha por partes</button>" +
        '<button class="btn btn-outline" type="button" data-acc="despacio" aria-pressed="' + !!S.despacio + '">' + ic("clock", 20) + "Hablo despacio</button></div>";
      if (S.fp) {
        var f = S.fp;
        h += '<p class="fp-res" id="fp-res" data-hu="HU-002">Día: <b>' + (f.dia ? f.dia : "—") + "</b> · Mes: <b>" + (f.mes ? A.MESES[f.mes - 1] : "—") + "</b> · Año: <b>" + (f.anio ? f.anio : "—") + "</b></p>";
        if (f.pend) h += '<div class="alerta" role="status" data-nuevo data-hu="HU-002">' + ic("help") + "<div><b class=t>Entendí: «" + esc(f.pend.leido) + '»</b>¿Es correcto?<div class="acciones"><button class="btn btn-primary" type="button" data-fp="si" data-foco-btn>Sí, es correcto</button><button class="btn btn-outline" type="button" data-fp="no">No, repetir</button></div></div></div>';
      }
    }
    h += eco(S.ultimoDicho);
    if (q.tipo === "agencia") h += '<div class="opciones op-130">' + q.opciones.map(function (o) { return '<button class="opcion" data-agencia="' + esc(o) + '"><span><b>' + esc(o) + "</b></span></button>"; }).join("") + "</div>";
    else if (q.tipo === "opcion" || q.tipo === "sino") h += '<div class="opciones op-150" role="group" aria-label="' + esc(q.etiqueta) + '">' + opcionesDe(q).map(function (o) { return '<button class="opcion" data-opcion="' + esc(o.v) + '"><span><b>' + esc(o.t) + "</b></span></button>"; }).join("") + "</div>";
    if (S.msgDato) h += S.msgDato;
    if (fecha && S.datoIntentos >= 2) h += bloqueSelectorFecha();
    h += formRespuesta("Tu respuesta", q.tipo === "celular" ? "9 números" : q.tipo === "correo" ? "nombre@correo.com" : fecha && S.fp ? "Escribe esta parte" : "Escribe aquí", q.tipo === "celular" ? "tel" : q.tipo === "correo" ? "email" : "text");
    h += '<div class="alerta mt20" data-hu="HU-034">' + ic("arrow-r") + "<div><b class=t>Después: " + (S.datoIdx < D.length - 1 ? "tu siguiente dato" : "confirmar tus datos") + "</b>Yo te leeré cada dato antes de continuar.</div></div>";
    return h;
  };
  VISTAS.datos.hablar = function () {
    var q = DAT()[S.datoIdx];
    if (q.tipo === "fecha" && S.fp) return S.fp.pend ? "Entendí " + S.fp.pend.leido + ". ¿Es correcto? Di sí o no." : PARTES_TXT[S.fp.fase];
    return q.pregunta + " " + q.ayuda + " " + (VT.PORQUE[q.id] || "");
  };

  function resumenNarrado() { return DAT().map(function (q) { var v = S.datos[q.id] || {}; return q.etiqueta + ": " + (S.privado && q.privado ? "dato oculto" : A.leerValor(q, v)); }).join(". "); }
  var NUM = ["cero", "un", "dos", "tres", "cuatro", "cinco", "seis"];
  VISTAS.confirmacion = function () {
    var D = DAT();
    ejemplo("Di «sí» para confirmar el dato que te leí, o «corregir» para cambiarlo.");
    var todos = D.every(function (q) { return S.conf[q.id]; });
    var h = bannerConexion();
    h += '<h2 class="pregunta">Revisemos tus datos</h2><p class="ayuda">Confirma cada dato. Si algo está mal, corrígelo.</p>';
    h += '<ul class="resumen" data-hu="HU-028">' + D.map(function (q, i) {
      var ok = !!S.conf[q.id], v = S.datos[q.id] || {};
      var foco = !ok && i === D.map(function (x) { return !!S.conf[x.id]; }).indexOf(false);
      return '<li class="' + (ok ? "ok" : "") + '"><div><span class="k">' + esc(q.etiqueta) + '</span><span class="v">' + enmascarar(v.leido || v.valor || "—") + '</span></div><div class="acc">' +
        (ok ? '<span class="chip ok">' + ic("check", 18) + "Confirmado</span>" : '<button class="btn ' + (foco ? "btn-primary" : "btn-outline") + '" data-conf="' + q.id + '"' + (foco ? " data-foco-btn" : "") + ">Confirmar</button>") +
        '<button class="btn btn-outline" data-corr="' + i + '">Corregir</button></div></li>';
    }).join("") + "</ul>";
    h += '<div class="alerta" data-hu="HU-048">' + ic("speaker") + "<div><b class=t>Te leo cada dato en voz alta</b>Así confirmas sin tener que leer. Usa <b>Repetir</b> para escucharlos otra vez.</div></div>";
    h += '<div class="alerta" data-hu="HU-034">' + ic("arrow-r") + "<div><b class=t>Después: tu constancia</b>Se genera cuando confirmes los " + (NUM[D.length] || D.length) + " datos.</div></div>";
    h += '<div class="paso-acc"><button class="btn btn-primary" data-acc="emitir"' + (todos ? " data-foco-btn" : " disabled") + '>Generar mi constancia</button></div>';
    return h;
  };
  VISTAS.confirmacion.hablar = function () {
    var q = DAT().filter(function (x) { return !S.conf[x.id]; })[0];
    if (!q) return "Resumen de " + (actual().formal || actual().nombre) + ". " + resumenNarrado() + ". Todo confirmado. Toca Generar mi constancia.";
    var v = S.datos[q.id] || {};
    return q.etiqueta + ": " + (S.privado && q.privado ? "dato oculto en pantalla; para escucharlo apaga el modo Privado" : A.leerValor(q, v)) + ". ¿Es correcto?";
  };

  function codigo() {
    if (!S.codigo) { S.codigo = "VT-" + new Date().getFullYear() + "-" + String(Math.floor(Math.random() * 900000) + 100000); S.emitido = new Date().toISOString(); guardar(); }
    return S.codigo;
  }
  /* Historial: cada constancia generada queda guardada una sola vez (por código) en este equipo */
  function registrarHistorial() {
    if (!S.codigo || HIST.some(function (h) { return h.codigo === S.codigo; })) return;
    var t = actual(), d = S.datos || {};
    HIST.unshift({ id: "h" + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36), tramite: t.formal || t.nombre, tramiteId: t.id, entidad: t.entidad,
      codigo: S.codigo, fecha: S.emitido, estado: "Solicitud preparada",
      campos: DAT().map(function (q) { return { k: q.etCons || q.etiqueta, v: txtDato(q, d[q.id]), p: !!q.privado }; }) });
    escribir(KEY_H, HIST);
  }
  function sedeDe(t) { var a = S.datos.agencia; return a && a.valor ? "Agencia " + a.valor : "Canal oficial: " + t.canal; }
  VISTAS.constancia = function () {
    var t = actual(), c = codigo(), f = new Date(S.emitido);
    registrarHistorial();
    ejemplo("Guarda tu código. Lo necesitas para recordar lo que preparaste.", "Qué hacer ahora");
    var h = bannerConexion();
    h += '<h2 class="sr-only">Tu constancia</h2><div class="alerta ok" role="status" data-nuevo>' + ic("check-circle") + "<div><b class=t>¡Listo! Preparé tu solicitud</b>Esta constancia es solo de orientación.</div></div>";
    if (PR.on()) h += bloqueSus();
    h += '<div class="constancia" id="constancia" data-hu="HU-038"><header><img src="../assets/images/voztramite-horizontal-fondo-claro.svg" alt="VozTrámite" width="130" height="28" /><span class="codigo" data-hu="HU-016"><small>N.º de trámite</small>' + esc(c) + "</span></header><dl>" +
      "<dt>Trámite</dt><dd>" + esc(t.formal || t.nombre) + "</dd>" +
      "<dt>Entidad</dt><dd>" + esc(t.entidad) + "</dd>" +
      DAT().map(function (q) { var v = txtDato(q, S.datos[q.id]); return "<dt>" + esc(q.etCons || q.etiqueta) + "</dt><dd>" + (q.privado ? enmascarar(v) : esc(v)) + "</dd>"; }).join("") +
      (t.costo ? "<dt>Costo</dt><dd>" + costoTxt(t.costo) + "</dd>" : "") +
      (t.vigencia ? "<dt>Vigencia</dt><dd>" + esc(t.vigencia.t) + (t.vigencia.ref ? ' <span class="ref">referencial · confírmalo en gob.pe</span>' : "") + "</dd>" : "") +
      "<dt>Estado</dt><dd>Solicitud preparada</dd>" +
      "<dt>Sede</dt><dd>" + esc(sedeDe(t)) + "</dd>" +
      "<dt>Emitida</dt><dd>" + f.toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" }) + "</dd></dl>" +
      '<figure class="qr" data-hu="HU-038">' + qrSvg("VozTramite " + c) + "<figcaption>Código QR con tu n.º de trámite. Es solo de orientación.</figcaption></figure>" +
      '<p class="legal">Constancia de orientación de VozTrámite. No es un documento oficial ni indica que el trámite esté registrado ante ' + esc(t.entidad) + ".</p></div>";
    h += '<div class="alerta" data-hu="HU-034" id="que-sigue"><div class="fila-12">' + ic("arrow-r") + "<div><b class=t>" + (t.id === "renovar-dni" ? "Qué sigue" : "Qué llevar y qué hacer después") + "</b><ol style='margin:6px 0 0;padding-left:1.2rem'>" +
      t.que(S.datos).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol>" +
      '<p style="margin:10px 0 0">Canal oficial: <b>' + esc(t.canal) + "</b> (escríbelo en tu navegador).</p></div></div></div>";
    h += '<div class="paso-sec no-print"><button class="btn btn-outline" data-acc="copiar">Copiar código</button><button class="btn btn-ghost" data-acc="reiniciar">Empezar otro trámite</button></div>';
    h += '<div class="paso-acc no-print"><button class="btn btn-primary" data-acc="imprimir">' + ic("print") + 'Imprimir</button></div>';
    return h;
  };
  VISTAS.constancia.hablar = function () {
    return "Listo. Preparé tu solicitud. Tu código es " + codigo().split("").join(" ") + ". " + actual().hablarQue(S.datos);
  };

  /* Modo «Tengo una duda»: pregunta libre, con voz o teclado */
  function vistaDuda() {
    ejemplo("Por ejemplo: «¿Cuánto cuesta?» o «¿Qué es la vigencia?».");
    var h = bannerConexion();
    h += '<p class="eyebrow m0">Tengo una duda</p><h2 class="pregunta" data-hu="HU-030">¿Cuál es tu duda?</h2>';
    h += '<p class="ayuda">Escríbela o toca Hablar. No digas tus datos personales aquí.</p>';
    h += eco(S.ultimoDicho);
    h += bloqueRespuesta();
    h += formRespuesta("Tu pregunta", "Por ejemplo: ¿cuánto cuesta?", "text", true);
    h += '<div class="paso-acc"><button class="btn btn-primary" data-acc="duda-cerrar">Volver a mi trámite</button></div>';
    return h;
  }
  function abrirDuda() {
    PR.evento("ayuda");
    interactuo = true; modoDuda = true; RESP = null; A.cancelSpeech(); render(true);
    var r = $("#resp"); if (r) r.focus();
  }
  function cerrarDuda() { modoDuda = false; RESP = null; S.ultimoDicho = ""; render(true); }
  function preguntarLibre(texto) {
    var paso = S.step;
    RESP = { paso: paso, pendiente: true }; estado("procesando", "Pensando…"); render(true);
    A.preguntar(texto, { paso: paso, tramiteId: S.tramiteId || null }, { tramite: cf() }).then(function (r) {
      RESP = { paso: paso, texto: r.respuesta, ia: r.fuente === "ia" };
      estado("ok", "Respuesta lista"); render(true); hablar(r.respuesta);
    });
  }

  /* -------------------------------------------------------------- render */
  var ULTIMA_PANTALLA = "", ENVIO_TECLADO = false;
  function clavePantalla() { return [S.step, S.idFase, S.idIdx, S.datoIdx, S.corrigiendo, modoDuda, S.propuesta, S.variante].join("|"); }
  /* La acción principal del paso (.paso-acc) no flota sobre el contenido: se pasa a la zona inferior de la tarjeta, junto a Hablar y las herramientas */
  function moverAccionPrincipal() {
    var slot = $("#pie-acc"), body = $("#conv-body"); if (!slot || !body) return;
    slot.innerHTML = "";
    [].slice.call(body.querySelectorAll(".paso-acc")).forEach(function (pa) {
      while (pa.firstChild) slot.appendChild(pa.firstChild);
      pa.parentNode.removeChild(pa);
    });
    slot.hidden = !slot.children.length;
  }
  /* La barra fija de abajo (Hablar y herramientas) mide distinto según el ancho: se reserva ese espacio al desplazar */
  function medirPie() {
    var f = document.querySelector(".conv-foot"), px = f && f.offsetParent ? f.offsetHeight : 0;
    document.documentElement.style.setProperty("--conv-foot-h", px + "px");
  }
  window.addEventListener("resize", medirPie);
  /* Regla general: cada vez que aparece contenido nuevo o un aviso, se desplaza hasta mostrarlo y el foco va a la
   * siguiente acción principal o al encabezado nuevo (sin robar el foco a quien está escribiendo en #resp). */
  function revelar() {
    var body = $("#conv-body"), clave = clavePantalla(), nueva = clave !== ULTIMA_PANTALLA;
    ULTIMA_PANTALLA = clave;
    if (!body || vistaActual !== "tramite") return;
    var enviado = ENVIO_TECLADO; ENVIO_TECLADO = false;
    var nuevo = body.querySelector("[data-nuevo]"), boton = body.querySelector("[data-foco-btn]") || $("#pie-acc [data-foco-btn]"), cab = body.querySelector(".pregunta");
    if (!nueva && !nuevo && !boton) return;                     // misma pantalla y nada nuevo: no se mueve nada
    var po = body.querySelector(".paso-ok"), meta = nueva ? (nuevo || po || cab || body.firstElementChild) : (nuevo || boton);
    var destino = boton || (enviado && $("#resp")) || (nueva ? (cab || body) : null);
    desplazarA(body, meta, nueva);
    if (destino) {
      if (!/^(BUTTON|INPUT|A|TEXTAREA)$/.test(destino.tagName) && !destino.hasAttribute("tabindex")) destino.setAttribute("tabindex", "-1");
      try { destino.focus({ preventScroll: true }); } catch (e) { /* nada */ }
    }
  }
  function desplazarA(body, el, alInicio) {
    if (!el) return;
    var sc = getComputedStyle(body).overflowY === "auto" || getComputedStyle(body).overflowY === "scroll";
    if (sc) {   // desktop: la conversación se desplaza dentro de su tarjeta
      var cb = body.getBoundingClientRect(), eb = el.getBoundingClientRect();
      if (alInicio || eb.top < cb.top) body.scrollTop += eb.top - cb.top - 12;
      else if (eb.bottom > cb.bottom) body.scrollTop += eb.bottom - cb.bottom + 12;
    } else {    // tablet y móvil: se desplaza la página (scroll-behavior lo apaga con movimiento reducido o modo ligero)
      el.scrollIntoView({ block: alInicio ? "start" : "nearest", behavior: "auto" });
    }
  }
  /* pasivo = true: re-pintado sin que la persona haya hecho nada nuevo (cambió la señal, un interruptor…): no se mueve el foco */
  function render(sinVoz, pasivo) {
    var ae = document.activeElement, enResp = (ae && ae.id === "resp" && !ENVIO_TECLADO) ? { v: ae.value, s: ae.selectionStart } : null;
    pintarProgreso();
    var v = VISTAS[S.step];
    $("#conv-body").innerHTML = prefijoPantalla() + (modoDuda ? vistaDuda() : v());
    moverAccionPrincipal();
    var ba = $("#btn-atras"); if (ba) ba.hidden = modoDuda || ["requisitos", "identidad", "datos", "confirmacion"].indexOf(S.step) < 0;
    var ix = idxPaso(S.step); if (ix > (S.maxPaso || 0)) S.maxPaso = ix;
    var btn = $("#btn-hablar"), txt = $("#btn-hablar-txt");
    btn.hidden = false;
    if (S.step === "constancia") { txt.textContent = "Escuchar resumen"; btn.setAttribute("aria-pressed", "false"); }
    else if (S.step === "requisitos" || (S.step === "identidad" && (S.idFase === "intro" || S.idFase === "ok"))) { txt.textContent = "Hablar"; }
    else txt.textContent = "Hablar";
    var sinVozPosible = !vozPosible() || CONN.nivel === "sin";
    btn.disabled = sinVozPosible && S.step !== "constancia";
    var pie = $(".conv-foot"); if (pie) pie.classList.toggle("sin-voz", btn.disabled);
    if (btn.disabled) {
      txt.textContent = "Hablar (no disponible)";
      var sinRed = A.soportaVoz && !A.enArchivo;   // la voz existe pero no hay señal; si no, el navegador o el archivo no la permiten
      estado("sin", sinRed ? "Sin señal" : "Voz no disponible", !A.soportaVoz ? "Tu navegador no tiene voz: usa el teclado" : A.enArchivo ? "Abre desde un servidor para usar la voz: usa el teclado" : "Sin señal: usa el teclado");
    }
    else estado("listo", "Listo para escucharte");
    $("#t-teclado").setAttribute("aria-pressed", String(!!S.teclado));
    $("#sw-privado").checked = S.privado;
    $("#t-ayuda").setAttribute("aria-pressed", String(AYUDA_K === clavePantalla()));
    pintarEntendiendo(); pintarContinuar(); pintarGuardado(); medirPie(); registrarPantalla();
    if (enResp && $("#resp")) { var r = $("#resp"); r.value = enResp.v; try { r.focus({ preventScroll: true }); r.setSelectionRange(enResp.s, enResp.s); } catch (e) { /* nada */ } ULTIMA_PANTALLA = clavePantalla(); }
    else if (pasivo) ULTIMA_PANTALLA = clavePantalla();
    else revelar();
    if (!sinVoz && !modoDuda) { var h = v.hablar; hablar(typeof h === "function" ? h() : h); }
  }

  /* ------------------------------------ pasos en el historial del navegador (HE-03) */
  function snapNav() { return { vt: 1, k: clavePantalla(), step: S.step, idFase: S.idFase, idIdx: S.idIdx, datoIdx: S.datoIdx, corrigiendo: S.corrigiendo, propuesta: S.propuesta, variante: S.variante, duda: modoDuda }; }
  function registrarPantalla() {
    if (vistaActual !== "tramite" || !history.pushState) return;
    try {
      var st = history.state, k = clavePantalla();
      if (!st || !st.vt) history.replaceState(snapNav(), "", location.href);
      else if (st.k !== k) history.pushState(snapNav(), "", location.href);
    } catch (e) { /* sin historial */ }
  }
  window.addEventListener("popstate", function (ev) {
    var st = ev.state; if (!st || !st.vt) return;
    if (idxPaso(st.step) > (S.maxPaso || 0) || (st.step === "constancia" && !S.codigo)) { return; }   // no se salta pasos que no se hicieron
    S.step = st.step; S.idFase = st.idFase; S.idIdx = st.idIdx; S.datoIdx = st.datoIdx; S.corrigiendo = st.corrigiendo;
    S.propuesta = !!(st.propuesta && S.tramiteId); S.variante = st.variante; S.fp = null; S.msgDato = ""; S.idIntentos = 0; S.datoIntentos = 0;
    modoDuda = !!st.duda; RESP = null; AVISO = null; PASO_OK = null; AYUDA_K = null; guardar(); render(true);
  });
  /* «Atrás» dentro del trámite: vuelve a la pregunta anterior sin perder lo respondido */
  function atrasInterno() {
    var i = idxPaso(S.step); PASO_OK = null;
    if (modoDuda) { cerrarDuda(); return; }
    if (S.step === "identidad") {
      var idc = actual().identidad || {};
      if (idc.modo === "info") { if (S.idFase === "ok") { S.idFase = "intro"; S.idInfo = null; guardar(); render(true); } else irA("requisitos"); return; }
      if (S.idFase === "intro") { irA("requisitos"); return; }
      if (S.idFase === "ok") { S.idFase = "preg"; S.idIdx = 1; S.idIntentos = 0; guardar(); render(); return; }
      if (S.idIdx > 0) { S.idIdx--; S.idFase = "preg"; S.idIntentos = 0; S.ultimoDicho = ""; guardar(); render(); return; }
      S.idFase = "intro"; S.idIntentos = 0; S.ultimoDicho = ""; guardar(); render(); return;
    }
    if (S.step === "datos") {
      if (S.corrigiendo != null) { S.corrigiendo = null; irA("confirmacion"); return; }
      if (S.datoIdx > 0) { S.datoIdx--; S.msgDato = ""; S.datoIntentos = 0; S.fp = null; S.ultimoDicho = ""; guardar(); render(); return; }
      irA("identidad"); return;
    }
    if (S.step === "confirmacion") { S.datoIdx = DAT().length - 1; S.msgDato = ""; irA("datos"); return; }
    if (i > 0) irA(PASOS[i - 1].id);
  }

  /* ----------------------------------------------------- manejo de respuestas */
  /* Aviso «Paso completado» (HU-025) y explicación «¿Qué hago aquí?» (M4) al inicio de la conversación */
  function prefijoPantalla() {
    var h = "";
    if (PASO_OK && PASO_OK.paso === S.step && !modoDuda) h += '<p class="paso-ok" role="status" data-hu="HU-025">' + ic("check-circle", 18) + esc(PASO_OK.t) + "</p>";
    if (AYUDA_K === clavePantalla()) h += '<div class="alerta" role="status" id="ayuda-paso" data-nuevo data-hu="HU-034">' + ic("help") + "<div><b class=t>¿Qué hago aquí?</b>" + esc(textoAyudaPaso()) + '<div class="acciones"><button class="btn btn-outline" type="button" data-acc="ayuda-cerrar">Entendido</button></div></div></div>';
    return h;
  }
  function textoAyudaPaso() {
    var t = actual();
    if (modoDuda) return "Escribe o di tu duda y te respondo. Cuando termines, toca «Volver a mi trámite».";
    switch (S.step) {
      case "tramite": return "Elige el trámite que necesitas: dilo con tus palabras o toca una tarjeta. Después te mostraré qué necesitas.";
      case "requisitos": return "Aquí ves qué debes tener a la mano. Marca lo que ya tienes y toca Continuar. Si te falta algo, puedes seguir y volver después.";
      case "identidad":
        if (S.idFase === "intro") return "Esta es una verificación simulada. Te haré 2 preguntas con datos de ejemplo (Rosa y Cusco). Toca «Entendido, empezar».";
        if (S.idFase === "ok") return "Tu identidad quedó verificada. Toca Continuar para responder tus datos.";
        return "Responde la pregunta con tu voz o escribiendo. Es una demostración: usa el ejemplo. Tienes 2 intentos y puedes tocar Atrás.";
      case "datos": var q = DAT()[S.datoIdx]; return "Responde esta pregunta con tu voz o escribiendo. " + q.ayuda + " Ejemplo: " + String(q.ejemplo).replace(/[«»]/g, "") + ". Si te equivocas, puedes tocar Atrás.";
      case "confirmacion": return "Revisa cada dato. Toca Confirmar si está bien o Corregir para cambiarlo. Cuando confirmes todos, genera tu constancia.";
      default: return "Esta es tu constancia. Puedes imprimirla o copiar tu código, y seguir los pasos de «Qué sigue».";
    }
  }
  function abrirAyudaPaso() {
    PR.evento("ayuda"); interactuo = true;
    if (AYUDA_K === clavePantalla()) { AYUDA_K = null; render(true, true); return; }
    AYUDA_K = clavePantalla(); render(true); hablar(textoAyudaPaso());
  }
  /* Órdenes por voz que valen en cualquier paso (HU-013, HU-034, HU-047). Devuelve true si la orden se atendió */
  function comandoVoz(texto) {
    var n = A.norm(texto), w = n ? n.split(" ").length : 0;
    if (/^(por favor )?(repit|repet)\w*( la pregunta| la instruccion| eso| otra vez)?$/.test(n) || /^escuch\w* de nuevo$/.test(n)) { var v = VISTAS[S.step].hablar; A.speak(typeof v === "function" ? v() : v); return true; }
    if (/^(ayuda|que (debo|tengo que|puedo|hago)( hacer)?( ahora| aqui)?|que hago aqui)$/.test(n)) { if (AYUDA_K !== clavePantalla()) abrirAyudaPaso(); return true; }
    if (/^(atras|volver|volver atras|regresar|vuelve)$/.test(n)) { atrasInterno(); return true; }
    if (w >= 2 && /^(que es|que significa|explicame|explica|dime que es)\b/.test(n)) { modoDuda = true; RESP = null; preguntarLibre(texto); return true; }
    return false;
  }
  function procesar(texto, via) {
    if (via) PR.evento(via);   // modo prueba: voz o teclado
    S.ultimoDicho = texto; setEco(texto); vozFallo = null;
    if (CONN.nivel === "sin") { S.cola.push({ paso: S.step, t: Date.now() }); toast("Guardado en este equipo. Seguimos cuando vuelva la señal."); }
    if (modoDuda) { preguntarLibre(texto); return; }
    if (comandoVoz(texto)) return;
    estado("procesando", "Procesando tu respuesta");
    var fn = MANEJA[S.step];
    if (fn) fn(texto);
  }

  var MANEJA = {};
  /* Paso «tramite»: la IA (si está conectada) solo ve esta frase y el id del trámite ya elegido; nada más */
  MANEJA.tramite = function (texto) {
    var t0 = tr();
    if (t0 && t0.variantes && !S.variante) {
      var vv = A.interpretarVariante(texto, t0);
      if (vv) { elegirVariante(vv.id, texto); return; }
    }
    // Con un trámite ya propuesto: «sí», «continuar», «correcto», «dale» avanzan; «no» u «otro» vuelven a la lista
    if (S.propuesta && t0 && t0.activo && !(t0.variantes && !S.variante)) {
      var otro = A.interpretarTramite(texto).tramite, n = A.norm(texto);
      if (!otro || otro.id === t0.id) {
        if (A.esSi(texto) || /(^| )(continu|siguiente|adelante|avanz|segui)/.test(n)) { continuar(); return; }
        if (A.esNo(texto) || /(^| )otr[oa]s?( |$)/.test(n)) { rechazarPropuesta(false); return; }
      }
    }
    RESP = null;
    A.ask(texto, { paso: "tramite", tramiteId: S.tramiteId || null }).then(function (r) {
      var t = r.tramite, ia = r.fuente === "ia" && r.respuesta;
      if (ia) RESP = { paso: "tramite", texto: r.respuesta, ia: true, eligio: r.tramiteIA && t ? t.id : null };
      if (!t) {
        S.propuesta = false;
        if (ia) { S.msgTramite = ""; estado("ok", "Respuesta lista"); guardar(); render(true); hablar(r.respuesta); return; }
        S.msgTramite = '<div class="alerta err" role="status" data-nuevo data-hu="HU-030">' + ic("x-circle") + "<div><b class=t>No te entendí</b>Prueba diciendo «quiero renovar mi DNI» o elige uno de la lista.</div></div>";
        estado("error", "No te entendí"); guardar(); render(true); hablar("No te entendí. Prueba diciendo: quiero renovar mi DNI."); return;
      }
      elegirTramite(t, texto, { hablar: ia ? r.respuesta : null, ia: !!r.tramiteIA, motivo: r.motivo });
    });
  };

  /* Reinicia el avance cuando se cambia de trámite */
  function limpiarFlujo() {
    S.variante = null; S.req = []; S.reqTodos = false; S.idFase = "intro"; S.idIdx = 0; S.idIntentos = 0; S.idInfo = null;
    S.datoIdx = 0; S.datos = {}; S.datoIntentos = 0; S.conf = {}; S.confIdx = 0; S.corrigiendo = null; S.codigo = null; S.emitido = null; S.msgDato = ""; S.ultimoDicho = "";
    S.idOrden = ordenId(); S.idPista = false; S.fp = null; S.maxPaso = 0;
  }
  /* Confirmación arriba: «Entendí «X» porque dijiste “…”» (o «según la IA»), con «Sí, continuar» como botón principal */
  function msgEntendi() {
    var t = tr(), c = cf(), falta = t.variantes && !S.variante, nombre = falta ? t.nombre : c.formal, ia = S.via === "ia";
    var titulo = S.via === "clic" ? "Elegiste: «" + esc(nombre) + "»"
      : "Entendí «" + esc(nombre) + "»" + (ia ? ' <span class="por-ia">(según la IA)</span>' : (S.motivo ? " porque dijiste “" + esc(S.motivo) + "”" : ""));
    return '<div class="alerta ok" role="status" data-nuevo data-hu="HU-015">' + ic("check-circle") + "<div><b class=t>" + titulo + "</b>" + esc(falta ? t.simple : c.simple) +
      (ia ? '<small class="ia-tag">' + ic("sparkles", 16) + "Interpretado con IA · puede equivocarse</small>" : "") +
      (falta ? "" : ' <div class="acciones"><button class="btn btn-outline" type="button" data-acc="otro-tramite">No, elegir otro</button></div><div class="paso-acc"><button class="btn btn-primary" type="button" data-acc="continuar" data-foco-btn>Sí, continuar</button></div>') + "</div></div>";
  }
  /* Por voz o texto libre: el trámite queda propuesto y se pide confirmación (arriba, sin desplazarse) */
  function elegirTramite(t, dicho, o) {
    o = o || {};
    if (!t.activo) {
      S.msgTramite = '<div class="alerta warn" role="status" data-nuevo>' + ic("info") + "<div><b class=t>Entendí «" + esc(t.nombre) + "»</b>" + esc(t.simple) + " Por ahora están listos: DNI, antecedentes, RUC y licencia.</div></div>";
      S.tramiteId = null; S.propuesta = false; estado("ok", "Entendí tu pedido"); guardar(); render(true); hablar("Entendí: " + t.nombre + ". Por ahora están listos: DNI, antecedentes, RUC y licencia."); return;
    }
    if (S.tramiteId !== t.id) { limpiarFlujo(); S.step = "tramite"; }
    S.tramiteId = t.id; S.propuesta = true; S.verLista = false; S.msgTramite = ""; S.via = o.ia ? "ia" : "texto"; S.motivo = o.motivo || ""; PR.tramite(t.id, t.formal || t.nombre);
    if (t.variantes && dicho) { var v = A.interpretarVariante(dicho, t); if (v) S.variante = v.id; }
    estado("ok", "Entendí tu pedido"); guardar(); render(true);
    var c = cf();
    if (o.hablar) hablar(o.hablar);
    else if (t.variantes && !S.variante) hablar("Entendí: " + t.nombre + ". " + t.variantePregunta);
    else hablar("Entendí: " + c.formal + ". " + c.simple + " ¿Continuamos? Di sí para continuar o no para elegir otro.");
  }
  /* Toque o clic en una tarjeta: elección explícita. Va directo a Requisitos con un aviso «Elegiste: …» (sin pedir confirmación) */
  function elegirDirecto(t, o) {
    o = o || {};
    if (!t.activo) { elegirTramite(t, null); return; }
    if (o.desdeInicio && S.tramiteId === t.id) return;      // ya estaba en este trámite: se conserva el avance
    if (S.tramiteId !== t.id) limpiarFlujo();
    S.tramiteId = t.id; S.propuesta = false; S.verLista = false; S.msgTramite = ""; S.via = "clic"; S.motivo = ""; RESP = null; modoDuda = false; PR.tramite(t.id, t.formal || t.nombre);
    if (t.variantes && !S.variante) {                       // antecedentes: antes de seguir pregunta si es policial o penal
      S.step = "tramite"; S.propuesta = true; estado("ok", "Elegiste un trámite"); guardar(); render(true);
      if (!o.silencio) hablar("Elegiste: " + t.nombre + ". " + t.variantePregunta);
      return;
    }
    iraRequisitos(o.silencio);
  }
  function iraRequisitos(silencio) {
    var c = cf();
    AVISO = { paso: "requisitos", t: "Elegiste: " + c.formal };
    S.step = "requisitos"; S.propuesta = false; guardar(); estado("ok", "Elegiste un trámite"); render(true);
    if (!silencio) { var h = VISTAS.requisitos.hablar; hablar("Elegiste: " + c.formal + ". " + (typeof h === "function" ? h() : h)); }
  }
  function continuar() {
    var i = PASOS.map(function (p) { return p.id; }).indexOf(S.step);
    if (S.step === "tramite" && (!S.tramiteId || (tr().variantes && !S.variante))) return;
    S.msgTramite = ""; irA(PASOS[Math.min(i + 1, PASOS.length - 1)].id);
  }
  /* «No, elegir otro» / «No es lo que quise decir»: vuelve a la lista sin elegir ningún trámite */
  function rechazarPropuesta(porIA) {
    if (porIA && RESP && RESP.ia && RESP.voto == null) votarIA("no");
    limpiarFlujo(); S.tramiteId = null; S.propuesta = false; S.verLista = false; S.msgTramite = ""; S.motivo = ""; RESP = null; S.ultimoDicho = ""; AVISO = null;
    estado("listo", "Listo para escucharte"); guardar(); render(true);
    hablar("Muy bien. Elige otro trámite de la lista o dímelo con tus palabras.");
  }
  function elegirVariante(id, dicho) {
    S.variante = id; S.motivo = ""; S.verLista = false;
    if (!dicho) { S.via = "clic"; iraRequisitos(); return; }  // botón: elección explícita, directo a Requisitos
    var d = String(dicho).trim(); S.via = "texto"; S.motivo = d.length <= 40 ? d : ""; S.propuesta = true;
    estado("ok", "Entendí tu pedido"); guardar(); render(true);
    var c = cf(); hablar("Entendí: " + c.formal + ". " + c.simple + " ¿Continuamos? Di sí para continuar o no para elegir otro.");
  }

  MANEJA.requisitos = function (texto) {
    if (A.esSi(texto) || /continu|siguiente|listo/.test(A.norm(texto))) irA("identidad"); else { estado("error", "No te entendí"); hablar("Di continuar cuando estés listo."); }
  };

  MANEJA.identidad = function (texto) {
    var idc = actual().identidad || {};
    if (idc.modo === "info") {
      if (S.idFase === "ok") { irA("datos"); return; }
      var rs = A.parseSiNo(texto);
      if (!rs) { estado("error", "No te entendí"); toast("Responde «sí» o «no»."); hablar("Responde sí o no."); return; }
      S.idInfo = rs.valor; S.idFase = "ok"; S.ultimoDicho = ""; guardar(); render(true); estado("ok", "Respuesta entendida"); hablar(rs.valor === "si" ? idc.si : idc.no);
      return;
    }
    if (S.idFase === "intro") { if (A.esSi(texto) || /empez|continu|vamos/.test(A.norm(texto))) { S.idFase = "preg"; guardar(); render(); } return; }
    if (S.idFase === "ok") { irA("datos"); return; }
    var q = VT.PREGUNTAS_ID[S.idOrden[S.idIdx]];
    if (A.coincide(texto, q.ok)) {
      S.idIntentos = 0; S.ultimoDicho = "";
      if (S.idIdx >= 1) { S.idFase = "ok"; guardar(); render(true); estado("ok", "Identidad verificada"); hablar("Listo, tu identidad quedó verificada."); }
      else { S.idIdx++; S.idFase = "preg"; guardar(); render(); }
    } else {
      S.idIntentos++;
      S.idFase = S.idIntentos >= 2 ? "bloqueo" : "error";
      guardar(); render(true); estado("error", "No coincide");
      hablar(S.idFase === "bloqueo" ? "No pude verificar esa respuesta. Elige cómo seguir." : "Esa respuesta no coincide. Te queda un intento.");
    }
  };

  /* Datos: cada tipo de pregunta (fecha, celular, agencia, opcion, sino, correo) se interpreta con su parser */
  function falloDato(q, msg) {
    S.datoIntentos++;
    S.msgDato = '<div class="alerta err" role="status" data-nuevo data-hu="HU-030">' + ic("x-circle") + "<div><b class=t>No te entendí</b>" + esc(msg) + (S.datoIntentos >= 2 ? " Si prefieres, usa el teclado" + (q.tipo === "fecha" ? " o los controles grandes." : ".") : "") + '<div class="acciones"><button class="btn btn-outline" data-acc="repetir">Repetir pregunta</button><button class="btn btn-outline" data-acc="teclado">Escribir en vez de hablar</button></div></div></div>';
    if (S.datoIntentos >= 2) S.teclado = true;
    guardar(); render(true); estado("error", "No te entendí"); hablar("No te entendí. " + msg);
  }
  /* Dictado de la fecha en partes: día → mes → año, cada una confirmada (HU-002 CA-02) */
  function manejaParte(q, texto) {
    var f = S.fp;
    var entero = A.diagnosticarFecha(texto);
    if (entero.ok) { S.fp = null; guardarDato(q, { valor: entero.fecha.iso, leido: entero.fecha.leido }); return; }
    if (f.pend) {
      if (A.esSi(texto)) { f[f.pend.parte] = f.pend.v; f.pend = null; S.datoIntentos = 0; S.msgDato = ""; S.ultimoDicho = "";
        if (f.fase === "dia") f.fase = "mes"; else if (f.fase === "mes") f.fase = "anio";
        else { var r = A.validarFecha(f.dia, f.mes, f.anio);
          if (r.ok) { S.fp = null; guardarDato(q, { valor: r.fecha.iso, leido: r.fecha.leido }); return; }
          S.fp = { fase: r.causa === "no-existe" ? "dia" : "anio" }; falloDato(q, r.msg); return; }
        guardar(); render(true); hablar(PARTES_TXT[f.fase]); estado("ok", "Parte entendida"); return; }
      if (A.esNo(texto)) { f.pend = null; guardar(); render(true); hablar("Está bien. " + PARTES_TXT[f.fase]); return; }
    }
    var pr = A.parseParteFecha(f.fase, texto);
    if (!pr) { falloDato(q, PARTES_TXT[f.fase]); return; }
    f.pend = { parte: f.fase, v: f.fase === "dia" ? pr.valor : pr.valor, leido: pr.leido }; S.msgDato = ""; guardar(); render(true);
    hablar("Entendí " + pr.leido + ". ¿Es correcto? Di sí o no."); estado("ok", "Respuesta entendida");
  }
  /* Datos: cada tipo de pregunta (fecha, celular, agencia, opcion, sino, correo) se interpreta con su parser */
  MANEJA.datos = function (texto) {
    var q = DAT()[S.datoIdx];
    if (q.tipo === "fecha" && S.fp) { manejaParte(q, texto); return; }
    var r = A.parsePregunta(q, texto);
    if (!r) {
      var msg = { fecha: "Dime día, mes y año, por ejemplo «15 de mayo de 1960».", celular: "Necesito 9 números que empiecen con 9.",
        correo: "Dime tu correo así: «rosa punto quispe arroba gmail punto com».", sino: "Responde sí o no." }[q.tipo] || "Prueba con una de las opciones.";
      if (q.tipo === "fecha") msg = A.diagnosticarFecha(texto).msg;   // HE-11: dice por qué no sirve la fecha
      falloDato(q, msg); return;
    }
    guardarDato(q, r);
  };
  function guardarDato(q, r) {
    var D = DAT();
    S.datos[q.id] = r; S.datoIntentos = 0; S.msgDato = ""; S.ultimoDicho = ""; S.fp = null; delete S.conf[q.id];
    var volver = S.corrigiendo != null;
    if (volver) { S.corrigiendo = null; guardar(); irA("confirmacion"); hablar("Entendí: " + (S.privado && q.privado ? "dato oculto" : A.leerValor(q, r)) + ". Corregido."); return; }
    if (S.datoIdx < D.length - 1) { S.datoIdx++; guardar(); render(); estado("ok", "Respuesta entendida"); }
    else { guardar(); irA("confirmacion"); }
  }

  MANEJA.confirmacion = function (texto) {
    var q = DAT().filter(function (x) { return !S.conf[x.id]; })[0];
    if (!q) { if (A.esSi(texto)) emitir(); return; }
    if (A.esSi(texto)) confirmarDato(q.id);
    else if (A.esNo(texto)) corregir(DAT().indexOf(q));
    else { estado("error", "No te entendí"); hablar("Di sí para confirmar o corregir para cambiarlo."); }
  };
  function confirmarDato(id) { S.conf[id] = true; guardar(); render(false); }
  function corregir(i) { S.corrigiendo = i; S.datoIdx = i; S.ultimoDicho = ""; S.msgDato = ""; irA("datos"); }
  function emitir() {
    codigo(); registrarHistorial();
    if (PR.on()) { var t = actual(); PR.tramite(t.id, t.formal || t.nombre); PR.paso(6); PR.finalizar(true); }   // modo prueba: llegó a la constancia
    irA("constancia"); senalSonora();
  }
  /* Señal sonora corta al emitir la constancia (HU-048 CA-03); se respeta el interruptor de voz */
  function senalSonora() {
    if (!S.voz) return;
    try {
      var C = global.AudioContext || global.webkitAudioContext; if (!C) return;
      var c = new C(), o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + 0.25); setTimeout(function () { try { c.close(); } catch (e) { /* nada */ } }, 700);
    } catch (e) { /* sin audio */ }
  }

  /* ----------------------------------------------------------------- voz */
  var escuchando = false, probando = false;
  function alternarEscucha() {
    interactuo = true;
    if (S.step === "constancia") { A.speak(VISTAS.constancia.hablar()); return; }
    var btn = $("#btn-hablar"), txt = $("#btn-hablar-txt");
    if (escuchando) { A.stopListen(); return; }
    if (probando) A.abortListen();
    vozFallo = null; quitarAvisoVoz();
    escuchando = true; btn.setAttribute("aria-pressed", "true"); txt.textContent = "Terminar de hablar";
    ondas(true);
    A.listen({
      lento: !!S.despacio,
      onParcial: setEco,
      onPidiendo: function () {
        // Antes de que el navegador pregunte, se explica para qué se usa el micrófono
        estado("procesando", "Esperando tu permiso");
        var slot = $("#conv-body"), div = document.createElement("div");
        div.className = "alerta"; div.id = "aviso-permiso"; div.setAttribute("role", "status"); div.setAttribute("data-hu", "HU-016");
        div.innerHTML = ic("mic") + "<div><b class=t>Necesito tu micrófono solo mientras tocas Hablar</b>Tu navegador te lo va a preguntar: elige Permitir. No guardo ningún audio.</div>";
        slot.insertBefore(div, slot.firstChild);
      },
      onInicio: function () { quitarAvisoVoz(); estado("escuchando", "Escuchando"); }
    }).then(function (r) { fin(); procesar(r.texto, "voz"); })
      .catch(function (e) { fin(); falloVoz(e && e.codigo, e && e.veces); });
    function fin() { escuchando = false; quitarAvisoVoz(); btn.setAttribute("aria-pressed", "false"); txt.textContent = "Hablar"; ondas(false); }
  }
  function quitarAvisoVoz() { var a = $("#aviso-permiso"); if (a) a.remove(); }
  function falloVoz(c, veces) {
    if (c === "cancelado") { estado("listo", "Listo para escucharte"); return; }
    if (c === "no-escuche" && veces >= 2) c = "no-escuche-2";   // dos silencios seguidos: se sugiere el teclado
    var m = A.mensajeVoz(c);
    vozFallo = c;
    if (c !== "no-escuche") S.teclado = true;
    guardar(); render(true);
    estado("error", c === "no-escuche" || c === "no-escuche-2" ? m.t : "Voz no disponible");
    hablar(m.d);
  }

  /* --------------------------------------------------------- eventos (delegados) */
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-acc],[data-tramite],[data-agencia],[data-conf],[data-corr],[data-term],[data-conn],[data-req],[data-variante],[data-opcion],[data-idsino],[data-empezar],[data-voto],[data-fp]");
    if (!el) return;
    interactuo = true; RETO = false;
    ENVIO_TECLADO = false;
    if (el.hasAttribute("data-tramite")) { elegirDirecto(VT.TRAMITES.filter(function (t) { return t.id === el.getAttribute("data-tramite"); })[0]); return; }
    if (el.hasAttribute("data-empezar")) { elegirDirecto(VT.TRAMITES.filter(function (t) { return t.id === el.getAttribute("data-empezar"); })[0], { silencio: true, desdeInicio: true }); return; }
    if (el.hasAttribute("data-variante")) { elegirVariante(el.getAttribute("data-variante")); return; }
    if (el.hasAttribute("data-fp")) { MANEJA.datos(el.getAttribute("data-fp")); return; }
    if (el.hasAttribute("data-voto")) { votarIA(el.getAttribute("data-voto")); return; }
    if (el.hasAttribute("data-idsino")) { MANEJA.identidad(el.getAttribute("data-idsino")); return; }
    if (el.hasAttribute("data-opcion")) {
      var qd = DAT()[S.datoIdx], ov = el.getAttribute("data-opcion"), op = opcionesDe(qd).filter(function (o) { return o.v === ov; })[0];
      if (op) guardarDato(qd, { valor: op.v, leido: op.t });
      return;
    }
    if (el.hasAttribute("data-agencia")) { MANEJA.datos(el.getAttribute("data-agencia")); return; }
    if (el.hasAttribute("data-conf")) { confirmarDato(el.getAttribute("data-conf")); return; }
    if (el.hasAttribute("data-corr")) { corregir(+el.getAttribute("data-corr")); return; }
    if (el.hasAttribute("data-conn")) { var n = el.getAttribute("data-conn"); CONN.origen = "manual"; setConn(n, "manual"); return; }
    if (el.hasAttribute("data-term")) {
      var slot = $("#slot-termino"); if (slot) { slot.innerHTML = terminoInfo(el.getAttribute("data-term")); var info = $("#info-termino"); if (info) { info.setAttribute("tabindex", "-1"); info.focus(); } hablar($("#info-termino") ? $("#info-termino").textContent : ""); }
      return;
    }
    if (el.hasAttribute("data-req")) return; // lo maneja "change"
    var a = el.getAttribute("data-acc");
    var acciones = {
      "ligero-si": function () { setLigero(true); toast("Modo ligero activado."); render(true, true); },
      "ligero-no": function () { CONN.ligeroRechazado = true; render(true, true); },
      "req-todos": function () { S.reqTodos = true; guardar(); render(true, true); },
      "ver-otros": function () { S.verLista = !S.verLista; guardar(); render(true, true); var b = $('[data-acc="ver-otros"]'); if (b) b.focus(); },
      "otro-tramite": function () { rechazarPropuesta(false); },
      "ia-no-quise": function () { rechazarPropuesta(true); },
      "ia-aviso-cerrar": function () { escribir(KEY_IA_AVISO, { visto: true }); var b = $(".alerta [data-acc='ia-aviso-cerrar']"); if (b) { var al = b.closest(".alerta"); al.remove(); } var f = $("[data-voto]"); if (f) f.focus(); },
      "cerrar-termino": function () { var s = $("#slot-termino"); if (s) s.innerHTML = ""; },
      "continuar": continuar,
      "atras": atrasInterno,
      "salir": function () { guardar(); location.hash = "#/inicio"; toast("Guardé tu avance. Puedes continuar cuando quieras."); },
      "dato-mantener": function () {
        var D = DAT();
        if (S.corrigiendo != null) { S.corrigiendo = null; irA("confirmacion"); return; }
        if (S.datoIdx < D.length - 1) { S.datoIdx++; S.msgDato = ""; S.datoIntentos = 0; S.fp = null; guardar(); render(); } else irA("confirmacion");
      },
      "fp-toggle": function () { S.fp = S.fp ? null : { fase: "dia" }; S.msgDato = ""; guardar(); render(true); if (S.fp) hablar(PARTES_TXT.dia); },
      "despacio": function () { S.despacio = !S.despacio; aplicarPrefs(); guardar(); render(true, true); toast(S.despacio ? "Modo «Hablo despacio»: espero hasta 6 segundos de silencio." : "Modo «Hablo despacio» apagado."); },
      "fecha-sel": function () {
        var d = +$("#sel-dia").value, m = +$("#sel-mes").value, y = +$("#sel-anio").value, q = DAT()[S.datoIdx];
        if (!d || !m || !y) { S.msgDato = '<div class="alerta err" role="status" data-nuevo>' + ic("x-circle") + "<div><b class=t>Falta una parte</b>Elige el día, el mes y el año.</div></div>"; guardar(); render(true); return; }
        var r = A.validarFecha(d, m, y);
        if (!r.ok) { S.msgDato = '<div class="alerta err" role="status" data-nuevo>' + ic("x-circle") + "<div><b class=t>Revisa la fecha</b>" + esc(r.msg) + "</div></div>"; guardar(); render(true); return; }
        guardarDato(q, { valor: r.fecha.iso, leido: r.fecha.leido });
      },
      "ayuda-cerrar": function () { AYUDA_K = null; render(true, true); },
      "prac-teclado": function () { cerrarDlg($("#dlg-inicio")); S.teclado = true; guardar(); render(true, true); var r = $("#resp"); if (r) r.focus(); },
      "id-cambiar": function () { S.idFase = "intro"; S.idInfo = null; guardar(); render(true); },
      "duda-cerrar": cerrarDuda,
      "id-empezar": function () { S.idFase = "preg"; guardar(); render(); },
      "id-reintentar": function () { S.idIntentos = 0; S.idFase = "preg"; S.idPista = false; guardar(); render(); },
      "id-pista": function () { PR.evento("ayuda"); S.idPista = true; guardar(); render(true); },
      "repetir": function () { var v = VISTAS[S.step].hablar; A.speak(typeof v === "function" ? v() : v); },
      "teclado": function () { S.teclado = true; guardar(); render(true, true); var r = $("#resp"); if (r) r.focus(); },
      "voz-reintentar": function () { vozFallo = null; render(true, true); alternarEscucha(); },
      "emitir": emitir,
      "imprimir": function () { global.print(); },
      "copiar": function () { var c = S.codigo; (navigator.clipboard ? navigator.clipboard.writeText(c) : Promise.reject()).then(function () { toast("Código copiado: " + c); }, function () { toast("Tu código es " + c); }); },
      "sus-abrir": abrirSus,
      "reiniciar": function () { pedirReinicio(false); },
      "reiniciar-ir": function () { pedirReinicio(true); }
    };
    if (acciones[a]) acciones[a]();
  });

  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.matches("[data-req]")) { var i = +t.getAttribute("data-req"), k = S.req.indexOf(i); if (t.checked && k < 0) S.req.push(i); if (!t.checked && k >= 0) S.req.splice(k, 1); guardar(); }
  });

  document.addEventListener("submit", function (ev) {
    if (ev.target.id !== "form-resp") return;
    ev.preventDefault(); interactuo = true;
    var v = $("#resp").value.trim();
    if (!v) { errorCampo("Escribe tu respuesta para continuar."); return; }
    ENVIO_TECLADO = true;   // la persona terminó de escribir: el siguiente paso puede llevar el foco a la acción principal
    procesar(v, "teclado");
  });
  document.addEventListener("input", function (ev) { if (ev.target && ev.target.id === "resp") ENVIO_TECLADO = false; });

  $("#btn-hablar").addEventListener("click", alternarEscucha);
  $("#t-repetir").addEventListener("click", function () {
    interactuo = true;
    if (A.hablando()) { A.cancelSpeech(); return; }   // HU-006 CA-03: el mismo botón detiene el audio
    var v = VISTAS[S.step].hablar; A.speak(typeof v === "function" ? v() : v, { forzar: true });
  });
  A.alHablar(function (h) {
    var b = $("#t-repetir"); if (!b) return;
    b.querySelector(".t").textContent = h ? "Detener" : "Repetir";
    b.querySelector("use").setAttribute("href", h ? "#i-stop" : "#i-speaker");
    b.setAttribute("aria-label", h ? "Detener el audio" : "Repetir: escuchar la instrucción de nuevo");
  });
  $("#t-duda").addEventListener("click", abrirDuda);
  $("#btn-preguntame").addEventListener("click", abrirDuda);
  $("#t-teclado").addEventListener("click", function () { S.teclado = !S.teclado; guardar(); render(true, true); var r = $("#resp"); if (r) r.focus(); });
  $("#t-ayuda").addEventListener("click", abrirAyudaPaso);
  /* Menú «Ayuda» (móvil): agrupa Repetir, Tengo una duda y ¿Qué hago aquí? en una hoja inferior.
   * Botón con aria-expanded; Esc o «Cerrar» o tocar fuera la cierran; el foco se queda dentro mientras está abierta. En tablet y desktop las tres ayudas están siempre a la vista. */
  var menuAyuda = $("#menu-ayuda"), btnMenu = $("#t-menu"), fondoMenu = $("#menu-fondo");
  function menuAbierto() { return menuAyuda.classList.contains("abierto"); }
  function abrirMenu() {
    menuAyuda.classList.add("abierto"); fondoMenu.hidden = false; btnMenu.setAttribute("aria-expanded", "true");
    menuAyuda.setAttribute("role", "dialog"); menuAyuda.setAttribute("aria-modal", "true");
    document.documentElement.classList.add("menu-abierto");
    var p = menuAyuda.querySelector(".tool"); if (p) p.focus();
  }
  function cerrarMenu(devolverFoco) {
    if (!menuAbierto()) return;
    menuAyuda.classList.remove("abierto"); fondoMenu.hidden = true; btnMenu.setAttribute("aria-expanded", "false");
    menuAyuda.setAttribute("role", "group"); menuAyuda.removeAttribute("aria-modal");
    document.documentElement.classList.remove("menu-abierto");
    if (devolverFoco) btnMenu.focus();
  }
  btnMenu.addEventListener("click", function () { if (menuAbierto()) cerrarMenu(true); else abrirMenu(); });
  fondoMenu.addEventListener("click", function () { cerrarMenu(true); });
  $("#menu-cerrar").addEventListener("click", function () { cerrarMenu(true); });
  menuAyuda.addEventListener("click", function (ev) { if (ev.target.closest(".tool")) cerrarMenu(false); });   // la opción elegida ya hizo lo suyo: el foco lo mueve esa acción
  document.addEventListener("keydown", function (ev) {
    if (!menuAbierto()) return;
    if (ev.key === "Escape") { ev.preventDefault(); cerrarMenu(true); return; }
    if (ev.key !== "Tab") return;
    var bs = [].slice.call(menuAyuda.querySelectorAll("button")).filter(function (b) { return b.offsetParent; });
    if (!bs.length) return;
    var i = bs.indexOf(document.activeElement);
    if (ev.shiftKey && i <= 0) { ev.preventDefault(); bs[bs.length - 1].focus(); }
    else if (!ev.shiftKey && (i === bs.length - 1 || i < 0)) { ev.preventDefault(); bs[0].focus(); }
  });
  if (global.matchMedia) { var mqm = global.matchMedia("(max-width: 767px)"), fm = function () { if (!mqm.matches) cerrarMenu(false); }; if (mqm.addEventListener) mqm.addEventListener("change", fm); else if (mqm.addListener) mqm.addListener(fm); }
  /* «Empezar otro trámite» (un solo nombre): pide confirmación y luego ofrece «Deshacer» durante 8 s.
   * Si la constancia ya se generó, el trámite quedó en el historial: no hay nada que perder y se reinicia sin preguntar. */
  var reinicioIr = false;
  $("#btn-reiniciar").addEventListener("click", function () { pedirReinicio(false); });
  function pedirReinicio(ir) {
    reinicioIr = ir === true;
    if (hayAvance() && S.step !== "constancia") abrirDlg($("#dlg-reiniciar")); else hacerReinicio();
  }
  $("#dlg-reiniciar-no").addEventListener("click", function () { cerrarDlg($("#dlg-reiniciar")); });
  $("#dlg-reiniciar-si").addEventListener("click", function () { cerrarDlg($("#dlg-reiniciar")); hacerReinicio(); });
  function hacerReinicio() {
    var copia = JSON.parse(JSON.stringify(S)), habiaAvance = hayAvance();
    if (S.step !== "constancia") PR.finalizar(false);
    A.cancelSpeech(); A.abortListen(); vozFallo = null; modoDuda = false; RESP = null; AVISO = null;
    var keep = { privado: S.privado, simple: S.simple, texto: S.texto, contraste: S.contraste, ligero: S.ligero, voz: S.voz, despacio: S.despacio, velocidad: S.velocidad };
    S = Object.assign(inicial(), keep); guardar(); render(true);
    if (reinicioIr) location.hash = "#/tramite";
    if (habiaAvance) toast("Se reinició tu trámite", { t: "Deshacer", fn: function () {
      S = copia; guardar(); modoDuda = false; RESP = null; AVISO = null; render(true); pintarHistorial(); toast("Recuperé tu trámite.");
    } });
  }

  /* ------------------------------------------------------------- ajustes (vista #/ajustes) */
  $("#btn-ajustes").addEventListener("click", function () { location.hash = "#/ajustes"; });
  $$("button[data-texto]").forEach(function (b) { b.addEventListener("click", function () { S.texto = b.getAttribute("data-texto"); aplicarPrefs(); guardar(); }); });
  $$("button[data-contraste]").forEach(function (b) { b.addEventListener("click", function () { S.contraste = b.getAttribute("data-contraste"); aplicarPrefs(); guardar(); }); });
  $("#sw-simple").addEventListener("change", function (e) { S.simple = e.target.checked; aplicarPrefs(); guardar(); });
  $("#sw-voz").addEventListener("change", function (e) { S.voz = e.target.checked; A.silenciar(!S.voz); guardar(); });
  $("#sw-despacio").addEventListener("change", function (e) { S.despacio = e.target.checked; aplicarPrefs(); guardar(); render(true, true); });
  $$("button[data-vel]").forEach(function (b) { b.addEventListener("click", function () { S.velocidad = b.getAttribute("data-vel"); aplicarPrefs(); guardar(); A.speak("Así te voy a leer las preguntas.", { forzar: true }); }); });
  $("#sw-privado").addEventListener("change", function (e) { S.privado = e.target.checked; guardar(); render(true, true); });
  $("#sw-ligero").addEventListener("change", function (e) { setLigero(e.target.checked); render(true, true); });
  function setLigero(v) { S.ligero = !!v; aplicarPrefs(); guardar(); }
  function aplicarPrefs() {
    var h = document.documentElement;
    h.setAttribute("data-texto", S.texto); h.setAttribute("data-contraste", S.contraste);
    h.setAttribute("data-simple", S.simple ? "1" : "0"); h.setAttribute("data-ligero", S.ligero ? "1" : "0");
    $$("button[data-texto]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-texto") === S.texto)); });
    $$("button[data-contraste]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-contraste") === S.contraste)); });
    pintarPrefsPerfil();
    $("#sw-simple").checked = S.simple; $("#sw-voz").checked = S.voz; $("#sw-ligero").checked = S.ligero; $("#sw-despacio").checked = !!S.despacio;
    A.setRate(S.velocidad === "lenta" ? 0.75 : 0.92);
    $$("button[data-vel]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-vel") === (S.velocidad || "normal"))); });
    A.silenciar(!S.voz);
  }

  /* ---------------------------------------------------- diagnóstico (HU-008) */
  function medirConexion(auto) {
    var out = $("#diag-result"), btn = $("#btn-diag");
    if (!auto) out.innerHTML = '<div class="alerta">' + ic("repeat") + "<div><b class=t>Midiendo…</b>Un momento.</div></div>";
    btn.disabled = true;
    var url = "../assets/images/mockups/M15.jpg?x=" + Date.now(), t0 = performance.now();
    var medir = (location.protocol === "file:") ? Promise.reject() : fetch(url, { cache: "no-store" }).then(function (r) { return r.blob(); });
    medir.then(function (b) {
      var ms = Math.max(1, performance.now() - t0), kbps = Math.round((b.size * 8) / ms);
      var nivel = (ms < 700 || kbps > 1500) ? "buena" : (kbps > 400 ? "regular" : "debil");
      mostrarDiag(nivel, ms, kbps);
    }).catch(function () {
      mostrarDiag(nivelAuto(), null, null, true);
    }).then(function () { btn.disabled = false; });
    function mostrarDiag(nivel, ms, kbps, estimado) {
      if (auto && CONN.origen === "manual") return;      // la persona ya está simulando una señal: no se pisa
      var m = CONN_TXT[nivel];
      var cl = nivel === "buena" ? "ok" : nivel === "regular" ? "warn" : "err";
      var rec = nivel === "buena" ? "Puedes usar voz sin problema." : nivel === "regular" ? "Te recomiendo activar el modo ligero o usar la voz con frases cortas." : nivel === "debil" ? "Usa el teclado y activa el modo ligero." : "No hay señal: tu avance queda guardado.";
      out.innerHTML = '<div class="alerta ' + cl + '" data-hu="HU-008">' + ic(m.ic) + "<div><b class=t>" + m.t + "</b>" + (auto ? "Medición automática al abrir. " : "") + (ms ? "Una imagen pequeña tardó " + Math.round(ms) + " ms (≈ " + kbps + " kbps). " : (estimado ? "Estimado por tu navegador. " : "")) + rec +
        (nivel !== "buena" && !S.ligero ? '<div class="acciones"><button class="btn btn-primary" data-acc="ligero-si">Activar modo ligero</button></div>' : "") + "</div></div>";
      CONN.origen = "diag"; setConn(nivel, "auto");
    }
  }
  $("#btn-diag").addEventListener("click", function () { medirConexion(false); });

  /* ------------------------------------------------------------ glosario */
  function pintarGlosario(q) {
    var n = A.norm(q || ""), l = VT.GLOSARIO.filter(function (g) { return !n || A.norm(g.t + " " + g.s).indexOf(n) >= 0; });
    $("#glos-list").innerHTML = l.length ? l.map(function (g) { return "<li><details><summary>" + esc(g.t) + '</summary><div class="cuerpo"><p>' + esc(g.s) + '</p><p class="ej">Ejemplo: ' + esc(g.e) + "</p>" + (g.h ? '<p class="ej">Qué hacer: ' + esc(g.h) + "</p>" : "") + "</div></details></li>"; }).join("")
      : '<li class="sin" role="status">No encontré ese término. Prueba con otra palabra.</li>';
  }
  $("#glos-q").addEventListener("input", function (e) { pintarGlosario(e.target.value); });

  /* ---------------------------------------------- trámites disponibles */
  function pintarTramites() {
    var ul = $("#lista-tramites"); if (!ul) return;
    ul.innerHTML = VT.TRAMITES.map(function (t) {
      if (t.activo) return '<li class="tramite" data-hu="HU-015"><span class="ico" aria-hidden="true">' + ic(t.icono) + "</span><h3>" + esc(t.nombre) + '</h3><p class="entidad">' + esc(t.entidad) + '</p><span class="chip ok estado">' + ic("check-circle", 18) + 'Disponible</span><a class="btn btn-primary" href="#/tramite" data-empezar="' + t.id + '" data-hu="HU-029" aria-label="Empezar: ' + esc(t.nombre) + '">Empezar</a></li>';
      return '<li class="tramite prox"><span class="ico" aria-hidden="true">' + ic(t.icono) + "</span><h3>" + esc(t.nombre) + '</h3><p class="entidad">' + esc(t.entidad) + '</p><span class="chip estado">' + ic("clock", 18) + "Próximamente</span></li>";
    }).join("");
  }
  pintarTramites();

  /* ------------------------------------------------------ perfil (#/perfil) */
  function nombreLimpio(v) { return String(v || "").replace(/\s+/g, " ").trim(); }
  /* Nombre: de 2 a 40 letras y espacios (vacío = «ya no uses mi nombre»). Devuelve el mensaje de error o "" */
  function errorNombre(v) {
    if (!v) return "";
    if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+( [A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)*$/.test(v)) return "Usa solo letras y espacios, por ejemplo: Rosa.";
    if (v.length < 2) return "Escribe al menos 2 letras.";
    if (v.length > 40) return "Escribe 40 letras como máximo.";
    return "";
  }
  function iniciales(n) { var w = n.split(" ").filter(Boolean); return w.length ? (w[0].charAt(0) + (w[1] ? w[1].charAt(0) : "")).toUpperCase() : ""; }
  function pintarPerfilUI() {
    var n = PERFIL.nombre, ini = iniciales(n);
    ["#avatar-side", "#avatar-perfil"].forEach(function (sel) { var e = $(sel); if (e) e.innerHTML = ini ? esc(ini) : ic("user", 22); });
    $("#uc-nombre").textContent = n || "Mi perfil";
    var uc = $("#user-card"); uc.setAttribute("aria-label", n ? "Mi perfil, " + n : "Mi perfil"); uc.setAttribute("data-tip", n || "Mi perfil"); uc.title = n || "Mi perfil";
    $("#h-inicio").textContent = n ? "Hola, " + n + ". ¿Qué trámite quieres preparar hoy?" : "Hola, ¿qué trámite quieres preparar hoy?";
    var inp = $("#perfil-nombre"); if (inp && document.activeElement !== inp) inp.value = n;
    pintarPrefsPerfil();
  }
  function pintarPrefsPerfil() {
    var el = $("#perfil-prefs"); if (!el) return;
    function f(k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; }
    el.innerHTML = f("Tamaño del texto", { normal: "Normal", grande: "Grande", muygrande: "Muy grande" }[S.texto] || "Normal") +
      f("Contraste", S.contraste === "alto" ? "Alto" : "Normal") + f("Modo simple", S.simple ? "Activado" : "Desactivado") + f("Voz del asistente", S.voz ? "Activada" : "Desactivada") + f("Voz elegida", esc(A.etiquetaVozActual() || "La predeterminada de tu navegador"));
  }
  $("#form-perfil").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var inp = $("#perfil-nombre"), err = $("#perfil-err"), v = nombreLimpio(inp.value), e = errorNombre(v);
    if (e) {   // mismo patrón que el resto: mensaje visible, aria-invalid, aria-describedby y foco en el campo
      err.textContent = e; inp.setAttribute("aria-invalid", "true"); $("#perfil-msg").textContent = ""; inp.focus(); return;
    }
    err.textContent = ""; inp.removeAttribute("aria-invalid");
    PERFIL.nombre = v; escribir(KEY_P, PERFIL);
    inp.value = PERFIL.nombre; pintarPerfilUI();
    $("#perfil-msg").textContent = PERFIL.nombre ? "Listo, te llamaré " + PERFIL.nombre + "." : "Listo, ya no uso tu nombre en el saludo.";
  });
  $("#perfil-nombre").addEventListener("input", function () { $("#perfil-err").textContent = ""; this.removeAttribute("aria-invalid"); });
  function abrirDlg(d) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); }
  function cerrarDlg(d) { if (d.close) d.close(); else d.removeAttribute("open"); }
  $("#btn-borrar").addEventListener("click", function () { abrirDlg($("#dlg-borrar")); });
  $("#dlg-borrar-no").addEventListener("click", function () { cerrarDlg($("#dlg-borrar")); });
  $("#dlg-borrar-si").addEventListener("click", function () { cerrarDlg($("#dlg-borrar")); borrarTodo(); });
  /* Borra nombre, avance, ajustes e historial de este equipo y vuelve al estado inicial */
  function borrarTodo() {
    A.cancelSpeech(); A.abortListen();
    try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_P); localStorage.removeItem(KEY_H); localStorage.removeItem("voztramite:voz:v1"); } catch (e) { /* bloqueado */ }
    try { localStorage.removeItem(KEY_PRAC); localStorage.removeItem(KEY_IA_AVISO); localStorage.removeItem(KEY_IA_VOTOS); localStorage.removeItem("voztramite:opiniones:v1"); } catch (e) { /* bloqueado */ }
    A.setIA(null); AVISO = null; RESP = null;
    S = inicial(); PERFIL = { nombre: "" }; HIST = []; FILTRO = "todos"; vozFallo = null;
    aplicarPrefs(); render(true, true); pintarPerfilUI(); pintarHistorial(); pintarIA();
    $("#perfil-msg").textContent = "Listo: borré tu nombre, tu avance y tu historial de este equipo."; pintarPrueba();
    toast("Borré tus datos y tu historial.");
  }

  /* --------------------------------------------------- historial (#/historial) */
  function fechaLegible(iso, conHora) {
    try {
      var d = new Date(iso); if (isNaN(d)) return "";
      var f = d.toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" });
      return conHora ? f + ", " + d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }) : f;
    } catch (e) { return ""; }
  }
  function itemCurso() {
    var t = actual(), idx = PASOS.map(function (p) { return p.id; }).indexOf(S.step), pct = Math.round((idx / (PASOS.length - 1)) * 100);
    return '<li class="hist-item" data-hu="HU-032"><div class="hist-top"><span class="ico" aria-hidden="true">' + ic("message") + '</span><div class="hist-tit"><h3>' + esc(t.formal || t.nombre) + "</h3><p>Tu avance está guardado en este equipo.</p></div>" +
      '<span class="chip warn">' + ic("clock", 18) + "En curso</span></div>" +
      '<p class="paso">' + esc(pasoTxt()) + '</p><div class="barra" role="progressbar" aria-label="Avance de tu trámite" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" data-hu="HU-025"><i style="width:' + pct + '%"></i></div>' +
      '<div class="hist-acc"><a class="btn btn-primary" href="#/tramite">Continuar</a></div></li>';
  }
  function itemListo(h) {
    return '<li class="hist-item" data-id="' + esc(h.id) + '"><div class="hist-top"><span class="ico" aria-hidden="true">' + ic("doc") + '</span><div class="hist-tit"><h3>' + esc(h.tramite) + "</h3><p>" + esc(fechaLegible(h.fecha, true)) + "</p></div>" +
      '<span class="chip ok">' + ic("check-circle", 18) + esc(h.estado || "Solicitud preparada") + "</span></div>" +
      '<p class="hist-cod">Código <b>' + esc(h.codigo) + '</b></p><div class="hist-acc"><button class="btn btn-outline" type="button" data-hist-ver="' + esc(h.id) + '">' + ic("doc", 20) + 'Ver resumen</button>' +
      '<button class="btn btn-outline" type="button" data-hist-oir="' + esc(h.id) + '">' + ic("speaker", 20) + "Escuchar resumen</button></div></li>";
  }
  function pintarHistorial() {
    var el = $("#hist-lista"); if (!el) return;
    var enCurso = hayAvance() && S.step !== "constancia", total = (enCurso ? 1 : 0) + HIST.length;
    $("#hist-filtros").hidden = total === 0;
    $$("[data-filtro]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-filtro") === FILTRO)); });
    if (!total) {
      el.innerHTML = '<div class="vacio"><span class="ico" aria-hidden="true">' + ic("history", 36) + "</span><h2>Aún no tienes trámites</h2><p>Cuando empieces uno, lo verás aquí. Lo que prepares se guarda solo en este equipo.</p>" +
        '<a class="btn btn-primary" href="#/tramite">Empezar mi trámite</a></div>';
      return;
    }
    var h = "", verCurso = enCurso && FILTRO !== "preparados", verListos = HIST.length && FILTRO !== "curso";
    if (verCurso) h += '<section class="hist-grupo" aria-labelledby="hg-curso"><h2 id="hg-curso">En curso</h2><ul class="hist-lista">' + itemCurso() + "</ul></section>";
    if (verListos) h += '<section class="hist-grupo" aria-labelledby="hg-listos"><h2 id="hg-listos">Preparados</h2><ul class="hist-lista">' + HIST.map(itemListo).join("") + "</ul></section>";
    if (!h) h = '<p class="muted" role="status" style="margin-top:20px">No hay trámites en esta categoría.</p>';
    el.innerHTML = h;
  }
  function buscarHist(id) { return HIST.filter(function (x) { return x.id === id; })[0]; }
  /* Campos del resumen; los ítems antiguos (solo DNI) guardaban {nacimiento, agencia, celular} */
  function camposDe(h) {
    if (h.campos) return h.campos;
    var d = h.datos || {};
    return [{ k: "Fecha de nacimiento", v: d.nacimiento, p: true }, { k: "Agencia de recojo", v: d.agencia }, { k: "Celular para avisos", v: d.celular, p: true }];
  }
  function resumenHablado(h) {
    return "Solicitud preparada. " + h.tramite + ". Tu código es " + h.codigo.split("").join(" ") + ". " + (camposDe(h).filter(function (c) { return c.k === "Agencia de recojo" && c.v; }).map(function (c) { return "Agencia de recojo: " + c.v + ". "; })[0] || "") + "Preparada el " + fechaLegible(h.fecha, false) + ". Esta constancia es solo de orientación.";
  }
  var histAbierto = null;
  function verResumen(h) {
    histAbierto = h.id;
    var d = h.datos || {};
    function f(k, v) { return "<dt>" + k + "</dt><dd>" + v + "</dd>"; }
    $("#dlg-resumen-dl").innerHTML = f("Trámite", esc(h.tramite)) + f("Entidad", esc(h.entidad || "")) + f("Estado", esc(h.estado || "Solicitud preparada")) + f("Código", esc(h.codigo)) +
      f("Preparada", esc(fechaLegible(h.fecha, true))) + camposDe(h).map(function (c) { return f(esc(c.k), c.p ? enmascarar(c.v || "—") : esc(c.v || "—")); }).join("");
    $("#dlg-resumen-nota").textContent = S.privado ? "Modo privado activado: tus datos personales están ocultos." : "Constancia de orientación; no es un documento oficial.";
    abrirDlg($("#dlg-resumen"));
  }
  $("#vista-historial").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-filtro],[data-hist-ver],[data-hist-oir]"); if (!b) return;
    interactuo = true;
    if (b.hasAttribute("data-filtro")) { FILTRO = b.getAttribute("data-filtro"); pintarHistorial(); return; }
    var h = buscarHist(b.getAttribute("data-hist-ver") || b.getAttribute("data-hist-oir")); if (!h) return;
    if (b.hasAttribute("data-hist-ver")) verResumen(h); else A.speak(resumenHablado(h), { forzar: true });
  });
  $("#dlg-resumen-cerrar").addEventListener("click", function () { A.cancelSpeech(); cerrarDlg($("#dlg-resumen")); });
  $("#dlg-resumen-oir").addEventListener("click", function () { var h = buscarHist(histAbierto); if (h) A.speak(resumenHablado(h), { forzar: true }); });
  $("#dlg-resumen").addEventListener("close", function () { A.cancelSpeech(); });

  /* ------------------------------------------------ probar voz (#/ajustes) */
  function pintarCompat() {
    var c = A.compat(), ul = $("#compat-voz"); if (!ul) return;
    A.estadoPermiso().then(function (p) {
      function fila(k, tipo, icono, txt) { return "<li><span>" + k + '</span><span class="chip ' + tipo + '">' + ic(icono, 18) + esc(txt) + "</span></li>"; }
      var v = A.vozActual();
      ul.innerHTML =
        fila("Reconocimiento de voz", c.reconocimiento ? "ok" : "err", c.reconocimiento ? "check-circle" : "x-circle", c.reconocimiento ? "Sí, disponible" : "No disponible en este navegador") +
        fila("Cómo abriste la página", c.archivo ? "err" : c.seguro ? "ok" : "warn", c.archivo ? "x-circle" : c.seguro ? "check-circle" : "alert", c.archivo ? "Como archivo: la voz no funciona" : c.seguro ? "Servidor o https: correcto" : "Conexión no segura: el micrófono puede bloquearse") +
        fila("Lectura en voz alta", c.lectura ? "ok" : "err", c.lectura ? "check-circle" : "x-circle", c.lectura ? "Sí, disponible" + (v ? " (" + v.lang + ")" : "") : "No disponible en este navegador") +
        fila("Permiso del micrófono", p === "concedido" ? "ok" : p === "denegado" ? "err" : "warn", p === "concedido" ? "check-circle" : p === "denegado" ? "x-circle" : "alert",
          p === "concedido" ? "Concedido" : p === "denegado" ? "Denegado: actívalo en el candado junto a la dirección" : p === "sin-preguntar" ? "Sin preguntar todavía" : "No se pudo comprobar");
    });
  }
  function resultadoPrueba(html) { $("#prueba-res").innerHTML = html; }
  $("#btn-probar-mic").addEventListener("click", function () {
    interactuo = true;
    var txt = $("#btn-probar-mic-txt");
    if (probando) { A.stopListen(); return; }
    if (escuchando) A.abortListen();
    probando = true; txt.textContent = "Terminar de probar";
    A.listen({
      onPidiendo: function () { resultadoPrueba('<div class="alerta" role="status">' + ic("mic") + "<div><b class=t>Necesito tu micrófono solo mientras tocas Hablar</b>Tu navegador te lo va a preguntar: elige Permitir.</div></div>"); },
      onInicio: function () { resultadoPrueba('<div class="alerta warn" role="status">' + ic("mic") + '<div><b class=t>Te escucho</b>Di una frase corta, por ejemplo «Quiero renovar mi DNI». <span id="prueba-parcial"></span></div></div>'); },
      onParcial: function (t) { var p = $("#prueba-parcial"); if (p) p.textContent = t; }
    }).then(function (r) {
      fin(); resultadoPrueba('<div class="alerta ok" role="status">' + ic("check-circle") + "<div><b class=t>Esto fue lo que entendí</b>«" + esc(r.texto) + "»</div></div>");
    }).catch(function (e) {
      fin(); var c = e && e.codigo; if (c === "cancelado") { resultadoPrueba(""); return; }
      if (c === "no-escuche" && e.veces >= 2) c = "no-escuche-2";
      resultadoPrueba(alertaVoz(A.mensajeVoz(c), false));
    });
    function fin() { probando = false; txt.textContent = "Probar micrófono"; pintarCompat(); }
  });
  $("#btn-probar-voz").addEventListener("click", function () {
    interactuo = true;
    if (!A.compat().lectura) { resultadoPrueba(alertaVoz(A.mensajeVoz("sin-lectura"), false)); return; }
    var v = A.vozActual();
    resultadoPrueba('<div class="alerta" role="status">' + ic("speaker") + "<div><b class=t>Te estoy hablando</b>Si no oyes nada, sube el volumen. Voz: " + esc(v ? v.name + " (" + v.lang + ")" : "la predeterminada de tu navegador") + ".</div></div>");
    A.speak("Hola, soy VozTrámite. Así te voy a hablar cuando te haga una pregunta.", { forzar: true });
  });

  /* ------------------------------------------- voz del asistente (selector) */
  function pintarVoces() {
    var sel = $("#sel-voz"), msg = $("#voz-msg"), btn = $("#btn-escuchar-voz"); if (!sel) return;
    var lista = A.soportaHabla ? A.vocesEs() : [];
    if (!lista.length) {
      sel.innerHTML = ""; sel.disabled = true; btn.disabled = true;
      msg.innerHTML = A.soportaHabla
        ? '<div class="alerta warn" data-hu="HU-010">' + ic("info") + "<div><b class=t>No encontré voces en español</b>Te hablaré con la voz predeterminada de tu navegador.</div></div>"
        : '<div class="alerta err" data-hu="HU-010">' + ic("mute") + "<div><b class=t>Tu navegador no lee en voz alta</b>Puedes leer las preguntas en pantalla.</div></div>";
      return;
    }
    var act = A.idVozActual();
    sel.disabled = false; btn.disabled = false; msg.innerHTML = "";
    sel.innerHTML = lista.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === act ? " selected" : "") + ">" + esc(x.etiqueta) + "</option>"; }).join("");
    if (!lista.some(function (x) { return x.id === act; })) sel.selectedIndex = 0;
  }
  $("#sel-voz").addEventListener("change", function (e) {
    A.elegirVoz(e.target.value); pintarPrefsPerfil();
    $("#voz-msg").innerHTML = '<div class="alerta ok" role="status">' + ic("check-circle") + "<div><b class=t>Voz elegida</b>" + esc(A.etiquetaVozActual() || "") + ". Quedó guardada en este equipo.</div></div>";
  });
  $("#btn-escuchar-voz").addEventListener("click", function () {
    interactuo = true;
    A.speak("Hola, soy VozTrámite. Así te voy a hablar cuando te haga una pregunta.", { forzar: true });
  });
  A.alCambiarVoces(function () { pintarVoces(); pintarPrefsPerfil(); pintarCompat(); });

  /* ------------------------------------------------ asistente con IA (#/ajustes) */
  var IA_TXT = {
    "conectado": ["ok", "check-circle", "conectado"], "no-configurado": ["warn", "info", "no configurado"],
    "sin-respuesta": ["err", "x-circle", "sin respuesta"], "sin-probar": ["", "info", "configurado, sin probar"], "apagada": ["", "info", "apagada, solo análisis local"]
  };
  function pintarIA() {
    var el = $("#ia-estado"); if (!el) return;
    var m = IA_TXT[A.estadoIA()];
    el.className = "chip " + m[0]; el.innerHTML = ic(m[1], 18) + "<span>Asistente con IA: " + m[2] + "</span>";
    var est = A.estadoIA(), sw = $("#sw-ia");
    $("#btn-probar-ia").disabled = est === "no-configurado" || est === "apagada";
    if (sw) { sw.checked = A.iaActiva(); sw.disabled = est === "no-configurado"; }
    var ex = $("#ia-explica"); if (ex && !ex.firstChild) ex.innerHTML = bloqueQueHaceIA(false);
  }
  $("#sw-ia").addEventListener("change", function (e) {
    A.setIA(e.target.checked); pintarIA();
    toast(e.target.checked ? "Asistente con IA activado." : "IA apagada: uso solo el análisis de este equipo.");
  });
  A.alCambiarEstadoIA(pintarIA);
  $("#btn-probar-ia").addEventListener("click", function () {
    interactuo = true;
    var out = $("#ia-res");
    if (A.estadoIA() === "no-configurado" || A.estadoIA() === "apagada") { out.innerHTML = '<div class="alerta warn" role="status">' + ic("info") + "<div><b class=t>" + (A.estadoIA() === "apagada" ? "La IA está apagada" : "No hay un servicio de IA") + "</b>" + (A.estadoIA() === "apagada" ? "Enciende «Usar IA» para probarla." : "Pega la URL en js/main.js (sección 1, iaEndpoint).") + "</div></div>"; return; }
    out.innerHTML = '<div class="alerta" role="status" aria-live="polite">' + ic("repeat") + "<div><b class=t>Pensando…</b>Un momento.</div></div>";
    A.preguntar("¿Qué es un trámite?", { paso: "ajustes", tramiteId: null }).then(function (r) {
      pintarIA();
      out.innerHTML = r.fuente === "ia"
        ? '<div class="burbuja ia"><span class="b-ico" aria-hidden="true">' + ic("message") + "</span><div><p class=\"b-txt\">" + esc(r.respuesta) + '</p><small class="ia-tag">' + ic("sparkles", 16) + "Respuesta generada con IA · puede equivocarse</small></div></div>"
        : '<div class="alerta err" role="status">' + ic("x-circle") + "<div><b class=t>El asistente con IA no respondió</b>Sigo con el análisis local: la app funciona igual.</div></div>";
    });
  });

  /* ------------------------------------------------------------ ayuda (#/ayuda) */
  /* «Usar VozTrámite» sale de VT.AYUDA y una sección por trámite sale de VT.TRAMITES, para que la ayuda no se desactualice */
  function textoPlano(h) { return String(h || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "); }
  function gruposAyuda() {
    var g = [{ id: "usar", t: "Usar VozTrámite", items: (VT.AYUDA || []).map(function (x) { return { p: x.p, r: x.r }; }) }];
    VT.TRAMITES.filter(function (t) { return t.activo; }).forEach(function (t) {
      var vs = t.variantes || [null], multi = !!t.variantes;
      function pref(v) { return multi ? "<b>" + esc(v.nombre) + ":</b> " : ""; }
      var que = multi ? esc(t.simple) + " " + vs.map(function (v) { return "<b>" + esc(v.nombre) + ":</b> " + esc(v.simple); }).join(" ") : esc(t.simple);
      var costo = vs.map(function (v) {
        var c = (v || t).costo;
        return pref(v) + (c ? costoTxt(c) : "Lo fija " + esc(t.entidad) + ". Confírmalo en gob.pe.");
      }).join("<br>");
      var donde = vs.map(function (v) {
        var x = v || t;
        return pref(v) + "Con " + esc(x.entidad) + ". Canal oficial: <b>" + esc(x.canal) + "</b> (escríbelo en tu navegador).";
      }).join("<br>");
      g.push({ id: t.id, t: (t.formal || t.nombre) + " · " + t.entidad, items: [
        { p: "¿Qué es?", r: que }, { p: "¿Cuánto cuesta?", r: costo }, { p: "¿Dónde se hace?", r: donde }] });
    });
    g.forEach(function (x) { x.items.forEach(function (it) { it.txt = x.t + " " + it.p + " " + textoPlano(it.r); }); });
    return g;
  }
  var GRUPOS_AYUDA = null;
  function pintarAyuda(q) {
    if (!GRUPOS_AYUDA) GRUPOS_AYUDA = gruposAyuda();
    var n = A.norm(q || ""), total = 0, h = "";
    GRUPOS_AYUDA.forEach(function (g) {
      var its = g.items.filter(function (it) { return !n || A.norm(it.txt).indexOf(n) >= 0; });
      if (!its.length) return;
      total += its.length;
      h += '<section class="faq-grupo" aria-labelledby="fq-' + g.id + '"><h2 class="h-sec" id="fq-' + g.id + '">' + esc(g.t) + '</h2><ul class="glos-list">' +
        its.map(function (it) { return "<li><details" + (n && its.length <= 3 ? " open" : "") + "><summary>" + esc(it.p) + '</summary><div class="cuerpo"><p>' + it.r + "</p></div></details></li>"; }).join("") + "</ul></section>";
    });
    $("#ayuda-lista").innerHTML = total ? h : '<p class="sin muted mt16">No encontré esa pregunta. Prueba con otra palabra o cuéntanos en «Envíanos tu opinión».</p>';
    $("#ayuda-n").textContent = !n ? "" : total ? "Encontré " + total + (total === 1 ? " pregunta." : " preguntas.") : "No encontré esa pregunta.";
  }
  $("#ayuda-q").addEventListener("input", function (e) { pintarAyuda(e.target.value); });

  /* ------------------------------------------------ envíanos tu opinión (#/opinion) */
  var KEY_OP = "voztramite:opiniones:v1", OP_PREV = null;
  function pintarOpinion() {
    var sel = $("#op-que"), act = sel.value;
    var vistas = [["inicio", "Inicio"], ["historial", "Historial"], ["conexion", "Conexión"], ["glosario", "Glosario"], ["ajustes", "Ajustes"], ["perfil", "Perfil"], ["ayuda", "Ayuda"]];
    var ops = [["", "Elige una opción"], ["Elegir mi trámite", "Elegir mi trámite"]];
    VT.TRAMITES.filter(function (t) { return t.activo; }).forEach(function (t) { ops.push([t.nombre, t.nombre]); });
    vistas.forEach(function (v) { ops.push([v[1], v[1]]); });
    ops.push(["Otra cosa", "Otra cosa"]);
    sel.innerHTML = ops.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + "</option>"; }).join("");
    var pref = act || (OP_PREV === "tramite" ? (tr() && S.step !== "tramite" ? tr().nombre : "Elegir mi trámite") : (vistas.filter(function (v) { return v[0] === OP_PREV; })[0] || [0, ""])[1]);
    sel.value = pref; if (sel.value !== pref) sel.value = "";
  }
  function errorOpinion(v) {
    if (v.length < 10) return v ? "Escribe al menos 10 caracteres para que podamos entender qué pasó." : "Cuéntanos qué pasó. Escribe al menos 10 caracteres.";
    if (v.length > 500) return "Escribe 500 caracteres como máximo.";
    return "";
  }
  $("#form-opinion").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var ta = $("#op-texto"), err = $("#op-err"), v = ta.value.trim(), e = errorOpinion(v), g = $("#op-gracias");
    if (e) {   // mismo patrón que el resto: mensaje visible, aria-invalid, aria-describedby y foco en el campo
      err.textContent = e; ta.setAttribute("aria-invalid", "true"); g.textContent = ""; ta.focus(); return;
    }
    err.textContent = ""; ta.removeAttribute("aria-invalid");
    var dif = document.querySelector('input[name="dificultad"]:checked');
    var lista = leer(KEY_OP, []); if (!Array.isArray(lista)) lista = [];
    lista.push({ fecha: new Date().toISOString(), que: $("#op-que").value, texto: v, dificultad: dif ? +dif.value : null });
    escribir(KEY_OP, lista);
    this.reset(); $("#op-cuenta").textContent = "0 de 500"; pintarOpinion();
    g.innerHTML = ic("check-circle") + "<span>Gracias. Guardé tu opinión en este equipo. No se envió a ningún sitio.</span>"; g.focus();
    pintarPrueba();
  });
  $("#op-texto").addEventListener("input", function () {
    $("#op-cuenta").textContent = this.value.length + " de 500";
    if (this.getAttribute("aria-invalid") === "true" && !errorOpinion(this.value.trim())) { this.removeAttribute("aria-invalid"); $("#op-err").textContent = ""; }
  });

  /* Borrar datos desde Privacidad: mismo diálogo que en Perfil */
  $("#btn-borrar-priv").addEventListener("click", function () { abrirDlg($("#dlg-borrar")); });

  /* ------------------------------------------------ modo prueba (para quien modera) */
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function hoy() { var d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function pintarPrueba() {
    var e = PR.estado(), ops = leer(KEY_OP, []);
    var banda = $("#banda-prueba"); banda.hidden = !e.activo;
    if (e.activo) $("#bp-txt").textContent = "Modo prueba activo · Participante " + e.participante + " · Segmento: " + e.segmento;
    $("#sw-prueba").checked = e.activo;
    $("#pr-info").textContent = e.activo ? "Activo para el participante " + e.participante + ". Se anota cada trámite que haga." : "Apagado. No se registra nada.";
    $("#pr-n").textContent = e.sesiones ? e.sesiones + (e.sesiones === 1 ? " sesión guardada" : " sesiones guardadas") + " en este equipo." : "Aún no hay sesiones guardadas en este equipo.";
    $("#btn-exp-csv").disabled = !e.sesiones; $("#btn-borrar-pruebas").disabled = !e.sesiones;
    $("#btn-exp-json").disabled = !e.sesiones && !(Array.isArray(ops) && ops.length);
  }
  function pedirPrueba() {
    var sel = $("#pr-seg");
    sel.innerHTML = '<option value="">Elige un segmento</option>' + PR.SEGMENTOS.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join("");
    $("#pr-cod").value = ""; ["#pr-cod", "#pr-seg"].forEach(function (s) { $(s).removeAttribute("aria-invalid"); });
    $("#pr-cod-err").textContent = ""; $("#pr-seg-err").textContent = "";
    abrirDlg($("#dlg-prueba")); $("#pr-cod").focus();
  }
  $("#form-prueba").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var c = $("#pr-cod"), s = $("#pr-seg"), cod = PR.codigo(c.value), seg = s.value, ok = true;
    c.removeAttribute("aria-invalid"); s.removeAttribute("aria-invalid"); $("#pr-cod-err").textContent = ""; $("#pr-seg-err").textContent = "";
    if (!seg) { $("#pr-seg-err").textContent = "Elige el segmento del participante."; s.setAttribute("aria-invalid", "true"); s.focus(); ok = false; }
    if (!cod) { $("#pr-cod-err").textContent = "Escribe un código como P-01, P-02 o P-03."; c.setAttribute("aria-invalid", "true"); c.focus(); ok = false; }
    if (!ok) return;
    PR.activar(cod, seg); cerrarDlg($("#dlg-prueba")); pintarPrueba(); render(true, true);
    toast("Modo prueba activo para " + cod + ".");
  });
  $("#pr-cancelar").addEventListener("click", function () { cerrarDlg($("#dlg-prueba")); });
  $("#dlg-prueba").addEventListener("close", pintarPrueba);
  function terminarSesionPrueba() {
    var p = PR.estado().participante; PR.terminar(); pintarPrueba(); render(true, true);
    toast("Terminé la sesión de " + p + ". Sus resultados quedaron guardados en este equipo.");
  }
  $("#sw-prueba").addEventListener("change", function (e) { if (e.target.checked) pedirPrueba(); else terminarSesionPrueba(); });
  $("#bp-terminar").addEventListener("click", terminarSesionPrueba);

  /* Descarga generada en este equipo (Blob + a[download]); no es un enlace externo */
  function descargar(nombre, texto, tipo) {
    var url = URL.createObjectURL(new Blob([texto], { type: tipo })), a = document.createElement("a");
    a.href = url; a.download = nombre; a.hidden = true; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }
  $("#btn-exp-csv").addEventListener("click", function () {
    if (!PR.hayDatos()) return;
    descargar("voztramite-resultados-" + hoy() + ".csv", "﻿" + PR.csv(), "text/csv;charset=utf-8"); toast("Descargué los resultados (CSV) en tu equipo.");
  });
  $("#btn-exp-json").addEventListener("click", function () {
    descargar("voztramite-resultados-" + hoy() + ".json", PR.json({ opiniones: leer(KEY_OP, []) }), "application/json;charset=utf-8"); toast("Descargué los resultados (JSON) en tu equipo.");
  });
  $("#btn-borrar-pruebas").addEventListener("click", function () { abrirDlg($("#dlg-borrar-pruebas")); });
  $("#dlg-bp-no").addEventListener("click", function () { cerrarDlg($("#dlg-borrar-pruebas")); });
  $("#dlg-bp-si").addEventListener("click", function () { cerrarDlg($("#dlg-borrar-pruebas")); PR.borrar(); pintarPrueba(); render(true, true); toast("Borré los resultados del modo prueba."); });

  /* SUS de 10 ítems: una pregunta por pantalla, escala 1–5 con radios grandes, Atrás y Siguiente */
  var SUS_R = [], SUS_I = 0;
  function bloqueSus() {
    if (!PR.pendienteSus()) return "";
    return '<div class="alerta no-print" id="bloque-sus">' + ic("doc") + "<div><b class=t>Cuestionario SUS</b>Son 10 preguntas cortas sobre qué tan fácil o difícil fue usar VozTrámite." +
      '<div class="acciones"><button class="btn btn-primary" type="button" data-acc="sus-abrir">Responder el cuestionario</button></div></div></div>';
  }
  function fmtSus(n) { return String(Math.round(n * 10) / 10); }
  function pintarSus() {
    var i = SUS_I;
    $("#sus-prog").textContent = "Pregunta " + (i + 1) + " de 10";
    $("#sus-q").textContent = (i + 1) + ". " + PR.SUS_ITEMS[i];
    $("#sus-op").innerHTML = [1, 2, 3, 4, 5].map(function (n) {
      return '<label><input type="radio" name="sus" value="' + n + '" aria-label="' + n + " de 5: " + esc(PR.SUS_ESCALA[n - 1]) + '"' + (SUS_R[i] === n ? " checked" : "") + '><span class="n">' + n + '</span><span class="t">' + (n === 1 ? "Totalmente en desacuerdo" : n === 5 ? "Totalmente de acuerdo" : "") + "</span></label>";
    }).join("");
    $("#sus-err").textContent = "";
    $("#sus-atras").hidden = i === 0;
    $("#sus-sig").textContent = i === 9 ? "Ver mi puntaje" : "Siguiente";
    var f = $("#sus-op input:checked") || $("#sus-op input"); if (f) f.focus();
  }
  function abrirSus() {
    SUS_R = []; SUS_I = 0; $("#form-sus").hidden = false; $("#sus-res").hidden = true; $("#sus-prog").hidden = false;
    pintarSus(); abrirDlg($("#dlg-sus")); var f = $("#sus-op input"); if (f) f.focus();
  }
  $("#form-sus").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var c = $("#sus-op input:checked");
    if (!c) { $("#sus-err").textContent = "Elige un número del 1 al 5 para seguir."; $("#sus-op input").focus(); return; }
    SUS_R[SUS_I] = +c.value;
    if (SUS_I < 9) { SUS_I++; pintarSus(); return; }
    var p = PR.guardarSus(SUS_R); if (p == null) { cerrarDlg($("#dlg-sus")); return; }
    var it = PR.susInterpreta(p);
    this.hidden = true; $("#sus-prog").hidden = true; $("#sus-res").hidden = false;
    $("#sus-puntaje").textContent = fmtSus(p) + " de 100";
    $("#sus-interp").innerHTML = '<span class="chip ' + (it.ok ? "ok" : "warn") + '">' + ic(it.ok ? "check-circle" : "alert", 18) + "<span>" + esc(it.t) + "</span></span>";
    $("#sus-res-t").focus(); pintarPrueba();
  });
  $("#sus-atras").addEventListener("click", function () { var c = $("#sus-op input:checked"); if (c) SUS_R[SUS_I] = +c.value; if (SUS_I > 0) { SUS_I--; pintarSus(); } });
  $("#sus-cerrar").addEventListener("click", function () { cerrarDlg($("#dlg-sus")); });
  $("#sus-fin").addEventListener("click", function () { cerrarDlg($("#dlg-sus")); });
  $("#dlg-sus").addEventListener("close", function () { render(true, true); });

  /* ------------------------------------------- primer uso: aviso de datos y práctica de voz (HU-001, M6) */
  var KEY_PRAC = "voztramite:practica:v1", PRAC = { cuenta: null };
  function pracRes(html) { $("#prac-res").innerHTML = html; }
  function pracFin() { clearInterval(PRAC.cuenta); $("#prac-ind").className = "prac-ind"; }
  function abrirInicio() { pracRes(""); pracFin(); $("#prac-ir span").textContent = "Practicar ahora"; abrirDlg($("#dlg-inicio")); }
  function practicar() {
    interactuo = true; A.cancelSpeech(); if (escuchando) A.abortListen(); if (probando) A.abortListen();
    pracRes('<div class="alerta">' + ic("mic") + "<div><b class=t>Preparando el micrófono…</b>Si tu navegador pregunta, elige Permitir. Solo lo uso mientras practicas.</div></div>");
    var n = 15;
    A.listen({
      maxMs: 15000,
      onInicio: function () {
        $("#prac-ind").className = "prac-ind on";
        pracRes('<div class="alerta warn">' + ic("mic") + '<div><b class=t>Te escucho… di tu nombre</b>Quedan <span id="prac-seg">' + n + '</span> segundos. <span id="prac-parcial"></span></div></div>');
        PRAC.cuenta = setInterval(function () { n--; var e = $("#prac-seg"); if (e) e.textContent = Math.max(n, 0); if (n <= 0) clearInterval(PRAC.cuenta); }, 1000);
      },
      onParcial: function (t) { var p = $("#prac-parcial"); if (p) p.textContent = "«" + t + "»"; }
    }).then(function (r) {
      pracFin();
      pracRes('<div class="alerta ok">' + ic("check-circle") + "<div><b class=t>Te escuché bien</b>Entendí: «" + esc(r.texto) + "». Tu micrófono funciona. Ya puedes empezar.</div></div>");
      $("#prac-ir span").textContent = "Repetir la práctica";
      A.speak("Te escuché bien. Entendí: " + r.texto + ". Tu micrófono funciona. Ya puedes empezar tu trámite.");   // nada de esto se guarda
    }).catch(function (e) {
      pracFin(); var c = e && e.codigo; if (c === "cancelado") { pracRes(""); return; }
      if (c === "no-escuche" && e.veces >= 2) c = "no-escuche-2";
      var m = A.mensajeVoz(c);
      pracRes('<div class="alerta err">' + ic(m.ic) + "<div><b class=t>" + esc(m.t) + "</b>" + esc(m.d) + " También puedes seguir con el teclado: escribe y toca Enviar." +
        '<div class="acciones"><button class="btn btn-outline" type="button" data-acc="prac-teclado">' + ic("keyboard", 20) + "Usar el teclado</button></div></div></div>");
      $("#prac-ir span").textContent = m.reintentar ? "Intentar de nuevo" : "Practicar ahora";
      A.speak(m.d + " Puedes seguir con el teclado.");
    });
  }
  $("#prac-ir").addEventListener("click", practicar);
  $("#prac-omitir").addEventListener("click", function () { cerrarDlg($("#dlg-inicio")); });
  $("#dlg-inicio-ok").addEventListener("click", function () { cerrarDlg($("#dlg-inicio")); });
  $("#dlg-inicio").addEventListener("close", function () { A.abortListen(); A.cancelSpeech(); pracFin(); escribir(KEY_PRAC, { visto: true }); });   // solo se recuerda que ya se ofreció; lo dicho no se guarda
  $("#btn-practica").addEventListener("click", abrirInicio);
  function ofrecerInicio() {
    if (leer(KEY_PRAC, null) || PR.on() || /[?&]modo=prueba(&|$)/.test(location.search) || hayAvance() || $("#dlg-inicio").open) return;
    abrirInicio();
  }

  /* ------------------------------------ inactividad: refuerzo de paciencia (HU-047 CA-03) */
  var INACT_MS = (global.VT_CONFIG && global.VT_CONFIG.inactividadMs) || 45000, tInact = null;
  function armarInact() { clearTimeout(tInact); tInact = setTimeout(avisarPaciencia, INACT_MS); }
  function avisarPaciencia() {
    if (vistaActual !== "tramite" || !hayAvance() || S.step === "constancia" || $("#dlg-inicio").open || $("#aviso-paciencia")) return;
    var body = $("#conv-body"), d = document.createElement("div"), msg = "Tómate tu tiempo, tus datos están guardados.";
    d.className = "alerta ok"; d.id = "aviso-paciencia"; d.setAttribute("role", "status"); d.setAttribute("data-hu", "HU-047");
    d.innerHTML = ic("clock") + "<div><b class=t>" + msg + "</b>No hay prisa. Cuando quieras, sigue donde quedaste.</div>";
    body.insertBefore(d, body.firstChild); hablar(msg);
  }
  ["pointerdown", "keydown", "input", "touchstart"].forEach(function (e) {
    document.addEventListener(e, function () { var a = $("#aviso-paciencia"); if (a) a.remove(); armarInact(); }, true);
  });
  armarInact();

  /* ------------------------------------------------ enrutado por hash (app shell) */
  var RUTAS = { inicio: "Inicio", tramite: "Mi trámite", historial: "Historial", conexion: "Conexión", glosario: "Glosario", ajustes: "Ajustes", perfil: "Perfil",
    ayuda: "Ayuda", privacidad: "Privacidad", accesibilidad: "Accesibilidad", acerca: "Acerca de", opinion: "Tu opinión" };
  var vistaActual = null, focoAsistente = false;
  function rutaDeHash() { var m = /^#\/([a-z]+)/.exec(location.hash); return m && RUTAS[m[1]] ? m[1] : null; }
  function mostrarVista(id, inicial) {
    if (vistaActual === "tramite" && id !== "tramite") { A.cancelSpeech(); A.abortListen(); }
    if (typeof cerrarMenu === "function" && id !== "tramite") cerrarMenu(false);
    document.documentElement.setAttribute("data-vista", id);
    if (id === "opinion" && vistaActual !== "opinion") OP_PREV = vistaActual;
    $$("[data-view]").forEach(function (v) { v.hidden = v.getAttribute("data-view") !== id; });
    $$("[data-nav]").forEach(function (a) { if (a.getAttribute("data-nav") === id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.title = RUTAS[id] + " · VozTrámite";
    $("#top-title").textContent = RUTAS[id];
    if (id === "tramite") medirPie();   // la vista estaba oculta al primer pintado: sin esto la barra «Continuar» queda detrás de «Hablar»
    if (id === "inicio") pintarContinuar();
    if (id === "conexion") pintarGuardado();
    if (id === "historial") pintarHistorial();
    if (id === "perfil") pintarPerfilUI();
    if (id === "ajustes") { pintarCompat(); pintarVoces(); pintarIA(); pintarPrueba(); }
    if (id === "ayuda") { pintarAyuda($("#ayuda-q").value); if (!inicial) PR.evento("ayuda"); }   // modo prueba: cuenta como uso de Ayuda
    if (id === "opinion") pintarOpinion();
    vistaActual = id;
    if (id === "tramite") { setTimeout(ofrecerInicio, 0); registrarPantalla(); }
    if (inicial) { focoAsistente = false; return; }
    window.scrollTo(0, 0);
    var vista = $('[data-view="' + id + '"]'), h = vista.querySelector("h1, h2");
    var destino = focoAsistente && id === "tramite" ? $("#conv-body") : h;
    focoAsistente = false;
    if (destino) { if (!destino.hasAttribute("tabindex")) destino.setAttribute("tabindex", "-1"); destino.focus({ preventScroll: true }); }
    var live = $("#live"); live.textContent = "";
    setTimeout(function () { live.textContent = "Ahora estás en " + RUTAS[id]; }, 60);
  }
  function enrutar(inicial) {
    var id = rutaDeHash();
    if (!id) {
      // Sin hash: si había un trámite a medias se retoma ahí; si no, inicio. Un hash desconocido también cae en inicio.
      id = (inicial && !location.hash && S.retomado) ? "tramite" : "inicio";
      try { history.replaceState(null, "", "#/" + id); } catch (e) { location.hash = "#/" + id; }
    }
    mostrarVista(id, inicial);
  }
  window.addEventListener("hashchange", function () { enrutar(false); });
  $("#skip-asistente").addEventListener("click", function () {
    focoAsistente = true;
    if (rutaDeHash() === "tramite") { var e = $("#conv-body"); focoAsistente = false; if (e) e.focus(); }
  });

  /* --------------------------------------------------------------- inicio */
  aplicarPrefs();
  pintarPerfilUI();
  pintarHistorial();
  pintarGlosario("");
  pintarVoces(); pintarIA(); pintarAyuda(""); pintarOpinion(); pintarPrueba();
  S.retomado = S.step !== "tramite"; RETO = S.retomado;
  setConn(nivelAuto(), "auto");
  render(true);
  setTimeout(function () { if (CONN.origen === "auto" && navigator.onLine !== false) medirConexion(true); }, 300);   // HU-008: prueba rápida en segundo plano
  enrutar(true);
  S.retomado = false;
  if (/[?&]modo=prueba(&|$)/.test(location.search) && !PR.on()) pedirPrueba();   // ?modo=prueba: pide el código y el segmento del participante

  // Para pruebas de aceptación automáticas
  global.VT.__estado = function () { return S; };
})(window);
