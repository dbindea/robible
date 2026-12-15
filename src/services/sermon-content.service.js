// Forma del documento de preparación, recuento y generación de la schiță.
//
// Todo lo de este archivo es puro: entra un objeto, sale otro. Vive separado de
// los componentes para poder probarlo sin navegador, que es donde de verdad
// duele equivocarse — si la generación de la schiță pierde un punto, el
// predicador lo descubre en el púlpito.
//
// El documento se guarda como JSON en `sermons.content_json`. Nunca se consulta
// por dentro desde SQL: se carga entero, se edita y se vuelve a guardar entero.

export const CONTENT_VERSION = 1;

/**
 * Documento vacío. Se crea con TODAS las claves presentes aunque estén en
 * blanco: así los componentes no tienen que comprobar si existen y un
 * documento viejo al que le falte algo se completa al pasar por `normalize`.
 */
export const emptyContent = () => ({
  version: CONTENT_VERSION,
  // Paso TEXT: palabras o expresiones marcadas dentro de la perícopa.
  marks: [],
  // Paso TEXT: el cuaderno de servilleta. Ocurrencias, versículos que vienen a
  // la memoria, una ilustración que se acaba de oír — lo que se apunta ANTES de
  // saber qué predicación va a salir. No se predica ni se publica: no entra en
  // el recuento de palabras, ni en el documento, ni en el PDF, ni en la página
  // pública. Se escribe aquí y se relee plegado en los pasos siguientes.
  notes: '',
  // Paso TEXT: el diagrama del pasaje. La perícopa volcada y sangrada a mano
  // con el tabulador para ver cómo está construida —qué depende de qué—, que
  // es un trabajo distinto del de apuntar ocurrencias. Como `notes`, es
  // material de trabajo: no se predica ni se publica.
  diagram: '',
  // Paso OBSERVARE: cinco preguntas, todas opcionales.
  observation: { repeats: '', contrasts: '', actions: '', tension: '', truth: '' },
  // Paso CONTEXT.
  context: { before: '', after: '', historical: '' },
  // Paso IDEE. El orden de las claves es el del curso y no es decorativo: la
  // idea exegética (lo que el texto dijo a SUS destinatarios) y el propósito
  // (lo que Dios quiere cambiar hoy) son los dos insumos con los que se
  // formula `central`, la idea homilética. Sin el primer paso se predica lo
  // que a uno le apetece; sin el segundo, una clase de historia antigua.
  //
  // `exegetical` se añadió después: los documentos anteriores no la traen y
  // `normalizeContent` la rellena en blanco. Por eso se mezcla con `base.idea`
  // en vez de sustituirla.
  idea: { exegetical: '', purpose: '', central: '', question: '' },
  // Paso STRUCTURA: puntos con subpuntos. Máximo dos niveles.
  structure: [],
  // Paso STRUCTURA: la propoziția de tranziție, la frase que enlaza la idea
  // omiletică con las divisiones. Va suelta y no dentro de `idea` porque se
  // escribe aquí, mirando ya los puntos: se formula con el número, la palabra
  // clave en plural y la pregunta analítica, y sin ella el auditorio pasa de la
  // introducción al primer punto sin saber qué le van a contar.
  transition: '',
  // Paso DEZVOLTARE. El mapa va por id, y admite **las dos clases de id**: la
  // de un punto (`p_…`) guarda `{ explain, illustrate, apply, refs }`, la de un
  // subpunto (`s_…`) guarda `{ text, refs }`. Un subpunto se desarrolla en un
  // solo texto seguido a propósito: es una división del punto, no un punto
  // entero, y repetirle las tres casillas convertía la pantalla en un
  // formulario interminable. Los ids no chocan porque `newPoint` y
  // `newSubpoint` los prefijan distinto.
  development: {},
  // La introducción se escribe dentro de DEZVOLTARE, antes de los puntos; la
  // conclusión, en FINALIZARE.
  intro: '',
  conclusion: '',
});

/**
 * Completa un documento con lo que le falte.
 *
 * Hace falta porque el documento se guarda en el dispositivo del usuario y
 * puede venir de una versión anterior de la app: acceder a
 * `content.idea.central` sobre un documento sin `idea` reventaría la pantalla
 * de preparación con el trabajo del predicador dentro.
 */
export const normalizeContent = (raw) => {
  const base = emptyContent();
  if (!raw) return base;

  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (!obj || typeof obj !== 'object') return base;

  return {
    version: CONTENT_VERSION,
    marks: Array.isArray(obj.marks) ? obj.marks : base.marks,
    notes: typeof obj.notes === 'string' ? obj.notes : '',
    // El diagrama del texto: la perícope volcada y tabulada a mano para ver la
    // estructura del pasaje. Campo aparte de `notes` porque son dos cosas
    // distintas — uno es el texto bíblico ordenado, el otro los apuntes — y
    // mezclados en el mismo campo el diagrama se pierde entre las ideas.
    diagram: typeof obj.diagram === 'string' ? obj.diagram : '',
    observation: { ...base.observation, ...(obj.observation || {}) },
    context: { ...base.context, ...(obj.context || {}) },
    idea: { ...base.idea, ...(obj.idea || {}) },
    structure: Array.isArray(obj.structure) ? obj.structure : base.structure,
    transition: typeof obj.transition === 'string' ? obj.transition : '',
    development: obj.development && typeof obj.development === 'object' ? obj.development : base.development,
    intro: typeof obj.intro === 'string' ? obj.intro : '',
    conclusion: typeof obj.conclusion === 'string' ? obj.conclusion : '',
  };
};

// ── Pasos ───────────────────────────────────────────────
// El orden importa: es el recorrido que propone la aplicación. Se puede
// retroceder y saltar, pero no reordenar.
//
// **Siete pasos desde el 15 sep 2026; antes eran ocho.** La introducción dejó
// de ser un paso propio y se escribe dentro de DEZVOLTARE, en la misma pantalla
// y antes de los puntos.
//
// Por qué: como paso suelto, entre STRUCTURĂ y DEZVOLTARE, obligaba a parar el
// trabajo de las divisiones para redactar un texto que depende justamente de
// ellas. Juntas se ve la predicación entera de un vistazo — se entra, se
// desarrolla — que es como se predica.
//
// El campo `content.intro` NO se toca: sigue existiendo, con lo que ya haya
// escrito cada uno. Lo que cambia es dónde se edita, no dónde se guarda, así
// que no hace falta migrar nada. `GUIA.intro` tampoco se toca: su guía se
// enseña ahora al lado del campo, dentro de DEZVOLTARE.
export const STEPS = ['text', 'observation', 'context', 'idea', 'structure', 'development', 'final'];

/**
 * Cuánto hay hecho de cada paso. Alimenta la línea de progreso.
 * No sirve para bloquear nada: ningún paso es obligatorio.
 */
export const stepCompletion = (content) => {
  const c = normalizeContent(content);
  const algo = (o) => Object.values(o).some((v) => String(v || '').trim().length > 0);
  return {
    // Las notas cuentan tanto como las marcas: hay quien llega al texto con una
    // página de apuntes y todavía ninguna palabra subrayada.
    text: c.marks.length > 0 || c.notes.trim().length > 0 || c.diagram.trim().length > 0,
    observation: algo(c.observation),
    context: algo(c.context),
    idea: algo(c.idea),
    structure: c.structure.length > 0 || c.transition.trim().length > 0,
    // La introducción ya no es un paso, pero su clave se conserva: la leen el
    // PDF y la vista pública para saber si hay algo que imprimir.
    intro: c.intro.trim().length > 0,
    // `algo` recorre los valores del objeto, así que vale igual para el
    // desarrollo de un punto (tres casillas) y para el de un subpunto (una).
    // Cuenta también la introducción, que ahora se escribe en este paso.
    development: c.intro.trim().length > 0 || Object.values(c.development).some((d) => algo(d || {})),
    final: c.conclusion.trim().length > 0,
  };
};

// ── Estructura ──────────────────────────────────────────

export const newPoint = (title = '') => ({
  id: `p_${crypto.randomUUID().slice(0, 8)}`,
  title,
  refs: [],
  subpoints: [],
});

export const newSubpoint = (title = '') => ({
  id: `s_${crypto.randomUUID().slice(0, 8)}`,
  title,
});

/**
 * Mueve un punto arriba o abajo. Devuelve un array nuevo; si el movimiento se
 * sale de los extremos, devuelve el mismo orden sin tocar nada.
 */
export const movePoint = (structure, index, delta) => {
  const destino = index + delta;
  if (destino < 0 || destino >= structure.length) return structure;
  const copia = [...structure];
  [copia[index], copia[destino]] = [copia[destino], copia[index]];
  return copia;
};

// ── Recuento ────────────────────────────────────────────

// Palabras por minuto predicando. Es bastante más lento que leer en voz alta:
// hay pausas, énfasis y miradas al auditorio. El valor sale de la referencia de
// la especificación (1.927 palabras ≈ 29 minutos) y es **orientativo**: sirve
// para saber si una predicación se va de largo, no para cronometrarla.
export const WORDS_PER_MINUTE = 66;

export const countWords = (texto) => {
  if (!texto || typeof texto !== 'string') return 0;
  const limpio = texto.trim();
  return limpio ? limpio.split(/\s+/).length : 0;
};

/**
 * Palabras de un texto de la predicación, sin la sintaxis de marcado.
 *
 * El `##` de un subtítulo contaría como una palabra más por rótulo, y nadie
 * predica un `##`. Los asteriscos y las llaves van pegados a sus palabras y no
 * cambiaban el recuento, pero pasar los tres por el mismo sitio ahorra tener
 * que acordarse la próxima vez que se añada una sintaxis.
 */
const palabrasPredicadas = (texto) => countWords(quitarMarcas(texto));

/** Palabras de todo lo que se predica: intro, puntos, desarrollo y conclusión. */
export const sermonWordCount = (content) => {
  const c = normalizeContent(content);
  // `notes` queda fuera a propósito: es el cuaderno de trabajo, no se predica.
  // Contarlo daría una duración inflada justo a quien más apunta.
  let total = palabrasPredicadas(c.intro) + palabrasPredicadas(c.transition) + palabrasPredicadas(c.conclusion);

  for (const punto of c.structure) {
    total += palabrasPredicadas(punto.title);
    for (const sub of punto.subpoints || []) {
      total += palabrasPredicadas(sub.title) + palabrasPredicadas(c.development[sub.id]?.text);
    }
    const d = c.development[punto.id];
    if (d) total += palabrasPredicadas(d.explain) + palabrasPredicadas(d.illustrate) + palabrasPredicadas(d.apply);
  }
  return total;
};

export const estimatedMinutes = (palabras) => Math.max(1, Math.round(palabras / WORDS_PER_MINUTE));

// ── Schiță ──────────────────────────────────────────────

// 2 desde el 14 dic 2026: la aplicación y la conclusión ya no separan sus frases
// con una línea en blanco, porque una línea en blanco pasó a significar el hueco
// que el predicador deja a mano. Lo guardado con la 1 se migra al leerlo, en
// `normalizeOutline` — que es el único sitio que puede distinguir una cosa de la
// otra, porque el carácter es el mismo.
export const OUTLINE_VERSION = 2;

export const emptyOutline = () => ({
  version: OUTLINE_VERSION,
  idea: '',
  intro: [],
  // La frase con la que se pasa de la introducción a las divisiones. Va entera
  // y no recortada como el resto: es lo único de la schiță que se dice tal cual
  // está escrito, y media frase desde el atril no sirve de nada.
  transition: '',
  points: [],
  application: '',
  conclusion: '',
  // Instantánea de la última generación, para poder distinguir después lo que
  // ha escrito el predicador de lo que puso la aplicación. Ver `mergeOutline`.
  base: null,
});

// ── Marcado manual ──────────────────────────────────────
//
// Lo que va entre asteriscos sale tal cual en la schiță. El corte automático de
// arriba adivina, y adivinar sobre el texto de una predicación sale mal: se
// queda con el principio de la frase, que casi nunca es lo que el predicador
// quiere ver desde el atril.
//
// El asterisco se eligió porque ya es el gesto de "esto va destacado" en
// WhatsApp, y porque sobrevive a copiar y pegar entre dispositivos. La interfaz
// los pone por ti al seleccionar y pulsar el botón; escribirlos a mano funciona
// igual.
const MARCA = /\*([^*\n]+)\*/g;

