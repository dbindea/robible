// Genera la imagen de un versículo para compartir (estados de WhatsApp, etc.).
//
// Todo es procedural sobre <canvas>: degradados, halos y viñeta. No hay
// fotografías empaquetadas a propósito — habría que versionar varios MB de JPG,
// resolver licencias y precachearlos en el service worker, y el resultado no
// sería más legible. El mismo criterio que ya se siguió con music.service.js.
//
// La parte medible (partir el texto en líneas y elegir el cuerpo de letra) está
// separada del dibujo y se prueba en tests/verse-image.test.js.

// ── Formatos ────────────────────────────────────────────
// 9:16 es el de los estados de WhatsApp e Instagram; 1:1 sirve para un post
// o para pegarlo en un chat sin que se recorte la vista previa.
export const IMAGE_FORMATS = [
  { key: 'story', width: 1080, height: 1920 },
  { key: 'square', width: 1080, height: 1080 },
];

export const getFormat = (key) => IMAGE_FORMATS.find((f) => f.key === key) || IMAGE_FORMATS[0];

// ── Fondos ──────────────────────────────────────────────
// `stops` es el degradado en diagonal; `glow` el halo suave superpuesto;
// `ink` el color del texto y `accent` el de la referencia y la línea.
export const IMAGE_BACKGROUNDS = [
  {
    key: 'ocean',
    stops: ['#7EC8E3', '#2E7D9B', '#123B52'],
    glow: 'rgba(210, 240, 255, 0.45)',
    ink: '#FFFFFF',
    accent: 'rgba(255, 255, 255, 0.82)',
  },
  {
    key: 'night',
    stops: ['#1D3040', '#131E29', '#0A1017'],
    glow: 'rgba(126, 200, 227, 0.28)',
    ink: '#EDF3F7',
    accent: 'rgba(126, 200, 227, 0.9)',
  },
  {
    key: 'olive',
    stops: ['#F1EEDD', '#CFD2B2', '#8A9A5B'],
    glow: 'rgba(255, 255, 240, 0.5)',
    ink: '#2B3320',
    accent: 'rgba(43, 51, 32, 0.72)',
  },
  {
    key: 'lavender',
    stops: ['#F3EEFA', '#D8CBEE', '#9B8AC4'],
    glow: 'rgba(255, 255, 255, 0.55)',
    ink: '#2E2545',
    accent: 'rgba(46, 37, 69, 0.7)',
  },

  // ── Los siguientes no son otro degradado en diagonal ───────────────────
  // Cambian el DIBUJO, no sólo la paleta: cada uno tiene su propio pintor en
  // `PINTORES`, y su `swatch` con la versión en CSS del mismo motivo. Los
  // cuatro de arriba comparten el pintor `gradient` y no necesitan `swatch`.
  //
  // Eran seis hasta el 22 dic 2026: `dawn` (un amanecer naranja) y `sand` (un
  // arena claro) se retiraron a petición del propietario — «el naranja que no
  // me gusta y el marrón clarito». Sus nombres se han quitado de los cuatro
  // ficheros de idioma, que es lo que la trampa 47 avisa que queda huérfano al
  // retirar una clave. Quien tuviera uno de los dos guardado no se rompe:
  // `getBackground` cae al primero, que ahora es `ocean`.

  {
    // Malla de manchas de color, sin forma reconocible. Es el más abstracto.
    key: 'aurora',
    style: 'aurora',
    stops: ['#161B3D', '#0B0E22'],
    blobs: ['#38D6C0', '#7A5CE0', '#E2588F', '#2F7BD8'],
    glow: 'rgba(140, 200, 255, 0.12)',
    ink: '#FFFFFF',
    accent: 'rgba(255, 255, 255, 0.86)',
    swatch:
      'radial-gradient(circle at 22% 24%, #38D6C0 0%, transparent 58%),' +
      'radial-gradient(circle at 78% 34%, #7A5CE0 0%, transparent 58%),' +
      'radial-gradient(circle at 46% 84%, #E2588F 0%, transparent 62%),' +
      'linear-gradient(140deg, #161B3D, #0B0E22)',
  },
  // ── Y estos dos, además, SE MUEVEN en la proyección ────────────────────
  // `animado` enciende una capa con `@keyframes` en `ProjectionSurface`. En la
  // imagen para compartir no se mueve nada, claro: ahí el pintor deja una foto
  // fija del mismo motivo. Sustituyen a `rays` y `arcs` (16 sep 2026), que eran
  // demasiado marcados —un abanico de luz y unos anillos de curva de nivel— y
  // le disputaban la atención al versículo en una pantalla de diez metros.

  {
    // Nubes de color a la deriva sobre cielo profundo, con estrellas.
    key: 'nebula',
    style: 'nebula',
    animado: 'nebula',
    stops: ['#0E1230', '#070A1A'],
    blobs: ['#6C5CE0', '#2E86D8', '#B455C8'],
    glow: 'rgba(150, 190, 255, 0.14)',
    ink: '#F4F7FF',
    accent: 'rgba(178, 206, 255, 0.92)',
    swatch:
      'radial-gradient(ellipse 46% 34% at 28% 34%, rgba(108,92,224,0.50) 0%, rgba(0,0,0,0) 70%),' +
      'radial-gradient(ellipse 40% 30% at 72% 62%, rgba(46,134,216,0.42) 0%, rgba(0,0,0,0) 70%),' +
      'radial-gradient(ellipse 34% 26% at 58% 18%, rgba(180,85,200,0.34) 0%, rgba(0,0,0,0) 70%),' +
      'linear-gradient(150deg, #0E1230, #070A1A)',
  },
  {
    // Agua: crestas de ola de verdad, no bandas de luz. Las bandas anchas que
    // tenía antes se leían como un degradado a rayas y no como agua.
    key: 'water',
    style: 'water',
    animado: 'water',
    stops: ['#0B3A4A', '#062430'],
    wave: '#5FD4E4',
    glow: 'rgba(120, 220, 240, 0.16)',
    ink: '#EAF7FB',
    accent: 'rgba(146, 226, 240, 0.92)',
    // La cresta se dibuja con una curva en un SVG embebido, la misma que usa la
    // capa animada. Dos reglas que no son opcionales:
    //
    //   `no-repeat`            repitiendo la baldosa, su borde inferior es una
    //                          línea perfectamente horizontal que cruza la
    //                          proyección de lado a lado.
    //   `0 100%` + relleno
    //   hasta el fondo del SVG el dibujo se ancla abajo y el color llega al
    //                          borde de la pantalla, así que no queda corte.
    //
    // Esto lo pinta `--fondo` a pantalla completa, no sólo la muestra de 44 px
    // del selector: lo que aquí sea una raya, allí es una raya de dos metros.
    swatch:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 80' preserveAspectRatio='none'%3E%3Cpath d='M0 26 C 22 12 44 32 68 24 S 104 8 132 26 S 172 38 198 22 S 226 14 240 28 V80 H0 Z' fill='%235FD4E4' fill-opacity='.20'/%3E%3C/svg%3E\") no-repeat 0 100% / 100% 44%," +
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 80' preserveAspectRatio='none'%3E%3Cpath d='M0 40 C 44 28 78 50 120 40 S 190 26 240 42 V80 H0 Z' fill='%235FD4E4' fill-opacity='.10'/%3E%3C/svg%3E\") no-repeat 0 100% / 100% 66%," +
      'linear-gradient(150deg, #0B3A4A, #062430)',
  },
  {
    // Cielo azul con nubes blancas, las de un día despejado.
    key: 'clouds',
    style: 'clouds',
    animado: 'clouds',
    // De arriba abajo: azul más profundo arriba y más claro hacia el horizonte,
    // que es como se ve un cielo de verdad.
    stops: ['#4E97CF', '#8FC5E8', '#DCEEF9'],
    glow: 'rgba(255, 255, 255, 0.5)',
    // Tinta OSCURA: el cielo es claro y las nubes son blancas, así que el texto
    // en blanco desaparecería justo encima de una nube.
    ink: '#0E2D45',
    accent: 'rgba(14, 45, 69, 0.8)',
    swatch:
      'radial-gradient(ellipse 26% 34% at 26% 42%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0) 70%),' +
      'radial-gradient(ellipse 30% 30% at 68% 32%, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 70%),' +
      'radial-gradient(ellipse 22% 24% at 48% 66%, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 72%),' +
      'linear-gradient(180deg, #4E97CF, #8FC5E8, #DCEEF9)',
  },
  {
    // Vapor levantándose de un campo verde, al amanecer.
    key: 'mist',
    style: 'mist',
    animado: 'mist',
    // Verde oscuro abajo para que el texto en blanco se lea: un campo a pleno
    // sol dejaría el versículo ilegible en una pantalla de iglesia.
    stops: ['#6E9B5B', '#41703C', '#1B3822'],
    mistColor: '#FFFFFF',
    glow: 'rgba(230, 245, 220, 0.3)',
    ink: '#F4FAF2',
    accent: 'rgba(214, 240, 200, 0.92)',
    // El humo es ruido fractal deformado (`feTurbulence` + `feDisplacementMap`)
    // y bien desenfocado, no degradados: dos elipses difusas dan bruma, y lo
    // que se quiere es humo de tabaco — cintas translúcidas que suben y de las
    // que no se adivina por dónde van a ir. La misma receta que las capas
    // animadas de `ProjectionSurface`, donde está explicada al detalle, para
    // que el fondo quieto y el que se mueve sean el mismo dibujo.
    //
    // Con OTRA semilla, eso sí: éste es el fondo que va debajo de aquéllas, y
    // con la misma se superpondrían calcadas y el humo saldría al doble de
    // denso justo donde ya lo estaba.
    //
    // El `feGaussianBlur` va DENTRO del filtro y no en un `filter:` de CSS
    // porque esto es una imagen de fondo: un filtro CSS sobre la caja
    // desenfocaría también el degradado verde y los bordes de la muestra.
    swatch:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='700' height='700'%3E%3Cfilter id='h' x='-30%25' y='-30%25' width='160%25' height='160%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.014 0.007' numOctaves='5' seed='5' result='humo'/%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.0035' numOctaves='2' seed='23' result='remolino'/%3E%3CfeDisplacementMap in='humo' in2='remolino' scale='110' xChannelSelector='R' yChannelSelector='G'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 1 0 0 0 0'/%3E%3CfeComponentTransfer%3E%3CfeFuncA type='table' tableValues='0 0.06 0.3 0.68 1'/%3E%3C/feComponentTransfer%3E%3CfeGaussianBlur stdDeviation='9'/%3E%3C/filter%3E%3Crect width='700' height='700' filter='url(%23h)' opacity='.55' mask='url(%23m)'/%3E%3Cmask id='m'%3E%3ClinearGradient id='g' x1='0' y1='1' x2='0' y2='0'%3E%3Cstop offset='.04' stop-color='%23fff'/%3E%3Cstop offset='.3' stop-color='%236b6b6b'/%3E%3Cstop offset='.7' stop-color='%23000'/%3E%3C/linearGradient%3E%3Crect width='700' height='700' fill='url(%23g)'/%3E%3C/mask%3E%3C/svg%3E\") no-repeat 50% 100% / 150% 120%," +
      'linear-gradient(180deg, #6E9B5B, #41703C, #1B3822)',
  },

  // ── Y estos dos son FOTOGRAFÍAS, que es otra cosa ──────────────────────
  //
  // Los nueve de arriba se dibujan con código y existen desde el primer
  // fotograma. Éstos hay que BAJARLOS antes de poder pintarlos, así que su
  // pintor nunca puede dar por hecho que la imagen está: mientras no lo esté
  // pinta `stops`, que por eso siguen aquí y no son decoración.
  //
  // Lo que los enciende es `src` (una ruta) o `propia` (la elige el usuario).
  // Quien añada otro sólo tiene que darle uno de los dos: el pintor, el CSS de
  // la proyección, el recorte, los dos ajustes y el vídeo ya funcionan para
  // cualquiera de ellos.

  {
    // La Vía Láctea sobre las montañas de San Francisco Peaks, en Arizona.
    //
    // Es una fotografía DE VERDAD y no un cielo sintetizado, por decisión del
    // propietario el 22 dic 2026. Es de dominio público (CC0 1.0), que no es un
    // detalle administrativo: una CC BY habría obligado a escribir el crédito
    // «de forma clara y legible» encima de cada imagen compartida, disputándole
    // el sitio a la marca. Autoría y origen, en `public/assets/img/CREDITS.md`.
    key: 'milkyway',
    style: 'foto',
    src: '/assets/img/fondo/caleafiului-v1.webp',
    animado: 'milkyway',
    // Se apoya ABAJO y no en el centro: es un paisaje, y lo que no puede
    // perderse al recortar para un formato cuadrado es el horizonte. Centrada,
    // en cuadrado desaparecían las montañas y quedaba un cielo sin suelo.
    anclaje: 'abajo',
    // Un oscurecido suave de salida. Sin él, el texto en blanco se lee bien en
    // casi toda la foto pero flojea justo sobre la banda, que es la zona más
    // clara y además la que cruza el centro. 0,2 no la apaga —comparadas lado
    // a lado se distingue el cielo igual— y pone a salvo el versículo.
    oscurecerPorDefecto: 0.2,
    // El respaldo mientras baja: el azul del propio cielo de la foto, medido de
    // ella. Así la espera no es un rectángulo gris sino el fondo a medio salir.
    stops: ['#131A2E', '#090C16'],
    glow: 'rgba(150, 180, 230, 0.12)',
    ink: '#F2F6FF',
    accent: 'rgba(186, 206, 240, 0.92)',
    // La muestra NO es la foto: es una miniatura de 64×114 incrustada aquí.
    // Con `url(src)` el selector se bajaría los 326 KB del fondo sólo por abrir
    // el panel, y hay once muestras de 44 px en él. `backgroundCss` usa esto
    // para la muestra y la foto de verdad para la pantalla completa.
    swatch:
      "url(\"data:image/webp;base64,UklGRmACAABXRUJQVlA4IFQCAADwDQCdASpAAHIAPrlQoksnJKMirRYrWOAXCWdr+FHLL2AXJSwAffZNtzIh6PqWYySqinI/MLnNs039qUed928+Lgje7U3pJP0wCgpYbjpOoaZWpkAzw046y6CsyAdKuVhrX0rRIy0fJOCnwizR4ftTdfI4XxSybAAA/u4b4Sw6p7pHqHI/ivzwNxQq3iy6Mb2I/fau48FR9bIxjzuNJDoylBpdujIRRfonXvRo3ARBY8LVzd83gFG0o438GOHomEA4fFsDNKTs0c9TjLWpBu6K+F1clHJ3NvhkzO+Hmxt7hpThIHzdePXX3+WI+jzZO9DTf7+VwLWa2yh7H4Xf/E7PCSjBLj8FDB2IA7yIn8plJeKT5CiFAjIhBK/gN7cfOL44ZY2q6SRqHf1+EuU2hVoJ7Oz4C4FGQkaxVv1f3jK7wGF0TOQibDtyGj8PJxcvD0N5DndwOptz+JmL3UmpCvwzVQY5sG40lI352S6Ss+9ReLz7YRokF1y/XmNRs9LlHglasZnZyV3M4sXppmFIjdz4E3153XQbMyHLZkmfh5TOCQZwge2kqQlH6+VTJPNTc2ZUrPDxPU1o+SMO9w03HlvddeZvi9Gc6BVRcfMfu2IqE2ppVdTG+FX71Qjpq+3ftC+F3WumUKomnEJfpg4HuzuKLktndjG3/Af2VLzgat7FM87qJ20wI99bxTcf3nbWTTUgMuwa8oYxnIy/StQjdISmpb7Q71vDdNFUB4H1Xh3PVnvjaNWpRMi0Qj7p2XalxRvVf93NewhHpeiOQeb4oZ8rBRoAAA==\") no-repeat 50% 100% / cover",
  },
  {
    // La foto que suba el usuario. No trae `src`: lo pone él.
    //
    // **No sale en el Modo Proyección** (`soloImagen`). Allí el fondo lo lee la
    // ventana del proyector, que es OTRO documento: tendría que leer el fichero
    // de la Cache API y revocar su URL de objeto en cada cambio (trampa 100), y
    // la iglesia ya tiene ahí la imagen de la pantalla en blanco para poner lo
    // suyo. Aquí es para compartir, que es donde se pidió.
    key: 'photo',
    style: 'foto',
    propia: true,
    soloImagen: true,
    // Nace oscurecida a un tercio, y no en cero. Una foto cualquiera —una playa
    // al mediodía, un papel blanco— deja el texto en blanco ilegible, y el
    // usuario se encontraría un versículo que no se lee y un deslizador que no
    // sabe que tiene que mover. Se puede bajar a cero.
    oscurecerPorDefecto: 0.35,
    // Gris azulado neutro: es lo que se ve en el botón mientras no hay ninguna
    // foto elegida, así que no puede parecer ya un fondo.
    stops: ['#2A3140', '#161A22'],
    glow: 'rgba(200, 215, 235, 0.1)',
    ink: '#FFFFFF',
    accent: 'rgba(255, 255, 255, 0.86)',
  },
];

