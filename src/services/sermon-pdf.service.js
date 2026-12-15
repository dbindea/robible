/**
 * PDF de la predicación y de la schiță.
 *
 * Todo en el navegador: no hay función de servidor ni servicio externo. El
 * texto sale **seleccionable y buscable**, no como una foto de la pantalla —
 * por eso se compone el documento en vez de rasterizar el HTML.
 *
 * `pdfmake` se carga **bajo demanda**. Pesa cerca de un mega con sus fuentes, y
 * meterlo en el arranque le costaría esa descarga a todo el que abre la Biblia
 * a leer, que es casi todo el mundo. Así sólo lo paga quien pulsa el botón, una
 * vez: el trozo queda en la caché del service worker (regla `/assets/`) y a
 * partir de ahí funciona sin conexión.
 *
 * Cuándo se usa cada formato:
 *   - La predicación, en **vertical**: es texto seguido y se lee como un folio.
 *   - La schiță, en **apaisado a dos columnas**: cada columna es una cara y las
 *     caras van seguidas, así que una hoja impresa por las dos caras da cuatro.
 *     Cuando se pasa de ahí por poco, la letra se encoge lo justo para no
 *     gastar una hoja más — ver `definirSchita`.
 *
 * El folio de la predicación se rehízo el 2 nov 2026, después de llevar al
 * atril la primera predicación preparada con la aplicación. Lo que cambió y por
 * qué está en los comentarios de cada pieza; en resumen: cabecera centrada, el
 * pasaje impreso, una sola jerarquía de titulares (azul y en mayúsculas), los
 * rótulos del predicador en vez de las etiquetas del formulario, las citas como
 * bloque con su barra, y nada que empuje una sección a una página para ella
 * sola.
 */

import {
  bloquesDe,
  normalizeContent,
  normalizeOutline,
  quitarMarcas,
  segmentarTexto,
  sermonWordCount,
  sinMarcadorDeSubtitulo,
  estimatedMinutes,
  textoAClaves,
} from './sermon-content.service.js';

// ── Medidas de la página ──────────────────────────────────────────────────
//
// En puntos, que es la unidad de pdfmake. Se calculan en vez de escribirse a
// mano porque los `canvas` (los filetes) llevan su ancho en el propio trazo:
// con el número suelto, cambiar el margen dejaba las líneas sobresaliendo por
// el lado derecho, que es exactamente lo que pasaba antes de esto (el filete
// medía 515 pt sobre un ancho útil de 495).
const A4_ANCHO = 595.28;
const A4_ALTO = 841.89;

// El margen del folio bajó de 52 a 36 pt el 14 dic 2026: «ganemos espacio de
// los márgenes laterales», con un sermón de ocho páginas recién impreso. 36 pt
// son 12,7 mm — por encima del borde muerto de cualquier impresora doméstica
// (unos 5 mm) y de lo que se come una grapadora, que es lo que de verdad limita
// aquí: este folio se grapa y se lee en el atril.
//
// No baja más porque el ancho de línea también tiene un límite de legibilidad:
// a 11 pt, 523 pt de caja son unos 95 caracteres por renglón, ya por encima de
// los 65-75 que se recomiendan para texto corrido. Ensancharlo más ahorraría
// papel y costaría saltos de línea perdidos justo cuando se levanta la vista
// hacia la congregación y se vuelve al papel.
const MARGEN = 36;
const ANCHO_UTIL = A4_ANCHO - MARGEN * 2;

// Apaisado y a dos columnas con un canal por el medio.
//
// El margen bajó de 34 a 14 pt el 2 nov 2026, a petición del propietario:
// «no dejes márgenes para aprovechar todo el papel». No es cero y no puede
// serlo — prácticamente ninguna impresora doméstica imprime hasta el borde, y
// con cero lo que pasa no es que se aproveche más papel, es que la primera
// línea de cada cara sale CORTADA. 14 pt son 5 mm, que es el borde muerto
// típico. El canal del medio, en cambio, se mantiene: es el único aire que
// separa las dos columnas y sin él se leen como una sola.
const MARGEN_SCHITA = 14;
const CANAL_SCHITA = 30;
const ANCHO_COLUMNA_SCHITA = (A4_ALTO - MARGEN_SCHITA * 2 - CANAL_SCHITA) / 2;

// Lo que se aparta un rótulo del predicador dentro de la columna de la cartilla
// («escríbelos con tabulador»). No son los 36 pt de un tabulador de máquina de
// escribir: en una columna de 392 pt eso sería casi una décima parte del ancho,
// y el rótulo —que va en mayúsculas y ocupa un 50 % más por carácter— se
// partiría en dos renglones. 14 pt son 5 mm, bastante para verlo apartado.
const TABULADOR = 14;

// ── La serif de la cartilla ───────────────────────────────────────────────
//
// Tinos: Times New Roman de licencia abierta, misma métrica. Se empotra desde
// `pdf-font.js`, que genera `scripts/build-pdf-font.mjs`. El porqué de todo
// —por qué no las fuentes estándar del PDF, por qué WOFF y no WOFF2— está en
// la cabecera de ese script.
const SERIF = 'Tinos';
const FICHEROS_SERIF = {
  normal: 'Tinos-Regular.woff',
  bold: 'Tinos-Bold.woff',
  italics: 'Tinos-Italic.woff',
  bolditalics: 'Tinos-BoldItalic.woff',
};

// ── Tipografía ────────────────────────────────────────────────────────────
//
// Los dos documentos van en Tinos (ver `pdf-font.js`): la schiță desde el 2
// nov 2026 y el folio de la predicación desde ese mismo día, a petición del
// propietario — «me gusta el del guion, implementémoslo por completo».
//
// **Los tamaños subieron al cambiar de fuente, y no es un capricho.** La
// altura de la x de Tinos es ~0,45 em contra ~0,53 de Roboto, así que al mismo
// cuerpo se lee bastante más pequeña: Tinos a 11 pt tiene el ojo de Roboto a
// 9,3. Mantener la escala anterior habría sido entregar un folio más difícil
// de leer con la excusa de que es la fuente que se pidió. Toda la escala sube
// en la misma proporción para que la jerarquía no se mueva.
//
// La escala es la de un manuscrito, no la de una pantalla: cada nivel se
// distingue del siguiente por tamaño Y por tratamiento (color, mayúsculas,
// negrita), porque en una fotocopia en blanco y negro el color no está.
const T = {
  titulo: 26,
  referencia: 13,
  seccion: 15, // INTRODUCERE, los puntos numerados, ÎNCHEIERE: el mismo nivel.
  idea: 14,
  subpunto: 13,
  subtitulo: 12, // El rótulo que escribe el predicador (`## …`).
  cuerpo: 12.5,
  pericopa: 12,
  cita: 11.5,
  nota: 9.5,
  cabecera: 9, // La línea de cortesía de las páginas segunda y siguientes.
  // ── La schiță ──
  //
  // 15 pt lo pidió el propietario después de llevar la cartilla al atril, y es
  // una medida con un motivo físico detrás: en el púlpito el papel está a unos
  // 70 cm y la mirada va y viene de la congregación al folio, así que lo que
  // importa no es leer con comodidad sino **reconocer la línea de un vistazo**.
  // A 11 pt había que buscarla. Es un documento distinto del folio de la
  // predicación, que se lee de cerca y sigue en 11.
  schitaTitulo: 21,
  schitaPunto: 17,
  schitaClave: 15,
  schitaNota: 11, // Los «Versete de sprijin» de cada punto.
  // El versículo citado de la cartilla, dos puntos por debajo de la clave.
  //
  // Va más pequeño desde el 27 nov 2026, y a la vez en UNA sola línea (ver
  // `enLinea` en `bloqueCitado`): el propietario contó que las citas eran lo
  // que más sitio ocupaba de la schiță. No es la línea que se predica —es el
  // recordatorio de qué versículo toca— así que puede leerse un punto por
  // debajo de las ideas sin perder nada en el atril.
  schitaCita: 13,
  // Los puntos suspensivos con los que una línea de la schiță anuncia el texto
  // que se ha saltado antes de cada negrita. **Fijos**, no escalados con el
  // resto: lo que se pidió es que «no ocupen mucho», y 6 pt es ya el mínimo con
  // el que tres puntos se siguen leyendo como tres puntos. Creciendo con la
  // escala se comerían el sitio de una palabra de verdad justo en la cartilla
  // grande, que es la que se lleva al atril.
  elipsis: 6,
};

// Interlineado del cuerpo. 1.35 quedaba apretado para leer en voz alta —el ojo
// salta de línea, y en el atril un salto se nota—, así que subió a 1.45.
//
// Baja a 1.38 el 14 dic 2026, que es el «un poquitín» que se pidió: sigue por
// encima del 1.35 que ya se probó y se descartó, y cada punto de interlineado
// que se quita son ~3 líneas de página. No se toca el de las citas, que van más
// apretadas por su cuenta.
const INTERLINEA = 1.38;

