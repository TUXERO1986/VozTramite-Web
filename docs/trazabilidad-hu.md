# Trazabilidad de las 33 historias de usuario implementadas

Cadena: **HU → Arquitectura → User Flow → Wireframe → Mockup → Landing → Prueba de aceptación**.

## Criterio de selección

Se eligieron las HU que responden al problema (completar un trámite por voz, con baja conectividad y lenguaje claro) y se descartaron las accesorias o repetidas:

- **HU-001, HU-002 y HU-003** son historias nuevas de la iteración Lean UX tras la validación con usuarios (práctica de voz, dictado tolerante a pausas y aviso de identidad simulada); ya no repiten a HU-009, HU-010 y HU-011, y se implementan en la versión 1.1.
- **HU-022** repite el nombre de HU-014 (recuperación ante errores de autenticación) y se cubre con ella.
- Se dejaron fuera preferencias y refuerzos que no cambian el núcleo (HU-004, 005, 007, 019, 020, 024, 035, 036, 040, 041, 043, 044, 045, 046).

## Las 33 HU implementadas y sus pruebas

Cada criterio de aceptación (CA-01, CA-02 y CA-03) tiene al menos una prueba en [`pruebas/acceptance.py`](pruebas/acceptance.py); los identificadores PA-xx son los de [`pruebas/resultados.md`](pruebas/resultados.md) (y `resultados.json`). Además hay filas de las correcciones heurísticas (HE-xx), accesibilidad y responsive al final de ese archivo. Los estados «Cumple»/«No cumple» están en esos archivos.