/**
 * Los fondos que puede elegir el Modo Proyección y la Biblia a scroll.
 *
 * Es el catálogo entero menos la foto propia: ver `soloImagen` arriba.
 */
export const FONDOS_DE_PANTALLA = IMAGE_BACKGROUNDS.filter((b) => !b.soloImagen);

/** Los que son una fotografía: traen `src` o los llena el usuario. */
export const esFondoDeFoto = (clave) => Boolean(getBackground(clave).style === 'foto');

export const getBackground = (key) => IMAGE_BACKGROUNDS.find((b) => b.key === key) || IMAGE_BACKGROUNDS[0];

/**
 * La viñeta: oscurece los bordes para que el texto centrado gane contraste.
 * En el canvas se aplica a TODOS los estilos, fuera de los pintores; aquí va
 * como primera capa —la de más arriba— por el mismo motivo.
 */
const VINETA_CSS = 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 38%, rgba(0,0,0,0.22) 100%)';

/**
 * El mismo fondo, pero como valor CSS en vez de dibujado en un canvas.
 *
 * Lo usa el Modo Proyección, que no genera una imagen: pinta un `<div>` a
 * pantalla completa. Vive aquí y no allí para que los fondos sigan teniendo un
 * solo dueño — si alguien añade uno nuevo a `IMAGE_BACKGROUNDS`, aparece en los
 * dos sitios sin tocar nada más.
 *
 * **Tiene que reproducir TODAS las capas del pintor, no sólo el degradado.**
 * Hasta el 16 sep 2026 devolvía un `linear-gradient` pelado y se notaba al
 * poner las dos cosas lado a lado: en la imagen compartida hay un halo de luz
 * arriba a la izquierda y dos círculos tenues tipo bokeh que en la proyección
 * no estaban, y el fondo se veía plano. Orden de capas: viñeta, bokeh, halo y
 * degradado — al revés que en el canvas, donde lo último dibujado queda encima.
 *
 * Los que traen dibujo propio ya tienen `swatch`, que es la aproximación en CSS
 * de lo que su pintor hace; sólo se les añade la viñeta.
 *
 * Las medidas van en PORCENTAJE y no en `vmin`: este mismo valor pinta la
 * muestra de 44 px del selector y la pantalla entera del proyector, y con
 * unidades de viewport la muestra saldría con un círculo gigante.
 *
 * El ángulo es 150° igual que en el canvas, para que la muestra del selector y
 * la pantalla real no se vean distintas.
 */
export const backgroundCss = (background, { muestra = false } = {}) => {
  const bg = typeof background === 'string' ? getBackground(background) : background;
  if (!bg) return '';

  // Una fotografía tiene DOS tamaños y no da lo mismo cuál se use. A pantalla
  // completa va el fichero de verdad; en la muestra de 44 px del selector, la
  // miniatura que lleva incrustada — con la grande, abrir el panel se bajaba
  // los 326 KB del fondo para pintar un cuadradito. Al revés es peor todavía:
  // la miniatura estirada a dos metros de proyector.
  if (bg.src && !muestra) {
    return [VINETA_CSS, `url(${bg.src}) no-repeat 50% 70% / cover`].join(', ');
  }

  const capas = bg.swatch
    ? [bg.swatch]
    : [
        // Los dos círculos tipo bokeh, en la tinta del fondo y al 7 %.
        `radial-gradient(ellipse 24% 18% at 86% 16%, ${conAlfa(bg.ink, 0.07)} 0%, rgba(0,0,0,0) 72%)`,
        `radial-gradient(ellipse 32% 24% at 12% 82%, ${conAlfa(bg.ink, 0.07)} 0%, rgba(0,0,0,0) 72%)`,
        // El halo de luz arriba a la izquierda.
        `radial-gradient(ellipse 90% 72% at 24% 20%, ${bg.glow} 0%, rgba(0,0,0,0) 70%)`,
        `linear-gradient(150deg, ${bg.stops.join(', ')})`,
      ];

  return [VINETA_CSS, ...capas].join(', ');
};

// ── Maquetación del texto (pura, sin canvas) ────────────

// ── Dónde se puede cortar una línea ─────────────────────
//
// Partir por espacios funciona en las cuatro lenguas latinas del proyecto y NO
// funciona en chino, que no los usa: el versículo entero salía como una sola
// «palabra» y por tanto como una sola línea, con el principio y el final fuera
// de la imagen. En chino el corte se puede hacer entre casi cualquier par de
// caracteres, así que cada ideograma es una oportunidad de corte propia.

const RE_CJK = /[぀-ヿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ]/;

/** Puntuación china y japonesa: también corta, y además manda en el kinsoku. */
const RE_PUNTUACION_CJK = /[、-〿！-＠［-｀｛-･]/;

/**
 * Kinsoku shori: reglas de qué no puede quedar al borde de una línea.
 * Una coma o un punto abriendo línea es el error que más se nota.
 */
const NO_ABREN_LINEA = '、。，．・：；！？）〕］｝〉》」』】〙〗〟’”｠»ーぁぃぅぇぉっゃゅょァィゥェォッャュョー';
const NO_CIERRAN_LINEA = '（〔［｛〈《「『【〘〖〝‘“｟«';