// El carril.
//
// El cuerpo y la Escritura arrancan 26 pt más adentro que los titulares, así
// que el número de cada punto queda colgado en el blanco del margen. Es la
// única señal de este folio que se encuentra SIN leer: el predicador levanta
// la vista, mira a la congregación y vuelve, y lo que busca es «¿por dónde
// iba?» — un número en un hueco blanco se ve antes de enfocar.
//
// Va por sangría y no por columnas a propósito: un nodo `columns` es invisible
// a la vez para `estimarAlto` y para el recorrido de los tests, así que un
// error de medida no lo cazaría nadie.
const CARRIL = 26;

// El aire entre dos párrafos del mismo campo. Es la mitad de un renglón
// vacío, que es lo que se imprimía antes cuando el predicador dejaba una línea
// en blanco para separar párrafos — ver `bloquesDe`.
const AIRE_PARRAFO = 7;

// Las citas van sangradas, además de llevar su barra. Lo pidió el propietario
// y además las separa del cuerpo sin necesidad de más tinta.
const SANGRIA_CITA = 12;

// ── Una regla sobre el color ──────────────────────────────────────────────
//
// **Cada señal de color va doblada con una señal sin color.** Este folio se
// fotocopia en la láser de una iglesia, donde el azul de la casa sale como un
// gris medio: si el color fuera la única diferencia entre un titular y un
// párrafo, la jerarquía desaparecería justo en la copia que se reparte. Por eso
// los titulares llevan además mayúsculas, interletraje y un filete; las citas,
// su barra y su sangría; y la idea central, la cursiva y el centrado.
//
// Vale también al contrario: nada que importe se dice SÓLO con color.
const GRIS = '#555555';
const ACENTO = '#236f97';
// Un azul muy claro para los filetes: en pantalla marca la sección y en una
// láser en blanco y negro sale como una línea gris fina, no como una banda.
const LINEA_ACENTO = '#a9c6d6';
const LINEA_SUAVE = '#d6d6d6';
// Casi negro, no negro: en papel el negro puro endurece el texto corrido. Va
// en `defaultStyle`, así que ningún nodo del cuerpo necesita decir su color —
// y los que llevan `color` puesto es porque de verdad son otra cosa.
const TINTA = '#1f2328';

let pdfMake = null;

/** Carga la librería la primera vez que hace falta. */
const cargar = async () => {
  if (pdfMake) return pdfMake;
  const [mod, fuentes, serif] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
    // Dinámico igual que la librería: son 115 KB y sólo hacen falta cuando
    // alguien imprime. Así no entran en el bundle de arranque.
    import('./pdf-font.js'),
  ]);
  const lib = mod.default || mod;

  // Las fuentes van en un "sistema de ficheros virtual". Desde pdfmake 0.3 se
  // registran con `addVirtualFileSystem`; asignar `.vfs` a secas —como se hacía
  // en 0.2— no las da de alta y la generación falla con «Roboto-Medium.ttf not
  // found». Se prueban las dos formas para no atarse a una versión.
  const registrar = (ficheros) => {
    if (!ficheros) return;
    if (typeof lib.addVirtualFileSystem === 'function') lib.addVirtualFileSystem(ficheros);
    else lib.vfs = { ...(lib.vfs || {}), ...ficheros };
  };
  registrar(fuentes.default?.vfs || fuentes.vfs || fuentes.default);

  // La serif de la schiță, aparte de la Roboto que trae pdfmake. Son dos
  // documentos con dos trabajos distintos: el folio de la predicación se lee
  // de cerca y va en palo seco; la cartilla se mira de reojo desde el atril y
  // va en Tinos, que es Times New Roman con otro nombre (ver `pdf-font.js`).
  registrar({
    [FICHEROS_SERIF.normal]: serif.TINOS.normal,
    [FICHEROS_SERIF.bold]: serif.TINOS.bold,
    [FICHEROS_SERIF.italics]: serif.TINOS.italics,
    [FICHEROS_SERIF.bolditalics]: serif.TINOS.bolditalics,
  });
  if (typeof lib.addFonts === 'function') lib.addFonts({ [SERIF]: FICHEROS_SERIF });

  pdfMake = lib;
  return pdfMake;
};

/** Nombre de archivo sin caracteres que molesten a ningún sistema. */
export const nombreArchivo = (titulo, sufijo) => {
  const base = (titulo || 'predica')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 60);
  return `${base || 'predica'}-${sufijo}.pdf`;
};

/** Un filete horizontal. El ancho va calculado, nunca a mano (ver arriba). */
const filete = (opciones = {}) => ({
  canvas: [
    {
      type: 'line',
      x1: opciones.x1 ?? 0,
      y1: 0,
      x2: opciones.x2 ?? ANCHO_UTIL,
      y2: 0,
      lineWidth: opciones.grosor ?? 0.5,
      lineColor: opciones.color ?? LINEA_SUAVE,
    },
  ],
  margin: opciones.margin ?? [0, 6, 0, 10],
});

// ── La predicación, en vertical ───────────────────────────────────────────

/**
 * Un texto libre (explicación, ilustración, aplicación, subpunto…) como array
 * de `text` runs de pdfmake: cada `*marca*` sale en negrita y cada
 * `{{cita}}` en cursiva, en el sitio exacto donde se escribieron — antes las
 * dos se limpiaban con `quitarMarcas` sin más y el formato desaparecía.
 */
const runsDeTexto = (texto, opciones = {}) =>
  // `sinMarcadorDeSubtitulo`: esto pinta EN LÍNEA, así que un `##` escrito a
  // mano —en la transición o en un campo de la schiță, que no pasan por
  // `bloquesDe`— no tiene aquí ningún significado y se imprimía tal cual.
  segmentarTexto(sinMarcadorDeSubtitulo(texto || '').trim()).map((s) => ({
    text: s.texto,
    ...(s.bold || opciones.bold ? { bold: true } : {}),
    ...(s.italica ? { italics: true } : {}),
    // Los puntos suspensivos de un corte van pequeños y en gris: señalan que
    // falta texto sin robarle sitio al que sí está (ver `T.elipsis`).
    ...(s.elipsis ? { fontSize: T.elipsis, color: GRIS, bold: false } : {}),
  }));

/**
 * Un pasaje citado: la referencia encima y el texto debajo, con una barra
 * vertical azul a la izquierda y sangrado.
 *
 * Aquí no hay CSS, así que la barra se dibuja con el borde de una tabla de una
 * sola celda —el truco habitual de pdfmake para simular un `border-left`—. Es
 * la misma idea que `.texto-formateado__verso` en pantalla: lo que se ve en el
 * documento de la aplicación y lo que sale impreso tienen que ser la misma
 * cosa.
 *
 * `cuerpo` admite una cadena (un versículo suelto) o un array de runs (el
 * pasaje de la predicación, que lleva los números de versículo intercalados).
 */