| HU | Historia | Dónde se prueba | Pruebas por criterio de aceptación | Escenarios |
|---|---|---|---|---|
| HU-001 | Práctica guiada de voz en el primer uso | Diálogo «Antes de empezar» al abrir `#/tramite` por primera vez (y Ajustes · «Practicar mi voz») | **CA-01** PA-01, PA-06 · **CA-02** PA-02 · **CA-03** PA-03 | **ES-01** PA-04 · **ES-02** PA-05 |
| HU-002 | Dictado tolerante a pausas | Pregunta de fecha del asistente (fecha por partes, selector) y Ajustes · «Hablo despacio» | **CA-01** PA-07 · **CA-02** PA-08, PA-12 · **CA-03** PA-09 | **ES-01** PA-10 · **ES-02** PA-11 |
| HU-003 | Aviso previo en la verificación de identidad simulada | Asistente · paso Identidad (aviso fijo, ejemplo, escritura visible y pistas) | **CA-01** PA-13 · **CA-02** PA-14 · **CA-03** PA-15 | **ES-01** PA-16 · **ES-02** PA-17 |
| HU-006 | Lectura de instrucciones en audio para baja alfabetización digital | Asistente · botón Repetir y voz del asistente | **CA-01** PA-18 · **CA-02** PA-19 · **CA-03** PA-20 | — |
| HU-008 | Diagnóstico rápido del estado de la conexión antes de iniciar | Vista `#/conexion` · «Medir mi conexión» y chip de conexión (barra lateral o superior) | **CA-01** PA-21, PA-24 · **CA-02** PA-22 · **CA-03** PA-23 | — |
| HU-009 | Modo de baja conectividad para optimización de recursos | Vista `#/conexion` · Modo ligero; el aviso de señal regular/débil aparece en `#/tramite` | **CA-01** PA-25 · **CA-02** PA-26 · **CA-03** PA-27 | — |
| HU-010 | Asistencia por voz para evitar la escritura manual | Asistente · botón Hablar con transcripción; Ajustes · selector «Voz del asistente» (PA-40) | **CA-01** PA-28 · **CA-02** PA-29, PA-31 · **CA-03** PA-30 | — |
| HU-011 | Recuperación y almacenamiento local ante cortes de señal | Vista `#/tramite` y tarjeta «Continúa donde quedaste» en `#/inicio` · avance guardado | **CA-01** PA-32, PA-35 · **CA-02** PA-33 · **CA-03** PA-34 | — |
| HU-012 | Autenticación por preguntas biográficas | Asistente · paso Identidad | **CA-01** PA-36 · **CA-02** PA-37 · **CA-03** PA-38 | — |
| HU-013 | Autenticación guiada paso a paso | Asistente · «Pregunta 1 de 2» con progreso | **CA-01** PA-39 · **CA-02** PA-40 · **CA-03** PA-41 | — |
| HU-014 | Recuperación ante errores de autenticación | Asistente · respuesta incorrecta: intentos y alternativas | **CA-01** PA-42 · **CA-02** PA-43 · **CA-03** PA-44 | — |
| HU-015 | Traducción de lenguaje administrativo | Asistente · «Quiero sacar mi DNI nuevo» se traduce al trámite oficial con «porque dijiste “…”» o «(según la IA)»; los 4 trámites se reconocen con frases naturales, con o sin IA (PA-39, PA-41 y PA-45); tocar una tarjeta lleva directo a Requisitos y por texto o voz la confirmación aparece arriba (PA-43) | **CA-01** PA-45, PA-48 · **CA-02** PA-46 · **CA-03** PA-47 | — |
| HU-016 | Privacidad y constancia del trámite | Modo privado («Privado», en la cabecera de la tarjeta de conversación de `#/tramite`), constancia con código y vista `#/privacidad` (PA-48) | **CA-01** PA-49, PA-53 · **CA-02** PA-50, PA-52 · **CA-03** PA-51 | — |
| HU-017 | Guía para la validación de identidad | Asistente · explicación previa de por qué se pregunta | **CA-01** PA-54 · **CA-02** PA-55 · **CA-03** PA-56 | — |
| HU-018 | Explicación del uso del DNI electrónico | Asistente · «¿Tengo DNI electrónico?» | **CA-01** PA-57 · **CA-02** PA-58 · **CA-03** PA-59 | — |
| HU-021 | Confirmación de identidad validada | Asistente · aviso verde visual y auditivo | **CA-01** PA-60 · **CA-02** PA-61 · **CA-03** PA-62 | — |
| HU-023 | Explicación de términos técnicos | Vista `#/glosario` y términos subrayados en `#/tramite` | **CA-01** PA-63 · **CA-02** PA-64 · **CA-03** PA-65 | — |
| HU-025 | Orientación durante el trámite | Panel «Tu avance» de `#/tramite` y encabezado «Paso X de Y» | **CA-01** PA-66, PA-69 · **CA-02** PA-67 · **CA-03** PA-68 | — |
| HU-026 | Información en lenguaje sencillo | Todo el asistente: frases cortas y ejemplos | **CA-01** PA-70 · **CA-02** PA-71 · **CA-03** PA-72 | — |
| HU-027 | Guía por voz durante el trámite | Asistente · el asistente lee cada pregunta y da un ejemplo | **CA-01** PA-73, PA-76 · **CA-02** PA-74 · **CA-03** PA-75 | — |
| HU-028 | Confirmación de información ingresada | Asistente · paso Confirmación con Confirmar/Corregir | **CA-01** PA-77 · **CA-02** PA-78 · **CA-03** PA-79 | — |
| HU-029 | Realización autónoma del trámite | Asistente · flujo completo sin ayuda externa | **CA-01** PA-80 · **CA-02** PA-81 · **CA-03** PA-82 | — |
| HU-030 | Recuperación ante errores | Asistente · «No te entendí» con reintento y teclado; «Tengo una duda» responde con IA o, sin ella, con el glosario (PA-41); «Usar IA» apagado no llama a la red (PA-44); «¿Te sirvió?» y «No es lo que quise decir» (PA-45) | **CA-01** PA-83, PA-86, PA-87, PA-88, PA-90 · **CA-02** PA-84 · **CA-03** PA-85, PA-89 | — |
| HU-031 | Consulta previa de requisitos | Asistente · paso Requisitos con lista marcable | **CA-01** PA-91 · **CA-02** PA-92 · **CA-03** PA-93 | — |
| HU-032 | Continuación después de una dificultad | Asistente · «Retomar donde quedaste»; «Empezar otro trámite» pide confirmación y ofrece «Deshacer» (PA-46) | **CA-01** PA-94, PA-97, PA-99 · **CA-02** PA-95, PA-98 · **CA-03** PA-96 | — |
| HU-033 | Flujo continuo sin redirecciones externas | App shell de una sola página: las vistas cambian por hash sin recargar ni redirigir (PA-29 y PA-35) | **CA-01** PA-100, PA-103 · **CA-02** PA-101 · **CA-03** PA-102 | — |
| HU-034 | Indicación clara del siguiente paso a seguir | Asistente · «Después:» y pantalla Qué sigue | **CA-01** PA-104 · **CA-02** PA-105 · **CA-03** PA-106 | — |
| HU-037 | Tolerancia y retención de datos ante latencia de conexión | Asistente · respuestas en cola cuando no hay señal | **CA-01** PA-107 · **CA-02** PA-108 · **CA-03** PA-109 | — |
| HU-038 | Visualización integrada de constancias sin descargas complejas | Asistente · constancia visible en la misma página | **CA-01** PA-110 · **CA-02** PA-111 · **CA-03** PA-112 | — |
| HU-039 | Sustitución de escritura en pantalla por dictado guiado | Asistente · pregunta de datos dictada; correo dictado con «arroba» y «punto» (PA-42) | **CA-01** PA-113, PA-116, PA-117 · **CA-02** PA-114 · **CA-03** PA-115 | — |
| HU-042 | Guía atómica de paso único (one-step-at-a-time) | Asistente · una sola pregunta por pantalla | **CA-01** PA-118 · **CA-02** PA-119 · **CA-03** PA-120 | — |
| HU-047 | Modo de interacción accesible para personas no familiarizadas con lo digital | Vista `#/ajustes` · Modo simple (PA-28 comprueba que el panel lateral de `#/tramite` se oculta; privacidad, conexión y «Empezar otro trámite» pasan a «Privacidad y conexión», debajo del contenido; PA-47 mide el layout) | **CA-01** PA-121, PA-124 · **CA-02** PA-122 · **CA-03** PA-123 | — |
| HU-048 | Validación auditiva y confirmación progresiva de avance seguro | Asistente · lectura en voz alta de cada dato | **CA-01** PA-125 · **CA-02** PA-126 · **CA-03** PA-127 | — |

HU sin prueba en alguno de sus 3 CA: ninguna.