/**
 * Trocea el texto en piezas con su separador delante.
 *
 * Una pieza es una palabra latina o un único carácter CJK. El separador es el
 * espacio que hay que reponer al volver a unirlas: entre palabras latinas sí,
 * entre ideogramas no. Así el mismo algoritmo de ajuste sirve para las cinco
 * lenguas sin ramas por idioma.
 */
const trocear = (texto) => {
  const piezas = [];
  let palabra = '';
  let separador = '';

  const cerrarPalabra = () => {
    if (!palabra) return;
    piezas.push({ texto: palabra, sep: piezas.length ? separador : '' });
    palabra = '';
    separador = '';
  };

  for (const ch of String(texto ?? '')) {
    if (/\s/.test(ch)) {
      cerrarPalabra();
      // Varios espacios seguidos o un salto de línea cuentan como uno solo.
      separador = ' ';
      continue;
    }
    if (RE_CJK.test(ch) || RE_PUNTUACION_CJK.test(ch)) {
      cerrarPalabra();
      piezas.push({ texto: ch, sep: piezas.length ? separador : '' });
      separador = '';
      continue;
    }
    palabra += ch;
  }
  cerrarPalabra();
  return piezas;
};

/**
 * Parte un texto en líneas que quepan en `maxWidth`.
 * `measure(str)` devuelve el ancho en px de esa cadena.
 * Una palabra más ancha que la caja se deja sola en su línea: partirla por la
 * mitad se lee peor que dejar que sobresalga un poco.
 */
export const wrapTextLines = (text, maxWidth, measure) => {
  const piezas = trocear(text);
  if (!piezas.length) return [];

  const lines = [];
  let current = piezas[0].texto;

  for (let i = 1; i < piezas.length; i++) {
    const pieza = piezas[i];
    const candidate = current + pieza.sep + pieza.texto;

    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }

    // No cabe: hay que cortar aquí, salvo que el kinsoku lo impida.
    if (NO_ABREN_LINEA.includes(pieza.texto) && current.length > 1) {
      // 。 、 」 no pueden abrir línea: baja con ellas el carácter anterior.
      lines.push(current.slice(0, -1));
      current = current.slice(-1) + pieza.texto;
    } else if (NO_CIERRAN_LINEA.includes(current.slice(-1)) && current.length > 1) {
      // 「 （ no pueden cerrar línea: sube con ellas a la siguiente.
      lines.push(current.slice(0, -1));
      current = current.slice(-1) + pieza.sep + pieza.texto;
    } else {
      lines.push(current);
      current = pieza.texto;
    }
  }
  lines.push(current);
  return lines;
};

/**
 * Busca el cuerpo de letra más grande con el que el texto entra en la caja.
 * Baja de `maxFontSize` a `minFontSize` en pasos de `step`; si ni con el mínimo
 * cabe (hay capítulos con versículos larguísimos), recorta por líneas y cierra
 * con puntos suspensivos, que es preferible a que el texto se salga de la imagen.
 *
 * `measureAt(fontSize)` devuelve la función de medida para ese cuerpo.
 */
export const fitTextBlock = ({
  text,
  maxWidth,
  maxHeight,
  maxFontSize,
  minFontSize,
  lineHeightRatio = 1.36,
  step = 2,
  measureAt,
}) => {
  let fontSize = maxFontSize;
  let lines = [];

  for (; fontSize >= minFontSize; fontSize -= step) {
    lines = wrapTextLines(text, maxWidth, measureAt(fontSize));
    if (lines.length * fontSize * lineHeightRatio <= maxHeight) {
      return { fontSize, lines, truncated: false };
    }
  }

  fontSize = minFontSize;
  lines = wrapTextLines(text, maxWidth, measureAt(fontSize));
  const maxLines = Math.max(1, Math.floor(maxHeight / (fontSize * lineHeightRatio)));
  if (lines.length <= maxLines) {
    return { fontSize, lines, truncated: false };
  }

  const kept = lines.slice(0, maxLines);
  // La puntuación china es distinta de la latina: sin 。，、；： aquí, un
  // versículo recortado en chino acababa en «。…», que se lee como un error.
  kept[kept.length - 1] = `${kept[kept.length - 1].replace(/[.,;:。，、；：]$/, '')}…`;
  return { fontSize, lines: kept, truncated: true };
};

// ── Dibujo ──────────────────────────────────────────────

const FONT_FAMILY = '"Open Sans", "Segoe UI", system-ui, sans-serif';

/**
 * Espera a que Open Sans esté disponible. Sin esto, el primer render sale con
 * la tipografía de sistema: el canvas no espera a las webfonts como sí hace el
 * layout de la página.
 */
export const ensureFontsReady = async () => {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`600 64px ${FONT_FAMILY}`),
      document.fonts.load(`italic 400 40px ${FONT_FAMILY}`),
      document.fonts.load(`700 32px ${FONT_FAMILY}`),
    ]);
    await document.fonts.ready;
  } catch {
    // Si falla la carga seguimos: el fallback de sistema es legible.
  }
};

/**
 * Un lienzo suelto para dibujar aparte y pegarlo después.
 *
 * `OffscreenCanvas` primero porque no toca el DOM; donde no exista, un
 * `<canvas>` que nunca se inserta. Devuelve `null` si no hay ninguno de los dos
 * —los tests corren en Node, sin ventana— y el pintor que lo pida se queda sin
 * esa capa en vez de reventar.
 */
const lienzoAuxiliar = (w, h) => {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** `#RRGGBB` + alfa → `rgba(...)`. Los pintores necesitan desvanecer colores. */
const conAlfa = (hex, alfa) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alfa})`;
};

/** El degradado en diagonal de siempre. Lo comparten los seis primeros fondos. */
const pintarDegradado = (ctx, bg, w, h) => {
  const gradient = ctx.createLinearGradient(0, 0, w * 0.65, h);
  bg.stops.forEach((color, i) => gradient.addColorStop(i / (bg.stops.length - 1), color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  // Halo suave arriba a la izquierda: rompe el degradado plano y da la
  // sensación de luz que se buscaba con una foto de fondo.
  const glow = ctx.createRadialGradient(w * 0.24, h * 0.2, 0, w * 0.24, h * 0.2, w * 0.9);
  glow.addColorStop(0, bg.glow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Dos círculos muy tenues, tipo bokeh.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = bg.ink;
  ctx.beginPath();
  ctx.arc(w * 0.86, h * 0.16, w * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(w * 0.12, h * 0.82, w * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

/**
 * Malla de manchas de color sobre base oscura: el fondo abstracto.
 *
 * Se componen con alfa normal y no con `lighter`: sumando luz, cuatro manchas
 * se acercan al blanco por el centro y ahí es justo donde va el texto.
 */
const pintarAurora = (ctx, bg, w, h) => {
  const base = ctx.createLinearGradient(0, 0, w * 0.3, h);
  bg.stops.forEach((color, i) => base.addColorStop(i / (bg.stops.length - 1), color));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Repartidas por las esquinas, lejos de la banda central del versículo.
  const manchas = [
    { x: 0.14, y: 0.16, r: 0.7, a: 0.55 },
    { x: 0.88, y: 0.28, r: 0.58, a: 0.45 },
    { x: 0.22, y: 0.86, r: 0.66, a: 0.42 },
    { x: 0.86, y: 0.92, r: 0.6, a: 0.38 },
  ];
  manchas.forEach((m, i) => {
    const color = bg.blobs[i % bg.blobs.length];
    const g = ctx.createRadialGradient(w * m.x, h * m.y, 0, w * m.x, h * m.y, w * m.r);
    g.addColorStop(0, conAlfa(color, m.a));
    g.addColorStop(0.55, conAlfa(color, m.a * 0.35));
    g.addColorStop(1, conAlfa(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
};

// ── Orión ───────────────────────────────────────────────────────────────────
//
// Las posiciones NO están puestas a ojo: son las ascensiones rectas y las
// declinaciones reales (J2000) de las diez estrellas, pasadas a plano. El eje X
// va invertido porque la ascensión recta crece hacia el este, que mirando al
// sur queda a la izquierda — sin eso sale Orión reflejado, que es un error que
// nadie ve hasta que lo ve alguien que conoce el cielo.
//
// El recuadro que ocupan mide 10,16° × 17,08°, o sea una proporción de 0,595,
// casi la de un estado de WhatsApp (0,5625). Por eso Orión cabe entero en el
// formato vertical sin deformarlo: se escala, nunca se estira.
//
// `mag` es la magnitud aparente de verdad, y de ella salen el tamaño y el
// brillo. Importa que sean las reales: lo que hace reconocible a Orión no es
// sólo dónde está cada estrella, es que Rigel y Betelgeuse dominen y que el
// cinturón sean tres iguales en fila.
export const ORION = [
  { x: 0.0, y: 0.0, mag: 0.5, color: '#FFC9A4' }, // Betelgeuse, supergigante roja
  { x: 0.739, y: 0.062, mag: 1.64, color: '#CFE0FF' }, // Bellatrix
  { x: 0.57, y: 0.451, mag: 2.23, color: '#D6E6FF' }, // Mintaka   ┐
  { x: 0.467, y: 0.504, mag: 1.69, color: '#D6E6FF' }, // Alnilam  ├ el cinturón
  { x: 0.354, y: 0.547, mag: 1.77, color: '#D6E6FF' }, // Alnitak  ┘
  { x: 0.182, y: 1.0, mag: 2.09, color: '#D2E2FF' }, // Saiph
  { x: 1.0, y: 0.914, mag: 0.13, color: '#C5D8FF' }, // Rigel, la más brillante
  { x: 0.486, y: 0.717, mag: 4.59, color: '#E3ECFF' }, // 42 Ori   ┐
  { x: 0.489, y: 0.749, mag: 4.0, color: '#FFD9E4', nebulosa: true }, // M42 ├ la espada
  { x: 0.485, y: 0.78, mag: 2.77, color: '#DCE8FF' }, // ι Ori     ┘
];

// Dónde se planta Orión en el lienzo y cuánto ocupa, en fracciones de éste.
//
// Los cuatro números salen de mirarlo en el navegador, no de un cálculo, y cada
// uno tapa un fallo concreto:
//
//   ALTO 0,6   más grande y Rigel se sale por la derecha; más pequeño y el
//              cinturón deja de leerse como tres estrellas en fila.
//   CY 0,33    sube Orión para que EL CINTURÓN se quede en el tercio de
//              arriba (0,30-0,36h). Centrado —que es donde estaba— caía en
//              0,46h, en mitad del texto, y la constelación desaparecía: es la
//              señal por la que se reconoce Orión, y tapada, el fondo es un
//              cielo cualquiera. Ojo, NO queda por encima de la caja del
//              texto, que empieza en 0,27h: lo que lo salva es que el texto se
//              centra dentro de ella, así que con las cuatro a seis líneas de
//              un versículo normal arranca más abajo. Uno muy largo sí lo
//              tapará. Los pies (Rigel y Saiph) quedan detrás siempre.
//   CX 0,6     centrado-derecha. En 0,68, que es donde estuvo, Rigel caía a
//              cuatro píxeles del borde.
//   RATIO      el del recuadro real del cielo (10,16° × 17,08°): NO se toca.
//              Es lo que mantiene la forma de la constelación; cambiarlo la
//              estira y el cinturón deja de ser equidistante.
//
// `tests/verse-image.test.js` comprueba que las diez caben en los dos formatos.
const ORION_ALTO = 0.6;
const ORION_RATIO = 0.595;
const ORION_CX = 0.6;
const ORION_CY = 0.33;

/**
 * Las diez estrellas en píxeles de un lienzo concreto.
 *
 * Está fuera del pintor para que el test pueda comprobar que ninguna se sale
 * sin necesitar un canvas: una estrella fuera del lienzo no da ningún error, y
 * la que se iría primero es Rigel, que es la que ancla la figura.
 */
export const posicionesDeOrion = (w, h) => {
  const ancho = h * ORION_ALTO * ORION_RATIO;
  const alto = h * ORION_ALTO;
  return ORION.map((e) => ({
    ...e,
    px: w * ORION_CX + (e.x - 0.5) * ancho,
    py: h * ORION_CY + (e.y - 0.5) * alto,
  }));
};

/**
 * Orión como SVG, para el Modo Proyección y la Biblia a scroll.
 *
 * Ahí el fondo no es un lienzo sino un `<div>` con CSS, y las estrellas de
 * `ProjectionSurface` son `radial-gradient` con las posiciones escritas a mano.
 * Escribir ahí las diez de Orión otra vez sería tener la constelación en DOS
 * sitios, y la primera vez que alguien corrigiese una posición las dos
 * pantallas dejarían de enseñar el mismo cielo — que es exactamente lo que la
 * trampa 47 avisa de `backgroundCss`.
 *
 * Un SVG con `viewBox` resuelve además el problema de la proporción: la lámina
 * es apaisada en el proyector y vertical en el móvil, y Orión no puede
 * estirarse con ella. Con `background-size: auto X%` se escala manteniendo la
 * forma, que es lo que hace el canvas al derivar el ancho del alto.
 */
export const orionSvg = () => {
  const VB_W = 595;
  const VB_H = 1000;
  // El mismo tamaño que en el canvas, convertido a unidades del `viewBox`. Sale
  // de igualar `unidad * fuerza * 0,85` con el ancho que Orión ocupa allí.
  const RADIO = 1.2;

  const circulos = ORION.map((e) => {
    const fuerza = Math.max(0.6, 1 + (4.6 - e.mag) * 0.38);
    const brillo = Math.min(1, 0.42 + (4.6 - e.mag) * 0.14);
    const x = (e.x * VB_W).toFixed(1);
    const y = (e.y * VB_H).toFixed(1);
    if (e.nebulosa) {
      return `<circle cx='${x}' cy='${y}' r='${(RADIO * 10.6).toFixed(1)}' fill='url(#m42)'/>`;
    }
    return (
      `<circle cx='${x}' cy='${y}' r='${(RADIO * fuerza * 4).toFixed(1)}' fill='${e.color}' opacity='${(brillo * 0.3).toFixed(2)}'/>` +
      `<circle cx='${x}' cy='${y}' r='${(RADIO * fuerza).toFixed(1)}' fill='${e.color}' opacity='${brillo.toFixed(2)}'/>`
    );
  }).join('');

  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${VB_W} ${VB_H}'>` +
    "<defs><radialGradient id='m42'>" +
    "<stop offset='0' stop-color='#FFD9E4' stop-opacity='.5'/>" +
    "<stop offset='.45' stop-color='#FFD9E4' stop-opacity='.18'/>" +
    "<stop offset='1' stop-color='#FFD9E4' stop-opacity='0'/>" +
    '</radialGradient></defs>' +
    `${circulos}</svg>`;

  // Los tres caracteres que un data URI dentro de un `url()` de CSS no puede
  // llevar en crudo. `#` es el peor de los tres: sin escapar, el navegador lo
  // toma por el principio de un fragmento y se come el resto del SVG — o sea
  // todas las estrellas a partir del primer color, y sin un solo error.
  const escapado = svg.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23');
  return `url("data:image/svg+xml,${escapado}")`;
};