/** Las expresiones marcadas de un texto, en el orden en que aparecen. */
export const marcadas = (texto) => {
  if (!texto || typeof texto !== 'string') return [];
  return [...texto.matchAll(MARCA)].map((m) => m[1].trim()).filter(Boolean);
};

// ── Subtítulo del predicador ────────────────────────────
//
// La tercera sintaxis de marcado, y la única de LÍNEA: `## Zidirea casei` al
// principio de una línea la convierte en un rótulo —mayúsculas, negrita y aire
// antes y después—.
//
// Sustituye a las etiquetas fijas «EXPLICĂ / ILUSTREAZĂ / APLICĂ», que salían
// impresas encima de cada casilla del desarrollo. Eran andamio del curso de
// homilética, no de la predicación: quien la lee no necesita saber qué casilla
// del formulario rellenó el predicador, y quien la predica quiere sus propios
// rótulos («ZIDIREA CASEI», «TERMINAREA CASEI») donde de verdad hacen falta.
//
// Es de línea y no de delimitadores a propósito: un subtítulo ES una línea
// entera, así que no puede chocar con `*marca*` ni con `{{cita}}`, que marcan
// trozos de DENTRO de la frase. Se aceptan de DOS a seis almohadillas —quien
// pega desde Markdown escribe `##` o `###`— y se exige un espacio detrás.
//
// Dos y no una: con una sola, cualquier línea escrita antes de que esto
// existiera que empezara por `# ` —una nota numerada, algo pegado de otro
// sitio— se convertía en rótulo de golpe. Dos almohadillas es lo que pone el
// botón y lo que nadie escribe sin querer.
const SUBTITULO = /^[ \t]*#{2,6}[ \t]+(.*\S)[ \t]*$/;

// La misma cosa para limpiar un texto de varias líneas de golpe. Va aparte
// porque `replace` con una expresión global y una con `^…$` no son la misma
// herramienta: ésta tiene `m` para que `^` valga en cada línea.
const MARCADOR_SUBTITULO = /^[ \t]*#{2,6}[ \t]+/gm;

/**
 * El rótulo de una línea de subtítulo, o `''` si esa línea no lo es.
 *
 * Devuelve el texto TAL CUAL, con el marcado que lleve dentro: lo usa el botón
 * de la interfaz para quitar el `##`, y ahí borrar de paso los asteriscos del
 * predicador sería destruirle lo que escribió. Quien lo pinta ya lo limpia.
 */
export const subtituloDe = (linea) => (typeof linea === 'string' ? (linea.match(SUBTITULO)?.[1] || '').trim() : '');

/**
 * El texto sin el marcador de línea del subtítulo, conservando el resto del
 * marcado.
 *
 * Lo necesita quien pinta EN LÍNEA —`runsDeTexto`, en el PDF— porque ahí un
 * rótulo de línea no significa nada y el `##` salía impreso tal cual. Pasa en
 * los campos que no se trocean en bloques: la transición y los de la schiță,
 * que se editan a mano la noche antes de predicar.
 */
export const sinMarcadorDeSubtitulo = (texto) =>
  typeof texto === 'string' ? texto.replace(MARCADOR_SUBTITULO, '') : '';

// ── Cita en línea ───────────────────────────────────────
//
// El asterisco destaca una PALABRA suelta para la schiță; esto es otra cosa:
// mete el VERSÍCULO ENTERO dentro del párrafo, en el sitio exacto donde se va
// a leer en voz alta. Referencia y texto van entre llaves dobles, separados
// por una barra — `{{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu…}}` —
// porque el asterisco ya está cogido y una coma o un guion aparecen todo el
// rato dentro de una cita bíblica; la barra, no.
//
// Se inserta con el buscador de referencias (el mismo que ya existía para
// añadir una referencia al pie del punto), no escribiéndola a mano: nadie
// debería teclear el texto de un versículo entero letra a letra.
const CITA = /\{\{([^{}|]+)\|([^{}]+)\}\}/g;

/** El texto sin los asteriscos NI las citas, para leerlo, contarlo o generar
 *  la schiță a partir de él. Una cita se aplana a «referencia: versículo»
 *  para que no desaparezca de un plumazo — en `countWords` cuenta como lo que
 *  se predica, y en la schiță puede servir de material para el resumen
 *  automático si no hay nada marcado con asteriscos. */
export const quitarMarcas = (texto) =>
  typeof texto === 'string' ? texto.replace(MARCADOR_SUBTITULO, '').replace(MARCA, '$1').replace(CITA, '$1: $2') : '';

/**
 * Inserta una cita en la posición `[desde, hasta)` de un texto.
 *
 * Si había algo seleccionado, la cita lo sustituye — sirve para rellenar un
 * hueco ya escrito («aquí la cita») sin dejar el texto viejo al lado. Si no
 * había selección, se inserta en el cursor. Devuelve dónde queda el cursor
 * después, para no tener que ir a buscarlo.
 */
export const insertarCita = (texto, desde, hasta, ref) => {
  const t = typeof texto === 'string' ? texto : '';
  const bloque = `{{${ref.label}|${ref.text}}}`;
  const nuevo = t.slice(0, desde) + bloque + t.slice(hasta);
  return { texto: nuevo, cursor: desde + bloque.length };
};

// ── Bloques de presentación ─────────────────────────────
//
// El predicador escribe cada campo en un `textarea`, y ahí sólo tiene dos
// gestos: el salto de línea y la línea en blanco. Esta función los traduce a lo
// que se imprime, y es la capa que comparten el PDF, el documento en pantalla y
// la página pública — por el mismo motivo que `segmentarTexto`: tres troceados
// distintos acaban enseñando tres cosas distintas, y el que se descubre tarde
// es siempre el impreso.
//
// Una LÍNEA EN BLANCO era antes exactamente eso en el papel: un renglón vacío,
// mucho más aire del que separa dos párrafos de un libro. Ahora abre un párrafo
// nuevo y el aire lo pone el espaciado del bloque, que es la mitad. Un salto de
// línea simple sigue siendo un salto dentro del mismo párrafo.
//
// Devuelve bloques `{ tipo: 'parrafo' | 'subtitulo' | 'cita', texto, label? }`.
// El texto de un `parrafo` puede seguir trayendo `*marcas*` y hasta una
// `{{cita}}` en línea: de eso se encarga `segmentarTexto` después.

// Qué puede quedar detrás de una cita sin que cuente como texto: el punto que
// cierra la frase, una coma, un paréntesis o unas comillas.
const SOLO_CIERRE = /^[\s.,;:!?)\]»”"'…]*$/;

/**
 * Parte un párrafo sacando a bloque las citas que lo merecen.
 *
 * La regla es una: **una cita sale a bloque cuando no lleva nada detrás en su
 * línea**, más allá del punto que cierra la frase. Así salen a bloque las dos
 * formas en que se escribe casi siempre —sola en su línea, o detrás de
 * «Domnul spune:»— y ese punto final se queda pegado al versículo en vez de
 * abrir un párrafo nuevo con un carácter dentro.
 *
 * Si queda texto detrás, la cita se queda EN LÍNEA, aunque abra la línea:
 * sacarla dejaría ese texto huérfano en un párrafo que empieza por una coma o
 * por una raya.
 */
const bloquesDeParrafo = (parrafo) => {
  const bloques = [];
  let pendiente = '';
  let cursor = 0;

  const volcar = () => {
    const t = pendiente.trim();
    if (t) bloques.push({ tipo: 'parrafo', texto: t });
    pendiente = '';
  };

  for (const m of parrafo.matchAll(CITA)) {
    const antes = parrafo.slice(cursor, m.index);
    const finCita = m.index + m[0].length;
    const salto = parrafo.indexOf('\n', finCita);
    const finLinea = salto === -1 ? parrafo.length : salto;
    const restoLinea = parrafo.slice(finCita, finLinea);

    const cierraLinea = SOLO_CIERRE.test(restoLinea);

    if (!cierraLinea) {
      pendiente += antes + m[0];
      cursor = finCita;
      continue;
    }

    pendiente += antes;
    volcar();
    bloques.push({
      tipo: 'cita',
      label: m[1].trim(),
      texto: `${m[2]}${cierraLinea ? restoLinea : ''}`.trim(),
    });
    cursor = cierraLinea ? finLinea : finCita;
  }

  pendiente += parrafo.slice(cursor);
  volcar();
  return bloques;
};