const bloqueCitado = (label, cuerpo, opciones = {}) => {
  // El texto del versículo, como runs de pdfmake. Admite una cadena (un
  // versículo suelto) o un array ya segmentado.
  const runsDelCuerpo = (Array.isArray(cuerpo) ? cuerpo : [{ text: cuerpo }]).map((r) =>
    typeof r === 'string' ? { text: r } : r,
  );

  // ── Dos formas de la misma cita ──
  //
  // **En línea**: la referencia en negrita delante del texto, en el mismo
  // párrafo; si no cabe en un renglón, sigue en los que haga falta. Es la forma
  // de la cartilla desde el 27 nov 2026 y la del folio desde el 14 dic 2026, y
  // las dos veces por el mismo motivo y con las mismas palabras — «las
  // referencias ocupan demasiado»—. Es verdad: apilada, cada versículo gastaba
  // un renglón entero sólo en decir de dónde era, más el aire de encima y de
  // debajo. En un folio con veinte citas eso es una página larga de papel.
  //
  // Apilada (sólo el pasaje de la predicación, `bloquePericopa`): la referencia
  // en su renglón y el texto debajo. Ahí sí se justifica — es el texto que se
  // lee en voz alta, lleva su rótulo y aparece una sola vez.
  //
  // La barra azul se queda en las dos, que es lo que distingue un versículo de
  // una idea marcada (ver la trampa 70).
  const contenido = opciones.enLinea
    ? [
        {
          text: [
            // El espacio va PEGADO a la referencia y no como run aparte: un
            // `{ text: ' ' }` suelto es un nodo de texto en blanco, y hay un
            // test que los prohíbe porque un renglón vacío impreso fue un fallo
            // real. En negrita no se nota: un espacio no tiene trazo.
            ...(label ? [{ text: `${label} `, bold: true, color: ACENTO }] : []),
            ...runsDelCuerpo.map((r) => ({
              ...r,
              ...(opciones.italics === false ? {} : { italics: true }),
              ...(opciones.color ? { color: opciones.color } : {}),
            })),
          ],
          fontSize: opciones.fontSize ?? T.cita,
          lineHeight: opciones.lineHeight ?? 1.2,
        },
      ]
    : [
        ...(label
          ? [
              {
                text: label,
                bold: true,
                color: ACENTO,
                fontSize: T.nota,
                margin: [0, 0, 0, 3],
              },
            ]
          : []),
        {
          text: cuerpo,
          fontSize: opciones.fontSize ?? T.cita,
          // El versículo citado va en cursiva; el pasaje de la predicación
          // NO, que son varios versículos seguidos y se leen en voz alta.
          ...(opciones.italics === false ? {} : { italics: true }),
          ...(opciones.color ? { color: opciones.color } : {}),
          lineHeight: opciones.lineHeight ?? 1.35,
        },
      ];

  const nodo = {
    table: {
      widths: ['*'],
      body: [
        [
          {
            stack: contenido,
            // Sólo el borde IZQUIERDO, que es la barra. Con los cuatro en
            // `false` —como estaba— pdfmake no dibuja ninguno: el `border` de la
            // celda manda sobre el `vLineWidth` del layout, así que la barra
            // azul no se pintaba nunca. Era justo lo que el propietario pidió
            // que apareciera «también en el PDF».
            border: [true, false, false, false],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: (i) => (i === 0 ? 2.5 : 0),
      vLineColor: () => ACENTO,
      // En línea la cita es un renglón más, así que se ciñe: con el relleno
      // del bloque apilado volvía a gastar el alto que se venía a ahorrar.
      paddingLeft: () => (opciones.enLinea ? 7 : 10),
      paddingTop: () => (opciones.enLinea ? 1.5 : 3),
      paddingRight: () => 0,
      paddingBottom: () => (opciones.enLinea ? 1.5 : 3),
    },
    margin: opciones.margin ?? [CARRIL + SANGRIA_CITA, AIRE_PARRAFO, 0, AIRE_PARRAFO],
  };

  // En la cartilla el reparto en caras ya decide dónde cae cada trozo, así que
  // marcar esto indivisible sólo puede estorbar (y `cabeEnUnaPagina` mide
  // contra la página vertical, que allí no existe).
  if (opciones.unbreakable === false) return nodo;

  // Un versículo no se parte entre dos páginas si cabe entero en una. Visto
  // impreso: al pie de la hoja quedaba la referencia sola, con la barra azul
  // cortada, y el texto empezaba en la siguiente. Se mide sobre el nodo ya
  // construido —no sobre una copia de sus medidas— porque `unbreakable` sobre
  // algo más alto que la página hace desaparecer el contenido (trampa 64), y
  // un pasaje entero de veinte versículos sí puede pasarse.
  return { ...nodo, unbreakable: cabeEnUnaPagina([nodo]) };
};

/**
 * Un versículo de apoyo, con su texto impreso: en papel no se puede tocar la
 * referencia para abrirla, así que si el texto no está aquí no está.
 */
// Los «Versete de sprijin» del pie de cada punto. En línea desde el 14 dic
// 2026: son los que más se repiten —dos o tres por punto— y apilados gastaban
// dos renglones cada uno para decir cuatro palabras.
//
// Y con menos aire entre ellos que una cita del cuerpo: son una LISTA, no tres
// bloques sueltos. Con los 7 pt de arriba y los 7 de abajo del valor por
// defecto, cada par de versículos dejaba un hueco de 14 pt — más alto que el
// renglón que separaba.
const bloqueVersiculo = (ref) =>
  bloqueCitado(ref.label, ref.text || '', {
    color: GRIS,
    enLinea: true,
    fontSize: T.cita,
    lineHeight: 1.3,
    margin: [CARRIL + SANGRIA_CITA, 3, 0, 3],
  });

/**
 * El pasaje de la predicación, al principio del folio.
 *
 * Es el único texto del documento que no ha escrito el predicador, y hasta el
 * 2 nov 2026 no se imprimía: el folio llevaba la referencia y había que abrir
 * la Biblia al lado para seguir el texto que se estaba explicando. Va alineado
 * a la izquierda como el resto del cuerpo y con la referencia encima.
 *
 * Los números de versículo van en azul y pequeños, intercalados: el pasaje se
 * lee de corrido, no como una lista.
 */
const bloquePericopa = (etiqueta, versiculos) => {
  const runs = [];
  for (const v of versiculos || []) {
    if (!v?.texto) continue;
    if (runs.length) runs.push({ text: '  ' });
    // El número va en línea, en negrita y en azul, un par de puntos por debajo
    // del cuerpo. No se usa `sup`: pdfmake multiplica el tamaño por 0,58, y un
    // 10,5 se queda en 6 pt, que salido de una fotocopiadora es una mancha.
    runs.push({ text: `${v.numero} `, bold: true, color: ACENTO, fontSize: T.nota });
    runs.push({ text: v.texto });
  }
  if (!runs.length) return [];
  return [bloqueCitado(etiqueta || '', runs, { fontSize: T.pericopa, italics: false, lineHeight: 1.4 })];
};

/**
 * El titular de una sección: INTRODUCERE, cada punto numerado y ÎNCHEIERE.
 *
 * Los tres son el MISMO nivel y por eso comparten tratamiento —azul, en
 * mayúsculas, con su filete debajo—. Antes los puntos iban en tinta y en caja
 * baja, un tamaño más grandes, así que el folio parecía tener dos jerarquías
 * distintas cuando siempre fue una. Es el mismo subrayado que lleva el titular
 * de un punto en la página pública.
 *
 * Devuelve los dos nodos sueltos para poder agruparlos con el primer bloque del
 * cuerpo: un titular no puede quedarse solo al pie de una hoja.
 */
const tituloDeSeccion = (texto) => [
  {
    text: (texto || '').toUpperCase(),
    fontSize: T.seccion,
    bold: true,
    color: ACENTO,
    characterSpacing: 0.7,
    // El aire de arriba es seis veces el de abajo a propósito: un titular
    // pertenece a lo que viene DESPUÉS, y con el mismo espacio a los dos lados
    // flota entre dos bloques sin decir cuál abre.
    margin: [0, 18, 0, 3],
  },
  filete({ color: LINEA_ACENTO, grosor: 1, margin: [0, 0, 0, 8] }),
];

/**
 * Un campo de texto libre, ya convertido en nodos de pdfmake.
 *
 * Aquí es donde se ven los tres marcados en papel:
 *   - una línea en blanco deja de ser un renglón vacío y pasa a ser el aire
 *     entre dos párrafos;
 *   - `## rótulo` sale en mayúsculas y negrita, con aire antes y después;
 *   - una `{{cita}}` que esté sola en su línea sale como bloque con su barra
 *     azul, y si está en mitad de una frase se queda en línea y en cursiva.
 */
const cuerpoDeCampo = (texto, opciones = {}) =>
  bloquesDe(texto || '').map((b, i) => {
    if (b.tipo === 'subtitulo') {
      // En el carril, con los titulares: es un rótulo, no cuerpo. Y un punto
      // por debajo del subpunto, porque la caja alta ya pesa de por sí; en azul
      // competiría con el titular de la sección.
      return {
        text: b.texto.toUpperCase(),
        fontSize: T.subtitulo,
        bold: true,
        characterSpacing: 0.8,
        margin: [0, 15, 0, 5],
      };
    }
    // `runsDeTexto` y no la cadena pelada: el predicador inserta el versículo
    // y después pone en negrita una palabra DE DENTRO, que es el gesto para
    // señalar sobre qué palabra va el punto. Era la única rama de este
    // troceado que no pasaba por la segmentación, así que ahí —y sólo ahí—
    // el asterisco salía impreso, mientras en pantalla se veía la negrita.
    if (b.tipo === 'cita')
      return bloqueCitado(b.label, runsDeTexto(b.texto), { color: GRIS, enLinea: true, fontSize: T.cita, lineHeight: 1.3 });
    return {
      // Alineado a la izquierda, no justificado: justificar con la tipografía y
      // el ancho de este documento abría ríos de espacio en blanco entre
      // palabras, que se notaban más que la ganancia estética del margen recto.
      text: runsDeTexto(b.texto, opciones),
      fontSize: T.cuerpo,
      lineHeight: INTERLINEA,
      alignment: 'left',
      // El primer párrafo de un campo lleva el doble de aire encima: sin las
      // etiquetas EXPLICĂ / ILUSTREAZĂ / APLICĂ, una predicación que no use
      // rótulos —todas las escritas hasta hoy— imprimía los tres campos del
      // punto como una tira de párrafos indistinguibles. Así se nota dónde
      // acaba uno y empieza el otro sin reintroducir ningún rótulo.
      margin: [CARRIL, i === 0 ? AIRE_PARRAFO * 2 : AIRE_PARRAFO, 0, 0],
    };
  });

// ── ¿Cabe entero en una página? ────────────────────────────────────────────
//
// `unbreakable: true` le pide a pdfmake que no reparta un bloque entre dos
// páginas. El problema es cuando el bloque es más alto que UNA PÁGINA ENTERA:
// pdfmake no tiene dónde ponerlo completo y el resultado no es que lo reparta,
// es que el contenido se superpone con lo que viene después y, a simple vista,
// el punto ha desaparecido del PDF.
//
// Desde el 2 nov 2026 ya no se agrupa el punto entero, sólo el titular con su
// primer bloque: lo que el propietario pidió es que la predicación fluya y que
// ninguna sección se quede sola en una hoja, y agrupar el punto completo hacía
// justo lo contrario —si el punto no cabía en lo que quedaba de página, se iba
// entero a la siguiente y dejaba INTRODUCERE sola con media hoja en blanco—.
// La comprobación se queda igualmente, porque un titular con un primer párrafo
// larguísimo también puede pasarse de página.
//
// Esto es una estimación GRUESA a propósito: no hay forma de saber el alto
// real sin que pdfmake ya lo haya compuesto. Se peca de conservador —mejor
// partir un bloque que arriesgarse a perderlo—.
// pt. Algo menos que el alto útil real (unos 700), como colchón de seguridad.
const ALTO_UTIL = 620;

const textoDeRun = (n) => (Array.isArray(n.text) ? n.text.map((t) => t.text || '').join('') : n.text || '');

const estimarAlto = (nodos, anchoDisponible = ANCHO_UTIL) => {
  let alto = 0;
  for (const n of nodos) {
    if (!n || typeof n !== 'object') continue;
    const margenes = (n.margin?.[1] || 0) + (n.margin?.[3] || 0);
    const ancho = Math.max(120, anchoDisponible - (n.margin?.[0] || 0) - (n.margin?.[2] || 0));

    // Un filete es un `canvas`: no tiene texto, pero ocupa su margen. Sin este
    // caso, cada titular de sección contaba ocho puntos menos de lo que mide.
    if (n.canvas) {
      alto += margenes + n.canvas.reduce((a, t) => a + (t.y2 || 0) + (t.lineWidth || 0), 0);
      continue;
    }
    // `bloqueCitado` es una tabla de una celda (la barra de la izquierda es su
    // borde), no un `text`: sin este caso el alto de cada versículo citado
    // contaba como 0 y un punto con varias citas largas se declaraba «cabe
    // entero» sin caber, que es exactamente el bug que este heurístico existe
    // para evitar (trampa 64).
    if (n.table) {
      // El ancho de dentro de la celda: la tabla ya va sangrada por su margen y
      // además tiene 10 pt de relleno a la izquierda (la barra). Sin descontarlo
      // se miden las líneas más anchas de lo que se imprimen.
      const celdas = n.table.body.flat().flatMap((celda) => celda.stack || []);
      alto += estimarAlto(celdas, ancho - 10) + margenes;
      continue;
    }
    if (n.stack) {
      alto += estimarAlto(n.stack, ancho) + margenes;
      continue;
    }
    const texto = textoDeRun(n);
    const tamano = n.fontSize || T.cuerpo;
    // El ancho es el del NODO, no el de la página: el cuerpo va sangrado al
    // carril y las citas un poco más, así que con el ancho de la página entera
    // saldrían menos líneas de las que se imprimen — y subestimar es la
    // dirección que resucita la trampa 64.
    // ~2 caracteres por punto de ancho a este tamaño. Se calibró con Roboto y
    // se deja igual con Tinos, que es más estrecha: con ella caben MÁS
    // caracteres por línea, así que esta cuenta sale alta — y sobrestimar es
    // el lado seguro. Subestimar es lo que resucita la trampa 64, donde un
    // `unbreakable` que no cabe hace desaparecer la sección entera.
    const porLinea = Math.max(20, Math.round((ancho / tamano) * 2));
    // Cada salto de línea escrito es una línea impresa, aunque no llene el
    // ancho. Contando sólo los caracteres, un campo escrito con una frase por
    // línea —que es como escribe mucha gente— se medía en la mitad de lo que
    // ocupa: el grupo se declaraba «cabe» y pdfmake descartaba lo que sobraba,
    // o sea que la sección entera desaparecía del folio.
    const lineas = texto
      ? texto.split('\n').reduce((a, linea) => a + Math.max(1, Math.ceil(linea.length / porLinea)), 0)
      : 1;
    alto += lineas * tamano * (n.lineHeight || INTERLINEA) + margenes;
  }
  return alto;
};

const cabeEnUnaPagina = (nodos) => estimarAlto(nodos) < ALTO_UTIL;

/**
 * Agrupa un titular con el primer bloque de su cuerpo y deja el resto suelto.
 *
 * Es lo más parecido a un «keep-with-next» que hay en pdfmake: el grupo es
 * pequeño, así que casi siempre cabe y el titular nunca se queda solo al pie de
 * una hoja; y como lo demás va suelto, el texto sigue fluyendo de una página a
 * la siguiente sin saltos ni huecos.
 */
const seccion = (titular, cuerpo) => {
  const grupo = [...titular, ...cuerpo.slice(0, 1)];
  return [{ stack: grupo, unbreakable: cabeEnUnaPagina(grupo) }, ...cuerpo.slice(1)];
};

export const definirPredica = (sermon, contenido, etiquetas = {}) => {
  const c = normalizeContent(contenido);
  const palabras = sermonWordCount(c);
  const e = {
    intro: 'INTRODUCERE',
    conclusion: 'ÎNCHEIERE',
    refs: 'REFERINȚE',
    idea: 'IDEEA CENTRALĂ',
    passage: 'TEXTUL BIBLIC',
    minutos: 'min',
    palabras: 'cuvinte',
    ...etiquetas,
  };

  const cuerpo = [];

  // ── Cabecera, centrada ──
  //
  // Centrada a petición del propietario, y de paso resuelve algo que no se veía
  // bien: con el título a la izquierda, el folio empezaba igual que cualquier
  // párrafo y la primera página no parecía la primera.
  cuerpo.push({
    text: sermon.title || '',
    fontSize: T.titulo,
    bold: true,
    alignment: 'center',
    lineHeight: 1.15,
    margin: [0, 0, 0, 5],
  });
  if (sermon.reference) {
    cuerpo.push({
      text: sermon.reference,
      fontSize: T.referencia,
      color: ACENTO,
      bold: true,
      alignment: 'center',
    });
  }
  cuerpo.push({
    text: `${palabras} ${e.palabras} · ~${estimatedMinutes(palabras)} ${e.minutos}`,
    fontSize: T.nota,
    color: GRIS,
    alignment: 'center',
    margin: [0, 5, 0, 0],
  });
  // Un filete corto y centrado en vez de una raya de margen a margen: cierra la
  // cabecera sin partir la hoja en dos.
  cuerpo.push(
    filete({
      x1: ANCHO_UTIL / 2 - 45,
      x2: ANCHO_UTIL / 2 + 45,
      grosor: 1.5,
      color: ACENTO,
      margin: [0, 12, 0, 14],
    }),
  );

  // ── El pasaje ──
  //
  // Con el rótulo «TEXTUL BIBLIC» y no con la referencia: la referencia ya está
  // tres líneas más arriba, debajo del título, y repetirla aquí la convertía en
  // lo único que se lee dos veces en todo el folio.
  cuerpo.push(...bloquePericopa(e.passage, sermon.pericope));

  // ── La idea central ──
  //
  // Centrada y entre dos filetes: es la frase de la que cuelga todo el sermón y
  // conviene encontrarla sin buscarla. Se eligieron filetes y no un recuadro
  // con fondo porque esto se fotocopia en una láser de iglesia, donde un fondo
  // claro sale tramado y gasta tóner para nada.
  if (c.idea.central.trim()) {
    cuerpo.push(filete({ color: LINEA_ACENTO, margin: [0, 12, 0, 8] }));
    cuerpo.push({
      text: e.idea,
      fontSize: T.nota,
      color: GRIS,
      characterSpacing: 0.6,
      alignment: 'center',
    });
    cuerpo.push({
      text: quitarMarcas(c.idea.central).trim(),
      fontSize: T.idea,
      italics: true,
      alignment: 'center',
      lineHeight: 1.3,
      margin: [0, 3, 0, 8],
    });
    cuerpo.push(filete({ color: LINEA_ACENTO, margin: [0, 0, 0, 4] }));
  }

  // ── Introducción ──
  if (c.intro.trim()) {
    cuerpo.push(...seccion(tituloDeSeccion(e.intro), cuerpoDeCampo(c.intro)));
  }

  // La transición, entre la introducción y el primer punto: sin encabezado
  // propio, porque no es una sección — es la frase con la que se pasa de una a
  // otro. En negrita para encontrarla de un golpe de vista desde el atril.
  if (c.transition.trim()) {
    cuerpo.push({
      text: runsDeTexto(c.transition, { bold: true }),
      fontSize: T.cuerpo,
      lineHeight: INTERLINEA,
      margin: [CARRIL, 12, 0, 0],
    });
  }

  c.structure.forEach((punto, i) => {
    const d = c.development[punto.id] || {};
    const bloques = [];

    // Los subpuntos van PRIMERO, justo después del título: son la división
    // analítica del punto, y explicación/ilustración/aplicación cierran ese
    // punto ya dividido. Antes iban después de las tres casillas, y leído de
    // corrido parecía que la predicación volvía atrás a subdividir algo que
    // ya se había explicado, ilustrado y aplicado.
    (punto.subpoints || []).forEach((sub, j) => {
      const titulo = quitarMarcas(sub.title || '').trim();
      const texto = (c.development[sub.id]?.text || '').trim();
      if (!titulo && !texto) return;
      bloques.push({
        text: `${i + 1}.${j + 1} ${titulo}`.trim(),
        fontSize: T.subpunto,
        bold: true,
        margin: [0, 13, 0, 3],
      });
      bloques.push(...cuerpoDeCampo(texto));
    });

    // Sin las etiquetas EXPLICĂ / ILUSTREAZĂ / APLICĂ: eran los nombres de las
    // casillas del formulario de preparación —andamio del curso de homilética—
    // y en el folio no significaban nada para quien lo lee. Lo que sale ahora
    // son los rótulos que escribe el predicador (`## rótulo`), donde él los
    // pone.
    bloques.push(...cuerpoDeCampo(d.explain));
    bloques.push(...cuerpoDeCampo(d.illustrate));
    bloques.push(...cuerpoDeCampo(d.apply));

    const refs = [
      ...(punto.refs || []),
      ...(d.refs || []),
      ...(punto.subpoints || []).flatMap((sub) => c.development[sub.id]?.refs || []),
    ].filter((r) => r?.label);
    if (refs.length) {
      bloques.push({
        text: e.refs,
        fontSize: T.nota,
        color: GRIS,
        characterSpacing: 0.6,
        margin: [CARRIL + SANGRIA_CITA, 12, 0, 2],
      });
      for (const r of refs) bloques.push(bloqueVersiculo(r));
    }

    // Los asteriscos del marcado manual no se imprimen: en papel no hay nada
    // que puedan aportar y ensucian el título.
    cuerpo.push(...seccion(tituloDeSeccion(`${i + 1}. ${quitarMarcas(punto.title).trim()}`), bloques));
  });

  if (c.conclusion.trim()) {
    cuerpo.push(...seccion(tituloDeSeccion(e.conclusion), cuerpoDeCampo(c.conclusion)));
  }

  return {
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [MARGEN, MARGEN + 2, MARGEN, MARGEN],
    defaultStyle: { font: SERIF, fontSize: T.cuerpo, color: TINTA, lineHeight: INTERLINEA },
    content: cuerpo,
    header: cabeceraDePagina(sermon),
    footer: pieDePagina,
  };
};

/**
 * Línea de cortesía de las páginas segunda y siguientes: título y referencia,
 * pequeños y en gris.
 *
 * En la primera no hace falta —el título está ahí, a 23 puntos— y en las demás
 * resuelve el problema de una grapa que se suelta: una hoja sola no dice de qué
 * predicación es. Va dentro del margen superior, así que no le quita sitio al
 * texto.
 */
const cabeceraDePagina = (sermon) => (pagina) => {
  if (pagina < 2) return null;
  const titulo = [sermon?.title, sermon?.reference].filter(Boolean).join(' · ');
  if (!titulo) return null;
  return {
    text: titulo,
    fontSize: T.cabecera,
    color: GRIS,
    alignment: 'right',
    margin: [MARGEN, 22, MARGEN, 0],
  };
};

/**
 * Pie de página de los dos PDF: la numeración y la marca.
 *
 * `robible.com` va a la derecha y el número al centro. Es toda la publicidad
 * que lleva la aplicación: es gratuita, y un PDF de predicación se imprime, se
 * reparte y se reenvía — quien lo recibe debería poder saber de dónde salió.
 *
 * Gris y pequeño a propósito: en la hoja que el predicador tiene delante en el
 * púlpito, nada que no sea su texto puede llamar la atención.
 */
const pieDePagina = (pagina, total) => ({
  columns: [
    { text: '', width: '*' },
    { text: `${pagina} / ${total}`, alignment: 'center', width: 'auto' },
    { text: 'robible.com', alignment: 'right', width: '*' },
  ],
  fontSize: T.nota,
  color: GRIS,
  margin: [MARGEN, 12, MARGEN, 0],
});

// ── La schiță, apaisada y a dos columnas ──────────────────────────────────
//
// Dejó de ser un cuadernillo el 2 nov 2026. Antes se imponía para doblar —la
// hoja doblada da cuatro páginas y NO en orden—, y eso tenía dos consecuencias
// que el propietario vio impresas: las caras se rellenaban en múltiplos de
// cuatro, así que sobraban medias páginas en blanco, y los bloques no se leían
// de izquierda a derecha. Ahora las caras van seguidas (1|2, 3|4, …) y cada
// CARA lleva su número al pie, que es lo que las ordena.

const columnaDeSchita = (trozos) => ({ stack: trozos, width: '*' });

// El alto útil de una cara.
//
// A4 apaisado son 595,28 pt de alto; menos el margen de arriba (14) y la banda
// del pie (14 + 12) quedan **555,28 de caja real**. Lo que se cuenta aquí es lo
// que el reparto se permite llenar.
//
// Estuvo en 520 mientras la estimación era gruesa, pero el colchón no era el
// problema: el problema era que la estimación se pasaba un 20 % (ver
// `altoDeSchita`), así que cada cara se declaraba llena con cuatro quintos de
// texto. El propietario lo vio impreso el 27 nov 2026 — un palmo en blanco al
// pie de las dos columnas, en todas las hojas.
//
// Con el estimador calibrado contra la fuente de verdad, el error sobre seis
// schițe normales (de 3 a 16 puntos, 42 caras) se queda por debajo del 1 % y
// siempre por ARRIBA, que es el lado seguro, y las caras se llenan al 90-96 %
// en vez de al 75.
//
// 530 y no 540 por un caso extremo que sí se midió: un texto hecho sólo de
// palabras larguísimas («responsabilitate», «propovăduire») se desbordaba por
// 1 pt. Los 25 pt de colchón no cuestan nada en texto normal —las seis schițe
// de prueba salen con exactamente las mismas hojas con 530 que con 540— y
// cubren ese caso.
//
// La forma de comprobarlo es generar el PDF de VERDAD y medir el alto que
// pdfmake le da a cada cara: desde la definición esto no se ve. Pasarse
// significa que pdfmake derrama la columna en una hoja nueva por su cuenta y
// el orden de lectura se rompe.
//
// **534 desde el 15 dic 2026** (antes 538), y el número ya no es a ojo: medidas
// las 325 caras que salen de componer las cuatro predicaciones de producción en
// toda la rejilla de escalas, la peor subestimación son 18,9 pt — un renglón
// que envuelve donde la cuenta decía que no. La caja real son 555, así que hay
// que dejarle un renglón entero del cuerpo más grande (1,2 × 15 × 1,107 ≈ 20 pt)
// y el tope sale de ahí. Con 538 había un caso que se pasaba por un punto.
const ALTO_CARA = 534;

// ── La cartilla llena el papel ────────────────────────────────────────────
//
// «La idea es que ocupe sólo 2 páginas, es decir 4 partes» — el propietario, el
// 12 dic 2026, con la primera schiță larga ya impresa: cuatro puntos, siete
// caras, dos hojas, y la última con un tercio de texto. Una hoja impresa por las
// dos caras da CUATRO caras, y pasarse por una o dos obliga a llevar al atril
// una hoja suelta más.
//
// **Y el 15 dic 2026 pidió lo contrario también**, mandando la cartilla
// impresa: «no se ha rellenado el espacio en blanco del final… se debería
// agrandar el texto para que cubra toda la superficie blanca del papel. Ya sea
// por el font más grande, aunque ocupen 2 líneas algunas frases más largas, o
// poniendo más espacio entre las líneas distintas». Hasta entonces el ajuste
// sólo sabía ENCOGER —la escalera empezaba en el tamaño natural y bajaba—, así
// que una cartilla que no llegaba a llenar su última cara se quedaba con el
// hueco: la suya acababa al 71 % de la cuarta.
//
// Hoy es una sola búsqueda en las dos direcciones: **el objetivo de caras lo
// decide el sermón, y dentro de ese objetivo se busca la composición más
// grande que quepa.**
//
//   Fase 1, LA LETRA: la más grande que cabe, dejándole apretar el aire hasta
//     el mínimo si hace falta. Primero la letra porque es lo que se reconoce de
//     lejos — es el mismo criterio que ya tenía el encogido, al revés: «un
//     renglón más junto se sigue leyendo igual de lejos, una letra más pequeña
//     no».
//   Fase 2, EL AIRE: con esa letra ya fijada, el más holgado que siga cabiendo.
//     Lo que se gana en la fase 1 no se paga con renglones pegados.
//
// Al CRECER, el aire sólo separa las líneas distintas y **no estira el
// interlineado** de una frase que ocupa dos renglones: lo pidió así —«no las
// que no caben en una sola línea»— y tiene razón, porque estirar una frase
// partida la hace parecer dos.
// Una A4 apaisada son dos columnas, o sea dos caras; impresa por los dos lados,
// cuatro. Por eso los objetivos van de dos en dos.
const CARAS_POR_HOJA = 4;

// La letra, de más grande a más pequeña. `k = 1` son los 15 pt medidos desde el
// atril, a 70 cm y levantando la vista (ver `T`).
//
// Por arriba se para en 1,2 (18 pt): más allá los titulares de punto se van a
// 27 pt y cualquier frase normal se parte en tres renglones, que es justo lo que
// una cartilla no debe hacer. Por abajo, en 0,76 (11,4 pt): más pequeño no se
// reconoce de un vistazo y vale más la pena gastar la hoja.
// Los peldaños van de 0,5 pt en 0,5 pt: con saltos de un punto, la cartilla se
// quedaba en el peldaño de abajo y sobraba media cara.
const ESCALA_LETRA = [1.2, 1.17, 1.13, 1.1, 1.07, 1.03, 1, 0.97, 0.93, 0.9, 0.87, 0.83, 0.8, 0.78, 0.76];

// El aire, de más holgado a más apretado. 1 es el natural. Es el ajuste fino —
// el que acaba de llenar la última cara una vez elegida la letra—, así que va
// en pasos más cortos.
const ESCALA_AIRE = [1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1, 0.9, 0.8, 0.7, 0.6, 0.55, 0.5, 0.45, 0.4];
const AIRE_MINIMO = ESCALA_AIRE[ESCALA_AIRE.length - 1];

// ── Cuánto papel merece un sermón ─────────────────────────────────────────
//
// «Para el sermón que supera 1.000 palabras, hasta 3.000, que la hoja rellene
// las 4 partes, es decir el folio A4 por ambas caras. Si supera 3.000 entonces
// puedes utilizar 2 partes más, es decir una cara de hoja» (15 dic 2026).
//
// Se mide en palabras DEL SERMÓN y no de la cartilla a propósito: lo que decide
// cuánto papel hace falta es lo que se va a predicar, no lo apretado que haya
// quedado el resumen.
// Los tamaños se escriben en caras de hoja y no en números sueltos, que es como
// se piden: un lado, una hoja, una hoja y un lado.
const UN_LADO = CARAS_POR_HOJA / 2;
const CARAS_SEGUN_PALABRAS = [
  { hasta: 1000, caras: UN_LADO },
  { hasta: 3000, caras: CARAS_POR_HOJA },
];
const CARAS_MAXIMAS = CARAS_POR_HOJA + UN_LADO;
const objetivoDeCaras = (palabras) =>
  (CARAS_SEGUN_PALABRAS.find((t) => palabras <= t.hasta) || { caras: CARAS_MAXIMAS }).caras;

/**
 * La escala de la cartilla para un ajuste dado.
 *
 * `m()` encoge un margen y `l()` un interlineado. Los cuerpos salen de `T`
 * multiplicados, nunca escritos otra vez: así cambiar `T.schitaClave` sigue
 * moviendo los seis ajustes a la vez.
 */
const escalaDe = ({ k, aire }) => ({
  k,
  titulo: T.schitaTitulo * k,
  punto: T.schitaPunto * k,
  clave: T.schitaClave * k,
  nota: T.schitaNota * k,
  cita: T.schitaCita * k,
  m: (v) => v * aire,
  // El interlineado se aprieta pero NO se estira: por debajo de 1 el aire lo
  // encoge, por encima se queda como está. Estirar el interlineado separa los
  // renglones de UNA MISMA frase partida en dos, y entonces parece que son dos
  // ideas en vez de una — «no las que no caben en una sola línea».
  l: (v) => 1 + (v - 1) * Math.min(aire, 1),
});

const ESCALA_NATURAL = escalaDe({ k: 1, aire: 1 });

// ── Cuánto ocupa una línea de la cartilla ─────────────────────────────────
//
// Los tres números salen de medir Tinos con `fontkit`, no de probar a ojo. El
// que había antes —«1,9 caracteres por punto de ancho»— venía de Roboto y era
// el origen del hueco en blanco: daba 50 caracteres por renglón donde caben 64,
// así que una frase de una línea se contaba como dos.
//
//   - Un carácter de texto corriente cuenta 0,41 em. **No es el ancho medido
//     (0,391), es el calibrado**: lleva dentro el margen con el que la cuenta
//     sale siempre por arriba, que es el lado seguro — quedarse corto es lo que
//     hace desaparecer texto (trampa 64).
//   - Uno en NEGRITA, 0,438: la negrita de Tinos es un 6,9 % más ancha que la
//     redonda (0,418 contra 0,391, medido con `fontkit` sobre la propia
//     `pdf-font.js`), y ese 6,9 % se aplica al número calibrado. Hasta el 15 dic
//     2026 había uno solo para las dos, y servía mientras la negrita fuera un
//     adorno ocasional. Desde que la cartilla lleva énfasis en casi todas las
//     líneas, una cara con mucha negrita se estimaba 36 pt por debajo de lo que
//     mide: **tres líneas que se calculaban en un renglón se imprimían en dos**,
//     la cara se declaraba llena ya pasada, y pdfmake derramaba el final en una
//     página de más con el resto en blanco.
//   - En MAYÚSCULAS, 0,58 y 0,615: los titulares y los rótulos del predicador
//     van en caja alta y ocupan casi un 50 % más.
//   - Un renglón mide 1,107 veces el cuerpo, que es `(ascendente − descendente)`
//     de Tinos. Contar el cuerpo a secas dejaba cada línea un 10 % corta.
const EM_CARACTER = 0.41;
const EM_CARACTER_NEGRITA = 0.438;
const EM_CARACTER_MAYUS = 0.58;
const EM_CARACTER_MAYUS_NEGRITA = 0.615;
const ALTO_DE_RENGLON = 1.107;

/** El ancho medio de un carácter del nodo, en em, pesado por lo que de verdad
 *  lleva escrito: un `text` que es un array son runs con estilos distintos, y
 *  los de negrita son más anchos. */
const emDeNodo = (nodo, mayus) => {
  const normal = mayus ? EM_CARACTER_MAYUS : EM_CARACTER;
  const negrita = mayus ? EM_CARACTER_MAYUS_NEGRITA : EM_CARACTER_NEGRITA;
  const runs = Array.isArray(nodo.text) ? nodo.text : [nodo];
  let total = 0;
  let largo = 0;
  for (const run of runs) {
    const t = typeof run === 'string' ? run : run?.text || '';
    const n = String(t).length;
    total += n * (run?.bold ?? nodo.bold ? negrita : normal);
    largo += n;
  }
  return largo ? total / largo : normal;
};

/**
 * Cuántos renglones impresos ocupa un texto en un ancho dado.
 *
 * La capacidad en bruto no basta: el margen derecho queda dentado porque la
 * palabra que no cabe se baja entera, y de media se pierde **media palabra por
 * renglón**. Se descuenta a partir de la longitud media de las palabras DEL
 * PROPIO texto, que es lo que hace que funcione igual con una frase corriente
 * y con una línea de «responsabilitate» y «propovăduire»: probado contra el
 * alto real de 120 textos, no se queda corto en ninguno y se pasa de media en
 * 0,15 renglones. Un llenado fijo (0,94) sí se quedaba corto en tres.
 */
const renglonesDe = (texto, tamano, ancho, em = EM_CARACTER) => {
  const palabras = texto.trim().split(/\s+/).length || 1;
  const porLinea = Math.max(8, Math.floor(ancho / (tamano * em) - texto.length / palabras / 2));
  // Los saltos escritos cuentan como líneas, igual que en el folio.
  return texto.split('\n').reduce((a, linea) => a + Math.max(1, Math.ceil(linea.length / porLinea)), 0);
};

/**
 * El alto de un trozo de la schiță, en puntos.
 *
 * Se mide en puntos y no «en líneas» desde el 2 nov 2026. Contar líneas se
 * quedaba corto por dos sitios a la vez —cada trozo lleva sus márgenes, y el
 * titular de un punto es un cuerpo y medio— y el resultado era medible: una
 * predicación normal planificaba dos páginas y pdfmake imprimía tres.
 *
 * El ancho baja con el nodo: una cita va dentro de una celda con su relleno,
 * así que mide menos que la columna. Con el ancho de la columna entera salían
 * menos renglones de los que se imprimen.
 */
const altoDeSchita = (nodo, ancho = ANCHO_COLUMNA_SCHITA, cuerpo = ESCALA_NATURAL.clave) => {
  const margenes = (nodo.margin?.[1] || 0) + (nodo.margin?.[3] || 0);
  const dentro = Math.max(80, ancho - (nodo.margin?.[0] || 0) - (nodo.margin?.[2] || 0));
  if (nodo.stack) return nodo.stack.reduce((a, n) => a + altoDeSchita(n, dentro, cuerpo), 0) + margenes;
  // Una cita lleva su barra dibujada con el borde de una tabla de una celda
  // (ver `bloqueCitado`). Sin esta rama, cada versículo citado mediría CERO y
  // la cara se declararía medio vacía estando llena: es la trampa 71, otra vez
  // y en el otro documento. Los 3 pt son el relleno de la celda.
  if (nodo.table) {
    return nodo.table.body.flat().reduce((a, celda) => a + altoDeSchita(celda, dentro - 7, cuerpo), 0) + margenes + 3;
  }
  const texto = textoDeRun(nodo);
  const tamano = nodo.fontSize || cuerpo;
  const em = emDeNodo(nodo, Boolean(texto) && texto === texto.toUpperCase());
  return renglonesDe(texto, tamano, dentro, em) * tamano * ALTO_DE_RENGLON * (nodo.lineHeight || 1) + margenes;
};

/**
 * Una línea de la cartilla. Son tres formas y se distinguen SOLAS, por la
 * sintaxis con la que `generateOutline` las escribió:
 *
 *   - `## RÓTULO`        el subtítulo del predicador. **Sin guion**: no es un
 *                        elemento más de la lista, es la división que él puso.
 *   - `{{ref|texto}}`    un versículo citado. Con su barra azul a la
 *                        izquierda, igual que en el folio y en pantalla.
 *   - cualquier otra     una frase, con su guion.
 *
 * El reparto lo hace `bloquesDe`, que es el mismo que usa `TextoFormateado`
 * en pantalla. Por eso la cartilla impresa y el Modo Amvon no pueden
 * discrepar: no hay dos lectores de esta sintaxis, hay uno.
 *
 * Devuelve TROZOS (`{ nodo, titular }`) y no nodos sueltos porque un rótulo del
 * predicador es, para el reparto, lo mismo que el titular de una sección: no
 * puede quedarse solo al pie de una columna. Se vio impreso el 12 dic 2026 —
 * «INTUNERICUL N-A BIRUIT.» cerraba una cara y su contenido empezaba en la
 * siguiente.
 */
const nodosDeBloques = (bloques, E = ESCALA_NATURAL) =>
  bloques.map((b) => {
    if (b.tipo === 'subtitulo') {
      return {
        titular: true,
        nodo: {
          text: b.texto.toUpperCase(),
          fontSize: E.clave,
          bold: true,
          characterSpacing: 0.4,
          // Sangrado, que es lo que el propietario pidió como «con tabulador»:
          // las demás líneas de la cartilla arrancan con su guion, y un rótulo
          // empieza justo donde ellas tienen ese guion. Apartado, se encuentra
          // sin leer, que es para lo que sirve un rótulo en el atril. El aire
          // de arriba y las mayúsculas ya estaban; esto es la tercera señal,
          // y la única que se ve con el papel a medio metro.
          margin: [TABULADOR, E.m(7), 0, E.m(3)],
        },
      };
    }
    if (b.tipo === 'cita') {
      // En línea y un par de puntos más pequeña: ver `enLinea` en
      // `bloqueCitado` y `T.schitaCita`.
      return {
        nodo: bloqueCitado(b.label, runsDeTexto(b.texto), {
          enLinea: true,
          fontSize: E.cita,
          color: GRIS,
          lineHeight: E.l(1.2),
          margin: [0, E.m(2), 0, E.m(2)],
          unbreakable: false,
        }),
      };
    }
    // `runsDeTexto` y no texto plano: una línea puede traer lo marcado con
    // asteriscos, y sin esto el símbolo saldría impreso tal cual.
    return {
      nodo: {
        text: ['- ', ...runsDeTexto(b.texto)],
        fontSize: E.clave,
        margin: [0, 0, 0, E.m(2)],
        lineHeight: E.l(1.25),
      },
    };
  });

/**
 * El hueco que deja una línea en blanco: MEDIA línea, no una entera.
 *
 * «Si pongo un salto de línea respétalo, pero no una línea entera porque se
 * perdería mucho espacio, sino como media línea más o menos» — el propietario, el
 * 14 dic 2026, sobre la cartilla recién generada. Lo que quiere es separarla en
 * bloques a mano, y un renglón vacío de verdad cuesta en una hoja que se mide
 * cara a cara.
 *
 * Es un nodo de texto vacío a medio cuerpo y sin margen, no un margen sobre un
 * nodo de alto cero: así `altoDeSchita` lo mide exactamente igual que lo compone
 * pdfmake —un renglón de ese cuerpo— y el reparto en caras no se descuadra.
 * Medio cuerpo por `ALTO_DE_RENGLON` son 0,48 renglones del texto, que es la
 * media línea pedida, y se encoge con la escala igual que todo lo demás.
 */
const huecoDeSchita = (E) => ({ nodo: { text: '', fontSize: E.clave * 0.6 } });

/** Las líneas de una lista de claves (las de un punto). */
const nodosDeClaves = (claves, E) =>
  (claves || []).flatMap((k) =>
    String(k ?? '').trim() ? nodosDeBloques(bloquesDe(k), E) : [huecoDeSchita(E)],
  );

/**
 * Las líneas de un campo de texto: la aplicación y la conclusión.
 *
 * Pasa por `textoAClaves`, que es el mismo troceador del `textarea` de las
 * palabras clave, y con eso el campo se convierte en **la misma lista** que
 * todo lo demás de la cartilla: una línea por renglón escrito, con su guion.
 *
 * Antes iba por `bloquesDe`, que es el lector de los campos de la predicación,
 * y allí un salto simple NO abre párrafo (ver la trampa 67). Eso es correcto
 * para un texto que se lee de corrido y era un error aquí: una conclusión
 * escrita a mano en seis renglones salía impresa como **un solo párrafo con un
 * solo guion delante**, y los renglones segundo a sexto, sin él, no se
 * distinguían de una frase partida. El propietario lo arregló por su cuenta
 * escribiéndose los guiones a mano, y entonces el primero salía doble.
 *
 * `textoAClaves` se come de paso esos guiones escritos a mano, así que las dos
 * formas de escribirlo —con viñeta y sin ella— dan lo mismo impreso. Lo que no
 * se come es una línea en blanco: desde el 14 dic 2026 es el hueco de media
 * línea que el predicador deja entre dos bloques (ver `huecoDeSchita`).
 */
const nodosDeCampo = (texto, E) => nodosDeClaves(textoAClaves(texto || ''), E);

/**
 * El titular de una sección de la cartilla.
 *
 * Lo comparten los puntos numerados, APLICAȚIE y CONCLUZIE: son **el mismo
 * nivel**, igual que en el folio de la predicación (ver la trampa 72). Antes
 * la conclusión llevaba una etiqueta gris diminuta y su contenido salía como
 * un párrafo corrido; el propietario pidió «escríbela como si fuera un punto
 * más». Sin número, eso sí: en homilética la conclusión no es una división
 * del texto, y numerarla diría algo que no es verdad.
 */
const titularDeSchita = (texto, E = ESCALA_NATURAL) => ({
  text: texto,
  fontSize: E.punto,
  bold: true,
  color: ACENTO,
  margin: [0, E.m(9), 0, E.m(3)],
});

/**
 * Una sección de la cartilla, aplanada en trozos sueltos.
 *
 * APLANADA, y esto es lo único importante de esta función. La sección no se
 * agrupa en un nodo indivisible, aunque sería lo natural y es lo que se hacía
 * hasta el 2 nov 2026. El motivo se midió sobre la primera predicación real
 * llevada al atril: su segundo punto medía **808 pt contra 555 de caja**. Una
 * sección más alta que una cara no se puede meter en una cara, y lo que hace
 * pdfmake entonces es derramarla en una página nueva **por su cuenta** — la
 * columna izquierda continúa en la hoja siguiente mientras la derecha se queda
 * en la actual. Resultado: el orden de lectura de izquierda a derecha, que es
 * justo lo que se pidió, se rompe precisamente en las predicaciones largas.
 *
 * Repartiendo trozo a trozo no hay nada que se derrame: cada cara se llena
 * hasta donde cabe y la sección continúa en la siguiente, que es como se
 * comporta cualquier texto.
 */
const seccionDeSchita = (titular, lineas) => [
  // El titular se marca para que el reparto no lo deje solo al pie de una
  // columna: es el «keep-with-next» que pdfmake no tiene. Los rótulos que
  // vengan entre las líneas ya traen la misma marca puesta por
  // `nodosDeBloques`.
  { nodo: titular, titular: true },
  ...lineas,
];

/** Compone la cartilla entera con una escala dada. */
const componerSchita = (sermon, esquema, etiquetas, E) => {
  const o = normalizeOutline(esquema);
  const e = { intro: 'INTRODUCERE', application: 'APLICAȚIE', conclusion: 'ÎNCHEIERE', ...etiquetas };

  // Todo el contenido, en orden, como una lista plana de trozos —cada uno con
  // su nodo y si es un titular—. Después se reparte entre las caras.
  const trozos = [];
  const suelto = (nodo) => trozos.push({ nodo });

  // Cabecera centrada, como el folio de la predicación: es la portada de la
  // cartilla, y a la izquierda se leía como la primera línea de la lista.
  suelto({
    text: sermon.title || '',
    fontSize: E.titulo,
    bold: true,
    alignment: 'center',
    margin: [0, 0, 0, E.m(2)],
  });
  if (sermon.reference) {
    suelto({ text: sermon.reference, fontSize: E.nota, color: ACENTO, bold: true, alignment: 'center' });
  }
  if (o.idea) {
    suelto({
      // La idea puede traer negrita: la schiță se retoca a mano antes de
      // predicar, así que cualquiera de sus campos puede llevar una `*marca*`.
      text: runsDeTexto(o.idea),
      fontSize: E.clave,
      italics: true,
      color: GRIS,
      alignment: 'center',
      margin: [0, E.m(5), 0, E.m(7)],
    });
  }

  // La introducción lleva titular desde el 2 nov 2026, como los puntos y la
  // conclusión: así la cartilla entera se recorre por titulares azules y no
  // hay un bloque suelto al principio. Es el mismo orden del folio.
  if ((o.intro || []).length) {
    trozos.push(...seccionDeSchita(titularDeSchita(e.intro, E), nodosDeClaves(o.intro, E)));
  }

  // La transición va entera y en negrita, sin el guion de las demás líneas: el
  // resto de la schiță son recortes que se miran de reojo, y ésta es la única
  // frase que se lee tal cual está escrita.
  if (o.transition) {
    suelto({
      text: runsDeTexto(o.transition, { bold: true }),
      fontSize: E.clave,
      margin: [0, E.m(5), 0, E.m(3)],
    });
  }

  o.points.forEach((p, i) => {
    // Guion y sin sangría: las ideas quedan alineadas a la izquierda, en
    // columna. Con el punto medio y 8 pt de sangría se leían como una
    // continuación del título en vez de como una lista.
    // Las referencias de apoyo van como cualquier otra línea: desde el 2 nov
    // 2026 traen el arranque del versículo, así que son citas con su barra y
    // no una tira de etiquetas pegadas con puntos medios. En papel no se puede
    // tocar una referencia para abrirla — si el texto no está aquí, no está.
    const lineas = [...nodosDeClaves(p.keywords, E), ...nodosDeClaves(p.refs, E)];
    trozos.push(...seccionDeSchita(titularDeSchita(`${i + 1}. ${quitarMarcas(p.title)}`, E), lineas));
  });

  // La aplicación y la conclusión son secciones como las demás: mismo titular,
  // mismas líneas, misma regla de recorte. Antes llevaban una etiqueta gris
  // diminuta y su contenido salía como un párrafo corrido de doce frases, que
  // desde el atril no se lee.
  if (o.application) {
    trozos.push(...seccionDeSchita(titularDeSchita(e.application, E), nodosDeCampo(o.application, E)));
  }
  if (o.conclusion) {
    trozos.push(...seccionDeSchita(titularDeSchita(e.conclusion, E), nodosDeCampo(o.conclusion, E)));
  }

  // ── Reparto en caras ──
  //
  // Se llena cara a cara hasta donde cabe, trozo a trozo. Dos cosas que
  // costaron y conviene no deshacer:
  //
  //   - **Se mide en PUNTOS, no en líneas.** Contar líneas se quedaba corto por
  //     dos sitios a la vez —cada trozo lleva sus márgenes, y un titular es un
  //     cuerpo y medio— y el resultado era medible: se planificaban dos hojas y
  //     pdfmake imprimía tres.
  //   - **El trozo es la LÍNEA, no la sección.** Ver `seccionDeSchita`: una
  //     sección más alta que una cara la derrama pdfmake por su cuenta en una
  //     página nueva, y eso rompe el orden de lectura.
  const caras = [[]];
  let altoCara = 0;
  for (let i = 0; i < trozos.length; i++) {
    const { nodo, titular } = trozos[i];
    const alto = altoDeSchita(nodo, ANCHO_COLUMNA_SCHITA, E.clave);

    // Un titular no se queda solo al pie de una columna: si no caben él y al
    // menos su primera línea, se empieza cara. Es el «keep-with-next» que
    // pdfmake no tiene, el mismo de `seccion()` en el folio.
    const conSuPrimera =
      titular && trozos[i + 1] ? alto + altoDeSchita(trozos[i + 1].nodo, ANCHO_COLUMNA_SCHITA, E.clave) : alto;

    if (altoCara && altoCara + conSuPrimera > ALTO_CARA) {
      caras.push([]);
      altoCara = 0;
    }
    caras[caras.length - 1].push(nodo);
    altoCara += alto;
  }

  // Las caras van SEGUIDAS, de izquierda a derecha: 1|2 en la primera hoja,
  // 3|4 en la segunda. Se lee como un libro abierto y se busca por el número
  // del pie.
  //
  // Antes esto era una imposición de cuadernillo —la hoja doblada da cuatro
  // páginas y no en orden— y arrastraba dos defectos que el propietario vio
  // impresos: había que rellenar hasta un múltiplo de cuatro, así que sobraban
  // medias páginas en blanco, y los bloques no caían en orden de lectura. Lo
  // único que se pierde es poder grapar por el lomo, y eso ya no hacía falta:
  // con el número a la vista, la cartilla se ordena sola.
  const paginas = [];
  for (let i = 0; i < caras.length; i += 2) paginas.push([caras[i], caras[i + 1] || []]);

  const content = paginas.map(([izquierda, derecha], i) => ({
    columns: [columnaDeSchita(izquierda), { text: '', width: CANAL_SCHITA }, columnaDeSchita(derecha)],
    columnGap: 0,
    ...(i > 0 ? { pageBreak: 'before' } : {}),
  }));

  const definicion = {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    // Abajo hace falta algo más que el margen: el pie de pdfmake se dibuja
    // DENTRO de esa banda, y con 14 pt el número se montaría sobre la última
    // línea del texto.
    pageMargins: [MARGEN_SCHITA, MARGEN_SCHITA, MARGEN_SCHITA, MARGEN_SCHITA + 12],
    defaultStyle: { font: SERIF, fontSize: E.clave, color: TINTA },
    content,
    // La línea del medio. Ya no marca un doblez —la cartilla no se dobla—,
    // pero sigue haciendo falta: separa las dos columnas, que a 15 pt y con
    // los márgenes al mínimo quedan muy juntas, y marca por dónde cortar a
    // quien prefiera medias cuartillas.
    background: () => ({
      canvas: [
        {
          type: 'line',
          x1: A4_ALTO / 2,
          y1: 10,
          x2: A4_ALTO / 2,
          y2: A4_ANCHO - 10,
          lineWidth: 0.5,
          dash: { length: 3 },
          lineColor: LINEA_SUAVE,
        },
      ],
    }),
    // El número, abajo y al pie de CADA COLUMNA. Lo pidió el propietario al
    // dejar de ser un cuadernillo: desde que las hojas van sueltas y en orden
    // de lectura, el número es lo único que las ordena si se caen al suelo —y
    // «¿voy por la tres o por la cuatro?» es una pregunta que no se puede
    // estar haciendo delante de la congregación.
    //
    // **Se numeran las CARAS, no las hojas** (27 nov 2026): «una página A4 en
    // realidad tiene 2 páginas». Y es lo que de verdad hacía falta, porque lo
    // que se lee es la columna: con el número de la hoja, las caras 5 y 6 eran
    // las dos «3 / 4» y la línea de puntos del medio invitaba a cortar unas
    // medias cuartillas que después no se podían ordenar. La hoja sigue
    // leyéndose del par: las caras 3 y 4 son la segunda.
    //
    // Los anchos son los de las columnas del contenido, así que cada número
    // cae justo debajo de su cara. La marca se queda a la izquierda del todo:
    // es toda la publicidad de la aplicación y esta hoja se imprime y se
    // reparte (ver la trampa 94).
    footer: (pagina) => {
      const numero = (cara) => (cara <= caras.length ? `${cara} / ${caras.length}` : '');
      return {
        columns: [
          {
            width: ANCHO_COLUMNA_SCHITA,
            columns: [
              { text: 'robible.com', alignment: 'left', width: '*' },
              { text: numero(pagina * 2 - 1), alignment: 'right', width: 'auto', bold: true },
            ],
          },
          { text: '', width: CANAL_SCHITA },
          { text: numero(pagina * 2), alignment: 'right', width: ANCHO_COLUMNA_SCHITA, bold: true },
        ],
        fontSize: E.nota - 1.5,
        color: GRIS,
        margin: [MARGEN_SCHITA, 4, MARGEN_SCHITA, 0],
      };
    },
  };

  return { definicion, caras: caras.length };
};

/**
 * La cartilla, compuesta para llenar el papel que le toca al sermón.
 *
 * Ver el bloque de `ESCALA_LETRA`: el objetivo de caras sale de las palabras
 * del sermón (`sermon.words`), y dentro de ese objetivo se busca la
 * composición más grande que quepa — primero la letra, luego el aire.
 *
 * Si ni la letra más pequeña cabe en el objetivo, se usa igualmente: el
 * objetivo es a cuánto papel aspira la cartilla, no un tope que valga la pena
 * pagar con una letra que no se lee desde el atril.
 */
export const definirSchita = (sermon, esquema, etiquetas = {}) => {
  const componer = (k, aire) => componerSchita(sermon, esquema, etiquetas, escalaDe({ k, aire }));

  // Sin saber las palabras del sermón no hay objetivo que perseguir, así que no
  // se toca nada: sale al tamaño medido desde el atril. Encoger o agrandar «por
  // si acaso» sería decidir cuánto papel merece un sermón que no se conoce. Lo
  // manda la pantalla de preparación en `words`; esta rama es para una llamada
  // vieja o un test.
  const palabras = Number(sermon?.words);
  if (!(palabras > 0)) return componer(1, 1).definicion;

  const objetivo = objetivoDeCaras(palabras);

  // Fase 1 — la letra. Se prueba cada cuerpo con el aire más apretado, que es
  // lo que de verdad dice si ese cuerpo puede caber.
  const ultima = ESCALA_LETRA[ESCALA_LETRA.length - 1];
  const letra = ESCALA_LETRA.find((k) => componer(k, AIRE_MINIMO).caras <= objetivo) ?? ultima;

  // Fase 2 — el aire, ya con la letra fijada. El mínimo cabe siempre por
  // construcción, salvo cuando ni la letra más pequeña llegaba.
  const aire = ESCALA_AIRE.find((a) => componer(letra, a).caras <= objetivo) ?? AIRE_MINIMO;

  return componer(letra, aire).definicion;
};

// ── API ───────────────────────────────────────────────────────────────────

const descargar = async (definicion, nombre) => {
  const lib = await cargar();
  lib.createPdf(definicion).download(nombre);
};

export const descargarPredica = async (sermon, contenido, etiquetas) =>
  descargar(definirPredica(sermon, contenido, etiquetas), nombreArchivo(sermon?.title, 'predica'));

export const descargarSchita = async (sermon, esquema, etiquetas) =>
  descargar(definirSchita(sermon, esquema, etiquetas), nombreArchivo(sermon?.title, 'schita'));