/**
 * Estrellas fugaces: cuándo sale cada una, de dónde a dónde y cuánta estela.
 *
 * SÓLO en el vídeo. En la imagen fija una estrella fugaz no es una estrella
 * fugaz: es una raya blanca cruzando la foto, y parece que el fondo salió mal.
 * Por eso todo esto se salta con `t = 0`.
 *
 * Los tres momentos están repartidos y no se solapan — dos a la vez se leen
 * como un fallo, no como un cielo. Y ninguna arranca tan tarde que el clip
 * acabe a media caída.
 */
const FUGACES = [
  { t0: 0.13, dura: 0.1, x: 0.82, y: 0.04, dx: -0.3, dy: 0.34, estela: 0.15 },
  { t0: 0.48, dura: 0.085, x: 0.2, y: 0.12, dx: 0.26, dy: 0.26, estela: 0.11 },
  { t0: 0.76, dura: 0.11, x: 0.95, y: 0.26, dx: -0.38, dy: 0.26, estela: 0.17 },
];

/**
 * Nebulosa: nubes de color a la deriva sobre cielo profundo, con Orión.
 *
 * En la proyección se mueve (ver `ProjectionSurface`); aquí es la foto fija del
 * mismo motivo. Las estrellas de relleno salen de un generador pseudoaleatorio
 * con semilla fija y NO de `Math.random()`: la misma referencia tiene que dar
 * la misma imagen dos veces seguidas, o compartir el mismo versículo dos días
 * distintos produciría dos fondos y parecería un fallo.
 */