export const bloquesDe = (texto) => {
  // Los saltos de Windows se normalizan aquí, en el único sitio por el que pasa
  // todo lo que se pinta. Un `textarea` ya devuelve `\n`, pero un texto que
  // llegue de fuera con `\r\n` dejaría un `\r` al final de cada línea y el
  // `##` del subtítulo no se reconocería — sin error y sin síntoma claro.
  const t = (typeof texto === 'string' ? texto : '').replace(/\r\n?/g, '\n');
  const bloques = [];

  for (const parrafo of t.split(/\n[ \t]*\n+/)) {
    let lineas = [];
    const volcar = () => {
      const unido = lineas.join('\n').trim();
      if (unido) bloques.push(...bloquesDeParrafo(unido));
      lineas = [];
    };
    for (const linea of parrafo.split('\n')) {
      // Un marcador sin texto detrás no es nada: se queda así al borrar el
      // rótulo recién creado, y se imprimía como un `##` suelto.
      if (/^[ \t]*#{2,6}[ \t]*$/.test(linea)) continue;

      const rotulo = subtituloDe(linea);
      if (rotulo) {
        // Un subtítulo a media línea parte el párrafo en dos: es un rótulo, no
        // una frase más.
        //
        // Y va LIMPIO de marcado: un rótulo se pinta entero en mayúsculas y
        // negrita, así que una `*marca*` dentro no significa nada y los
        // asteriscos salían impresos —marcar una palabra y convertir después
        // esa línea en subtítulo es un gesto de lo más normal—.
        volcar();
        bloques.push({ tipo: 'subtitulo', texto: quitarMarcas(rotulo) });
      } else {
        lineas.push(linea);
      }
    }
    volcar();
  }

  return bloques;
};

/**
 * La referencia bíblica *suelta* de una línea de schiță, sin su texto ni su
 * formato: «Ioan 3:16».
 *
 * Existe porque desde el 2 nov 2026 las referencias de apoyo se guardan con el
 * arranque del versículo (`{{Ioan 3:16|Fiindcă atât de mult…}}`) y hay un sitio
 * que necesita la etiqueta pelada: el Modo Amvon, donde la referencia es un
 * botón que abre el versículo entero buscándolo **por su `label`** en la copia
 * guardada en el dispositivo. Pasarle la línea con formato no encontraría nada
 * y el predicador se quedaría con el panel vacío delante de la congregación.
 */
export const etiquetaDeReferencia = (linea) => {
  const [bloque] = bloquesDe(linea || '');
  if (bloque?.tipo === 'cita') return bloque.label.trim();
  return quitarMarcas(linea || '').trim();
};

// ── Recorte para la schiță ──────────────────────────────
//
// La regla cambió el 14 dic 2026, a petición del propietario, después de
// imprimir la cartilla de una predicación de verdad y llevarla al atril. Las
// dos anteriores están en el historial de git; ésta parte de algo que él midió
// sobre el papel: **en un renglón de la cartilla caben unos 50 caracteres sin
// contar los espacios**, y una cartilla con todos los renglones llenos no sirve
// de nada — «así tendría la hoja llena de texto y no me ayudaría».
//
// De ahí las cuatro reglas de ahora:
//
//   1. Un renglón lleno es el 100 %, y se lo lleva la frase MÁS LARGA del
//      grupo. Las demás se recortan a la parte proporcional de su longitud, así
//      que lo que se ve de cada línea dice de un vistazo cuánto texto hay
//      debajo. El grupo es lo que va bajo un mismo titular en el papel: los
//      tres campos de un punto más sus subpuntos, o el campo suelto.
//   2. Ninguna frase sale entera, ni la más corta (`PORCION_MAXIMA`). Una frase
//      larga escrita tal cual es texto para leer, no una guía. La excepción es
//      el suelo de `PALABRAS_MINIMAS`: lo que no llega a seis palabras ya es un
//      apunte y sale completo.
//   3. Una frase SIN nada marcado es secundaria. Si en el grupo hay énfasis
//      —alguna marca, alguna cita—, la frase corta sin marcar no entra: el
//      predicador ya ha dicho dónde está lo importante, y «Poporul evreu era un
//      popor pregătit din timp de Dumnezeu» no hace falta en el atril.
//   4. Con marcas, el arranque son cinco PALABRAS PRINCIPALES y cada marca va
//      precedida de sus puntos suspensivos.
//
// Los números se ajustaron al alza el 14 dic 2026, con la cartilla nueva ya
// impresa: «necesito más palabras en las frases cortas, añade 2-3 más para que
// capte sentido; sé más generoso pero sin sobrecargar». Lo que subió es el SUELO
// y el ARRANQUE —lo que toca a las líneas cortas— y no `CARACTERES_LINEA`, que
// no es un ajuste sino la medida del renglón impreso.
//
// El grupo importa y es lo único que esta regla necesita que no tenía la
// anterior: sin mirar a las vecinas no hay forma de saber si una frase es larga
// o corta, y el «por ciento» de la regla 1 no significa nada.

// Lo que cabe en un renglón de la cartilla, CON los espacios: 392 pt de columna
// a 15 pt de cuerpo y 0,41 em por carácter (ver `EM_CARACTER` en
// `sermon-pdf.service.js`). Son los ~50 caracteres sin espacios que contó el
// propietario sobre el papel, que es la misma medida escrita de otra forma.
const CARACTERES_LINEA = 64;

// Una cita se mide con otra vara, y por eso tiene su propio tope: va dos puntos
// por debajo de las ideas (`T.schitaCita`), así que en el mismo ancho le caben
// más caracteres. Y la referencia que la encabeza puede ocupar seis («Ioan 1»)
// o veinticuatro («Faptele Apostolilor 2:38»): con un número fijo de palabras,
// la de referencia corta desaprovechaba media línea y la larga se derramaba a
// la siguiente — justo lo que no puede pasar en un documento que se reparte en
// caras medidas.
//
// Es un tope PRUDENTE: cuando el ajuste automático encoge la letra para que la
// cartilla quepa en una hoja, la columna no cambia de ancho, así que caben más
// caracteres, nunca menos.
const CARACTERES_CITA = 68;

// Ninguna frase entera: por corta que sea, se queda en esta parte de sí misma.
//
// Subió de 0,6 a 0,7 el 14 dic 2026 — «sé más generoso pero sin sobrecargar»—,
// y sólo se nota donde hacía falta: este techo únicamente manda cuando la frase
// más larga del grupo baja de unos 107 caracteres, es decir en los grupos de
// frases cortas. En un grupo con una frase larga, quien manda es el renglón
// (`CARACTERES_LINEA`) y este número no toca nada.
const PORCION_MAXIMA = 0.7;

// Pero nunca por debajo de seis palabras, y nunca recortando una frase que ya
// es un apunte: «Prima frază» acortada no queda más breve, queda ilegible.
//
// Eran cuatro hasta el 14 dic 2026, y cuatro es justo lo que acababa impreso en
// las líneas cortas: la regla proporcional le da a una frase corta la parte que
// le toca del renglón, que en un grupo con una frase larga son dos o tres
// palabras, y entonces este suelo era lo único que quedaba. «Necesito más
// palabras en las frases cortas, añade 2-3 más para que capte sentido»: seis.
//
// Consecuencia a la vista: una frase de seis palabras o menos sale ENTERA y sin
// puntos suspensivos, porque el suelo la cubre y entonces no se ha quedado nada
// fuera. Es la excepción aceptada a la regla 2 — una frase de seis palabras es
// ya un apunte, y recortarla a cinco no ahorra renglón ninguno.
const PALABRAS_MINIMAS = 6;

// Ninguna línea baja de esta parte del renglón, por mucho que la proporción le
// dé menos. Tres cuartos es lo que mide una idea en rumano —unas ocho o nueve
// palabras—, y por debajo la línea deja de situar la frase: lo que se leía en
// la cartilla era «Noi ca si crestini credem…» o «Aici nu este vorba despre…»,
// que no dicen nada de lo que venía detrás.
const PARTE_MINIMA = 0.75;

// Una frase sin marcar entra sólo si llega a esta parte de la más larga del
// grupo. Por debajo es frase de apoyo y en la cartilla estorba.
const PARTE_SECUNDARIA = 0.5;

// Pero el rasero se topa aquí, y esto es lo que arregló el 15 dic 2026 el peor
// defecto de la cartilla. Medido sobre las cuatro predicaciones de producción,
// la regla de arriba tiraba el **37,5 % de las frases** (105 de 280) y la más
// larga que llegó a tirar medía **189 caracteres** — tres renglones— sólo por
// estar en un grupo cuya frase más larga tenía 379. En «Casa zidită pe stânca»,
// que está publicada, un punto entero perdía 23 de sus 28 frases: desaparecían
// la tesis («Contrastul se află în aceste câteva cuvinte: face si nu face»), el
// plano guardado en el cajón y la pala de plástico, y quedaban cinco fragmentos.
//
// Una frase es «de apoyo» cuando es corta DE VERDAD, no cuando tiene al lado
// una muy larga. Con el tope en renglón y medio, lo más largo que puede tirarse
// son 47 caracteres —unas siete palabras— y se tira el 10 %.
const RASERO_MAXIMO = CARACTERES_LINEA * 1.5;

// Palabras de arranque antes de la primera marca, ya sin las menudas.
//
// Cinco desde el 14 dic 2026; eran tres. Una frase marcada no pasa por el
// presupuesto en caracteres —se arma con el arranque más lo marcado—, así que
// este número ES el largo de la mitad izquierda de la línea, y con tres
// palabras principales la frase no se reconocía: «para que capte sentido». Dos
// más es lo que se pidió, y se queda ahí porque el otro lado de la línea lo
// ocupan las marcas, que pueden ser varias.
const PALABRAS_ARRANQUE = 5;

// Una palabra de dos letras o menos no sitúa la frase («el», «la», «de», «să»,
// «ne»): para el arranque cuenta como un espacio. Con cifras sí cuenta — un
// «40» o un «3» es un dato, y el predicador lo quiere ver.
const LETRAS_MENUDA = 2;

// Las menudas que NO se tiran, porque no son relleno: invierten o condicionan
// la frase entera. Se vio generando la cartilla de una predicación de prueba —
// «Ioan *nu* începe cu Betleemul *ci* cu veșnicia» quedaba en «Ioan începe
// Betleemul», que dice exactamente lo contrario, y el predicador lo habría
// leído así desde el atril sin manera de sospecharlo.
//
// Es una lista y no una regla porque una regla no puede saber esto: «nu» y «ne»
// se escriben igual de cortas. Están las de los cuatro idiomas de la aplicación;
// una que falte sólo cuesta un hueco en el renglón, mientras que tirar una
// negación cuesta el sentido de la frase.
const MENUDAS_INTOCABLES = new Set(['nu', 'ci', 'no', 'ni', 'si', 'sí', 'if', 'nor', 'not']);

// Lo que cuenta como palabra: un signo de puntuación suelto no es una palabra
// que se haya dejado fuera, y contarlo ponía unos puntos suspensivos de más al
// final de cualquier frase marcada.
const ES_PALABRA = /[\p{L}\p{N}]/u;
const palabrasDe = (texto) =>
  String(texto || '')
    .split(/\s+/)
    .filter((p) => ES_PALABRA.test(p));

/** La raíz de una palabra para compararla con una lista: sin puntuación, sin
 *  diacríticos y en minúsculas. El predicador escribe «și» y «si», «să» y «sa»,
 *  «fiindcă» y «fiindca», a veces en la misma frase. */
const raizDe = (p) =>
  String(p || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Qué palabra de verdad sitúa la frase. Lo pidió el propietario para el
 * arranque — «poner palabras principales de al menos 3 letras y los numeros» —,
 * porque tres palabras de las que dos son «de» y «la» no dicen cuál es la frase.
 *
 * Las tres letras eran un sustituto de «palabra de contenido», y desde el 15 dic
 * 2026 hay algo mejor: `FUNCIONALES_FINAL`, que es esa lista de verdad. Con el
 * criterio de la longitud, «con» y «las» gastaban dos de las cinco plazas del
 * arranque y la línea salía «Jesús lo dijo con todas…» en vez de «Jesús lo dijo
 * con todas las letras…». Se cuentan cinco palabras de CONTENIDO; las pequeñas
 * siguen imprimiéndose, que para eso están.
 *
 * OJO: esto decide CUÁNTAS palabras hacen falta, nunca cuáles se imprimen. Ver
 * `recortar`. Se define aquí, antes que `esFuncionalFinal`, porque los dos van
 * en el mismo bloque conceptual; la referencia se resuelve al llamarlo.
 */
const esPrincipal = (p) =>
  /\p{N}/u.test(p) ||
  ([...p].filter((c) => /\p{L}/u.test(c)).length > LETRAS_MENUDA && !esFuncionalFinal(p)) ||
  MENUDAS_INTOCABLES.has(raizDe(p));

const principales = (palabras) => palabras.filter(esPrincipal);

// ── Dónde puede acabar una línea ────────────────────────
//
// Las palabras con las que una línea NO puede terminar: preposiciones,
// conjunciones, artículos, relativos y auxiliares. Son las que anuncian algo
// que viene detrás, así que dejarlas al borde de los puntos suspensivos hace
// parecer que falta justo una palabra — «Adevărata diferență NU se vede într-o…»
// o «ca niste…». Se vio leyendo las cuatro predicaciones de producción el 15 dic
// 2026.
//
// No es la lista de `MENUDAS_INTOCABLES`, que es la contraria: aquéllas son las
// que no se tiran de EN MEDIO de la frase porque la invierten. Una palabra puede
// estar en las dos —«nu» invierte la frase y tampoco puede cerrarla—, y no hay
// contradicción: en medio se respeta, al final se recorta.
//
// Es UNA lista para los cuatro idiomas porque aquí no se sabe en cuál está
// escrita la predicación, y por eso hay que mirar las colisiones. Tres se
// quedaron FUERA a propósito:
//
//   «sus» — posesivo español, pero en rumano es «arriba»: con él dentro,
//           «Trebuie să ne naștem de sus» acababa en «Trebuie să ne naștem».
//   «an»  — artículo inglés, pero en rumano es «año».
//   «el»  — artículo español, pero en rumano es «Él». En una predicación cuyos
//           tres puntos se titulan «EL ERA CUVÂNTUL», «EL ERA VIAȚA» y «EL ERA
//           LUMINA», recortar esa palabra del final de una línea es perder al
//           sujeto de todo el sermón.
//
// La asimetría es deliberada: una funcional que falte sólo deja una línea algo
// peor, mientras que una palabra de contenido metida en la lista se come el
// final de la frase en otro idioma.
const FUNCIONALES_FINAL = new Set(
  (
    // Rumano
    'si sa ca ce cu de din la pe prin pentru despre dupa pana catre dintre asupra fara sub peste intre ' +
    'intr intru intro intrun care carui careia carora cui cand cum unde ci dar iar insa nu mai o un una unui unei ' +
    'niste vreo vreun unor unii unele ' +
    'al ai ale alor lui cel cea cei cele acest acesta aceasta acel acea este sunt era fi fie am ai are au ' +
    'as ar ati va ne le ii isi se mi ti il i s l a fiindca caci deoarece intrucat incat desi asadar deci ' +
    // Español — sin «el», que en rumano es «Él»: ver la nota de las colisiones
    'y e ni que como con por para desde hasta hacia sobre entre segun sin los las un unos unas del se lo ' +
    'mi mis tu tus este esta estos estas ese esa aquel pero sino mas muy ya es son era ha han he porque pues ' +
    // Inglés
    'and or but of to in on at by for with from into about over under the that which who whom whose ' +
    'is are was were be been has have had will would can could not no nor so if then than as because ' +
    // Chino: las partículas no se separan por espacios, así que aquí no aplica
    ''
  )
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Una palabra que no puede cerrar una línea.
 *
 * El rumano pega los clíticos con guion —«nu-l», «sa-ti», «s-a», «ne-a»— y eso
 * son dos palabras funcionales escritas como una: «ci pentru că l-a auzit dar a
 * ales să nu-l…» cerraba en un pronombre átono. Se mira pieza a pieza y sólo
 * cuenta como funcional si lo son TODAS, para no tocar un «sa-l binecuvânteze».
 */
const esFuncionalFinal = (p) => {
  const raiz = raizDe(p);
  if (!raiz) return false;
  // Una cifra nunca es relleno: «de 3 ore» puede cerrar perfectamente.
  if (/\p{N}/u.test(raiz)) return false;
  if (FUNCIONALES_FINAL.has(raiz)) return true;
  const piezas = String(p)
    .split(/[-'’]/)
    .map(raizDe)
    .filter(Boolean);
  return piezas.length > 1 && piezas.every((t) => FUNCIONALES_FINAL.has(t));
};

/**
 * El trozo literal de las `n` primeras palabras, cerrado donde se pueda leer.
 *
 * **Se imprime el texto tal cual lo escribió el predicador**, con sus
 * preposiciones y sus artículos. Hasta el 15 dic 2026 el arranque de una frase
 * marcada se armaba con `principales()`, es decir tirando toda palabra de dos
 * letras: en las cuatro predicaciones de producción eso producía «nume
 * biserici» (de «nume de biserici»), «Trebuie nastem sus» (de «Trebuie să ne
 * naștem de sus») y, en una predicación cuyos tres puntos se titulan «EL ERA
 * CUVÂNTUL», «EL ERA VIAȚA» y «EL ERA LUMINA», la desaparición sistemática de
 * «El» — el sujeto de toda la predicación. `esPrincipal` sigue decidiendo
 * cuántas palabras hacen falta para situar la frase; lo que se enseña es el
 * trozo entero que las contiene.
 *
 * Y el final se limpia dos veces: la coma o el punto y coma que quedarían
 * pegados a los puntos suspensivos («lumea,…»), y las palabras con las que una
 * línea no puede terminar (`FUNCIONALES_FINAL`).
 *
 * `truncando` dice si detrás se deja algo fuera, y **sólo entonces** se recorta
 * la funcional del final: una preposición cuelga cuando la línea se corta ahí,
 * no cuando el texto sigue. Sin esta condición, «David escribe como un
 * *pastor*» —donde la marca va pegada al arranque— salía «David escribe
 * *pastor*»: se tiraban las dos palabras que enlazan con la negrita.
 */
const recortar = (palabras, n, truncando = true) => {
  const trozo = palabras.slice(0, n);
  if (truncando) {
    while (trozo.length > 1 && esFuncionalFinal(trozo[trozo.length - 1])) trozo.pop();
  }
  return trozo
    .join(' ')
    .replace(/[,;:·—–-]+$/, '')
    .trim();
};

/** El trozo literal que contiene las `n` primeras palabras PRINCIPALES. */
const recortarPrincipales = (palabras, n, truncando = true) => {
  let vistas = 0;
  let hasta = 0;
  while (hasta < palabras.length && vistas < n) {
    if (esPrincipal(palabras[hasta])) vistas += 1;
    hasta += 1;
  }
  return recortar(palabras, hasta, truncando);
};

// Los signos con los que acaba una cláusula. Cortar ahí hace que la línea se lea
// como una idea terminada y que los puntos suspensivos signifiquen «hay más» en
// vez de «falta una palabra aquí».
const FIN_DE_CLAUSULA = /[,;:)»"”]$/;

/**
 * Quita la comilla que se ha quedado sin pareja al recortar.
 *
 * Cortar dentro de un entrecomillado deja una comilla de abrir colgando
 * —«Cunostinta ne face mai responsabili: "cui…»— y en papel eso se lee como una
 * errata. Se cuenta el total: si es impar, sobra una y se va la última, que es
 * siempre la que se quedó sin cerrar.
 */
const sinComillaSuelta = (linea) => {
  const comillas = [...linea].filter((c) => c === '"' || c === '„' || c === '”').length;
  if (comillas % 2 === 0) return linea;
  const ultima = Math.max(linea.lastIndexOf('"'), linea.lastIndexOf('„'), linea.lastIndexOf('”'));
  return `${linea.slice(0, ultima)}${linea.slice(ultima + 1)}`.replace(/\s{2,}/g, ' ').trim();
};

/**
 * Las palabras que caben enteras en `tope` caracteres, con sus puntos
 * suspensivos si se queda alguna fuera.
 *
 * Si dentro de la última cuarta parte de lo que cabe hay un final de cláusula,
 * el corte se va allí: «Tot ceea ce vedem a fost facut de El, fiindca El este…»
 * deja colgando media subordinada, mientras que «Tot ceea ce vedem a fost facut
 * de El…» es la idea entera.
 */
const recorteACaracteres = (palabras, tope) => {
  const todo = palabras.join(' ');
  if (todo.length <= tope) return todo;
  let n = 0;
  let largo = 0;
  // Una palabra entra si, contando el espacio que la separa de la anterior y
  // los puntos suspensivos del final, no se pasa del tope.
  while (n < palabras.length && largo + (n ? 1 : 0) + palabras[n].length + 1 <= tope) {
    largo += (n ? 1 : 0) + palabras[n].length;
    n += 1;
  }
  const cuantas = Math.max(PALABRAS_MINIMAS, n);
  // El suelo de palabras puede llegar a cubrir la frase entera: entonces no se
  // ha quedado nada fuera y los puntos suspensivos serían mentira.
  if (cuantas >= palabras.length) return todo;
  // El borde de cláusula más cercano por debajo del corte, sin perder más de una
  // cuarta parte de lo que cabía: más atrás, el ahorro de legibilidad no paga el
  // texto que se deja fuera.
  let corte = cuantas;
  for (let i = cuantas; i > Math.ceil(cuantas * 0.75); i -= 1) {
    if (FIN_DE_CLAUSULA.test(palabras[i - 1])) {
      corte = i;
      break;
    }
  }
  return `${recortar(palabras, corte)}…`;
};

// ── La bisagra de contraste ─────────────────────────────
//
// «No X, SINO Y»: la figura más repetida de estas predicaciones — 52 de las 280
// frases de las cuatro que hay en producción, el 18,6 %. Y es la que peor
// quedaba, porque el recorte se lleva siempre el principio y el principio es
// justo la mitad que el predicador está DESCARTANDO:
//
//   «Omul cu judecată nu este numit înțelept pentru că știe mai multe despre
//    construcții, ci pentru că răspunde corect la cuvintele lui Isus»
//
// salía al atril como «Omul cu judecată nu este numit…». Lo que quería decir
// —que el sabio lo es por responder al Cuvânt— no aparecía por ninguna parte.
// Lo mismo con «Isus nu ne-a lasat singuri, ci… ne-a trimis pe Duhul Sfant» o
// con «Imparatia care am primit-o nu este una care sa treaca…, ci este una
// vesnica».
//
// Así que la bisagra se trata como una marca: la cabeza sitúa la frase, los
// puntos suspensivos dicen que se ha saltado algo y detrás va lo que de verdad
// afirma. Es la misma forma que ya lee el predicador en una frase marcada.
//
// Fuerte: la conjunción SUSTITUYE lo anterior, así que vale por sí sola.
const BISAGRA_FUERTE =
  /(?:^|[\s,;—–-])(ci|dimpotrivă|dimpotriva|în schimb|in schimb|sino|más bien|mas bien|rather|instead)(?=[\s,])/iu;
// Débil: sólo AÑADE un contraste, así que no basta — «Auzirea este un privilegiu
// mare, dar…» no esconde ninguna tesis detrás. Se acepta únicamente cuando lo
// que hay delante va negado, que es cuando el predicador está descartando algo.
const BISAGRA_DEBIL = /(?:^|[\s,;—–-])(dar|însă|insa|iar|pero|but|yet)(?=[\s,])/iu;
const NEGACION = /(?:^|[\s(])(nu|n|no|not|never|nici|niciodată|niciodata|nunca|sin|without)(?=[\s'’,-]|$)/iu;

/**
 * Dónde empieza lo que la frase de verdad afirma, o `-1` si no hay bisagra.
 *
 * Nunca en la primera palabra: una frase que EMPIEZA por «Dar» no opone nada
 * dentro de sí misma, sólo enlaza con la anterior.
 */
const bisagraDe = (texto) => {
  for (const [patron, exigeNegacion] of [
    [BISAGRA_FUERTE, false],
    [BISAGRA_DEBIL, true],
  ]) {
    const m = patron.exec(texto);
    if (!m) continue;
    const inicio = m.index + m[0].length - m[1].length;
    if (inicio === 0) continue;
    if (exigeNegacion && !NEGACION.test(texto.slice(0, inicio))) continue;
    return inicio;
  }
  return -1;
};

/**
 * Cuántos caracteres le tocan a una frase de `largo` dentro de un grupo cuya
 * frase más larga mide `mayor`.
 *
 * Cuatro números y en este orden: la parte proporcional del renglón, el suelo
 * de `PARTE_MINIMA` —desde el 15 dic 2026—, el suelo de palabras que pone
 * `recorteACaracteres`, y el techo de la regla 2, que manda sobre todos — una
 * frase no puede salir entera ni aunque sea la más corta del grupo.
 *
 * El suelo hace falta porque la proporción sola repartía fatal cuando el grupo
 * tenía una frase muy larga: medido en producción, el rasero mediano de un
 * grupo es de 210 caracteres y la frase mediana mide 102, así que a la mediana
 * le tocaban 31 caracteres — media docena de palabras para frase y media. La
 * proporción sigue ordenando las líneas por longitud; lo que ya no hace es
 * dejar ninguna por debajo de tres cuartos de renglón.
 */
const presupuestoDe = (largo, mayor) =>
  // Una frase que ya cabe en un renglón sale ENTERA: recortarla no ahorra
  // papel —ocupa la misma línea impresa— y sí cuesta el sentido. Es el mismo
  // argumento que el suelo de `PALABRAS_MINIMAS`, un escalón más arriba, y se
  // vio sobre el PDF de «Casa zidită pe stânca»: la tesis del sermón, «Contrastul
  // se află în aceste câteva cuvinte: face si nu face», mide 60 caracteres y el
  // techo de la regla 2 la dejaba en «Contrastul se află în aceste câteva…».
  largo <= CARACTERES_LINEA
    ? largo
    : Math.min(
        Math.max((CARACTERES_LINEA * largo) / Math.max(mayor, 1), CARACTERES_LINEA * PARTE_MINIMA),
        largo * PORCION_MAXIMA,
      );

/**
 * Resume una frase para el púlpito, con la regla de arriba.
 *
 * `tope` es el presupuesto en caracteres: lo calcula `presupuestoDe` para una
 * frase del desarrollo y `lineaDeCita` para un versículo. Se mide en caracteres
 * y no en palabras porque lo que hay que llenar es un RENGLÓN, y una frase de
 * ocho palabras cortas y otra de ocho largas no ocupan lo mismo.
 */
const resumenCrudo = (frase, tope) => {
  const limpio = String(frase || '').trim();
  if (!limpio) return '';

  // Un solo recorrido de las marcas, con su posición: hace falta saber qué hay
  // ENTRE cada dos para decidir los puntos suspensivos, y emparejar dos
  // recorridos distintos (uno para el texto, otro para los huecos) se desalinea
  // en cuanto aparece una marca vacía.
  const hallazgos = [...limpio.matchAll(MARCA)].filter((m) => m[1].trim());
  const literalDe = (trozo) => palabrasDe(quitarMarcas(trozo || ''));
  const principalesDe = (trozo) => principales(literalDe(trozo));

  if (!hallazgos.length) {
    const palabras = palabrasDe(quitarMarcas(limpio));
    if (!palabras.length) return '';

    // La bisagra se mira ANTES de recortar, y sólo si la frase no cabe entera:
    // si cabe, ya se lee la oposición completa y no hay nada que recomponer.
    //
    // Va únicamente en el camino SIN marcas a propósito. Cuando el predicador ha
    // marcado algo, ya ha dicho él dónde está lo importante, y adivinárselo por
    // la gramática sería discutirle su propia predicación.
    const corte = palabras.join(' ').length > tope ? bisagraDe(limpio) : -1;
    if (corte > 0) {
      const delante = limpio.slice(0, corte);
      // Sin una sola palabra principal delante, la bisagra abre la frase de
      // hecho aunque no esté en la posición 0: le pasa a una línea que empieza
      // por la viñeta que escribió el predicador —«- In schimb omul nechibzuit
      // se gândește…»—, donde la cabeza se quedaba en el guion suelto.
      if (!principalesDe(delante).length) return recorteACaracteres(palabras, tope);
      // Los puntos suspensivos van sólo si de verdad se salta algo. Con la
      // bisagra pegada al sujeto —«Omul duhovnicesc, dimpotrivă, poate să
      // judece totul»— no se salta nada, y anunciar un corte que no existe
      // manda al predicador a buscar un texto que no está. Entonces la cabeza
      // se escribe tal cual, con su coma.
      const saltado = principalesDe(delante).length > PALABRAS_ARRANQUE;
      const cabeza = saltado
        ? `${recortarPrincipales(literalDe(delante), PALABRAS_ARRANQUE)}…`
        : delante.trim().replace(/\s+/g, ' ');
      // Lo que queda del renglón después de la cabeza, que es la medida de la
      // línea: la bisagra se paga con el sitio de la línea, no con el
      // presupuesto proporcional de la frase. Igual que una marca.
      const resto = recorteACaracteres(
        literalDe(limpio.slice(corte)),
        Math.max(tope, CARACTERES_LINEA - cabeza.length - 1),
      );
      if (cabeza && resto) return `${cabeza} ${resto}`;
    }

    return recorteACaracteres(palabras, tope);
  }

  // El arranque es lo que hay ANTES de la primera marca: contar desde el
  // principio de la frase repetiría en el arranque las palabras que ya vienen
  // detrás en negrita.
  //
  // Se cuentan las principales y se imprime el trozo literal que las contiene
  // (`recortarPrincipales`), no las principales sueltas: ver su comentario.
  const arranque = principalesDe(limpio.slice(0, hallazgos[0].index));
  // Si no se deja nada fuera, el arranque enlaza con la marca y no se le toca
  // el final: ver `recortar`.
  const abre = recortarPrincipales(
    literalDe(limpio.slice(0, hallazgos[0].index)),
    PALABRAS_ARRANQUE,
    arranque.length > PALABRAS_ARRANQUE,
  );

  // Los puntos suspensivos van DELANTE de cada marca, no entre todas juntas.
  // Con las marcas pegadas una detrás de otra —«*durata vietii* *experimentam*
  // *Nasterea din Nou*»— parecían una frase escrita por el predicador y no tres
  // trozos sueltos de una: «en resumen me los pones todos juntos y esto me
  // confunde».
  //
  // Van sólo donde de verdad se ha dejado algo fuera, y lo que cuenta como
  // «algo» son las palabras PRINCIPALES: «David escribe como un *pastor*» no
  // lleva puntos, porque lo único que no se ve es ese «un». Unos puntos
  // suspensivos que no tapan nada son peor que no ponerlos — el predicador
  // levanta la vista buscando el texto que anuncian.
  const trozos = hallazgos.map((m, i) => {
    const previa = hallazgos[i - 1];
    const omitido =
      i === 0
        ? arranque.length > PALABRAS_ARRANQUE
        : principalesDe(limpio.slice(previa.index + previa[0].length, m.index)).length > 0;
    return `${omitido ? '…' : ''}*${m[1].trim()}*`;
  });

  // ── La cola: lo que viene DETRÁS de la última marca ──
  //
  // Hace falta siempre que la marca ABRA la frase, porque entonces no hay
  // arranque que la sitúe y la línea se quedaba en una palabra suelta:
  // «*Astăzi* este ziua mântuirii, nu mâine» llegaba al atril como «Astăzi» y
  // nada más. Destacar la primera palabra es de lo más normal, así que el caso es
  // frecuente.
  //
  // **Y desde el 14 dic 2026, también con arranque, mientras quede renglón.**
  // Antes no: se razonó que la frase ya estaba situada y que alargarla por el
  // otro lado le quitaba sitio a la siguiente. Impreso se vio que eso cortaba
  // justo las líneas que peor se entienden —«Ioan nu începe Betleemul *ci*», que
  // es media oposición, o «După *400 ani*», que no llega a contar qué pasó—. La
  // medida es el renglón, que es la única que hay: si lo compuesto no lo llena,
  // se sigue con la cola hasta donde quepa. No es generosidad gratis — lo que se
  // gasta es sitio ya pagado.
  const colaQueCabe = (cola, hueco) => {
    let n = 0;
    let largo = 0;
    let vistas = 0;
    // Se cuentan las principales, igual que en el arranque, pero se avanza por
    // el texto literal: así la cola sale escrita como está y no como una lista
    // de palabras largas.
    while (n < cola.length && vistas < PALABRAS_ARRANQUE && largo + cola[n].length + 1 <= hueco) {
      largo += cola[n].length + 1;
      if (esPrincipal(cola[n])) vistas += 1;
      n += 1;
    }
    const trozo = n ? recortar(cola, n, n < cola.length) : '';
    if (!trozo) return '';
    // Si lo único que cabía era una conjunción, mejor nada: `recortar` no la
    // tira porque nunca devuelve vacío —en el arranque eso dejaría la línea sin
    // principio—, pero aquí la cola es opcional y «…*experimentam* si…» pone un
    // «si» que no enlaza con nada.
    const palabras = palabrasDe(trozo);
    if (palabras.length === 1 && esFuncionalFinal(palabras[0])) return '';
    // Los puntos se cuentan sobre las palabras que de verdad se enseñan:
    // `recortar` puede haber dejado fuera una funcional del final.
    return `${trozo}${palabrasDe(trozo).length < cola.length ? '…' : ''}`;
  };

  const ultima = hallazgos[hallazgos.length - 1];
  const cola = literalDe(limpio.slice(ultima.index + ultima[0].length));
  const compuesto = [abre, ...trozos].filter(Boolean).join(' ');
  // Sin arranque la cola es obligatoria aunque el renglón esté lleno: una
  // palabra suelta no es una línea de cartilla. Con arranque, sólo lo que quepa.
  const sigue = colaQueCabe(cola, abre ? CARACTERES_LINEA - quitarMarcas(compuesto).length : Infinity);
  if (sigue) trozos.push(sigue);

  return [abre, ...trozos].filter(Boolean).join(' ');
};

/** El resumen ya listo para imprimirse: ver `sinComillaSuelta`. */
const resumenDeFrase = (frase, tope) => sinComillaSuelta(resumenCrudo(frase, tope));

/**
 * Trocea un texto en frases, pero SIN partir por dentro de una `*marca*`.
 *
 * Con un `split(/[.;\n]+/)` a secas, marcar una frase entera con el ratón —que
 * se lleva el punto final dentro— dejaba un asterisco suelto a cada lado del
 * corte: número impar de asteriscos, y en el púlpito la negrita se comía el
 * resto de la línea. Desde que entra cada frase en la schiță, ese gesto es de
 * los más probables.
 */
const frasesDe = (texto) => {
  const frases = [];
  let actual = '';
  let dentro = false;

  for (const ch of String(texto || '')) {
    if (ch === '*') {
      const cerrando = dentro;
      dentro = !dentro;
      actual += ch;
      // Una marca que se ha tragado el punto final ES el final de la frase, y
      // se corta al cerrarla. Sin esto, la frase siguiente se quedaba pegada a
      // la marcada y el recorte la tiraba entera: el predicador marcaba una
      // frase y perdía la de al lado.
      if (cerrando && /[.;]$/.test(actual.slice(0, -1))) {
        frases.push(actual);
        actual = '';
      }
      continue;
    }
    if (!dentro && (ch === '.' || ch === ';' || ch === '\n')) {
      frases.push(actual);
      actual = '';
      continue;
    }
    actual += ch;
  }

  frases.push(actual);
  // Sin una sola letra no es una frase: con una lista numerada
  // («1. Zidirea casei.») el corte por puntos dejaba dos líneas de schiță que
  // decían «1» y «2», y en el atril eso es ruido puro.
  return frases.filter((f) => /\p{L}/u.test(f));
};

/** Una cita como línea de schiță: la referencia y el arranque del versículo,
 *  con la misma regla de recorte que cualquier otra frase.
 *
 *  Va con la sintaxis de cita (`{{ref|texto}}`) y no con una marca a secas
 *  (`*ref* texto`) desde el 2 nov 2026. No es cosmético: es lo que hace que la
 *  cita se distinga de una palabra cualquiera en negrita. `TextoFormateado` y
 *  `runsDeTexto` ya saben que una cita lleva **barra vertical a la izquierda**,
 *  así que con esto la tienen a la vez el Modo Amvon, el PDF de la schiță y la
 *  pantalla, sin una sola rama por sitio. Lo pidió el propietario después de
 *  llevar la cartilla al atril: desde ahí, un versículo y un énfasis se
 *  confundían.
 *
 *  Sin texto no hay cita que marcar —y el patrón `CITA` exige las dos partes—,
 *  así que entonces se queda en una marca normal. Las llaves se caen: una en
 *  el texto del versículo rompería el patrón por el medio. */
const lineaDeCita = (label, texto) => {
  const sinLlaves = (s) => String(s || '').replace(/[{}]/g, '');
  const ref = sinLlaves(label).replace(/\|/g, ' ').trim();
  // El presupuesto es el renglón MENOS la referencia y el espacio que la separa
  // del texto: una cita de «1 Corinteni 15:3-5» se queda con menos palabras que
  // una de «Ioan 1», y las dos acaban midiendo lo mismo impresas.
  const resumen = sinLlaves(resumenDeFrase(texto, Math.max(24, CARACTERES_CITA - ref.length - 1))).trim();
  return resumen ? `{{${ref}|${resumen}}}` : `*${ref}*`;
};

// ── Una referencia escrita a mano ─────────────────────────
//
// El predicador no siempre inserta el versículo con «+ Referință»: escribe
// «*Romani 12:2* Să nu vă potriviţi chipului veacului acestuia…» dentro del
// campo, que es lo natural si se está copiando de otro sitio. Hasta el 12 dic
// 2026 esa línea llegaba al atril convertida en la referencia PELADA y nada
// más: la marca abre la frase, así que el arranque de `resumenDeFrase` queda
// vacío y la regla devuelve sólo lo marcado. El predicador tenía delante
// «Romani 12:2» sin una palabra de lo que dice, que en papel no se puede tocar
// para abrirlo.
//
// Reconocida la referencia, la línea se escribe con la sintaxis de cita y a
// partir de ahí la pintan igual el Modo Amvon, el PDF y la pantalla: barra
// azul, referencia en negrita y el arranque del versículo detrás, en un
// renglón. Es lo mismo que hace `lineaDeCita` con una cita insertada — la
// sintaxis transporta el formato (ver la trampa 70), y por eso esto no añade
// una rama a ningún pintor.
//
// Qué cuenta como referencia: de uno a cuatro nombres de libro —con el ordinal
// delante si lo lleva («1 Ioan»)— y un número de capítulo, con su versículo o
// su rango opcionales. Lo que NO: cualquier marca que acabe en palabra
// («*Isaia 53 sacrificiul*», «*400 ani*», «*sa facem om dupa chipul Nostru*»),
// que es la inmensa mayoría de lo que se marca.
const REFERENCIA = /^(?:[1-5]\s+)?\p{L}[\p{L}.'’-]*(?:\s+\p{L}[\p{L}.'’-]*){0,3}\s+\d{1,3}(?::\d{1,3}(?:\s*[-–]\s*\d{1,3})?)?$/u;

// Una marca que ABRE la frase, con texto detrás. Al principio y no en cualquier
// sitio: «Textul de hoy es… *Ioan 1:1-14*» es un énfasis, no una cita.
const MARCA_INICIAL = /^\*([^*\n]+)\*\s*([\s\S]+)$/;

// ── El énfasis que no lleva asteriscos ──────────────────
//
// El asterisco es la sintaxis de la casa, pero no es la única forma en que el
// predicador señala lo importante, y las otras estaban saliendo perdiendo.
// Contadas sobre las 280 frases de prosa de las cuatro predicaciones que hay en
// producción (15 dic 2026):
//
//   *marca*                21,4 %   la sintaxis de la aplicación
//   PALABRA EN MAYÚSCULAS   3,9 %   el énfasis de toda la vida, el de la máquina
//   "texto entrecomillado"  9,3 %   la frase del texto, o la pregunta que lanza
//   pregunta (?)            8,2 %   la usa como subtítulo del punto
//
// Las tres últimas no significaban nada para la schiță, así que una frase cuya
// única señal fuera una de ellas se tiraba por «secundaria» —pasaba con cinco de
// las once en mayúsculas y con ocho de los veintiséis entrecomillados— y, si
// sobrevivía, el recorte podía llevarse por delante justo esa parte.
//
// Se reconocen y se reescriben como `*marca*`, que es lo que hace que no haya
// una rama por pintor: desde ahí las tratan igual `marcadas`, el recorte, el
// Modo Amvon, el PDF y la página pública. Es el mismo camino de la trampa 70.
//
// Sólo cuando el predicador NO ha marcado nada en esa frase: si ya puso
// asteriscos, él ya ha dicho dónde está lo importante y adivinárselo sería
// discutirle su propia predicación.
const MAYUSCULAS = /(?<![\p{L}\p{N}*])(\p{Lu}{2,}(?:[ -]\p{Lu}{2,})*)(?![\p{L}\p{N}*])/u;
const ENTRECOMILLADO = /["„]([^"”„\n]{3,})["”]/u;

// Un entrecomillado más largo que esto ya se defiende solo en el recorte, y en
// negrita sería un párrafo entero a voces. El renglón es la medida: lo que cabe
// en una línea impresa es una unidad que se lee de un vistazo, y por encima ya
// es un texto. Se midió sobre el PDF — «cui i s-a incredintat mult i se va cere
// si mai mult» son 50 caracteres y con el tope en tres cuartos se quedaba fuera
// por dos.
const ENFASIS_MAXIMO = CARACTERES_LINEA;

const conEnfasisImplicito = (frase) => {
  // `CITA` lleva la bandera `g`, así que su `.test()` guarda la posición de la
  // última coincidencia y la llamada siguiente empieza donde acabó la anterior:
  // usarlo aquí daría `false` una de cada dos veces sobre el mismo texto. Se
  // busca con `match`, que no arrastra estado.
  if (marcadas(frase).length || frase.match(CITA)) return frase;
  // El entrecomillado va PRIMERO, y no es indiferente: cuando las mayúsculas
  // están dentro de las comillas —«Isus spune "aude aceste cuvinte ale Mele și
  // LE FACE"»—, marcar sólo las mayúsculas dejaba la comilla de abrir sin su
  // pareja en cuanto el recorte llegaba hasta ahí. Marcando la cita entera, la
  // negrita abarca lo que el predicador citó y no quedan comillas sueltas.
  for (const patron of [ENTRECOMILLADO, MAYUSCULAS]) {
    const m = patron.exec(frase);
    if (!m || m[1].trim().length > ENFASIS_MAXIMO) continue;
    // Se marca el contenido, no las comillas: las comillas ya distinguen la cita
    // en pantalla y dentro de una marca sólo son dos caracteres de renglón.
    return `${frase.slice(0, m.index)}*${m[1].trim()}*${frase.slice(m.index + m[0].length)}`;
  }
  return frase;
};

/** Una frase que no se puede tirar por «secundaria» aunque sea corta: lleva una
 *  señal de que el predicador la escribió a propósito. La pregunta va aquí y no
 *  en `conEnfasisImplicito` porque no se puede poner en negrita media frase
 *  interrogativa — la señal es la frase entera. */
const esDeliberada = (texto) => /\?/.test(texto) || /:$/.test(texto.trim());

/**
 * El descriptor de una frase, sin recortar todavía.
 *
 * Es una cita si está escrita como tal —una referencia marcada abriendo la
 * frase— y si no, una frase con su longitud y si lleva algo marcado: las dos
 * cosas que hacen falta para decidirla **contra sus vecinas** (reglas 1 y 3).
 */
const lineaDeFrase = (frase) => {
  const limpio = String(frase || '').trim();
  const m = MARCA_INICIAL.exec(limpio);
  if (m && REFERENCIA.test(m[1].trim()) && /\p{L}/u.test(m[2])) {
    return { tipo: 'cita', label: m[1], texto: m[2] };
  }
  // El énfasis implícito se busca DESPUÉS de la comprobación de arriba: una
  // frase que empieza por «"Ioan 3:16" dice…» no puede convertirse primero en
  // marca y acabar confundida con un versículo escrito a mano.
  const conEnfasis = conEnfasisImplicito(limpio);
  return {
    tipo: 'frase',
    frase: conEnfasis,
    largo: quitarMarcas(conEnfasis).trim().length,
    marcada: marcadas(conEnfasis).length > 0,
    deliberada: esDeliberada(quitarMarcas(conEnfasis)),
  };
};

/**
 * Las citas insertadas en un texto, listas para ir de palabra clave en la
 * schiță: la referencia en negrita y el arranque del versículo.
 *
 * Antes de esto una cita insertada en el desarrollo no llegaba NUNCA al
 * púlpito: `generateOutline` sólo miraba lo marcado con asteriscos y, si no
 * había nada marcado, el corte automático caía sobre el texto ya aplanado por
 * `quitarMarcas` (que convierte la cita en «referencia: versículo» corrido) y
 * normalmente ni siquiera sobrevivía al recorte. El predicador insertaba el
 * versículo a propósito y desaparecía de la guía que se lleva al atril.
 */
export const citasDe = (texto) => {
  if (!texto || typeof texto !== 'string') return [];
  return [...texto.matchAll(CITA)].map((m) => lineaDeCita(m[1], m[2]));
};

/**
 * Trocea un campo en líneas de schiță **sin recortarlas**: subtítulos, frases y
 * citas, en el orden en que están escritos.
 *
 * El recorte va aparte (`clavesDeLineas`) porque desde el 14 dic 2026 cada
 * frase se mide contra las de su grupo, y el grupo puede ser más de un campo —
 * un punto es la explicación, la ilustración, la aplicación y sus subpuntos
 * bajo un mismo titular. Troceando y recortando de una vez, cada campo se
 * medía contra sí mismo y las frases cortas de un campo corto salían tan largas
 * como las importantes del campo de al lado.
 */
const lineasDeCampo = (texto) => {
  if (!texto || typeof texto !== 'string') return [];
  const salida = [];

  for (const bloque of bloquesDe(texto)) {
    if (bloque.tipo === 'subtitulo' || bloque.tipo === 'cita') {
      salida.push(bloque);
      continue;
    }
    // El párrafo se recorre a trozos: lo que hay antes de cada cita, la cita, y
    // así hasta el final. Hay dos motivos para no trocear de una sola pasada:
    // el texto de la cita trae puntos propios y el corte por frases la partiría
    // a la mitad, y además la cita tiene que entrar en la schiță DONDE ESTÁ
    // ESCRITA. Sacándola aparte salía detrás de las frases que en el texto van
    // después de ella, y desde el atril eso se lee en el orden equivocado.
    let desde = 0;
    const añadirFrases = (trozo) => {
      for (const frase of frasesDe(trozo)) salida.push(lineaDeFrase(frase));
    };
    for (const m of bloque.texto.matchAll(CITA)) {
      añadirFrases(bloque.texto.slice(desde, m.index));
      salida.push({ tipo: 'cita', label: m[1], texto: m[2] });
      desde = m.index + m[0].length;
    }
    añadirFrases(bloque.texto.slice(desde));
  }

  return salida;
};

/**
 * Un grupo de líneas troceadas, ya recortado y escrito con su sintaxis.
 *
 * Aquí es donde se aplican las cuatro reglas del recorte, y las tres primeras
 * necesitan ver el grupo entero: cuál es la frase más larga (el 100 % del
 * renglón) y si el predicador ha marcado algo en alguna parte.
 *
 * Conserva los asteriscos de lo marcado en vez de quitarlos: `TextoFormateado`
 * (en el púlpito, en el documento y en la página pública) y `runsDeTexto` (el
 * PDF) ya saben pintar esa negrita, así que el símbolo nunca llega a verse como
 * carácter. Un subtítulo conserva su `##`: es la división que el predicador
 * puso en su texto, y quien lo pinta lo saca sin el guion de las demás líneas,
 * que es lo que lo distingue de un elemento más de la lista.
 */
const clavesDeLineas = (lineas) => {
  const frases = lineas.filter((l) => l.tipo === 'frase');
  const mayor = Math.max(0, ...frases.map((l) => l.largo));
  // El rasero con el que se decide si una frase es «de apoyo» va topado: ver
  // `RASERO_MAXIMO`. El del presupuesto NO se topa, porque ahí la proporción es
  // justo lo que ordena las líneas por longitud.
  const rasero = Math.min(mayor, RASERO_MAXIMO);

  // Si en todo el grupo no hay una sola marca ni una cita, el predicador no usa
  // asteriscos —o todavía no ha marcado nada— y la regla 3 no puede aplicarse:
  // dejaría la schiță vacía, que es muchísimo peor que una schiță larga. Con
  // énfasis, en cambio, él ya ha dicho dónde está lo importante y las frases de
  // apoyo sobran.
  const hayEnfasis = lineas.some((l) => l.tipo === 'cita' || (l.tipo === 'frase' && l.marcada));

  const salida = [];
  for (const l of lineas) {
    if (l.tipo === 'subtitulo') {
      salida.push(`## ${l.texto.toUpperCase()}`);
      continue;
    }
    if (l.tipo === 'cita') {
      salida.push(lineaDeCita(l.label, l.texto));
      continue;
    }
    // Regla 3: una frase sin marcar sólo entra si es de las largas del grupo.
    // Una pregunta o un anuncio de lista no se tiran por cortos: ver
    // `esDeliberada`.
    if (hayEnfasis && !l.marcada && !l.deliberada && l.largo < rasero * PARTE_SECUNDARIA) continue;
    const linea = resumenDeFrase(l.frase, presupuestoDe(l.largo, mayor));
    if (linea) salida.push(linea);
  }
  return salida;
};

/** Las líneas de schiță de un campo suelto, recortadas contra sí mismas. */
const fraseClaves = (texto) => clavesDeLineas(lineasDeCampo(texto));

/**
 * Divide un texto en segmentos con formato, para imprimirlo o mostrarlo sin
 * perder la negrita de un `*marca*` ni la cursiva de una `{{cita}}`.
 *
 * Antes los dos se limpiaban con `quitarMarcas` sin más, y el formato se
 * perdía en el camino: la negrita nunca llegaba al papel y la cita salía
 * como texto plano pegado a la frase, indistinguible del resto. Un
 * `segmento` es `{ texto, bold? }` o `{ texto, italica? }`; sirve igual para
 * pdfmake (un array de `text` con estilos) que para el HTML del documento —
 * los dos necesitan lo mismo: texto plano intercalado con trozos que llevan
 * otro formato.
 */
const PATRON_MIXTO = /\*([^*\n]+)\*|\{\{([^{}|]+)\|([^{}]+)\}\}/g;

// Los puntos suspensivos con los que la schiță anuncia un corte, cuando van
// pegados delante de un trozo con formato. Se emiten como segmento propio para
// poder pintarlos MÁS PEQUEÑOS: son una señal de que falta texto, no texto que
// se predique, y a cuerpo entero tres de ellos en una línea se comen el sitio de
// una palabra de verdad. Lo pidió el propietario con el resto de la regla —«los
// 3 puntos para que no ocupen mucho se podrían poner de un size más pequeño»—.
const PUNTOS_DE_CORTE = /…[ \t]*$/;

export const segmentarTexto = (texto) => {
  const t = typeof texto === 'string' ? texto : '';
  const segmentos = [];
  let ultimo = 0;
  for (const m of t.matchAll(PATRON_MIXTO)) {
    if (m.index > ultimo) {
      const previo = t.slice(ultimo, m.index);
      const corte = PUNTOS_DE_CORTE.exec(previo);
      if (corte) {
        if (corte.index > 0) segmentos.push({ texto: previo.slice(0, corte.index) });
        // Los puntos van pequeños; el espacio que los separa de la palabra
        // siguiente, NO. Metido dentro del segmento pequeño se encogía con él y
        // los puntos quedaban pegados a la negrita, que es lo contrario de lo
        // que hacen: separar.
        segmentos.push({ texto: '…', elipsis: true });
        if (corte[0].length > 1) segmentos.push({ texto: corte[0].slice(1) });
      } else {
        segmentos.push({ texto: previo });
      }
    }
    if (m[1] !== undefined) {
      // *palabra* → negrita. Es justo lo que se marcó para verlo desde el
      // atril; en papel tiene sentido que se note lo mismo.
      //
      // Se vuelve a trocear por dentro porque una marca puede ENVOLVER una
      // cita: se selecciona una frase entera que ya tenía un versículo
      // insertado y se pulsa «Marchează». Sin esto, las llaves y la barra
      // salían impresas dentro de la negrita. No hay recursión infinita: el
      // contenido de una marca no puede llevar otro asterisco.
      for (const s of segmentarTexto(m[1])) segmentos.push(s.cita ? s : { ...s, bold: true });
    } else {
      // {{ref|texto}} → la referencia en negrita, pegada al versículo en
      // cursiva. Así se lee como una cita dentro de la frase y no como un
      // trozo de código suelto. `cita: true` en los dos marca que van juntos,
      // para que quien pinte el texto (`TextoFormateado`) pueda envolverlos
      // en un solo bloque con su propia barra a la izquierda.
      //
      // El versículo se trocea por dentro por el mismo motivo que la marca:
      // se inserta la cita y después se pone en negrita una palabra DEL
      // versículo, que es justo lo que se hace para destacar la palabra sobre
      // la que va a ir el punto. Sin esto, el asterisco salía impreso.
      segmentos.push({ texto: `${m[2]} `, bold: true, cita: true });
      for (const s of segmentarTexto(m[3])) segmentos.push({ ...s, italica: true, cita: true });
    }
    ultimo = m.index + m[0].length;
  }
  if (ultimo < t.length) segmentos.push({ texto: t.slice(ultimo) });
  return segmentos.length ? segmentos : [{ texto: t }];
};

/**
 * Envuelve entre asteriscos el trozo `[desde, hasta)` de un texto.
 *
 * Devuelve el texto nuevo y dónde queda la selección después, para que el
 * cursor no salte al final del campo. Si el trozo ya estaba marcado, lo
 * desmarca: el mismo botón pone y quita.
 */
export const alternarMarca = (texto, desde, hasta) => {
  const t = typeof texto === 'string' ? texto : '';
  if (desde === hasta) return { texto: t, desde, hasta };

  const seleccion = t.slice(desde, hasta).trim();
  if (!seleccion) return { texto: t, desde, hasta };

  // Recorta los espacios que hayan entrado en la selección: marcar " palabra "
  // dejaría los asteriscos separados y la marca no valdría.
  const iniReal = desde + t.slice(desde, hasta).indexOf(seleccion);
  const finReal = iniReal + seleccion.length;

  const yaMarcado = t[iniReal - 1] === '*' && t[finReal] === '*';
  if (yaMarcado) {
    const nuevo = t.slice(0, iniReal - 1) + seleccion + t.slice(finReal + 1);
    return { texto: nuevo, desde: iniReal - 1, hasta: finReal - 1 };
  }

  // La marca puede estar DENTRO de la selección en vez de alrededor, y ese caso
  // no es raro: después de marcar, lo que queda seleccionado son los asteriscos
  // incluidos, así que pulsar dos veces seguidas —o el atajo de teclado dos
  // veces, que es aún más fácil— caía aquí. Sin esta rama volvía a envolver y
  // dejaba `**palabra**`: un par de asteriscos que ningún pintor reconoce como
  // marca y que acaban IMPRESOS, que es justo lo que la trampa 33 persigue.
  const envuelta =
    seleccion.length > 2 && seleccion.startsWith('*') && seleccion.endsWith('*') && !seleccion.slice(1, -1).includes('*');
  if (envuelta) {
    const dentro = seleccion.slice(1, -1);
    return { texto: t.slice(0, iniReal) + dentro + t.slice(finReal), desde: iniReal, hasta: iniReal + dentro.length };
  }

  const nuevo = `${t.slice(0, iniReal)}*${seleccion}*${t.slice(finReal)}`;
  return { texto: nuevo, desde: iniReal, hasta: finReal + 2 };
};

/**
 * Pone o quita el `##` de subtítulo en las líneas que toca el cursor.
 *
 * Trabaja por LÍNEAS ENTERAS y no por la selección exacta, al revés que
 * `alternarMarca`: un subtítulo es una línea completa, así que basta con que el
 * cursor esté dentro —no hay que seleccionar nada— y seleccionar media frase no
 * puede dejar medio rótulo. El mismo botón pone y quita, como el de la marca.
 */
export const alternarSubtitulo = (texto, desde = 0, hasta = desde) => {
  const t = typeof texto === 'string' ? texto : '';
  const a = Math.max(0, Math.min(desde, hasta));
  const b = Math.min(t.length, Math.max(desde, hasta));

  const ini = t.lastIndexOf('\n', Math.max(0, a - 1)) + 1;
  const salto = t.indexOf('\n', b);
  const fin = salto === -1 ? t.length : salto;

  const lineas = t.slice(ini, fin).split('\n');
  // Si TODO lo que se ha cogido ya son rótulos, el botón quita; si hay una sola
  // línea normal, pone. Así pulsar dos veces deja el texto como estaba.
  const todasSonRotulo = lineas.some((l) => l.trim()) && lineas.every((l) => !l.trim() || subtituloDe(l));

  const cambiadas = lineas.map((linea) => {
    if (!linea.trim()) return linea;
    // Al poner, se quita antes el marcador que ya hubiera: con una selección
    // de varias líneas donde una ya era rótulo, se quedaba `## ## Rótulo` —y
    // el segundo par de almohadillas sí se imprimía—.
    return todasSonRotulo ? subtituloDe(linea) : `## ${subtituloDe(linea) || linea.trim()}`;
  });

  const trozo = cambiadas.join('\n');
  return { texto: t.slice(0, ini) + trozo + t.slice(fin), desde: ini, hasta: ini + trozo.length };
};

/**
 * Construye una schiță a partir de la preparación ya escrita.
 *
 * No hay IA ni hace falta: todo sale de lo que el predicador ha tecleado. La
 * schiță generada es un punto de partida y **se edita a mano** después; por eso
 * `generateOutline` no se vuelve a llamar sola, o pisaría los retoques.
 */
export const generateOutline = (content) => {
  const c = normalizeContent(content);

  const generada = {
    version: OUTLINE_VERSION,
    // La schiță se guarda ya limpia: los asteriscos son la sintaxis con la que
    // se marca en la preparación, y a partir de aquí el texto sólo se lee —en
    // el púlpito, en el PDF o en el enlace público—. Si se colaran, habría que
    // acordarse de quitarlos en cada uno de esos sitios.
    idea: quitarMarcas(c.idea.central).trim(),
    // La introducción pasa por la misma regla que el desarrollo. Antes tenía la
    // suya —tres frases de seis palabras, y los asteriscos quitados— así que lo
    // que el predicador marcaba en la introducción no llegaba al atril.
    intro: fraseClaves(c.intro),
    transition: quitarMarcas(c.transition).trim(),
    points: c.structure.map((punto) => {
      const d = c.development[punto.id] || {};
      const subpuntos = (punto.subpoints || []).map((s) => quitarMarcas(s.title).trim()).filter(Boolean);

      // El comienzo de cada frase (para situarse) MÁS lo marcado con
      // asteriscos (para no perder el matiz que el predicador quiso
      // destacar), los subtítulos que él mismo puso y las citas insertadas,
      // todo en el orden en que está escrito: `lineasDeCampo` recorre los
      // bloques del campo, así que una cita ya no sale al final de la lista
      // sino donde se va a leer.
      //
      // Los cuatro campos se trocean por separado y se recortan JUNTOS: el
      // grupo contra el que se mide cada frase es lo que va debajo de un mismo
      // titular en el papel, y eso es el punto entero. Recortando campo a campo,
      // la frase más larga de la ilustración se llevaba el renglón completo
      // aunque al lado, en la explicación, hubiera otras del doble de largas.
      const desarrollo = clavesDeLineas([
        ...lineasDeCampo(d.explain),
        ...lineasDeCampo(d.illustrate),
        ...lineasDeCampo(d.apply),
        // El desarrollo de un subpunto se trata igual que el del punto.
        ...(punto.subpoints || []).flatMap((s) => lineasDeCampo(c.development[s.id]?.text)),
      ]);

      return {
        id: punto.id,
        title: quitarMarcas(punto.title).trim().toUpperCase(),
        keywords: [...subpuntos, ...desarrollo].filter(Boolean),
        // Las del punto y las del desarrollo, en ese orden y sin repetir.
        //
        // **Con el arranque del versículo desde el 2 nov 2026**, no sólo la
        // etiqueta. Antes la schiță decía «Ioan 3:16» y nada más: en papel no
        // se puede tocar una referencia para abrirla, así que el predicador
        // tenía delante un código que no le decía qué dice el versículo. Van
        // con la misma regla de recorte que todo lo demás y con la sintaxis de
        // cita, que es la que les da la barra azul en los tres sitios que las
        // pintan.
        //
        // Siguen siendo **cadenas** y no objetos a propósito: así `mergeOutline`,
        // `outlineWordCount` y `normalizeOutline` no se enteran. Quien necesite
        // la etiqueta suelta —el Modo Amvon, para abrir el versículo— la saca
        // con `bloquesDe`.
        refs: [
          ...(punto.refs || []),
          ...(d.refs || []),
          ...(punto.subpoints || []).flatMap((s) => c.development[s.id]?.refs || []),
        ]
          .filter((r) => (r?.label || '').trim())
          .filter((r, i, todas) => todas.findIndex((o) => o.label.trim() === r.label.trim()) === i)
          .map((r) => lineaDeCita(r.label, r.text)),
      };
    }),
    // La aplicación sale del propósito, pero recortada como todo lo demás. El
    // propósito se escribe con calma en el estudio y puede ocupar un párrafo;
    // volcarlo entero aquí convertiría la schiță en el resumen largo que
    // justamente no debe ser. Si el predicador quiere la frase completa, la
    // schiță es editable.
    //
    // Las dos siguen siendo UN campo de texto y no una lista —cambiar su forma
    // obligaría a tocar `mergeOutline`, el recuento y el Modo Amvon—, pero una
    // frase por LÍNEA desde el 2 nov 2026, no todas en un párrafo con puntos
    // medios: con aquello, la conclusión salía en el papel como un párrafo
    // corrido de doce frases, y desde el atril eso no se lee.
    //
    // **Una línea y no una línea en blanco entre cada dos** desde el 14 dic 2026.
    // Quien las trocea es `textoAClaves` —el mismo lector que el `textarea` de
    // las palabras clave, ver `nodosDeCampo`— y para él un salto simple ya es una
    // línea nueva. La línea en blanco pasó a significar otra cosa: el hueco de
    // media línea que el predicador deja a mano, así que generarla aquí le metía
    // un hueco entre cada dos frases sin que él lo hubiera pedido.
    //
    // Pueden traer negrita y citas: quien las pinte tiene que pasar por
    // `TextoFormateado` o `runsDeTexto`, nunca por texto plano, o el asterisco
    // sale impreso.
    application: fraseClaves(c.idea.purpose).join('\n'),
    conclusion: fraseClaves(c.conclusion).join('\n'),
  };

  // Recién generada, todo lo que hay lo puso la aplicación: la referencia para
  // la próxima fusión es ella misma. Sin esto, la primera schiță nacería sin
  // base y `mergeOutline` no podría distinguir nada la primera vez que se
  // regenerase.
  return { ...generada, base: contenidoDeSchita(generada) };
};

// ── La schiță se edita como texto ───────────────────────
//
// Las palabras clave son un array, pero editarlas como tal —un campo por
// palabra, o uno solo separado por puntos medios— es incómodo justo cuando más
// se toca: la schiță se retoca la noche antes de predicar, añadiendo, quitando
// y reordenando líneas. En un `textarea` eso es escribir; en un `input` con
// separadores, un rompecabezas.
//
// El guion delante lo pone la aplicación al mostrar y lo quita al leer, así que
// el predicador ve una lista y el documento guarda palabras limpias. Se acepta
// cualquier viñeta al leer (–, —, •, *, ·) porque el texto se pega desde otros
// sitios, y también una línea sin viñeta ninguna.
//
// **Una línea en blanco es un hueco, y se guarda** (14 dic 2026). Antes se tiraba
// con `filter(Boolean)`, así que el predicador no tenía forma de separar en
// bloques la cartilla que acaba de generar: «déjame la posibilidad de dejar
// espacios, los saltos de línea para una línea vacía los pongo yo de una schiță
// ya auto-generada». Se guarda como una clave vacía, que los dos pintores —el
// PDF y el Modo Amvon— convierten en MEDIA línea de aire y no en un renglón
// entero, «porque se perdería mucho espacio».
//
// Dos normalizaciones al leer, y las dos son para que el hueco no se convierta
// en el problema que viene a resolver: varias líneas en blanco seguidas valen por
// una sola, y las de los extremos se tiran — un hueco al principio o al final de
// una sección es papel gastado, y se deja ahí sin querer al borrar una línea.

/** El array de claves, como texto para un `textarea`: una por línea, con guion. */
export const clavesATexto = (claves) =>
  (Array.isArray(claves) ? claves : [])
    // Sin guion en una línea vacía: el guion es la viñeta de un elemento de la
    // lista, y un `- ` suelto en mitad del campo se lee como una línea que se ha
    // quedado a medio escribir.
    .map((k) => (String(k ?? '').trim() ? `- ${k}` : ''))
    .join('\n');

/** Lo contrario: el texto del `textarea` de vuelta a array, sin viñetas. */
export const textoAClaves = (texto) => {
  const lineas = String(texto ?? '')
    .split('\n')
    // El asterisco cuenta como viñeta sólo si lleva un espacio detrás («* idea»,
    // que es como se pega una lista desde otro sitio). Sin esa condición se
    // comía el asterisco que ABRE una marca, y muchas líneas generadas empiezan
    // por una: quedaba un número impar de asteriscos y la negrita se tragaba el
    // resto de la línea en el púlpito y en el PDF.
    //
    // Las almohadillas de un rótulo (`## ZIDIREA CASEI`) y las llaves de una
    // cita (`{{Ioan 3:16|…}}`) NO son viñetas y tienen que sobrevivir: son lo
    // que distingue esas dos líneas de una frase cualquiera al imprimir.
    .map((linea) => linea.replace(/^\s*(?:[-–—•·]+|\*(?=\s))\s*/, '').trim());

  const salida = [];
  for (const linea of lineas) {
    if (linea) salida.push(linea);
    // Un hueco sólo cuenta si hay algo encima y algo escrito antes de él: así se
    // caen los del principio y los seguidos, sin tener que recorrer dos veces.
    else if (salida.length && salida[salida.length - 1]) salida.push('');
  }
  // Y el del final, que ya no tiene nada debajo que separar.
  if (salida.length && !salida[salida.length - 1]) salida.pop();
  return salida;
};

export const normalizeOutline = (raw) => {
  const base = emptyOutline();
  if (!raw) return base;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (!obj || typeof obj !== 'object') return base;

  // ── Migración de la versión 1 ──
  //
  // Hasta el 14 dic 2026 la aplicación y la conclusión se guardaban con una
  // LÍNEA EN BLANCO entre cada dos frases: era la forma de separarlas, y
  // `textoAClaves` la tiraba al leer. Desde que una línea en blanco significa el
  // hueco de media línea que pone el predicador a mano, esas separaciones
  // antiguas saldrían impresas como huecos que él no pidió, uno entre cada dos
  // líneas de las dos secciones.
  //
  // Se distinguen por la VERSIÓN y no por el contenido, que es para lo que está:
  // una línea en blanco escrita hoy a propósito y una heredada de la versión 1
  // son exactamente el mismo carácter, y no hay forma de mirarlas y saber cuál es
  // cuál. Se migran también las de `base`, o la fusión vería un campo distinto de
  // su instantánea y creería que lo reescribió el predicador.
  const v1 = Number(obj.version) < 2;
  const migrar = (valor) => {
    const t = typeof valor === 'string' ? valor : '';
    return v1 ? t.replace(/\n[ \t]*\n+/g, '\n') : t;
  };
  const baseGuardada = obj.base && typeof obj.base === 'object' ? obj.base : null;

  return {
    version: OUTLINE_VERSION,
    idea: typeof obj.idea === 'string' ? obj.idea : '',
    intro: Array.isArray(obj.intro) ? obj.intro : [],
    transition: typeof obj.transition === 'string' ? obj.transition : '',
    points: Array.isArray(obj.points) ? obj.points : [],
    application: migrar(obj.application),
    conclusion: migrar(obj.conclusion),
    // Las schițe guardadas antes de que existiera la fusión no traen `base`. Sin
    // ella no se puede saber qué tocó el predicador, y `mergeOutline` se pone
    // en el lado prudente: no pisa nada.
    base: baseGuardada
      ? { ...baseGuardada, application: migrar(baseGuardada.application), conclusion: migrar(baseGuardada.conclusion) }
      : null,
  };
};

// ── Fusión de la schiță ─────────────────────────────────
//
// El problema: «Regenerează din structură» rehacía la schiță entera. Si el
// predicador había reescrito un punto a mano —que es lo normal, la generada es
// un punto de partida— lo perdía, y bastaba con pulsar el botón sin querer.
//
// La solución es la misma que usa git al hacer merge: comparar TRES estados.
//
//   base   → lo que la aplicación generó la última vez
//   actual → lo que hay ahora en pantalla (base + lo que haya escrito él)
//   nueva  → lo que se generaría hoy desde la estructura
//
// Campo a campo: si `actual` sigue igual que `base`, nadie lo tocó y se puede
// refrescar con `nueva` sin perder nada. Si difiere, lo escribió él y se
// respeta. Así el botón deja de ser destructivo: pulsado por error, lo peor que
// hace es actualizar lo que al predicador le daba igual.
//
// Sin `base` (schițe anteriores a esto) no hay forma de distinguir, así que se
// asume que todo es suyo y sólo se rellenan los huecos vacíos.

/** Los campos que se comparan. Deja fuera `version` y la propia `base`. */
const contenidoDeSchita = (o) => ({
  idea: o.idea,
  intro: o.intro,
  transition: o.transition,
  points: o.points,
  application: o.application,
  conclusion: o.conclusion,
});

const mismo = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const estaVacio = (v) => v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0);

/**
 * Decide un campo. Devuelve el valor y qué se hizo, para poder contarlo.
 *  - `igual`: no había nada que decidir.
 *  - `actualizado`: se coge lo nuevo (nadie lo había tocado, o estaba vacío).
 *  - `conservado`: se respeta lo que escribió el predicador.
 */
const elegirCampo = (actual, valorBase, nueva, hayBase) => {
  if (mismo(actual, nueva)) return { valor: nueva, estado: 'igual' };
  if (estaVacio(actual)) return { valor: nueva, estado: 'actualizado' };
  if (!hayBase) return { valor: actual, estado: 'conservado' };
  if (mismo(actual, valorBase)) return { valor: nueva, estado: 'actualizado' };
  return { valor: actual, estado: 'conservado' };
};

/**
 * Funde la schiță que hay con la que se generaría ahora.
 *
 * Devuelve la schiță fundida y un resumen para poder decirle al predicador qué
 * ha pasado: un botón que cambia cosas en silencio no es de fiar.
 */
export const mergeOutline = (actual, nueva) => {
  const a = normalizeOutline(actual);
  const n = normalizeOutline(nueva);
  const hayBase = !!a.base;
  const base = a.base || {};

  const resumen = { nuevos: 0, conservados: 0, actualizados: 0, eliminados: 0 };
  const contar = (estado) => {
    if (estado === 'conservado') resumen.conservados += 1;
    if (estado === 'actualizado') resumen.actualizados += 1;
  };

  const campo = (clave) => {
    const r = elegirCampo(a[clave], base[clave], n[clave], hayBase);
    contar(r.estado);
    return r.valor;
  };

  // Los puntos se emparejan por `id`, que viene de `content.structure`: es
  // estable aunque se reordenen o se renombren.
  const porId = (lista) => new Map((lista || []).filter((p) => p?.id).map((p) => [p.id, p]));
  const actualesPorId = porId(a.points);
  const basePorId = porId(base.points);

  const puntos = (n.points || []).map((puntoNuevo) => {
    const puntoActual = actualesPorId.get(puntoNuevo.id);
    if (!puntoActual) {
      // Punto que ha aparecido en la estructura desde la última generación.
      resumen.nuevos += 1;
      return puntoNuevo;
    }
    const puntoBase = basePorId.get(puntoNuevo.id) || {};
    const fundido = { ...puntoNuevo };
    for (const clave of ['title', 'keywords', 'refs']) {
      const r = elegirCampo(puntoActual[clave], puntoBase[clave], puntoNuevo[clave], hayBase);
      contar(r.estado);
      fundido[clave] = r.valor;
    }
    return fundido;
  });

  // El orden lo manda la estructura, no la schiță: si el predicador movió un
  // punto en STRUCTURĂ, es que quiere predicarlo en ese orden.
  //
  // Un punto que ya no está en la estructura se va, aunque tuviera texto suyo:
  // ha dejado de formar parte de la predicación, y una schiță con puntos que no
  // se van a predicar es peor en el púlpito que una a la que le falte algo. Se
  // cuenta para poder avisar, y «Anulează» lo devuelve.
  const idsNuevos = new Set((n.points || []).map((p) => p.id));
  resumen.eliminados = (a.points || []).filter((p) => p?.id && !idsNuevos.has(p.id)).length;

  const fundida = {
    version: OUTLINE_VERSION,
    idea: campo('idea'),
    intro: campo('intro'),
    transition: campo('transition'),
    points: puntos,
    application: campo('application'),
    conclusion: campo('conclusion'),
    // La referencia para la próxima vez es SIEMPRE lo recién generado, se haya
    // aplicado o no: es lo que la aplicación «propuso» esta vez, y contra eso
    // hay que comparar la próxima.
    base: contenidoDeSchita(n),
  };

  return { outline: fundida, resumen };
};

/** Palabras de la schiță. Sirve para avisar si se está alargando de más. */
export const outlineWordCount = (outline) => {
  const o = normalizeOutline(outline);
  // Sobre el texto LIMPIO, igual que `sermonWordCount`: lo que se cuenta es lo
  // que se lee, no la sintaxis. Contando la cadena cruda, un rótulo sumaba una
  // palabra de más (`##`) y una cita una de menos, porque `3:16|Fiindcă` es un
  // solo token sin espacios. Con 73 claves, la cuenta se iba lo bastante como
  // para que el predicador no se fíe de ella.
  const cuenta = palabrasPredicadas;
  let total = cuenta(o.idea) + cuenta(o.transition) + cuenta(o.application) + cuenta(o.conclusion);
  for (const linea of o.intro) total += cuenta(linea);
  for (const p of o.points) {
    total += cuenta(p.title);
    for (const k of p.keywords || []) total += cuenta(k);
    for (const r of p.refs || []) total += cuenta(r);
  }
  return total;
};

/**
 * Todas las referencias bíblicas citadas, para poder dejarlas disponibles sin
 * conexión antes de subir al púlpito.
 */
export const collectReferences = (content) => {
  const c = normalizeContent(content);
  const vistas = new Map();
  const añadir = (r) => {
    if (!r || !Number.isInteger(r.book)) return;
    const clave = `${r.book}:${r.chapter}:${r.verse}`;
    if (!vistas.has(clave)) vistas.set(clave, r);
  };
  for (const punto of c.structure) {
    for (const r of punto.refs || []) añadir(r);
    const d = c.development[punto.id];
    for (const r of d?.refs || []) añadir(r);
    // Las de los subpuntos también: en el púlpito no hay red, y una referencia
    // que se citó dentro de un subpunto se lee igual que las demás.
    for (const sub of punto.subpoints || []) {
      for (const r of c.development[sub.id]?.refs || []) añadir(r);
    }
  }
  return [...vistas.values()];
};