const pintarNebulosa = (ctx, bg, w, h, t = 0) => {
  const base = ctx.createLinearGradient(0, 0, w * 0.6, h);
  bg.stops.forEach((color, i) => base.addColorStop(i / (bg.stops.length - 1), color));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Tres nubes anchas y muy difusas. Las posiciones son las mismas que las del
  // `swatch` en CSS, para que la muestra del selector no engañe.
  const nubes = [
    { x: 0.28, y: 0.34, r: 0.62, a: 0.5 },
    { x: 0.72, y: 0.62, r: 0.56, a: 0.42 },
    { x: 0.58, y: 0.18, r: 0.48, a: 0.34 },
  ];
  // La deriva de los halos, y no es un adorno: el titileo de noventa puntitos
  // cambia el 0,1 % de los píxeles —medido—, así que en un clip de diez
  // segundos `nebula` se vería como una foto. Lo que da sensación de nebulosa
  // en movimiento son las manchas grandes desplazándose despacio.
  //
  // Va con un seno de una vuelta: vale 0 en t=0 y en t=1, así que la imagen
  // fija no se mueve ni un píxel y el bucle cierra sin salto.
  const deriva = (fase) => Math.sin(t * Math.PI * 2 + fase);

  nubes.forEach((n, i) => {
    const color = bg.blobs[i % bg.blobs.length];
    const cx = w * n.x + deriva(i * 2.1) * w * 0.05;
    const cy = h * n.y + deriva(i * 1.3 + 1) * h * 0.025;
    const r = w * n.r;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, conAlfa(color, n.a));
    g.addColorStop(0.5, conAlfa(color, n.a * 0.4));
    g.addColorStop(1, conAlfa(color, 0));
    ctx.fillStyle = g;
    // Sólo la caja del propio halo. Más allá del último `addColorStop` el
    // gradiente es transparente, así que pintar la lámina entera —como se hacía—
    // es exactamente el mismo resultado escribiendo dos millones de píxeles por
    // halo. Da igual para una imagen; para treinta fotogramas por segundo, no.
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  });

  // ── El cielo de relleno ───────────────────────────────────────────────────
  //
  // Generador congruencial lineal con semilla fija: barato, determinista y más
  // que suficiente para repartir puntos.
  let semilla = 20260916;
  const aleatorio = () => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
  };

  const unidad = Math.max(1, w / 540);

  // El titileo. Cada estrella lleva su propia fase y su propio ritmo: con todas
  // a la vez el cielo late como una bombilla floja en vez de titilar. Y no baja
  // de 0,775 del brillo propio — lo que molesta de un parpadeo es el corte, no
  // la penumbra.
  //
  // La fase y el ritmo salen del ÍNDICE y no del generador: una llamada más a
  // `aleatorio()` desplazaría la secuencia y movería de sitio todas las
  // estrellas siguientes, con lo que la imagen fija dejaría de ser la misma.
  // El ángulo áureo las reparte sin repetirse.
  const titileo = (i) =>
    t ? 0.775 + 0.225 * Math.sin(t * Math.PI * 2 * (2 + (i % 3)) + i * 2.399963) : 1;

  ctx.save();
  ctx.fillStyle = bg.ink;
  // Más estrellas que antes (90) y más pequeñas: son el POLVO sobre el que se
  // reconoce Orión. Al tamaño de antes competían con él y la figura se perdía
  // entre puntos del mismo calibre, que es justo lo que no se quiere.
  for (let i = 0; i < 150; i++) {
    const x = aleatorio() * w;
    const y = aleatorio() * h;
    // Tamaños y brillos desiguales: todas iguales parecen una trama impresa.
    const r = (0.35 + aleatorio() * 1.05) * unidad;
    const brillo = (0.22 + aleatorio() * 0.42) * titileo(i);

    ctx.globalAlpha = brillo;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ── Orión ─────────────────────────────────────────────────────────────────
  ctx.save();
  posicionesDeOrion(w, h).forEach((e, i) => {
    const x = e.px;
    const y = e.py;
    // De la magnitud al tamaño. La escala real (un factor 60 entre Rigel y la
    // más débil) daría un disco enorme y nueve motas: se comprime a un factor
    // de 2,7, que es lo que el ojo lee como «ésta es la brillante».
    const fuerza = Math.max(0.6, 1 + (4.6 - e.mag) * 0.38);
    const brillo = Math.min(1, 0.42 + (4.6 - e.mag) * 0.14) * titileo(i + 7);

    if (e.nebulosa) {
      // M42, la nebulosa de Orión: la mancha difusa de la espada. No es un
      // adorno — es lo que da nombre a este fondo, y a simple vista en el cielo
      // es exactamente eso, una estrella que no acaba de ser un punto.
      const halo = ctx.createRadialGradient(x, y, 0, x, y, unidad * 9);
      halo.addColorStop(0, conAlfa(e.color, 0.5 * brillo));
      halo.addColorStop(0.45, conAlfa(e.color, 0.18 * brillo));
      halo.addColorStop(1, conAlfa(e.color, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(x - unidad * 9, y - unidad * 9, unidad * 18, unidad * 18);
      return;
    }

    // El halo. Sin él una estrella brillante es un círculo plano del mismo
    // color que una débil, sólo que más grande; con él se lee como luz.
    const lado = unidad * fuerza * 5;
    const halo = ctx.createRadialGradient(x, y, 0, x, y, lado);
    halo.addColorStop(0, conAlfa(e.color, 0.5 * brillo));
    halo.addColorStop(0.4, conAlfa(e.color, 0.14 * brillo));
    halo.addColorStop(1, conAlfa(e.color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - lado, y - lado, lado * 2, lado * 2);

    // Las puntas de difracción de las cuatro brillantes. Es lo que hace una
    // cámara ante una estrella de verdad, y es lo que de un vistazo separa «las
    // de Orión» de las ciento cincuenta de relleno: sin ellas, la diferencia
    // era sólo de tamaño y el ojo no la encontraba — se vio en la primera
    // prueba en el navegador, con Rigel indistinguible del polvo de alrededor.
    if (e.mag < 2) {
      const punta = unidad * fuerza * 6.5;
      const cruz = ctx.createLinearGradient(x - punta, y, x + punta, y);
      cruz.addColorStop(0, conAlfa(e.color, 0));
      cruz.addColorStop(0.5, conAlfa(e.color, 0.55 * brillo));
      cruz.addColorStop(1, conAlfa(e.color, 0));
      ctx.fillStyle = cruz;
      ctx.fillRect(x - punta, y - unidad * 0.3, punta * 2, unidad * 0.6);

      const vert = ctx.createLinearGradient(x, y - punta, x, y + punta);
      vert.addColorStop(0, conAlfa(e.color, 0));
      vert.addColorStop(0.5, conAlfa(e.color, 0.55 * brillo));
      vert.addColorStop(1, conAlfa(e.color, 0));
      ctx.fillStyle = vert;
      ctx.fillRect(x - unidad * 0.3, y - punta, unidad * 0.6, punta * 2);
    }

    ctx.globalAlpha = brillo;
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(x, y, unidad * fuerza * 1.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  });
  ctx.restore();

  // ── Estrellas fugaces ─────────────────────────────────────────────────────
  //
  // Nunca en la imagen fija: ver el comentario de `FUGACES`.
  if (!t) return;

  ctx.save();
  ctx.lineCap = 'round';
  FUGACES.forEach((f) => {
    const p = (t - f.t0) / f.dura;
    if (p < 0 || p > 1) return;

    const cx = w * (f.x + f.dx * p);
    const cy = h * (f.y + f.dy * p);
    // La estela apunta hacia atrás, por donde ha venido. El largo se mide
    // sobre la diagonal para que no se encoja en el formato cuadrado.
    const diagonal = Math.hypot(w, h);
    const norma = Math.hypot(f.dx * w, f.dy * h) || 1;
    const largo = diagonal * f.estela;
    const ex = cx - ((f.dx * w) / norma) * largo;
    const ey = cy - ((f.dy * h) / norma) * largo;

    // Entra y sale: un seno sobre el recorrido. Apareciendo de golpe parece un
    // arañazo en la imagen, no una estrella cayendo.
    const alfa = Math.sin(p * Math.PI) * 0.85;
    const estela = ctx.createLinearGradient(cx, cy, ex, ey);
    estela.addColorStop(0, conAlfa(bg.ink, alfa));
    estela.addColorStop(0.35, conAlfa(bg.ink, alfa * 0.3));
    estela.addColorStop(1, conAlfa(bg.ink, 0));
    ctx.strokeStyle = estela;
    ctx.lineWidth = unidad * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  });
  ctx.restore();
};

/**
 * Agua: olas de verdad, con cresta y valle.
 *
 * Antes eran tres bandas de luz difusas y no se leían como agua sino como un
 * degradado a rayas — lo dijo el propietario viéndolo en la pantalla de la
 * iglesia. Ahora cada capa es una superficie ondulada rellena: una senoide
 * cerrada por abajo, con su propia frecuencia, amplitud y fase. Superpuestas y
 * desfasadas entre sí es como se forma el relieve de un mar en calma.
 */
const pintarAgua = (ctx, bg, w, h, t = 0) => {
  const base = ctx.createLinearGradient(0, 0, w * 0.5, h);
  bg.stops.forEach((color, i) => base.addColorStop(i / (bg.stops.length - 1), color));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // De lejos a cerca: las de abajo son más grandes, más marcadas y más
  // espaciadas, que es lo que da la sensación de profundidad.
  //
  // `vueltas` es cuántas vueltas completas da la fase de esa capa a lo largo
  // del clip. Enteras, para que el bucle cierre; distintas entre capas, que es
  // lo que produce el paralaje — con todas iguales el mar se mueve en bloque y
  // parece una imagen arrastrada.
  const capas = [
    { y: 0.52, amp: 0.012, ciclos: 5.0, fase: 0.0, a: 0.1, vueltas: 3 },
    { y: 0.63, amp: 0.018, ciclos: 3.6, fase: 1.3, a: 0.14, vueltas: 2 },
    { y: 0.76, amp: 0.026, ciclos: 2.7, fase: 2.4, a: 0.18, vueltas: 2 },
    { y: 0.9, amp: 0.034, ciclos: 1.9, fase: 0.7, a: 0.22, vueltas: 1 },
  ];

  const paso = Math.max(2, w / 400);
  for (const c of capas) {
    const fase = c.fase + t * Math.PI * 2 * c.vueltas;
    const alturaEn = (x) => h * c.y + Math.sin((x / w) * Math.PI * 2 * c.ciclos + fase) * h * c.amp;

    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += paso) ctx.lineTo(x, alturaEn(x));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = conAlfa(bg.wave, c.a);
    ctx.fill();

    // Un filo claro sobre la cresta: es lo que hace que se vea el borde del
    // agua y no una mancha.
    ctx.beginPath();
    for (let x = 0; x <= w; x += paso) {
      if (x === 0) ctx.moveTo(x, alturaEn(x));
      else ctx.lineTo(x, alturaEn(x));
    }
    ctx.lineWidth = Math.max(1, w / 700);
    ctx.strokeStyle = conAlfa(bg.wave, Math.min(0.55, c.a + 0.2));
    ctx.stroke();
  }
};

/**
 * Cielo despejado con nubes blancas.
 *
 * Cada nube son varios círculos difusos solapados con la base más plana que la
 * cúspide: un cúmulo de verdad se apoya sobre una línea horizontal. Con un solo
 * círculo por nube parecían pompas.
 */
const pintarNubes = (ctx, bg, w, h, t = 0) => {
  // Vertical y no en diagonal: un cielo se aclara hacia el horizonte, no hacia
  // una esquina.
  const cielo = ctx.createLinearGradient(0, 0, 0, h);
  bg.stops.forEach((color, i) => cielo.addColorStop(i / (bg.stops.length - 1), color));
  ctx.fillStyle = cielo;
  ctx.fillRect(0, 0, w, h);

  const nube = (cx, cy, escala, alfa) => {
    // Los bultos de un cúmulo: el del medio más alto, los de los lados
    // menores, y todos apoyados en la misma base.
    const bultos = [
      { dx: -0.9, dy: 0.1, r: 0.55 },
      { dx: -0.35, dy: -0.25, r: 0.8 },
      { dx: 0.3, dy: -0.15, r: 0.7 },
      { dx: 0.95, dy: 0.12, r: 0.5 },
      { dx: 0, dy: 0.22, r: 0.75 },
    ];
    for (const b of bultos) {
      const x = cx + b.dx * escala;
      const y = cy + b.dy * escala;
      const r = b.r * escala;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, conAlfa(bg.mistColor || '#FFFFFF', alfa));
      g.addColorStop(0.6, conAlfa(bg.mistColor || '#FFFFFF', alfa * 0.55));
      g.addColorStop(1, conAlfa(bg.mistColor || '#FFFFFF', 0));
      ctx.fillStyle = g;
      // La caja del bulto y no la lámina entera: fuera del radio el gradiente
      // ya es transparente, así que el resultado es idéntico. Eran veinticinco
      // barridos de dos millones de píxeles por fotograma.
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };

  // Las de arriba, más grandes y opacas; las de abajo se van al horizonte.
  //
  // `deriva` es cuánto se desplaza cada nube a lo largo del clip, en anchos de
  // pantalla, y es distinta por nube: las grandes de arriba van más deprisa que
  // las pequeñas del horizonte, que es el paralaje de un cielo de verdad. Se
  // envuelve con un margen de un ancho y medio a cada lado para que ninguna
  // aparezca o desaparezca de golpe dentro del encuadre.
  const envuelto = (x, deriva) => {
    const periodo = w * 2.5;
    const bruto = x + t * deriva * w;
    return ((bruto + w * 0.75) % periodo + periodo) % periodo - w * 0.75;
  };

  nube(envuelto(w * 0.24, 0.5), h * 0.2, w * 0.17, 0.92);
  nube(envuelto(w * 0.72, 0.38), h * 0.31, w * 0.2, 0.85);
  nube(envuelto(w * 0.45, 0.24), h * 0.58, w * 0.14, 0.6);
  nube(envuelto(w * 0.86, 0.16), h * 0.72, w * 0.12, 0.45);
  nube(envuelto(w * 0.12, 0.1), h * 0.8, w * 0.1, 0.35);
};

/* ── Ruido fractal ───────────────────────────────────────────────────────
   El equivalente en canvas del `feTurbulence` que usa el fondo animado. Canvas
   2D no tiene primitiva de ruido, así que se calcula a mano: `ruidoValor` hace
   la interpolación suave entre los valores de una retícula, y `ruidoFractal`
   suma varias octavas —cada una al doble de frecuencia y a la mitad de
   amplitud—, que es lo que produce detalle a todas las escalas a la vez. Eso
   es lo que distingue el humo de una mancha difusa.

   Es DETERMINISTA a propósito: misma semilla, misma imagen. La vista previa se
   repinta en cada tecla (trampa 19), y con ruido aleatorio el fondo parpadearía
   mientras se escribe. */
const hashRuido = (x, y, semilla) => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(semilla, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};

// Smoothstep. Sin él, la interpolación lineal deja la retícula a la vista como
// un enrejado de rombos.
const suavizar = (t) => t * t * (3 - 2 * t);

const ruidoValor = (x, y, semilla) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = suavizar(x - xi);
  const fy = suavizar(y - yi);
  const a = hashRuido(xi, yi, semilla);
  const b = hashRuido(xi + 1, yi, semilla);
  const c = hashRuido(xi, yi + 1, semilla);
  const d = hashRuido(xi + 1, yi + 1, semilla);
  const arriba = a + (b - a) * fx;
  const abajo = c + (d - c) * fx;
  return arriba + (abajo - arriba) * fy;
};

const ruidoFractal = (x, y, semilla, octavas) => {
  let suma = 0;
  let total = 0;
  let amplitud = 1;
  let fx = x;
  let fy = y;
  for (let o = 0; o < octavas; o += 1) {
    suma += ruidoValor(fx, fy, semilla + o * 131) * amplitud;
    total += amplitud;
    fx *= 2;
    fy *= 2;
    amplitud *= 0.5;
  }
  return suma / total;
};

/**
 * Humo levantándose de un campo verde.
 *
 * El campo es el propio degradado —verde y más oscuro abajo— y encima va humo
 * de ruido fractal deformado: denso junto al suelo, en cintas que suben y se
 * deshacen arriba. Antes eran cinco elipses difuminadas y salía bruma, que no
 * es lo mismo: la bruma está quieta y no tiene forma.
 *
 * Es humo de TABACO —difuminado, translúcido, sin grano—, no de hoguera. Hubo
 * una versión granulada (un ruido fino multiplicado encima) y se retiró por
 * decisión del propietario el 17 sep 2026; está en el historial de git. El
 * desenfoque es lo que hace ese carácter, y por eso no es cosmético: sin él
 * vuelve el humo de partículas.
 */

/**
 * Desenfoca un canal de 8 bits con tres pasadas de caja separables.
 *
 * Existe porque `ctx.filter` no está soportado en Safari de iOS y este fondo se
 * queda en ruido en crudo sin desenfoque (ver el comentario largo en
 * `pintarVapor`). Tres cajas aproximan una gaussiana: para radio `r` la
 * varianza acumulada es ((2r+1)²-1)/4, así que `r ≈ σ`.
 *
 * Trabaja sobre el array que se le pasa y usa uno auxiliar; cada pasada es una
 * ventana deslizante, así que el coste no depende del radio. Los bordes se
 * extienden en vez de envolverse: envolviéndolos aparece humo arriba del todo,
 * donde la máscara dice que no debe haber ninguno.
 */
export const desenfocarAlfa = (canal, w, h, radio) => {
  const div = radio * 2 + 1;
  const aux = new Float32Array(canal.length);
  const limite = (v, max) => (v < 0 ? 0 : v > max ? max : v);

  /**
   * Una pasada de caja en un eje. `largo` son las muestras de cada línea,
   * `lineas` cuántas hay, `salto` lo que se avanza entre muestras y `saltoLinea`
   * lo que se avanza entre líneas. En horizontal son (w, h, 1, w) y en vertical
   * (h, w, w, 1) — el mismo bucle sirve para los dos.
   */
  const pasada = (origen, destino, largo, lineas, salto, saltoLinea) => {
    for (let linea = 0; linea < lineas; linea += 1) {
      const base = linea * saltoLinea;
      let suma = 0;
      for (let i = -radio; i <= radio; i += 1) suma += origen[base + limite(i, largo - 1) * salto];

      for (let i = 0; i < largo; i += 1) {
        destino[base + i * salto] = suma / div;
        suma += origen[base + limite(i + radio + 1, largo - 1) * salto]
          - origen[base + limite(i - radio, largo - 1) * salto];
      }
    }
  };

  for (let n = 0; n < 3; n += 1) {
    pasada(canal, aux, w, h, 1, w);
    pasada(aux, canal, h, w, w, 1);
  }
};

/**
 * El humo, calculado una sola vez y guardado.
 *
 * `pintarVapor` evalúa ruido fractal de cinco octavas por píxel: medio millón
 * de muestras aunque se calcule a media resolución. Para una imagen da igual;
 * para treinta fotogramas por segundo es imposible. Así que para el vídeo se
 * calcula UNA vez sobre un lienzo más alto que la pantalla y después sólo se
 * traslada, que es exactamente lo que hace el CSS de la proyección con su
 * `inset: -25%`: las capas no cambian de píxeles, se mueven.
 *
 * El sobrante vertical es lo que impide que al subir el humo se vacíe la parte
 * de abajo, que es justo donde es denso.
 */
const SOBRANTE_VAPOR = 1.5;
/**
 * Cuánto sube el humo a lo largo del clip, en altos de su propio lienzo.
 *
 * El 16 % sale de la proyección (CLAUDE.md, trampa 47) y no es un número
 * redondo: con el sobrante del 150 %, un 16 % del lienzo son un 24 % de la
 * pantalla, justo por dentro del sangrado. Más allá asomaría el borde del
 * lienzo por abajo.
 */
const RECORRIDO_VAPOR = 0.16;
let vaporGuardado = null;

const humoDe = (bg, w, h) => {
  const clave = `${w}x${h}|${bg.key}|${bg.mistColor}`;
  if (vaporGuardado?.clave === clave) return vaporGuardado.lienzo;

  const alto = Math.round(h * SOBRANTE_VAPOR);
  // Dónde cae la lámina sobre el lienzo a MITAD del recorrido: es contra ese
  // trozo contra el que se calcula la máscara, para que el humo denso quede
  // donde se ve y no en el fondo del lienzo.
  const lienzo = construirHumo(bg, w, alto, { alto: h, y: alto - h - (alto * RECORRIDO_VAPOR) / 2 });
  if (lienzo) vaporGuardado = { clave, lienzo };
  return lienzo;
};

/**
 * Dibuja el humo en un lienzo propio, sin el campo de debajo.
 *
 * Sale de `pintarVapor` para que el vídeo pueda calcularlo UNA vez y luego
 * limitarse a moverlo. El resultado es idéntico al de antes cuando se le piden
 * las medidas de la lámina.
 */
const construirHumo = (bg, w, h, vista = null) => {
  // El humo se calcula a la MITAD de resolución y se estira al pintarlo: son
  // cuatro veces menos píxeles que evaluar —el formato vertical tiene dos
  // millones— y como además va desenfocado, el detalle que se pierde por el
  // camino no se echa de menos. A resolución completa el cálculo se notaba en
  // la vista previa, que se repinta en cada cambio.
  const nw = Math.ceil(w / 2);
  const nh = Math.ceil(h / 2);
  const humo = lienzoAuxiliar(nw, nh);
  if (!humo) return null;
  const hctx = humo.getContext('2d');
  const datos = hctx.createImageData(nw, nh);
  const px = datos.data;

  const m = /^#?([0-9a-f]{6})$/i.exec(String(bg.mistColor || '#FFFFFF'));
  const tinta = m ? parseInt(m[1], 16) : 0xffffff;
  const rojo = (tinta >> 16) & 255;
  const verde = (tinta >> 8) & 255;
  const azul = tinta & 255;

  // El alfa se calcula aparte para poder desenfocarlo a mano antes de montar la
  // imagen. Ver `desenfocarAlfa`: `ctx.filter` no existe en Safari de iOS.
  const alfa = new Float32Array(nw * nh);

  // La MÁSCARA se mide contra la vista y el RUIDO contra el lienzo, y hace
  // falta distinguirlos desde que el lienzo puede ser más alto que la pantalla.
  //
  // Si la máscara se midiera contra el lienzo, el humo denso quedaría en el
  // fondo del lienzo —fuera de la pantalla— y en vídeo se vería un cielo vacío
  // moviéndose. `vista` dice qué trozo del lienzo acabará ocupando la lámina a
  // mitad del recorrido; sin él (la imagen fija) la vista ES el lienzo y todo
  // sale exactamente como antes.
  const vistaAlto = (vista?.alto ?? h) / 2;
  const vistaY = (vista?.y ?? 0) / 2;

  for (let y = 0; y < nh; y += 1) {
    const t = y / nh;
    const tv = (y - vistaY) / vistaAlto;
    // Denso abajo y sin nada en el tercio superior. Al cuadrado para que la
    // transición no sea una banda recta.
    const mascara = tv <= 0.18 ? 0 : Math.min(1, (tv - 0.18) / 0.62) ** 2;
    if (mascara === 0) continue;

    for (let x = 0; x < nw; x += 1) {
      const u = x / nw;

      // La misma deformación que hace `feDisplacementMap` en el fondo animado:
      // un ruido de escala grande que mueve el punto de muestreo. Sin ella, un
      // ruido estirado sale peinado —una empalizada de rayas verticales— en vez
      // de humo, y ese fue el primer intento fallido de los dos.
      const ondaX = (ruidoValor(u * 2.2, t * 2.2, 71) - 0.5) * 2.6;
      const ondaY = (ruidoValor(u * 1.7, t * 1.7, 113) - 0.5) * 1.3;

      // CATORCE ciclos de ancho contra cuatro y medio de alto: las manchas salen
      // estrechas y largas, que es la forma de un penacho que sube. Ojo con
      // invertirlo, que da bandas horizontales cruzando la pantalla.
      const n = ruidoFractal(u * 14 + ondaX, t * 4.5 + ondaY, 17, 5);

      // Umbral: lo que queda por debajo se va a cero en vez de quedarse en un
      // velo gris. Es lo que abre los huecos entre cinta y cinta, pero con
      // exponente suave (1.3) para que el borde de cada una siga siendo blando.
      const densidad = (n - 0.44) / 0.56;
      if (densidad <= 0) continue;

      alfa[y * nw + x] = Math.min(255, densidad ** 1.3 * mascara * 215);
    }
  }

  // ── El desenfoque, a mano ──────────────────────────────────────────────────
  //
  // Antes esto era `ctx.filter = blur(...)` al pintar el lienzo, y el comentario
  // de aquí decía que un navegador sin soporte «lo ignora en silencio y pinta el
  // humo más marcado: se ve distinto, pero no se rompe nada». Eso era demasiado
  // generoso: `ctx.filter` NO existe en Safari de iOS —ni hoy—, y el carácter
  // entero de este fondo ES el desenfoque. Sin él no sale humo, sale el ruido
  // fractal en crudo. O sea que estaba roto justo en la plataforma para la que
  // existe compartir una imagen: el estado de WhatsApp desde un iPhone.
  //
  // Y la detección habitual miente: asignar `ctx.filter` crea una propiedad JS
  // normal y leerla te devuelve tu propia cadena, así que «lo he puesto y me lo
  // ha aceptado» no prueba nada. Se detectaría con
  // `'filter' in CanvasRenderingContext2D.prototype` — pero aquí ya no hace
  // falta detectar nada, porque el desenfoque no depende del navegador.
  //
  // Se puede hacer a mano y sale barato porque **sólo varía el alfa**: el color
  // es constante en todo el humo. Es un canal de 540×960 en vez de una imagen
  // de 1080×1920 en cuatro canales. Tres pasadas de caja separables aproximan
  // una gaussiana lo bastante bien como para que no se distinga, y de paso el
  // resultado es DETERMINISTA en todos los navegadores, que importa en una
  // vista previa que se repinta.
  //
  // El radio va en píxeles del lienzo del humo, que es media resolución: el
  // `blur(w * 0.022)` de antes estaba en píxeles de destino, así que aquí es la
  // mitad. Para tres cajas de radio r la varianza es ((2r+1)²-1)/4, de donde
  // r ≈ σ.
  desenfocarAlfa(alfa, nw, nh, Math.max(1, Math.round(w * 0.011)));

  for (let i = 0; i < alfa.length; i += 1) {
    const j = i * 4;
    px[j] = rojo;
    px[j + 1] = verde;
    px[j + 2] = azul;
    px[j + 3] = alfa[i];
  }

  hctx.putImageData(datos, 0, 0);
  return humo;
};

const pintarVapor = (ctx, bg, w, h, t = 0) => {
  const campo = ctx.createLinearGradient(0, 0, 0, h);
  bg.stops.forEach((color, i) => campo.addColorStop(i / (bg.stops.length - 1), color));
  ctx.fillStyle = campo;
  ctx.fillRect(0, 0, w, h);

  // Quieto: se calcula a la medida de la lámina y se pinta tal cual. Es el
  // camino de la imagen fija, y no pasa por la caché para que siga siendo
  // exactamente lo que era.
  if (!t) {
    const humo = construirHumo(bg, w, h);
    if (humo) ctx.drawImage(humo, 0, 0, w, h);
    return;
  }

  // En movimiento: el humo guardado, que es más alto que la lámina, sube. El
  // sobrante es lo que hace que la parte de abajo —donde el humo es denso— no
  // se vacíe por el camino. Mismo principio que el `inset: -25%` del CSS.
  const humo = humoDe(bg, w, h);
  if (!humo) return;

  const alto = h * SOBRANTE_VAPOR;
  const recorrido = alto * RECORRIDO_VAPOR;
  // Empieza abajo y SUBE, que es lo que hace el humo. El punto final deja el
  // lienzo alineado con el fondo de la lámina; el inicial, un recorrido más
  // abajo. Con `alto - h` = medio alto de lámina y un recorrido de 0,24, la
  // pantalla queda cubierta en los dos extremos.
  ctx.drawImage(humo, 0, -(alto - h) + recorrido * (1 - t), w, alto);
};

// ── Fotografías de fondo ────────────────────────────────────────────────────
//
// Son `milkyway` (una foto del repositorio) y `photo` (la que suba el usuario),
// y comparten todo menos de dónde salen los bytes. Lo que las separa de los
// otros nueve fondos es que **hay que esperarlas**: el pintor es síncrono y la
// imagen no, así que quien vaya a pintar tiene que llamar antes a
// `precargarFondo` y esperar — igual que ya se hace con `ensureFontsReady`.
//
// Mientras no esté, el pintor dibuja `stops`. No es un caso de error: es lo que
// se ve el primer segundo con una conexión lenta, y por eso el degradado de
// respaldo de `milkyway` son los azules medidos de su propio cielo.

/** Las fotos ya listas para dibujar, por clave de fondo. */
const fotos = new Map();
/** Las que se están bajando. Evita pedir la misma dos veces al repintar. */
const bajando = new Map();

/**
 * Las fotos ya desenfocadas, por `clave|radio`.
 *
 * Desenfocar cuesta **74 ms** medidos sobre un lienzo de 1080×1920, y el coste
 * no depende del radio (son ventanas deslizantes). Para la vista previa da
 * igual, que tiene antirrebote; lo que no aguanta es el VÍDEO, que se graba en
 * tiempo real a 25 fotogramas por segundo — o sea 40 ms de presupuesto por
 * fotograma. Un clip con desenfoque habría salido a trompicones.
 *
 * Se puede cachear porque un desenfoque es invariante a la traslación: la foto
 * se mueve dentro del lienzo, pero desenfocarla y luego moverla da lo mismo que
 * moverla y luego desenfocarla. Es el mismo truco que `construirHumo`.
 */
const desenfocadas = new Map();

/**
 * El lado más largo al que se reduce una foto antes de guardarla.
 *
 * Una foto de móvil son 4000×3000, y descomprimida en memoria son 48 MB. El
 * lienzo más grande que se pinta mide 1920, así que todo lo que pase de aquí
 * es memoria que no se ve. Con margen para el zoom del vídeo.
 */
const LADO_MAXIMO_FOTO = 2200;

/** Cuánto se amplía la foto sobre lo justo, para que le quepa el movimiento. */
const ZOOM_FOTO = 1.07;

/** Cuánto se desplaza a lo largo del clip, en fracción del lienzo. */
const DERIVA_FOTO = 0.022;

/**
 * Reduce una imagen ya decodificada a algo que quepa en memoria sin perder
 * nada visible, y devuelve un lienzo. Si no hay lienzos —en los tests, que
 * corren en Node— devuelve la imagen tal cual.
 */
const encogerFoto = (img) => {
  const ancho = img.width || img.naturalWidth || 0;
  const alto = img.height || img.naturalHeight || 0;
  const escala = Math.min(1, LADO_MAXIMO_FOTO / Math.max(ancho, alto, 1));
  if (escala >= 1) return img;

  const destino = lienzoAuxiliar(Math.round(ancho * escala), Math.round(alto * escala));
  if (!destino) return img;
  destino.getContext('2d').drawImage(img, 0, 0, destino.width, destino.height);
  return destino;
};

/** Decodifica un `Blob` o una URL. `createImageBitmap` evita tocar el DOM. */
const decodificar = async (origen) => {
  if (typeof origen !== 'string' && typeof createImageBitmap === 'function') {
    return createImageBitmap(origen);
  }
  if (typeof Image !== 'function') throw new Error('sin_imagenes');

  const url = typeof origen === 'string' ? origen : URL.createObjectURL(origen);
  try {
    return await new Promise((listo, falla) => {
      const img = new Image();
      img.onload = () => listo(img);
      img.onerror = () => falla(new Error('no_carga'));
      img.src = url;
    });
  } finally {
    // Sólo la que hemos creado aquí: revocar la ruta del repositorio no haría
    // nada, pero revocar un objeto ajeno sí rompería a quien lo tuviera.
    if (typeof origen !== 'string') URL.revokeObjectURL(url);
  }
};

/**
 * Deja lista la foto de un fondo. Sin foto que bajar —los otros nueve— resuelve
 * en el acto, así que quien pinte puede llamarla siempre sin preguntar.
 *
 * Un fallo al bajarla NO lanza: el fondo se queda en su degradado de respaldo,
 * que es lo que ya se estaba viendo. Reventar aquí dejaría sin imagen a quien
 * sólo tiene mala cobertura.
 */
export const precargarFondo = async (clave) => {
  const bg = getBackground(clave);
  if (!bg.src || fotos.has(bg.key)) return fotos.has(bg.key);

  if (!bajando.has(bg.key)) {
    bajando.set(
      bg.key,
      decodificar(bg.src)
        .then((img) => {
          fotos.set(bg.key, encogerFoto(img));
          return true;
        })
        .catch(() => false)
        .finally(() => bajando.delete(bg.key)),
    );
  }
  return bajando.get(bg.key);
};

/**
 * Pone la foto del usuario como fondo `photo`.
 *
 * No se guarda en ningún servidor ni se sincroniza: el mismo criterio que la
 * imagen de la pantalla en blanco. Quien quiera que sobreviva a cerrar la
 * pestaña la guarda aparte; aquí sólo vive la copia decodificada.
 */
export const fijarFotoPropia = async (blob) => {
  const img = await decodificar(blob);
  fotos.set('photo', encogerFoto(img));
  tirarDesenfoques('photo');
};

/**
 * Tira los desenfoques guardados de un fondo.
 *
 * Hace falta porque la caché va por `clave|radio` y la clave de la foto propia
 * es siempre `photo`: sin esto, cambiar de foto con el deslizador ya movido
 * seguiría enseñando **la foto anterior desenfocada**, que es un fallo sin
 * ningún síntoma de error — simplemente no cambia la imagen.
 */
const tirarDesenfoques = (clave) => {
  for (const indice of [...desenfocadas.keys()]) {
    if (indice.startsWith(`${clave}|`)) desenfocadas.delete(indice);
  }
};

/**
 * Desenfoca los tres canales de color de una zona del lienzo.
 *
 * `desenfocarAlfa` sólo sabe de un canal —le basta al humo, que es blanco sobre
 * nada— y una fotografía tiene tres. Se des-entrelaza, se pasa cada uno y se
 * vuelve a entrelazar; el alfa no se toca, que aquí siempre está al máximo.
 *
 * Y NO es `ctx.filter`, por lo mismo que el humo: no existe en Safari de iOS,
 * así que allí el deslizador no haría nada y sin un solo error por ningún lado.
 */
const desenfocarColor = (ctx, w, h, radio) => {
  if (radio < 1) return;
  const datos = ctx.getImageData(0, 0, w, h);
  const px = datos.data;
  const n = w * h;

  const canal = new Float32Array(n);
  for (let c = 0; c < 3; c += 1) {
    for (let i = 0; i < n; i += 1) canal[i] = px[i * 4 + c];
    desenfocarAlfa(canal, w, h, radio);
    for (let i = 0; i < n; i += 1) px[i * 4 + c] = canal[i];
  }
  ctx.putImageData(datos, 0, 0);
};

/**
 * La foto ya desenfocada con ese radio, calculándola la primera vez.
 *
 * Se desenfoca a MEDIA resolución y se devuelve así de pequeña: son cuatro
 * veces menos píxeles que recorrer, y el detalle que se pierde por el camino es
 * exactamente lo que el desenfoque venía a quitar. Al dibujarla, `drawImage` la
 * estira y el navegador interpola — que sobre algo ya difuminado no se nota.
 *
 * La caché se queda con una entrada por radio distinto que se haya pedido. Son
 * como mucho las posiciones del deslizador, y cada una pesa un cuarto de la
 * foto; la del usuario se tira entera al cambiarla.
 */
const fotoDesenfocada = (clave, img, radio) => {
  const indice = `${clave}|${radio}`;
  if (desenfocadas.has(indice)) return desenfocadas.get(indice);

  const iw = img.width || img.naturalWidth;
  const ih = img.height || img.naturalHeight;
  const nw = Math.max(1, Math.ceil(iw / 2));
  const nh = Math.max(1, Math.ceil(ih / 2));
  const lienzo = lienzoAuxiliar(nw, nh);
  if (!lienzo) return img;

  const lctx = lienzo.getContext('2d');
  lctx.drawImage(img, 0, 0, nw, nh);
  // El radio llega en píxeles de un lienzo de 1080 de ancho. Aquí se trabaja
  // sobre la foto y a la mitad, así que hay que convertirlo o el deslizador
  // haría más o menos efecto según el tamaño de la foto que suba cada uno.
  desenfocarColor(lctx, nw, nh, Math.max(1, Math.round(radio * (nw / 1080))));

  desenfocadas.set(indice, lienzo);
  return lienzo;
};

/**
 * Una fotografía de fondo: recortada para llenar, movida si es un vídeo, y con
 * los dos ajustes del usuario encima.
 *
 * El recorte es el `cover` de CSS, no un encaje: una foto apaisada en un
 * formato vertical se recorta por los lados en vez de salir con dos franjas.
 * `anclaje` decide por dónde se corta — un paisaje se apoya abajo, para no
 * perder el horizonte; una foto cualquiera, por el centro.
 */
const pintarFoto = (ctx, bg, w, h, t = 0, ajustes = {}) => {
  const original = fotos.get(bg.key);
  if (!original) {
    // Todavía no está: el degradado de respaldo, que para eso existe.
    pintarDegradado(ctx, bg, w, h, t);
    return;
  }

  const desenfoque = Math.round(Number(ajustes.desenfoque) || 0);
  const img = desenfoque > 0 ? fotoDesenfocada(bg.key, original, desenfoque) : original;

  const iw = img.width || img.naturalWidth;
  const ih = img.height || img.naturalHeight;
  const escala = Math.max(w / iw, h / ih) * ZOOM_FOTO;
  const dw = iw * escala;
  const dh = ih * escala;

  // Lo que sobra de la foto por fuera del lienzo. Es el margen del que se puede
  // tirar para moverla sin que asome ningún borde.
  const sobraX = Math.max(0, dw - w);
  const sobraY = Math.max(0, dh - h);
  const anclaY = bg.anclaje === 'abajo' ? 1 : 0.5;

  let x = -sobraX * 0.5;
  let y = -sobraY * anclaY;

  if (t) {
    // En horizontal, un vaivén: hay margen a los dos lados porque siempre va
    // centrada. En vertical NO, porque apoyada abajo todo el margen está
    // arriba — así que es una ida y vuelta en un solo sentido (`1-cos` vale 0
    // en t=0 y en t=1), y la foto quieta es exactamente la de la imagen.
    x += Math.sin(t * Math.PI * 2) * Math.min(w * DERIVA_FOTO, sobraX * 0.5);
    const margenY = sobraY * anclaY;
    y += ((1 - Math.cos(t * Math.PI * 2)) / 2) * Math.min(h * DERIVA_FOTO * 0.7, margenY);
  }

  ctx.drawImage(img, x, y, dw, dh);

  // Oscurecer sí va aquí y no cacheado: es un rectángulo negro translúcido
  // encima, cuesta 0,1 ms y cachearlo sería guardar una copia de la foto por
  // cada posición del deslizador.
  const oscurecer = Number(ajustes.oscurecer ?? bg.oscurecerPorDefecto ?? 0);
  if (oscurecer > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.88, oscurecer)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
};

const PINTORES = {
  gradient: pintarDegradado,
  aurora: pintarAurora,
  nebula: pintarNebulosa,
  water: pintarAgua,
  clouds: pintarNubes,
  mist: pintarVapor,
  foto: pintarFoto,
};

/**
 * Los fondos que se mueven. Son los MISMOS que llevan `animado` y se animan con
 * `@keyframes` en la proyección: lo que hace el vídeo es llevar esa animación
 * al lienzo, no inventar una distinta.
 *
 * Los demás se quedan quietos diez segundos, así que el botón de vídeo sólo se
 * ofrece con éstos. La foto PROPIA no está: no tiene `animado`, porque lo que
 * se mueve de una fotografía es el encuadre y eso ya depende de qué suba cada
 * uno. `milkyway` sí, que es un paisaje y el vaivén le sienta como a un cielo.
 */
export const FONDOS_ANIMADOS = IMAGE_BACKGROUNDS.filter((b) => b.animado).map((b) => b.key);
export const esFondoAnimado = (clave) => FONDOS_ANIMADOS.includes(getBackground(clave).key);

const paintBackground = (ctx, bg, w, h, t = 0, ajustes = {}) => {
  (PINTORES[bg.style] || pintarDegradado)(ctx, bg, w, h, t, ajustes);

  // Viñeta: oscurece los bordes para que el texto centrado gane contraste.
  // Se aplica a todos los estilos, y por eso vive fuera de los pintores.
  const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.28, w / 2, h / 2, h * 0.78);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
};

/**
 * Pinta el versículo en el canvas dado.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} opts
 * @param {string} opts.text        texto del versículo
 * @param {string} opts.reference   'Ioan 3:16'
 * @param {string} opts.versionName nombre de la versión bíblica
 * @param {string} opts.footer      pie (dominio)
 * @param {string} opts.formatKey   'story' | 'square'
 * @param {string} opts.backgroundKey
 */
export const drawVerseImage = (
  canvas,
  {
    text,
    reference,
    versionName = '',
    autor = '',
    footer = 'robible.com',
    formatKey = 'story',
    backgroundKey = 'ocean',
    /**
     * Dónde va el fondo dentro de su bucle, de 0 a 1. Sólo lo usa el vídeo;
     * con 0 —que es lo que pasa siempre en la imagen— el dibujo es exactamente
     * el de antes de que existiera el vídeo.
     */
    t = 0,
    /**
     * Los dos ajustes de los fondos de fotografía: `desenfoque` en píxeles
     * sobre un lienzo de 1080 de ancho, y `oscurecer` de 0 a 1. Los demás
     * fondos los ignoran, así que pasarlos siempre no cuesta nada.
     */
    desenfoque = 0,
    oscurecer = undefined,
  },
) => {
  const format = getFormat(formatKey);
  const bg = getBackground(backgroundKey);
  const { width: w, height: h } = format;

  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  paintBackground(ctx, bg, w, h, t, { desenfoque, oscurecer });

  const padding = w * 0.11;
  const contentWidth = w - padding * 2;

  // ── Con referencia o sin ella ──────────────────────────────────────────────
  //
  // Desde el 22 dic 2026 esto dibuja también TEXTOS PROPIOS, que no citan a
  // nadie: «No esperes el milagro sino sé parte del milagro». Sin referencia
  // quedaban cinco huecos, y cuatro se arreglan no dibujando — pero el quinto
  // no, y es el que se nota: la banda de abajo seguía RESERVADA. El texto se
  // apretaba entre 0,27h y 0,72h mientras un cuarto de la imagen quedaba en
  // blanco debajo, así que un lema corto salía con letra pequeña y medio
  // cartel vacío. Por eso `textBottom` se deriva de lo que de verdad va debajo.
  //
  // Las comillas decorativas también se atan a la referencia: son la señal de
  // que se está CITANDO. Sobre un lema propio prometen un autor que no existe.
  const conReferencia = Boolean(String(reference || '').trim());
  const conFirma = Boolean(String(autor || '').trim());

  if (conReferencia) {
    const quoteSize = w * 0.16;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = bg.ink;
    ctx.font = `700 ${quoteSize}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('“', w / 2, h * (format.key === 'story' ? 0.235 : 0.245));
    ctx.restore();
  }

  // Arriba, lo que ocupen las comillas; abajo, lo que ocupe lo que haya.
  const textTop = h * (conReferencia ? (format.key === 'story' ? 0.27 : 0.3) : (format.key === 'story' ? 0.2 : 0.22));
  const bajoElTexto = conReferencia
    ? (format.key === 'story' ? 0.72 : 0.7)
    : conFirma
      ? (format.key === 'story' ? 0.8 : 0.78)
      : (format.key === 'story' ? 0.87 : 0.84);
  const textBottom = h * bajoElTexto;
  const maxTextHeight = textBottom - textTop;

  const measureAt = (fontSize) => (str) => {
    ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
    return ctx.measureText(str).width;
  };

  const lineHeightRatio = 1.38;
  const { fontSize, lines } = fitTextBlock({
    text,
    maxWidth: contentWidth,
    maxHeight: maxTextHeight,
    // El techo sube sin referencia. El 0,072 está pensado para un versículo,
    // que son dos o tres frases; un lema propio son ocho palabras, y con ese
    // techo se quedaba pequeño en mitad de un cartel vacío aunque la banda ya
    // le dejara sitio. `fitTextBlock` sigue bajando solo si no cabe, así que un
    // texto propio largo no se rompe: simplemente no llega al techo.
    maxFontSize: Math.round(w * (conReferencia ? 0.072 : 0.105)),
    minFontSize: Math.round(w * 0.03),
    lineHeightRatio,
    measureAt,
  });

  const lineHeight = fontSize * lineHeightRatio;
  const blockHeight = lines.length * lineHeight;
  let y = textTop + (maxTextHeight - blockHeight) / 2 + lineHeight * 0.78;

  ctx.save();
  ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = bg.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
  ctx.shadowBlur = fontSize * 0.22;
  ctx.shadowOffsetY = fontSize * 0.04;
  for (const line of lines) {
    ctx.fillText(line, w / 2, y);
    y += lineHeight;
  }
  ctx.restore();

  // Filete + referencia. El filete se dibujaba SIN condición, así que sin
  // referencia quedaba una raya corta flotando sola en mitad de la nada.
  const ruleY = textBottom + h * 0.03;

  if (conReferencia) {
    ctx.save();
    ctx.strokeStyle = bg.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(2, w * 0.003);
    ctx.beginPath();
    ctx.moveTo(w / 2 - w * 0.09, ruleY);
    ctx.lineTo(w / 2 + w * 0.09, ruleY);
    ctx.stroke();
    ctx.restore();

    const refSize = Math.round(w * 0.046);
    ctx.save();
    ctx.font = `700 ${refSize}px ${FONT_FAMILY}`;
    ctx.fillStyle = bg.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(reference, w / 2, ruleY + refSize * 1.55);

    if (versionName) {
      const versionSize = Math.round(w * 0.028);
      ctx.font = `italic 400 ${versionSize}px ${FONT_FAMILY}`;
      ctx.globalAlpha = 0.72;
      ctx.fillText(versionName, w / 2, ruleY + refSize * 1.55 + versionSize * 1.9);
    }
    ctx.restore();
  } else if (conFirma) {
    // La firma de un texto propio NO lleva filete ni va en el acento: no es una
    // referencia, es quien lo dice. Más pequeña y en la tinta, para que no
    // compita con la frase.
    const firmaSize = Math.round(w * 0.034);
    ctx.save();
    ctx.font = `italic 400 ${firmaSize}px ${FONT_FAMILY}`;
    ctx.fillStyle = bg.ink;
    ctx.globalAlpha = 0.68;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`— ${String(autor).trim()}`, w / 2, ruleY + firmaSize * 1.4);
    ctx.restore();
  }

  // Marca de agua, abajo a la DERECHA.
  //
  // Estaba centrada y se movió el 15 sep 2026. En un estado de WhatsApp, el
  // centro inferior es donde caen los controles de la propia aplicación y donde
  // mira el pulgar para pasar al siguiente: la marca quedaba tapada justo en la
  // pantalla para la que se hizo la imagen. En la esquina se ve entera.
  //
  // Hereda la tinta del fondo, así que se lee sobre los nueve sin comprobarlo
  // a mano, y va al 60 % para que acompañe al versículo en vez de competir.
  const footerSize = Math.round(w * 0.026);
  ctx.save();
  ctx.font = `600 ${footerSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = bg.ink;
  ctx.globalAlpha = 0.6;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(footer, w - padding, h - padding * 0.55);
  ctx.restore();

  return format;
};

// ── Exportar y compartir ────────────────────────────────

export const canvasToBlob = (canvas) =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('canvas_to_blob_failed'));
    }, 'image/png');
  });

export const buildFileName = (reference) => {
  const slug =
    String(reference || 'versiculo')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'versiculo';

  // Se corta a 40 y por un guion, nunca a mitad de palabra. Con una referencia
  // («Ioan 3:16») esto no entra nunca; entra desde que se puede sembrar con un
  // TEXTO PROPIO, que puede ser una frase entera y dejaría un nombre de fichero
  // de doscientos caracteres en la galería del teléfono.
  if (slug.length <= 40) return `robible-${slug}.png`;
  const corto = slug.slice(0, 40);
  const guion = corto.lastIndexOf('-');
  return `robible-${guion > 10 ? corto.slice(0, guion) : corto}.png`;
};

/**
 * Comparte la imagen con la hoja nativa del sistema (la que ofrece "Estado de
 * WhatsApp" en el móvil). Devuelve el canal usado para que la UI ajuste el aviso.
 *
 * @returns {Promise<'shared'|'cancelled'|'downloaded'>}
 */
export const shareVerseImage = async (blob, { reference, text = '', contenido = '' }) => {
  // `text` es lo que acompaña a la imagen en la hoja nativa y `contenido` es lo
  // que dice la imagen. Son distintos y hacen falta los dos: el nombre del
  // fichero se siembra con el CONTENIDO, porque sin referencia todos los textos
  // propios caerían en el mismo `robible-versiculo.png` y se pisarían unos a
  // otros en la galería del teléfono.
  const fileName = buildFileName(reference || contenido);
  const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'image/png' }) : null;

  // navigator.share con ficheros solo existe en móvil (y en Safari/Chrome
  // recientes). canShare es la única comprobación fiable: hay navegadores con
  // navigator.share que rechazan los ficheros.
  if (file && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      // AbortError = el usuario cerró la hoja de compartir. No es un fallo.
      if (e?.name === 'AbortError') return 'cancelled';
      // Cualquier otro error cae a la descarga.
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Dar tiempo a que el navegador arranque la descarga antes de revocar.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
};
