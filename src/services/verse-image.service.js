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
  // ── Y los siguientes, además, SE MUEVEN en la proyección ───────────────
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
    // Orilla del mar: olas suaves rompiendo en la arena, con palmeras.
    //
    // Sustituye a `sand` —«el marrón clarito»— y no es su degradado con otro
    // color: lo que se pidió es una POSTAL. Y lo que la separa de `water`, que
    // ya existía, es exactamente lo que le hacía falta: `water` es agua abierta
    // sin costa, y aquí hay ORILLA.
    //
    // ── UN DUEÑO POR MOTIVO ───────────────────────────────────────────────
    // Éste es el primer fondo animado en el que el `swatch` y las capas de
    // `ProjectionSurface` NO pintan nunca lo mismo, y conviene saber por qué:
    // `water` lleva sus crestas en los dos sitios y se le ve —dos olas
    // paralelas que se separan al deslizarse la capa de encima, porque el
    // `swatch` mide el ancho de la PANTALLA y la capa animada el 128 % de
    // ella—. Aquí la regla es: lo que se mueve vive SÓLO en su capa animada;
    // lo que no se mueve vive SÓLO en el fondo del div. La suma de los dos es
    // lo que pinta el canvas con t = 0, que es el invariante que importa.
    //
    // Consecuencia práctica: de este fondo, el `swatch` sólo lleva el sol y el
    // degradado cielo+mar. La arena, las crestas, la espuma y las palmeras las
    // genera `capasDeOrilla()` desde las MISMAS funciones que usa el pintor, y
    // las reparte `backgroundCss` (ver allí). No hay ni un data URI escrito a
    // mano en este fondo, ni en el catálogo ni en la hoja de estilos.
    key: 'shore',
    style: 'shore',
    animado: 'shore',
    // El cielo, de arriba al horizonte. Acaba cálido y casi blanco: es la misma
    // luz que hace que la arena sea «blanca un poco dorada», y es lo que recorta
    // el horizonte contra el agua sin necesidad de dibujarle una raya.
    stops: ['#74BFDA', '#AFDCE9', '#F0E9D9'],
    // El mar, del horizonte a la orilla. Se ACLARA al acercarse, al revés que
    // `water`, que es agua profunda: aquí se mira desde la arena y lo que hay
    // delante es un palmo de agua sobre fondo claro.
    //
    // El primero se aclaró de `#4A9FAE` a `#5FB0BE` después de medirlo, y no es
    // cosmética: el TRONCO de la palmera cruza esta banda, y en el móvil a
    // scroll la lámina ocupa todo el ancho, así que el versículo se escribe
    // encima. Con el azul de antes, tinta contra tronco-sobre-agua daba 2,94:1,
    // por debajo del suelo de 3:1 de texto grande. Con éste, 3,39:1. Y de paso
    // la tinta sobre el agua pelada sube de 4,80 a 5,90.
    sea: ['#5FB0BE', '#7FC8CB', '#A6E0D6'],
    foam: '#FFFFFF',
    // La arena: dorada junto al agua y casi blanca a los pies, que es como se ve
    // de verdad (lo seco refleja más). Aquí caen la referencia, el nombre de la
    // versión y la marca.
    sand: ['#EADCBB', '#F8F1E1'],
    // Las palmeras, a media tinta y NO en silueta maciza. Ver `dibujarPalmera`:
    // lo que las hace reconocibles es la forma de la copa, no lo oscuras que
    // sean, y una silueta negra deja el versículo a 2,4:1 cuando lo cruza.
    palm: '#123A34',
    // El velo cálido del sol, alto y a la derecha. Es el `glow` de siempre y
    // aquí sí lo usa el pintor: vive en el cielo, lejos de la banda del texto.
    glow: 'rgba(255, 244, 216, 0.55)',
    // ── Tinta OSCURA, igual que `clouds` y por el mismo motivo ────────────
    // Una playa de día es clara en las CUATRO bandas: cielo pálido, agua
    // turquesa, espuma blanca y arena casi blanca. Con tinta blanca, la marca
    // `robible.com` —abajo a la derecha, sobre la arena— desaparecería sin
    // dejar ningún síntoma, y es toda la publicidad que lleva la aplicación
    // (trampa 94); la referencia y la versión caen en esa misma zona. Medido
    // contra los nueve colores de la escena, lo peor son 5,90:1 (el agua del
    // horizonte) frente a los 4,5:1 de AA; con blanco serían 3,0:1 sobre el
    // agua de la orilla y 1,1:1 sobre la arena.
    ink: '#0A2C38',
    accent: 'rgba(10, 44, 56, 0.86)',
    // Lo único que queda escrito a mano, y los dos porcentajes salen de
    // HORIZONTE (0,25) y ORILLA (0,645), que están más abajo en este fichero:
    // si se tocan allí hay que tocarlos aquí. Lo vigila un test.
    //
    //   1. El velo del sol. Elipse y no círculo porque en CSS no hay otra
    //      forma; al 52 %×29 % del encuadre vertical es exactamente el círculo
    //      de 0,52w que pinta el canvas.
    //   2. El cielo y el mar, en UN solo degradado con parada dura en el
    //      horizonte. El horizonte sí puede ser una recta perfecta: lo es de
    //      verdad. La que no puede serlo —y por eso se genera con una curva— es
    //      la línea de agua.
    swatch:
      'radial-gradient(ellipse 52% 29% at 74% 2%, rgba(255, 244, 216, 0.55) 0%, rgba(0, 0, 0, 0) 100%),' +
      'linear-gradient(180deg, #74BFDA 0%, #AFDCE9 12.5%, #F0E9D9 25%, #5FB0BE 25%, #7FC8CB 44.75%, #A6E0D6 64.5%)',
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

  {
    // Noche en el desierto bajo el claro de luna.
    //
    // Sustituye a `dawn` —«el naranja que no me gusta»—. Lo que lo hace «bajo el
    // claro de luna» y no «de noche» es LA SOMBRA: una silueta de cactus contra
    // un cielo estrellado es una noche cualquiera; en cuanto cada cactus tira su
    // sombra —hacia el espectador y al lado contrario de la luna— hay una fuente
    // de luz y la escena tiene hora. Por eso la sombra no es un adorno que se
    // pueda quitar si molesta: es el motivo de este fondo, y es lo que el
    // propietario nombró al pedirlo.
    key: 'desert',
    style: 'desert',
    animado: 'desert',
    // De arriba abajo: casi negro en el cenit y azul lavado de luna al llegar
    // al horizonte, que es como se ve un cielo de verdad (el mismo criterio que
    // `clouds`, y por eso el degradado es VERTICAL y no en diagonal). La última
    // parada es LA MÁS CLARA DE LA ESCENA a propósito: es lo único contra lo
    // que se recorta la arena, y con ella casi igual de clara el horizonte
    // sencillamente no existe — el escalón son 12,6 L*, que es lo que sobrevive
    // a un proyector de iglesia y al submuestreo de croma de un estado.
    stops: ['#0A1224', '#152743', '#2E4A72'],
    // El claro de luna ancho. Sale por `glow` y no escrito a mano porque el
    // pintor lo usa igual que `pintarDegradado` usa el suyo.
    glow: 'rgba(206, 224, 255, 0.22)',
    ink: '#EEF2FB',
    accent: 'rgba(198, 216, 248, 0.92)',

    // ── Los colores propios de la escena ──────────────────────────────────
    // Están AQUÍ y en ningún otro sitio: los tres generadores de SVG los leen
    // de `getBackground('desert')`, no de una copia. Es la lección de Orión
    // llevada un paso más allá — allí se comparte la geometría y aquí también
    // el color, que es lo que se habría acabado tocando en un solo motor.

    // El disco: marfil, NO blanco puro. Una luna llena de verdad tira a gris
    // cálido, y en un proyector el blanco puro se desborda y deja un halo
    // cuadrado de compresión alrededor.
    luna: '#F4F1E6',
    maresColor: '#D7D1BE',
    // Las siluetas, casi negras y NUNCA más claras que la arena que pisan: es
    // lo que garantiza que el texto —que aquí va en tinta clara— gane contraste
    // al cruzarlas en vez de perderlo (17,6:1 sobre la silueta contra 12,8:1
    // sobre la arena).
    silueta: '#070B14',
    // El filo frío del canto del cactus que mira a la luna.
    luzLuna: '#CFE2FF',
    // Y el filo CÁLIDO de la cresta de la duna. Son dos colores de luz y no
    // uno: una cara vertical recibe sobre todo luz del cielo (azul) y una cara
    // rasante recibe el reflejo de la propia arena (ámbar). Es además lo único
    // que dice «desierto» en una escena por lo demás azul — la arena NO es
    // ocre, que es justo lo que se acaba de retirar del catálogo, y de noche
    // tampoco sería cierto: la luna es luz solar reflejada y el ojo la ve en
    // escotópica, así que el efecto Purkinje lo tira todo hacia el azul.
    luzArena: '#D8C9AE',
    // La arena, en un solo plano con tres paradas: cálida donde la luna la
    // alumbra de frente (lejos), neutra en medio, y fría-oscura en el primer
    // plano, que ya sólo recibe luz del cielo.
    arena: ['#2F2D29', '#2A2A2E', '#15161C'],
    // Los dos dibujos en CSS, como GETTERS y no como valores. Se evalúan al
    // acceder, así que todo el desierto —tablas, generadores y pintor— puede
    // vivir detrás del catálogo, junto a `orionSvg`, en vez de doscientas
    // líneas por delante de la lista que es a lo que todo el mundo entra a
    // mirar. `capasDeDesierto` memoriza las dos.
    //
    // `swatch` es la pantalla completa y `muestra` el cuadrado de 44 px del
    // selector, y NO son el mismo dibujo reducido: a 44 px el disco de la luna
    // mediría 0,8 px de radio y el tronco del saguaro 2 px, o sea que la
    // pastilla quedaría en un degradado azul con dos motas —exactamente el
    // fallo que `swatch` existe para impedir—. Es el mismo recurso que ya usa
    // `milkyway` con su miniatura incrustada.
    get swatch() {
      return capasDeDesierto(false);
    },
    get muestra() {
      return capasDeDesierto(true);
    },
  },

  // ── Y estos dos son FOTOGRAFÍAS, que es otra cosa ──────────────────────
  //
  // Todos los de arriba se dibujan con código y existen desde el primer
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
    // el panel, y hay una muestra de 44 px por fondo en él. `backgroundCss` usa
    // esto para la muestra y la foto de verdad para la pantalla completa.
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

  // Un fondo con dibujo propio también puede necesitar una reducción distinta
  // para el cuadrado de 44 px: la de la pantalla completa, encogida cuarenta
  // veces, deja el motivo en subpíxeles. Lo mismo que ya hacía `bg.src` con su
  // miniatura, pero para los que no son foto — el desierto es el primero.
  const propio = (muestra && bg.muestra) || bg.swatch;
  const capas = propio
    ? [propio]
    : [
        // Los dos círculos tipo bokeh, en la tinta del fondo y al 7 %.
        `radial-gradient(ellipse 24% 18% at 86% 16%, ${conAlfa(bg.ink, 0.07)} 0%, rgba(0,0,0,0) 72%)`,
        `radial-gradient(ellipse 32% 24% at 12% 82%, ${conAlfa(bg.ink, 0.07)} 0%, rgba(0,0,0,0) 72%)`,
        // El halo de luz arriba a la izquierda.
        `radial-gradient(ellipse 90% 72% at 24% 20%, ${bg.glow} 0%, rgba(0,0,0,0) 70%)`,
        `linear-gradient(150deg, ${bg.stops.join(', ')})`,
      ];

  // La orilla reparte sus motivos entre los dos motores en vez de duplicarlos:
  // lo que se mueve vive SÓLO en su capa animada y lo que no, sólo aquí. Es la
  // regla que `water` no sigue, y se le ve — sus crestas están en el `swatch` y
  // en su `::before` a escalas horizontales distintas, así que cada ola es una
  // pareja de líneas que se separa al deslizarse.
  if (bg.style === 'shore') {
    const orilla = capasDeOrilla();
    // La arena va SIEMPRE: es estática, y el fondo del div es su sitio en los
    // dos tamaños.
    capas.unshift(orilla.arena);
    // Las otras tres, sólo en la MUESTRA. A pantalla completa las pintan sus
    // capas animadas, y pintarlas también aquí es la orilla doble y la palmera
    // doble. En la muestra no hay animación ninguna, así que sin esto el
    // selector y la rejilla de `/proiectie-biserici` —donde la vista previa
    // mide 4,5 rem, en una página pública e indexada— anunciarían «Orilla con
    // palmeras» con una playa sin una sola palmera.
    //
    // El orden es el mismo que en la pantalla, de arriba abajo: palmeras,
    // espuma, crestas. Allí lo fija el apilado (`.palmeras` lleva `z-index: 1`,
    // y entre las dos pseudo manda `::after`).
    if (muestra) capas.unshift(orilla.palmeras, orilla.espuma, orilla.crestas);
  }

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

/**
 * Un SVG convertido en `url("data:…")` para un `background-image`.
 *
 * Los tres caracteres que un data URI dentro de un `url()` de CSS no puede
 * llevar en crudo. `#` es el peor: sin escapar, el navegador lo toma por el
 * principio de un fragmento y se come el SVG desde el primer color — o sea el
 * dibujo entero, y sin un solo error.
 *
 * Está en UN sitio para los cuatro generadores (Orión, la luna, los cactus, la
 * arena y las cuatro capas de la orilla) justamente para que el quinto no se
 * olvide de uno de los tres. Dentro de los SVG se escribe `url(#x)` con la
 * almohadilla normal y corriente y el helper la escapa: mezclar `%23` a mano
 * con el reemplazo automático es la combinación más fácil de romper.
 */
const comoDataUri = (svg) =>
  `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23')}")`;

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

  return comoDataUri(svg);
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
 * Pinta las fugaces de una tabla.
 *
 * El dibujo es común y la coreografía no: cada cielo trae la suya, porque por
 * dónde puede cruzar una fugaz depende de qué más hay en ese cielo. La nebulosa
 * las manda casi todas por arriba a la derecha; en el desierto eso es justo
 * donde está la luna, y una fugaz saliendo del halo no se lee como una fugaz,
 * se lee como un defecto.
 */
const pintarFugaces = (ctx, bg, w, h, t, tabla, unidad) => {
  // Nunca en la imagen fija: ver el comentario de `FUGACES`. Una fugaz
  // congelada es una raya blanca cruzando la foto.
  if (!t) return;

  // Y nada de tocar el contexto si no hay ninguna cayendo, que es lo que pasa
  // en la mayor parte del clip. No es sólo ahorro: un `save()`/`restore()` que
  // no dibuja nada hace que el último fotograma deje un rastro distinto del
  // primero, y entonces «el bucle cierra» deja de poder comprobarse sin
  // renderizar. Lo vigila un test.
  const cayendo = tabla.filter((f) => {
    const p = (t - f.t0) / f.dura;
    return p >= 0 && p <= 1;
  });
  if (!cayendo.length) return;

  ctx.save();
  ctx.lineCap = 'round';
  cayendo.forEach((f) => {
    const p = (t - f.t0) / f.dura;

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
  pintarFugaces(ctx, bg, w, h, t, FUGACES, unidad);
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

// ── Orilla: las dos fronteras del encuadre ──────────────────────────────────
//
// En fracciones del ALTO, y las dos están puestas contra la banda del texto
// (0,27h–0,72h en vertical, 0,30h–0,70h en cuadrado), no a ojo:
//
//   HORIZONTE 0,25   por ENCIMA de la caja del texto. Es la única línea recta
//                    del dibujo y cruzando el versículo habría salido una raya
//                    por mitad de la primera línea. Estuvo en 0,215 y se SUBIÓ
//                    hasta aquí por una razón medida: la fronda más baja de la
//                    palmera izquierda llegaba a 0,244h y se metía en el agua,
//                    que es la banda más oscura del encuadre — tinta contra
//                    palmera-sobre-agua daba 2,94:1, por debajo del suelo de
//                    3:1. Con el horizonte en 0,25 la copa entera vive sobre el
//                    CIELO en los tres encuadres (medido: 0,030h–0,217h).
//   ORILLA    0,645  justo por DEBAJO del texto. La espuma rompiendo es lo que
//                    dice «orilla» y no «agua abierta», así que tiene que
//                    verse; y entre el final del texto y la referencia es el
//                    único sitio donde cabe. Debajo queda la arena entera para
//                    la referencia, la versión y la marca, que es de donde sale
//                    el argumento de la tinta oscura.
//                    Bajó de 0,70 a 0,645 al medir la lámina de espuma ENTERA:
//                    línea de agua (±0,016) + lengua (hasta 0,028) + la subida
//                    de la ola (0,030) son 0,073h de banda, y con 0,70 el filo
//                    de abajo llegaba a 0,738h, o sea por encima del filete
//                    (`ruleY` es 0,75h en vertical y 0,73h en CUADRADO) y
//                    rozando la referencia. Con 0,645 el máximo es 0,718h.
const HORIZONTE = 0.25;
const ORILLA = 0.645;

/** Cuánto baja la lámina de espuma por la arena, en fracciones del alto. */
const SUBIDA = 0.03;

// Las capas que SE DESLIZAN de lado miden el 128 % de la pantalla, para que al
// moverse no entre su extremo en cuadro. Eso cambia la escala horizontal del
// dibujo, y es exactamente lo que se le ve a `water`: su `swatch` mide un ancho
// de pantalla y su capa animada 1,9, así que la misma ola sale con dos
// longitudes de onda distintas. Aquí las curvas se muestrean a través de
// `aPantalla`, que convierte la coordenada de la capa en la de la PANTALLA — y
// entonces el canvas y el CSS en reposo coinciden al sexto decimal.
const ANCHO_CAPA = 1.28;
const aPantalla = (t) => t * ANCHO_CAPA - (ANCHO_CAPA - 1) / 2;

/**
 * La línea de agua: dónde el mar deja la arena al descubierto. `u` es la
 * fracción del ANCHO de la pantalla; devuelve una fracción del alto.
 *
 * **No depende de `t`, y eso no es una simplificación.** Lo que se mueve en una
 * playa es la lámina de espuma bajando y subiendo por la arena mojada; la
 * frontera entre el agua y la arena se queda donde está durante varias olas. Y
 * además es lo que hace posible que el fondo quieto del div —que lleva esta
 * frontera dibujada en la capa de arena— y la lámina animada de encima sean el
 * mismo dibujo: si la frontera se moviera, en la proyección habría DOS orillas.
 * Por lo mismo la espuma del CSS NO se desplaza de lado (sólo baja y sube): un
 * deslizamiento lateral la sacaría de la línea de agua que lleva debajo.
 *
 * Dos senos de frecuencias inconmensurables y ningún periodo exacto: una
 * senoide pura se reconoce como dibujo, que es lo mismo que el CSS de `water`
 * consigue con curvas escritas a mano.
 */
const lineaDeAgua = (u) =>
  ORILLA + Math.sin(u * Math.PI * 2 * 1.4 + 0.6) * 0.011 + Math.sin(u * Math.PI * 2 * 3.3 + 2.2) * 0.005;

/**
 * El filo de abajo de la espuma, festoneado: son las lenguas de agua sobre la
 * arena, y es lo que distingue una lámina de espuma de una franja blanca.
 */
const lenguaDeEspuma = (u) => 0.022 + Math.sin(u * Math.PI * 2 * 4.6 + 1.1) * 0.006;

/**
 * El vaivén de la ola, de 0 (retirada) a 1 (la lámina en lo más bajo de la
 * arena). Vale 0 en t = 0 y en t = 1, así que el bucle cierra y la imagen fija
 * sale con la espuma en reposo.
 *
 * **Es ASIMÉTRICA a propósito**: sube deprisa (el 32 % del ciclo) y drena
 * despacio, que es lo que hace una ola de verdad. Un seno simétrico con
 * `alternate` no es una ola, es un péndulo: se ve ir y volver por el mismo
 * camino y a la misma velocidad mientras se lee el mismo versículo. Y además
 * así el reposo cae en un EXTREMO del recorrido y no en el medio, que es lo que
 * permite acotar la lámina contra el filete.
 *
 * La derivada es cero en los dos extremos y en el pico, así que no hay ni salto
 * de bucle ni cambio brusco de ritmo.
 */
const vaivenDeOla = (t) => {
  const u = ((t % 1) + 1) % 1;
  const p = u < 0.32 ? u / 0.32 : (1 - u) / 0.68;
  return (1 - Math.cos(Math.PI * p)) / 2;
};

/**
 * Las crestas: bandas de luz tumbadas sobre el agua, no olas con cara. Desde la
 * arena, un mar en calma se lee como líneas paralelas a la orilla que se van
 * juntando hacia el horizonte.
 *
 * Van MUY tenues (0,10–0,19 de blanco) a propósito — son textura del agua, y lo
 * que costó a `rays` y a `arcs` su sitio en el catálogo fue disputarle la
 * atención al versículo en una pantalla de diez metros. Caen justo detrás del
 * texto, así que ACLARAN el fondo: con la tinta oscura eso juega a favor.
 *
 * Las cuatro alturas están medidas contra las dos fronteras: con el grosor, la
 * amplitud y el recorrido de la animación, la banda ocupa 0,289h–0,619h, o sea
 * 0,039h por debajo del horizonte y 0,010h por encima de lo más alto que llega
 * la línea de agua. Ni asoman al cielo ni pisan la arena.
 *
 * `vueltas` es cuántas vueltas ENTERAS da la fase a lo largo del clip —enteras
 * para que el bucle cierre, y distintas por capa para que el mar no se mueva en
 * bloque, que es lo que parece una imagen arrastrada—.
 */
const CRESTAS = [
  { y: 0.3, amp: 0.004, ciclos: 5.5, grosor: 0.011, a: 0.1, vueltas: 3 },
  { y: 0.39, amp: 0.006, ciclos: 4.3, grosor: 0.015, a: 0.13, vueltas: 2 },
  { y: 0.48, amp: 0.009, ciclos: 3.1, grosor: 0.02, a: 0.16, vueltas: 2 },
  { y: 0.57, amp: 0.012, ciclos: 2.3, grosor: 0.027, a: 0.19, vueltas: 1 },
];

// Dos ondas de frecuencias inconmensurables: una sola senoide se reconoce como
// dibujo. Comparten fase, así que las dos vuelven al punto de partida en t = 1.
const alturaDeCresta = (c, u, fase = 0) =>
  c.y +
  Math.sin(u * Math.PI * 2 * c.ciclos + fase) * c.amp +
  Math.sin(u * Math.PI * 2 * c.ciclos * 1.73 + fase + 2.1) * c.amp * 0.45;

// ── Palmeras ────────────────────────────────────────────────────────────────
//
// El contorno de una palmera se dibuja DOS veces —el canvas con
// `quadraticCurveTo` y la proyección con una `Q` dentro de un SVG— y por eso
// sale de una sola tabla, igual que Orión. Escrito a mano en los dos sitios, la
// primera vez que alguien corrigiera una hoja la imagen compartida y la pantalla
// de la iglesia dejarían de enseñar la misma palmera, y nadie lo vería hasta el
// culto.
//
// Todo va en unidades de la ALTURA de la palmera, nunca del lienzo: así la
// figura no se deforma al pasar del estado de WhatsApp (9:16) a la pantalla de
// la iglesia (16:9). Es el mismo problema que resolvió `ORION_RATIO`.
const PALMERA = {
  // Cuánto se va la copa sobre el pie. Es PEQUEÑA —0,035— y no por timidez de
  // dibujante: es lo que mantiene el tronco entero FUERA de la columna de texto
  // en los tres encuadres. Medido con esta tabla: el tronco ocupa 0,005w–0,095w
  // en vertical, 0,003w–0,054w en cuadrado y 0,001w–0,030w en apaisado, contra
  // una columna que empieza en 0,11w. Con la inclinación de 0,11 que tenía
  // antes, el cuello entraba en la columna y el versículo cruzaba el tronco
  // sobre el agua, que es el peor par de color de la escena.
  inclinacion: 0.035,
  // La comba del tronco: sin ella es un poste. NEGATIVA, o sea hacia el borde de
  // la pantalla: así el tronco se aleja de la columna de texto en vez de
  // acercarse, y de paso es como se planta una palmera en el canto de una foto.
  arco: -0.045,
  pie: 0.021, // medio grueso abajo…
  cuello: 0.008, // …y en la copa. Un cocotero mide 0,02 de su alto: es el real
  // Cada hoja: por dónde sale (0 = al este, −90 = arriba), cuánto mide y cuánto
  // cae la punta. Las dos últimas son las viejas, cortas y colgando.
  //
  // `largo` ronda 0,19 y NO 0,4, que es lo primero que uno escribe: la copa de
  // un cocotero mide un tercio de su alto. Con hojas de 0,4 la copa ocupaba 591
  // px de un lienzo de 1080 de ancho y se comía media imagen.
  //
  // Subió de 0,17 a 0,19 (y la caída de las dos bajas bajó de 0,06 a 0,045) por
  // el encuadre APAISADO, que es el de la iglesia: como todo cuelga del alto y
  // la proporción cambia de 0,5625 a 1,778, la copa pasa de ocupar el 52,9 % del
  // ancho en vertical al 16,7 % en 16:9. Con las hojas cortas eran el 12,3 %. No
  // se puede arreglar agrandando la palmera —ya mide 0,76 del alto, y crecer le
  // mete la copa en el versículo—, así que lo que se agranda es la COPA, que es
  // la parte que se reconoce.
  frondas: [
    { ang: -176, largo: 0.19, caida: 0.055 },
    { ang: -142, largo: 0.21, caida: 0.065 },
    { ang: -110, largo: 0.18, caida: 0.04 },
    { ang: -80, largo: 0.17, caida: 0.03 },
    { ang: -50, largo: 0.2, caida: 0.055 },
    { ang: -16, largo: 0.21, caida: 0.07 },
    { ang: 18, largo: 0.12, caida: 0.045 },
    { ang: 162, largo: 0.11, caida: 0.045 },
  ],
};

// Dónde se plantan y cuánto miden, en fracciones del ALTO del lienzo — también
// `margen`, que es lo que separa el pie del borde de la pantalla. En fracciones
// del alto y no del ancho a propósito: es lo que permite que el CSS clave el pie
// en el mismo sitio metiendo ese margen dentro del `viewBox` (ver
// `palmerasSvg`).
//
// Las dos alturas y las dos líneas de plantado son distintas para que no
// parezcan la misma palmera reflejada, y las dos cumplen la condición que de
// verdad manda: `y − 0,92 · alto < HORIZONTE`, o sea que la fronda más baja se
// quede sobre el cielo. Medido: la copa izquierda ocupa 0,030h–0,202h y la
// derecha 0,059h–0,217h, iguales en los tres encuadres.
const PALMERAS = [
  { borde: 'izq', margen: 0.022, y: 0.9, alto: 0.76, lado: 1, a: 0.42 },
  { borde: 'der', margen: 0.016, y: 0.86, alto: 0.7, lado: -1, a: 0.36 },
];

/** Cizalla máxima del viento: medio grado. `tan` porque es lo que hace `skewX`. */
const CIZALLA = Math.tan((0.55 * Math.PI) / 180);

/**
 * Los puntos de una hoja, relativos a la copa y en unidades de la altura de la
 * palmera. Devuelve los dos controles y la punta para que el canvas y el SVG
 * dibujen exactamente la misma hoja con la misma curva.
 *
 * La hoja es una lente: se va por un lado del nervio y se vuelve por el otro.
 * El control va por ENCIMA de la cuerda, que es lo que hace que la hoja suba
 * y después caiga — sin eso las ocho salen rectas y la copa es una estrella de
 * mar.
 */
const puntosDeFronda = (f, lado) => {
  const rad = (f.ang * Math.PI) / 180;
  const px = Math.cos(rad) * f.largo * lado;
  const py = Math.sin(rad) * f.largo + f.caida;
  const mx = px * 0.52;
  const my = py * 0.52 - f.largo * 0.34;
  const n = Math.hypot(px, py) || 1;
  const ancho = f.largo * 0.16;
  return {
    c1: [mx - (py / n) * ancho, my + (px / n) * ancho],
    punta: [px, py],
    c2: [mx + (py / n) * ancho, my - (px / n) * ancho],
  };
};

/** Los siete puntos del tronco, en unidades de la altura de la palmera. */
const puntosDeTronco = (lado) => {
  const copa = [PALMERA.inclinacion * lado, -1];
  const ctrl = [PALMERA.inclinacion * lado * 0.35 + PALMERA.arco * lado, -0.55];
  return {
    copa,
    pieA: [-PALMERA.pie * lado, 0],
    ctrlA: [ctrl[0] - PALMERA.cuello * lado, ctrl[1]],
    cuelloA: [copa[0] - PALMERA.cuello * lado, copa[1]],
    cuelloB: [copa[0] + PALMERA.cuello * lado, copa[1]],
    ctrlB: [ctrl[0] + PALMERA.pie * 0.5 * lado, ctrl[1]],
    pieB: [PALMERA.pie * lado, 0],
  };
};

/**
 * Hasta dónde llega una palmera, en unidades de su altura y respecto al pie.
 *
 * Se mide sobre los puntos de CONTROL y no sobre la curva: una curva cuadrática
 * no se sale nunca de la envolvente de sus controles, así que la caja sale
 * holgada por el lado seguro, que es el que importa — con una caja corta, el
 * `viewBox` del SVG le cortaría una hoja a la palmera de la proyección y en la
 * imagen compartida seguiría entera.
 *
 * Mide también los controles DEL TRONCO, y eso hace falta desde que `arco` es
 * negativo: la comba se va más allá de `pie`, así que con la caja medida sólo
 * sobre la copa el SVG le recortaría la curva al tronco.
 */
const extremosDePalmera = (lado) => {
  const T = puntosDeTronco(lado);
  let x0 = Math.min(0, T.copa[0]) - PALMERA.pie;
  let x1 = Math.max(0, T.copa[0]) + PALMERA.pie;
  let y0 = T.copa[1];
  for (const q of [T.pieA, T.ctrlA, T.cuelloA, T.cuelloB, T.ctrlB, T.pieB]) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
  }
  for (const f of PALMERA.frondas) {
    const { c1, punta, c2 } = puntosDeFronda(f, lado);
    for (const q of [c1, punta, c2]) {
      x0 = Math.min(x0, T.copa[0] + q[0]);
      x1 = Math.max(x1, T.copa[0] + q[0]);
      y0 = Math.min(y0, T.copa[1] + q[1]);
    }
  }
  return { x0, x1, y0 };
};

/**
 * Una palmera, a media tinta y recortada por el borde del lienzo.
 *
 * **Va al 42 %/36 % y no en silueta maciza, y eso decide todo el dibujo.** Lo
 * que la hace reconocible es la FORMA de la copa, no lo oscura que sea. Al 42 %
 * sobre el cielo deja 3,83:1 contra la tinta en su peor punto —el azul de
 * arriba, donde llega la hoja más alta— y 4,63:1 sobre el resto del cielo; en
 * silueta negra baja a 2,4:1 y el texto que la cruce deja de leerse. El suelo
 * que se respeta es el de TEXTO GRANDE (3:1), que es lo que es un versículo a
 * 78 px en la imagen y a varios centímetros en el proyector; el mismo criterio
 * con el que `olive` se queda en 4,29 contra su parada más oscura.
 *
 * `cizalla` es el viento: desplaza en horizontal en proporción a lo que cada
 * punto se levanta del SUELO DE LA PANTALLA, no de la base de la palmera. Es
 * exactamente lo que hace el `skewX` con `transform-origin: 50% 100%` de la
 * proyección, así que el pie se queda clavado en la arena y lo que se mece es la
 * copa. Con una rotación se movería también el pie y se le vería deslizarse.
 */
const dibujarPalmera = (ctx, p, w, h, color, cizalla) => {
  const u = h * p.alto;
  const bx = p.borde === 'izq' ? h * p.margen : w - h * p.margen;
  const by = h * p.y;
  const T = puntosDeTronco(p.lado);

  // De unidades de palmera a píxeles del lienzo, con la cizalla aplicada.
  const q = (lx, ly) => {
    const y = by + ly * u;
    return [bx + lx * u + (y - h) * cizalla, y];
  };

  ctx.save();
  ctx.fillStyle = color;

  // El tronco: dos curvas, una por lado, que se estrechan hacia la copa.
  ctx.beginPath();
  ctx.moveTo(...q(...T.pieA));
  ctx.quadraticCurveTo(...q(...T.ctrlA), ...q(...T.cuelloA));
  ctx.lineTo(...q(...T.cuelloB));
  ctx.quadraticCurveTo(...q(...T.ctrlB), ...q(...T.pieB));
  ctx.closePath();
  ctx.fill();

  // Y las ocho hojas, cada una una lente que sale de la copa y vuelve a ella.
  for (const f of PALMERA.frondas) {
    const { c1, punta, c2 } = puntosDeFronda(f, p.lado);
    const d = (v) => q(T.copa[0] + v[0], T.copa[1] + v[1]);
    ctx.beginPath();
    ctx.moveTo(...q(...T.copa));
    ctx.quadraticCurveTo(...d(c1), ...d(punta));
    ctx.quadraticCurveTo(...d(c2), ...q(...T.copa));
    ctx.fill();
  }

  ctx.restore();
};

// ── De las curvas al SVG ────────────────────────────────────────────────────
//
// Las cuatro capas de CSS de este fondo se GENERAN desde las funciones de
// arriba, no se escriben a mano. Es el camino de `orionSvg()` llevado al final:
// allí la constelación tenía dos dueños posibles y se dejó uno; aquí son cuatro
// motivos, cada uno con su curva, y escribirlos en un data URI de novecientos
// caracteres era garantizar que un día la imagen compartida y la pantalla de la
// iglesia enseñaran playas distintas.
//
// Convenio, y conviene no romperlo: el `viewBox` de estas tres capas es
// `0 0 1000 1000` y sus coordenadas son FRACCIONES DE LA PANTALLA por mil, en
// los dos ejes. Eso es lo que hace que no haya aritmética de colocación: las
// capas van a `inset: 0` y con el alto al 100 %, así que un 645 del `viewBox` es
// el 64,5 % de la pantalla y se acabó. (`palmerasSvg` es la excepción y tiene
// que serlo: su `viewBox` va en unidades de la palmera, porque la palmera no
// puede estirarse.)

/** Cuántos puntos por curva. 56 es donde deja de verse el polígono. */
const MUESTRAS_ORILLA = 56;

/**
 * Una banda rellena entre dos curvas, como camino SVG. Es el mismo relleno que
 * hace el canvas: ida por el filo de arriba y vuelta por el de abajo.
 *
 * `escalaX` convierte la coordenada de la capa en la de la pantalla, para las
 * que miden el 128 %. Las que miden el 100 % pasan la identidad.
 */
const bandaDeOrilla = (arriba, abajo, escalaX = (t) => t) => {
  const n = (v) => Math.round(v * 1000);
  let d = '';
  for (let i = 0; i <= MUESTRAS_ORILLA; i += 1) {
    const t = i / MUESTRAS_ORILLA;
    d += `${i ? 'L' : 'M'}${n(t)} ${n(arriba(escalaX(t)))}`;
  }
  for (let i = MUESTRAS_ORILLA; i >= 0; i -= 1) {
    const t = i / MUESTRAS_ORILLA;
    d += `L${n(t)} ${n(abajo(escalaX(t)))}`;
  }
  return `${d}Z`;
};

/** Envuelve un cuerpo en el `<svg>` estirable de las capas de la orilla. */
const svgDeOrilla = (cuerpo) =>
  comoDataUri(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1000 1000' preserveAspectRatio='none'>${cuerpo}</svg>`,
  );

/**
 * Las palmeras como valor de `background`, para el Modo Proyección y la Biblia
 * a scroll.
 *
 * Devuelve el valor ENTERO —imagen, anclaje y tamaño de las dos— y no sólo las
 * imágenes. Es a propósito: el sitio y el tamaño salen de la MISMA tabla que usa
 * el canvas, así que no quedan cuatro números escritos a mano en la hoja de
 * estilos que puedan separarse del dibujo.
 *
 * Lo que hace que el anclaje no dependa de la proporción de la pantalla es meter
 * el MARGEN dentro del `viewBox`: con `background-size: auto X%` el alto de la
 * imagen es un porcentaje de la pantalla y el ancho sale del `viewBox`, así que
 * un relleno de tantas unidades a la izquierda y abajo se escala con ella. Con
 * `background-position: 0% 100%` el pie cae donde lo pone el canvas, en vertical
 * y en apaisado. Es el `auto 74%` de Orión un paso más allá.
 *
 * Y el `viewBox` RECORTA —el `<svg>` exterior lleva `overflow: hidden` de
 * serie—, así que la copa que asoma por el borde sale cortada, que es justo lo
 * que hace el lienzo del canvas al llegar al suyo.
 */
const palmerasSvg = () => {
  // El color sigue viviendo en el catálogo, que es donde se busca.
  const { palm } = getBackground('shore');
  const n = (v) => Math.round(v * 1000);

  return PALMERAS.map((p) => {
    const T = puntosDeTronco(p.lado);
    const { x0, x1, y0 } = extremosDePalmera(p.lado);
    // Los márgenes, en unidades de la altura de la palmera: es lo único que el
    // `viewBox` sabe medir.
    const margen = p.margen / p.alto;
    const pie = (1 - p.y) / p.alto;

    const vx = p.borde === 'izq' ? -margen : x0 - 0.01;
    const vw = (p.borde === 'izq' ? x1 + 0.01 : margen) - vx;
    const vy = y0 - 0.01;
    const vh = pie - vy;

    const d = (v) => `${n(T.copa[0] + v[0])} ${n(T.copa[1] + v[1])}`;

    const tronco =
      `M${n(T.pieA[0])} ${n(T.pieA[1])}` +
      `Q${n(T.ctrlA[0])} ${n(T.ctrlA[1])} ${n(T.cuelloA[0])} ${n(T.cuelloA[1])}` +
      `L${n(T.cuelloB[0])} ${n(T.cuelloB[1])}` +
      `Q${n(T.ctrlB[0])} ${n(T.ctrlB[1])} ${n(T.pieB[0])} ${n(T.pieB[1])}Z`;

    const hojas = PALMERA.frondas
      .map((f) => {
        const { c1, punta, c2 } = puntosDeFronda(f, p.lado);
        return (
          `M${n(T.copa[0])} ${n(T.copa[1])}` +
          `Q${d(c1)} ${d(punta)}` +
          `Q${d(c2)} ${n(T.copa[0])} ${n(T.copa[1])}Z`
        );
      })
      .join('');

    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${n(vx)} ${n(vy)} ${n(vw)} ${n(vh)}'>` +
      `<path d='${tronco}${hojas}' fill='${palm}' fill-opacity='${p.a}'/></svg>`;
    const posicion = p.borde === 'izq' ? '0% 100%' : '100% 100%';
    return `${comoDataUri(svg)} no-repeat ${posicion} / auto ${(vh * p.alto * 100).toFixed(1)}%`;
  }).join(', ');
};

/**
 * Las cuatro capas de la orilla como valores de `background`, cada una con su
 * anclaje y su tamaño dentro.
 *
 * Quién las usa y dónde, que es lo que hace que ningún motivo se pinte dos
 * veces:
 *
 *   `arena`     SIEMPRE en el fondo del div (`backgroundCss`): es estática.
 *   `crestas`   en `.proyeccion--shore::before` a pantalla completa, y en la
 *   `espuma`    en `.proyeccion--shore::after`   MUESTRA dentro del `background`,
 *   `palmeras`  en `.palmeras`                   porque allí no hay animación.
 *
 * Se memoriza porque no depende de nada: son ~8 KB de cadenas y las pide cada
 * ventana de proyección y cada muestra del selector.
 */
let capasOrillaMemo = null;
export const capasDeOrilla = () => {
  if (capasOrillaMemo) return capasOrillaMemo;
  const bg = getBackground('shore');
  const n = (v) => Math.round(v * 1000);

  // Las crestas: cuatro bandas rellenas, idénticas a las del pintor. Deslizan de
  // lado, así que miden el 128 % y se muestrean con `aPantalla`.
  const crestas = `${svgDeOrilla(
    CRESTAS.map(
      (c) =>
        `<path d='${bandaDeOrilla(
          (u) => alturaDeCresta(c, u),
          (u) => alturaDeCresta(c, u) + c.grosor,
          aPantalla,
        )}' fill='${bg.foam}' fill-opacity='${c.a}'/>`,
    ).join(''),
  )} no-repeat 50% 0 / 128% 100%`;

  // La espuma: la lámina al 44 % y el filo de la rompiente al 72 %, que es lo
  // que hace que se vea el borde del agua y no una mancha —el mismo recurso que
  // el filo de cresta de `pintarAgua`—. El filo mide 0,0022 del alto, los mismos
  // 2,4 px del `ctx.lineWidth` del pintor a 1080.
  //
  // Al 100 % de ancho y SIN desplazamiento lateral: tiene que quedarse sobre la
  // línea de agua que lleva dibujada la arena, y un deslizamiento de lado la
  // sacaría de ella. Lo único que hace es bajar y subir.
  const espuma = `${svgDeOrilla(
    `<path d='${bandaDeOrilla(lineaDeAgua, (u) => lineaDeAgua(u) + lenguaDeEspuma(u))}' fill='${bg.foam}' fill-opacity='0.44'/>` +
      `<path d='${bandaDeOrilla(lineaDeAgua, (u) => lineaDeAgua(u) + 0.0022)}' fill='${bg.foam}' fill-opacity='0.72'/>`,
  )} no-repeat 0 0 / 100% 100%`;

  // La arena, recortada por la línea de agua, y encima el palmo de arena mojada.
  // Los dos degradados van en `userSpaceOnUse` desde ORILLA, que es exactamente
  // donde los arranca el pintor: con `objectBoundingBox` el degradado empezaría
  // en el borde del `viewBox` y la arena saldría un tono más clara en el CSS.
  //
  // Y sin NINGÚN filo blanco: el de la rompiente lo pone la espuma, que es quien
  // se mueve. Dibujado también aquí, en la proyección habría dos orillas —una
  // quieta y otra deslizándose por encima—, que es el fallo que tiene `water`.
  const arena = `${svgDeOrilla(
    `<defs><linearGradient id='a' gradientUnits='userSpaceOnUse' x1='0' y1='${n(ORILLA)}' x2='0' y2='1000'>` +
      `<stop offset='0' stop-color='${bg.sand[0]}'/><stop offset='1' stop-color='${bg.sand[1]}'/></linearGradient>` +
      `<linearGradient id='m' gradientUnits='userSpaceOnUse' x1='0' y1='${n(ORILLA)}' x2='0' y2='${n(ORILLA + 0.07)}'>` +
      `<stop offset='0' stop-color='${bg.sea[0]}' stop-opacity='.34'/>` +
      `<stop offset='1' stop-color='${bg.sea[0]}' stop-opacity='0'/></linearGradient></defs>` +
      `<path d='${bandaDeOrilla(lineaDeAgua, () => 1)}' fill='url(#a)'/>` +
      `<path d='${bandaDeOrilla(lineaDeAgua, () => ORILLA + 0.07)}' fill='url(#m)'/>`,
  )} no-repeat 0 0 / 100% 100%`;

  capasOrillaMemo = { arena, crestas, espuma, palmeras: palmerasSvg() };
  return capasOrillaMemo;
};

/**
 * Orilla del mar: olas suaves rompiendo en la arena, con palmeras.
 *
 * En la proyección se mueve (ver `ProjectionSurface`); aquí es la foto fija del
 * mismo motivo, y con `t = 0` sale exactamente lo que se ve allí con la
 * animación parada: la espuma retirada y las palmeras sin cizalla.
 *
 * El orden de pintado es el de la profundidad, de lejos a cerca: cielo, sol,
 * mar, crestas, arena, arena mojada, espuma y palmeras. Una palmera de la arena
 * está más cerca que la rompiente, así que va la última.
 */
const pintarOrilla = (ctx, bg, w, h, t = 0) => {
  const horizonte = h * HORIZONTE;
  // El mismo muestreo que `pintarAgua`: con `paso` fijo en píxeles, el coste no
  // depende del tamaño del lienzo.
  const paso = Math.max(2, w / 400);

  // ── El cielo ──────────────────────────────────────────────────────────────
  // Vertical y no en diagonal, por lo mismo que las nubes: un cielo se aclara
  // hacia el horizonte, no hacia una esquina.
  const cielo = ctx.createLinearGradient(0, 0, 0, horizonte);
  bg.stops.forEach((c, i) => cielo.addColorStop(i / (bg.stops.length - 1), c));
  ctx.fillStyle = cielo;
  ctx.fillRect(0, 0, w, horizonte + 1);

  // ── El mar ────────────────────────────────────────────────────────────────
  // Llega un poco más abajo de la orilla porque la línea de agua ondula: lo que
  // sobra lo tapa la arena, que se pinta encima y recortada por esa curva.
  const mar = ctx.createLinearGradient(0, horizonte, 0, h * ORILLA);
  bg.sea.forEach((c, i) => mar.addColorStop(i / (bg.sea.length - 1), c));
  ctx.fillStyle = mar;
  ctx.fillRect(0, horizonte, w, h * (ORILLA + 0.04) - horizonte);

  // ── El velo del sol ───────────────────────────────────────────────────────
  // Arriba y a la derecha, en el cielo: lejos de la banda del versículo, que es
  // la razón por la que `pintarAurora` reparte sus manchas por las esquinas. Y
  // sin disco ni reguero de luz sobre el agua: el reguero es vertical y caería
  // justo por mitad del texto.
  const radio = w * 0.52;
  const sol = ctx.createRadialGradient(w * 0.74, h * 0.02, 0, w * 0.74, h * 0.02, radio);
  sol.addColorStop(0, bg.glow);
  sol.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sol;
  // Sólo la caja del halo: fuera del radio el degradado ya es transparente, así
  // que pintar la lámina entera es el mismo resultado escribiendo dos millones
  // de píxeles. Da igual para una imagen; para 25 fotogramas por segundo, no.
  ctx.fillRect(w * 0.74 - radio, 0, radio * 2, h * 0.02 + radio);

  // ── Las crestas ───────────────────────────────────────────────────────────
  for (const c of CRESTAS) {
    const fase = t * Math.PI * 2 * c.vueltas;
    const alturaEn = (x) => alturaDeCresta(c, x / w, fase) * h;

    ctx.beginPath();
    ctx.moveTo(0, alturaEn(0));
    for (let x = paso; x <= w; x += paso) ctx.lineTo(x, alturaEn(x));
    for (let x = w; x >= 0; x -= paso) ctx.lineTo(x, alturaEn(x) + h * c.grosor);
    ctx.closePath();
    ctx.fillStyle = conAlfa(bg.foam, c.a);
    ctx.fill();
  }

  // ── La arena, recortada por la línea de agua ──────────────────────────────
  // Se dibuja ENCIMA del mar y con la curva por arriba, en vez de cortar el mar
  // a una altura fija: así la frontera es una curva y no una recta de lado a
  // lado, que es exactamente lo que delataba el mosaico de las olas en la
  // proyección.
  const bordeArena = [];
  for (let x = 0; x <= w; x += paso) bordeArena.push([x, lineaDeAgua(x / w) * h]);

  const caminoArena = (hasta) => {
    ctx.beginPath();
    bordeArena.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineTo(w, hasta);
    ctx.lineTo(0, hasta);
    ctx.closePath();
  };

  caminoArena(h);
  const arena = ctx.createLinearGradient(0, h * ORILLA, 0, h);
  bg.sand.forEach((c, i) => arena.addColorStop(i / (bg.sand.length - 1), c));
  ctx.fillStyle = arena;
  ctx.fill();

  // ── La arena mojada ───────────────────────────────────────────────────────
  // Es el cielo reflejado en el palmo que la ola acaba de dejar, así que se
  // pinta con el color del MAR desvaído y no con un marrón más oscuro: un marrón
  // ahí parece una sombra y no agua. Su borde de abajo es una recta y no se ve,
  // porque para entonces el degradado ya es transparente.
  const mojada = ctx.createLinearGradient(0, h * ORILLA, 0, h * (ORILLA + 0.07));
  mojada.addColorStop(0, conAlfa(bg.sea[0], 0.34));
  mojada.addColorStop(1, conAlfa(bg.sea[0], 0));
  caminoArena(h * (ORILLA + 0.07));
  ctx.fillStyle = mojada;
  ctx.fill();

  // ── La espuma ─────────────────────────────────────────────────────────────
  // Lo único que se mueve de la orilla, y lo que la distingue de `water`: la
  // lámina baja por la arena y drena. Una ola por clip, con `vaivenDeOla`, que
  // vale 0 en t = 0 y en t = 1 — así la imagen fija sale con la espuma RETIRADA,
  // que es el extremo del recorrido y es donde la deja el CSS con la animación
  // parada.
  const subida = vaivenDeOla(t) * h * SUBIDA;
  const borde = (x) => lineaDeAgua(x / w) * h + subida;
  const lengua = (x) => lenguaDeEspuma(x / w) * h;

  ctx.beginPath();
  ctx.moveTo(0, borde(0));
  for (let x = paso; x <= w; x += paso) ctx.lineTo(x, borde(x));
  for (let x = w; x >= 0; x -= paso) ctx.lineTo(x, borde(x) + lengua(x));
  ctx.closePath();
  ctx.fillStyle = conAlfa(bg.foam, 0.44);
  ctx.fill();

  // Y el filo de la rompiente, por el lado del mar: sin él la espuma es una
  // mancha; con él es el borde del agua. Es el mismo recurso que el filo de
  // cresta de `pintarAgua`.
  ctx.beginPath();
  ctx.moveTo(0, borde(0));
  for (let x = paso; x <= w; x += paso) ctx.lineTo(x, borde(x));
  ctx.lineWidth = Math.max(1.5, h * 0.0022);
  ctx.strokeStyle = conAlfa(bg.foam, 0.72);
  ctx.stroke();

  // ── Las palmeras ──────────────────────────────────────────────────────────
  // Delante de todo. La cizalla del viento es un seno de UNA vuelta: 0 en t = 0,
  // así que la imagen fija las deja rectas, que es donde las deja el CSS cuando
  // alguien pide menos movimiento.
  const cizalla = Math.sin(t * Math.PI * 2) * CIZALLA;
  for (const p of PALMERAS) dibujarPalmera(ctx, p, w, h, conAlfa(bg.palm, p.a), cizalla);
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

// ── Noche en el desierto ─────────────────────────────────────────────────────
//
// El reparto entre los dos motores es el de Orión: el lienzo lo dibuja todo
// procedural y la proyección necesita CSS, así que las figuras se generan como
// SVG desde las MISMAS tablas y con los MISMOS colores, que se leen del
// catálogo. Lo que se gana no es elegancia: es que el fondo de la pantalla de
// la iglesia y el de la imagen que se manda por WhatsApp no puedan separarse al
// primer retoque.
//
// LA PIEZA QUE HACE QUE LOS DOS COINCIDAN AL PÍXEL es la identidad del
// posicionamiento en porcentaje de CSS: `background-position: P%` alinea el
// punto P% de la IMAGEN con el punto P% del CONTENEDOR, y eso vale para
// cualquier tamaño de imagen, mayor o menor que la caja. Así que si dentro del
// `viewBox` la línea del suelo está al 84,5 % de su alto y la capa se coloca al
// `84.5%`, el suelo cae en 0,845h sea cual sea la pantalla Y SEA CUAL SEA el
// tamaño de la imagen. Comprobado en 1080×1920, 1080×1080, 1920×1080, 390×844,
// 2560×1080 y 44×44: 0,8450h en los seis. Por eso `escala` se puede tocar sin
// recalcular nada, y por eso los dos porcentajes del CSS SON las constantes de
// aquí y no números escritos a ojo — en cuanto dejan de ser el mismo número,
// los cactus flotan sobre la arena o se entierran, y sólo se ve mirando.
export const DESIERTO = {
  // El claro de luna y el disco. `x` va en fracción del ANCHO (es un punto, no
  // tiene forma que deformar) y el resto en fracción del ALTO.
  //
  // La luna va arriba a la DERECHA y los cactus a la izquierda del centro, y no
  // es composición: es la única manera de que las sombras caigan DENTRO del
  // encuadre. Con la luna del lado de los cactus, la sombra se sale por el borde
  // a los dos dedos y se pierde justo lo que se pidió.
  //
  // `caja` es el tamaño de la capa de la luna en fracciones de los DOS ejes del
  // contenedor. Con `auto 15%` el ancho dependería del ALTO de la pantalla, así
  // que el disco se correría de 0,72w a 0,775w al pasar a apaisado —105 px a
  // 1920 contra un radio de 18— mientras el halo del `::before` seguiría clavado
  // en su porcentaje: la luna saldría descentrada dentro de su propio
  // resplandor, y sólo en la pantalla de la iglesia. Con los dos ejes en
  // porcentaje del contenedor, el centro cae en 0,7800w / 0,1150h en los seis
  // encuadres. El disco sigue siendo REDONDO porque el `preserveAspectRatio`
  // por defecto (`xMidYMid meet`) escala el `viewBox` sin deformarlo y lo
  // centra en la caja; la caja es ancha (40 %) para que sea siempre el ALTO el
  // que manda, hasta en un móvil de 20:9.
  luna: { x: 0.78, y: 0.115, r: 0.0185, caja: [0.4, 0.168], cajaMuestra: [0.52, 0.42] },

  // Los mares, en unidades del `viewBox` de 100×100 con el disco en (50,50) r=11.
  // Son tres manchas apenas visibles y no son un capricho: sin ellas, a la luna
  // sólo se le ve que es un círculo blanco, y un círculo blanco en un cielo es
  // un error de impresión. Tabla compartida: el SVG las escribe tal cual y el
  // lienzo las convierte.
  mares: [
    [46.5, 45.5, 3.6],
    [54, 52.5, 2.6],
    [48, 55, 1.9],
  ],

  // Hasta dónde llega el degradado del cielo. Muere EN el horizonte, y de ahí
  // abajo manda la arena.
  cieloHasta: 0.6,

  // La cresta de la duna del fondo, en fracciones de w y de h.
  //
  // ONDULA DE VERDAD —0,060h de amplitud, 115 px en un estado y 65 en el
  // proyector— y eso no es decoración. Hay DOS filetes de referencia en el
  // lienzo, en 0,750h (vertical) y 0,730h (cuadrado), y en el encuadre no queda
  // ni una franja horizontal libre de texto en todos los casos a la vez: con el
  // texto propio la caja llega a 0,87h y en el proyector `.lamina` ocupa de
  // 0,15 a 0,85 de los dos ejes. O sea que el horizonte VA a cruzarse con algo;
  // lo que no puede es parecer un segundo filete. Una curva con pendiente y a
  // 0,082h (vertical) y 0,062h (cuadrado) del filete más cercano se lee como
  // terreno; una recta a 11 px del filete, como una repisa.
  cresta: [
    [0, 0.668],
    [0.15, 0.612],
    [0.33, 0.655],
    [0.5, 0.621],
    [0.68, 0.664],
    [0.85, 0.608],
    [1, 0.642],
  ],

  // El filo de luz rasante de la cresta, de izquierda a derecha: más fuerte
  // bajo la luna. Es lo que hace que el horizonte sobreviva a un proyector de
  // iglesia y al 4:2:0 de un estado de WhatsApp, porque pasa a ser una
  // diferencia de LUMINOSIDAD (hasta 17 L* contra la arena) y no de tono.
  crestaAlfa: [0.12, 0.28],
  // Grueso del filo, en fracción del alto. El segundo valor es el de la muestra
  // de 44 px: a 0,0022 allí mediría 0,1 px y la pastilla perdería lo único que
  // la distingue de `night`.
  crestaGrueso: 0.0022,
  crestaGruesoMuestra: 0.022,

  // La línea del suelo: dónde están plantados los cactus.
  pie: 0.845,
  // Cuánto de la pantalla ocupa el grupo de siluetas, en altos, y el ancla
  // horizontal (fracción del `viewBox` y del contenedor a la vez).
  escala: 0.74,
  escalaMuestra: 0.98,
  ancla: 0.4,

  // La sombra, en unidades del `viewBox` por unidad de altura del objeto:
  // `corrimiento` cuánto se tumba hacia el lado contrario a la luna y
  // `aplanado` cuánto baja HACIA EL ESPECTADOR.
  //
  // Baja, no sube, y eso es un signo que estuvo mal. Con la luna dibujada en el
  // cielo por encima del horizonte, la fuente de luz está MÁS ALLÁ del sujeto, y
  // entonces las sombras vienen hacia la cámara — o sea hacia abajo en la
  // imagen, que es además lo que el propietario pidió con todas las letras:
  // «sombras DEBAJO de cactus». Subiendo hacia el horizonte, el cuadro se
  // contradecía: una luna alta de frente y unas sombras de luz que viene de la
  // espalda, que nadie sabe nombrar pero todo el mundo nota.
  //
  // El ÁNGULO ES UNA CONSTANTE y no se calcula desde la luna, aunque calcularlo
  // sería lo natural. El motivo es que la dirección real depende de la
  // proporción del encuadre —medida, de casi vertical en un estado a 42° en la
  // pantalla apaisada de una iglesia— y el SVG sólo puede llevar un ángulo
  // dentro. Entre una sombra unos grados corrida y dos motores que no se ponen
  // de acuerdo sobre de dónde viene la luz, se elige lo primero.
  //
  // Es además CORTA, que es lo que hace una luna alta, y NO lleva desenfoque,
  // que es lo que uno pondría por instinto: la luna mide medio grado, así que
  // su penumbra es estrechísima y una sombra de luna llena es casi tan
  // recortada como la del sol. Sale gratis y además es verdad.
  sombra: { corrimiento: 0.52, aplanado: 0.17, alfa: 0.62 },
  // El filo de luz del cuerpo, en fracción del grueso: cuánto se corre el mismo
  // trazo hacia la luna y cuánto mide. Corrido 0,37 con un grueso de 0,26, el
  // filo queda a ras del canto iluminado; con menos se mete dentro y deja un
  // margen oscuro por fuera que parece un contorno mal alineado.
  filo: { corrido: 0.37, grueso: 0.26, alfa: 0.3 },
};

// El grupo de siluetas, en unidades de su propio `viewBox`: 136 de ancho por
// 100 de alto, con la línea del suelo en 84,5 — o sea `PIE_VB / VB_SIL_H` igual
// a `DESIERTO.pie`, que es lo que exige la identidad de arriba.
//
// LA PROPORCIÓN DEL `viewBox` ES 1,36 Y ESO ES LO QUE DECIDE CUÁNTO OCUPA LA
// ESCENA EN CADA ENCUADRE. Dimensionando por el alto —que es lo único que
// mantiene la forma, igual que el `auto 74%` de Orión— el grupo mide, en
// fracción del ANCHO, 3,16 veces menos en 16:9 que en un estado vertical: eso
// es aritmética y no hay número que lo arregle. Lo que se elige es de qué lado
// se paga. Con un `viewBox` estrecho la escena se quedaba en el 17 % del ancho
// en el proyector —una mota y un garabato— y con éste ocupa el 54 %, a cambio de
// que en vertical los dos elementos de los extremos se salgan del cuadro. Por
// eso esos dos son PIEDRAS y no los saguaros: una piedra medio cortada se lee
// como «la escena sigue», y es lo que pasa en una foto de verdad.
//
// Medido: 0,167w–0,703w en 16:9 (54 %), 0,071w–0,939w en cuadrado (87 %, los
// seis dentro), y en vertical cuatro elementos entre 0,105w y 0,921w.
const VB_SIL_W = 136;
const VB_SIL_H = 100;
const PIE_VB = 84.5;

/**
 * Los saguaros y las piedras.
 *
 * Un saguaro se dibuja con TRAZOS DE REMATE REDONDO, no con contornos
 * rellenos: un tronco es una línea gruesa y un brazo es un codo de dos tramos,
 * y el remate redondo da el perfil abombado sin una sola curva escrita. Es
 * además la razón de que el lienzo y el SVG sean literalmente el mismo dibujo —
 * `lineCap: 'round'` y `stroke-linecap='round'` son la misma primitiva.
 *
 * `brazos`: [lado (-1 izquierda / +1 derecha), a qué fracción del alto sale,
 * cuánto se separa, cuánto sube]. El del medio más alto y los de los lados
 * desiguales: dos brazos simétricos dan un candelabro, no un cactus.
 *
 * Una `roca` es el mismo trazo puesto en horizontal y tan grueso como alto: con
 * los dos remates redondos sale un montículo apoyado en la línea del suelo.
 */
const SILUETAS = [
  { u: 10, roca: true, ancho: 16, alto: 7 },
  { u: 32, alto: 22, grosor: 5, brazos: [] },
  // El protagonista. 42 unidades = 0,311h: la cima queda en 0,534h, o sea muy
  // por encima del punto más alto de la cresta (0,608h), que es la condición
  // para que se recorte contra EL CIELO y no contra la arena. Es también lo que
  // lo mete en la banda del texto, y se acepta porque la silueta MEJORA el
  // contraste (17,6:1 contra 12,8:1 de la arena) y porque la franja de donde se
  // lee «cactus» —tronco bajo, bases de los brazos, sombra y suelo— queda
  // siempre libre. Si hay que bajarlo, la palanca es este `alto` y no la escala
  // del grupo.
  { u: 54, alto: 42, grosor: 6, brazos: [[-1, 0.44, 11, 16], [1, 0.6, 10, 12]] },
  { u: 76, alto: 29, grosor: 5.5, brazos: [[1, 0.52, 8, 10]] },
  { u: 94, alto: 14, grosor: 4, brazos: [] },
  { u: 118, roca: true, ancho: 13, alto: 5.5 },
];

const grosorDeSilueta = (c) => (c.roca ? c.alto : c.grosor);

/** Las polilíneas de una silueta, en unidades del `viewBox`. */
const trazosDeSilueta = (c) => {
  // Una piedra: un trazo horizontal subido medio grueso, para que el borde de
  // abajo del remate redondo caiga EXACTAMENTE en la línea del suelo.
  if (c.roca) {
    const v = PIE_VB - c.alto / 2;
    return [
      [
        [c.u - c.ancho / 2, v],
        [c.u + c.ancho / 2, v],
      ],
    ];
  }
  // El tronco entra medio grueso bajo la línea del suelo: acabando justo en
  // ella, el remate redondo dejaría el cactus apoyado en una bola y pareciendo
  // que flota. Enterrado, lo tapa la arena.
  const trazos = [
    [
      [c.u, PIE_VB + c.grosor / 2],
      [c.u, PIE_VB - c.alto],
    ],
  ];
  for (const [lado, frac, sep, sube] of c.brazos) {
    const y = PIE_VB - c.alto * frac;
    trazos.push([
      [c.u, y],
      [c.u + lado * sep, y],
      [c.u + lado * sep, y - sube],
    ]);
  }
  return trazos;
};

/** El mismo punto, tumbado en el suelo como sombra.
 *
 *  El `Math.max(0, …)` no sobra: el tronco entra bajo la línea del suelo, y sin
 *  acotar, esa parte enterrada proyectaba una sombra hacia ARRIBA y a la
 *  derecha, o sea al lado contrario que el resto de la figura. Lo enterrado no
 *  da sombra. */
const comoSombra = ([u, v]) => {
  const alto = Math.max(0, PIE_VB - v);
  return [u - DESIERTO.sombra.corrimiento * alto, PIE_VB + DESIERTO.sombra.aplanado * alto];
};

/** El mismo punto, corrido hacia la luna para el filo de luz.
 *
 *  En un cactus la cara iluminada es el canto DERECHO (la luna queda siempre a
 *  la derecha del grupo); en una piedra es el lomo, así que ahí el corrimiento
 *  va también hacia arriba. */
const comoFilo = (c) => {
  const g = grosorDeSilueta(c);
  const dx = g * (c.roca ? 0.2 : DESIERTO.filo.corrido);
  const dy = c.roca ? -g * 0.34 : 0;
  return ([u, v]) => [u + dx, v + dy];
};

/**
 * Los vértices de la cresta, suavizados.
 *
 * Cada tramo es una cuadrática cuyo extremo es el PUNTO MEDIO entre dos
 * vértices y cuyo control es el vértice. Es la regla clásica, y está aquí —y no
 * escrita a ojo en cada motor— porque la cresta ES el horizonte: `water` se
 * permite una senoide en el canvas y una curva a mano en el SVG porque una ola
 * no tiene forma propia, pero una línea de horizonte que no cae a la misma
 * altura en el selector y en la pantalla se nota al primer vistazo.
 */
const tramosDeCresta = (p) => {
  const tramos = [];
  for (let i = 1; i < p.length - 1; i += 1) {
    tramos.push({
      cx: p[i][0],
      cy: p[i][1],
      x: (p[i][0] + p[i + 1][0]) / 2,
      y: (p[i][1] + p[i + 1][1]) / 2,
    });
  }
  return tramos;
};

/** La cresta como path de SVG sobre un `viewBox` de 100×100. */
const curvaDeCresta = () => {
  const p = DESIERTO.cresta;
  const n = (v) => (v * 100).toFixed(2);
  return (
    `M${n(p[0][0])} ${n(p[0][1])}` +
    tramosDeCresta(p)
      .map((s) => `Q${n(s.cx)} ${n(s.cy)} ${n(s.x)} ${n(s.y)}`)
      .join('') +
    `L${n(p.at(-1)[0])} ${n(p.at(-1)[1])}`
  );
};

/**
 * Dónde cae cada silueta en un lienzo concreto, con su sombra.
 *
 * Está fuera del pintor por lo mismo que `posicionesDeOrion`: para que el test
 * pueda comprobar lo único que aquí se rompe en silencio —de qué lado y hacia
 * dónde cae la sombra— sin necesitar un canvas.
 */
export const siluetasDeDesierto = (w, h) => {
  const esc = (DESIERTO.escala * h) / VB_SIL_H;
  const x0 = DESIERTO.ancla * w - DESIERTO.ancla * VB_SIL_W * esc;
  const y0 = DESIERTO.pie * h - PIE_VB * esc;
  const px = ([u, v]) => ({ x: x0 + u * esc, y: y0 + v * esc });
  return {
    suelo: y0 + PIE_VB * esc,
    fondoDeCapa: y0 + VB_SIL_H * esc,
    siluetas: SILUETAS.map((c) => ({
      u: c.u,
      roca: Boolean(c.roca),
      grosor: grosorDeSilueta(c) * esc,
      base: px([c.u, PIE_VB]),
      cima: px([c.u, PIE_VB - c.alto]),
      sombra: px(comoSombra([c.u, PIE_VB - c.alto])),
    })),
  };
};

// ── Los tres generadores de SVG ──────────────────────────────────────────────
// Leen los colores del catálogo, no de una copia. Se llaman desde el getter de
// `swatch`, o sea después de que el módulo esté inicializado: `getBackground`
// sólo mira `b.key`, así que no hay recursión.

/** La luna y su halo apretado. */
const lunaSvg = () => {
  const bg = getBackground('desert');
  // La tabla de posiciones vive en `DESIERTO` (es geometría) y el color en el
  // catálogo (`maresColor`). Son dos cosas distintas con el mismo nombre corto:
  // `bg.luna` es el marfil del disco y `DESIERTO.luna`, dónde está.
  const mares = DESIERTO.mares.map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}'/>`).join('');
  return comoDataUri(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>" +
      `<defs><radialGradient id='h'><stop offset='.2' stop-color='${bg.luna}' stop-opacity='.4'/>` +
      `<stop offset='.4' stop-color='${bg.luna}' stop-opacity='.11'/>` +
      `<stop offset='1' stop-color='${bg.luna}' stop-opacity='0'/></radialGradient></defs>` +
      "<circle cx='50' cy='50' r='50' fill='url(#h)'/>" +
      `<circle cx='50' cy='50' r='11' fill='${bg.luna}'/>` +
      `<g fill='${bg.maresColor}' opacity='.46'>${mares}</g></svg>`,
  );
};

/** Los cactus y sus sombras. La misma tabla que el lienzo.
 *
 *  LAS ALFAS VAN EN EL GRUPO Y NO EN CADA TRAZO, y eso no es cosmética. En el
 *  lienzo cada silueta se traza con UN `beginPath()` de hasta tres subtrazos y
 *  UN `ctx.stroke()`: el canvas calcula la región entera y la pinta una vez, así
 *  que los solapes no se suman. Con un `stroke-opacity` por `<path>` sí se
 *  suman, y la sombra del brazo izquierdo del saguaro grande corre PARALELA a la
 *  del tronco, solapada en dos tercios de su anchura: 0,55 sobre 0,55 da 0,80 y
 *  aparecía un nervio oscuro dentro del abanico de sombra que en la imagen
 *  compartida no estaba. Un `<g opacity>` se compone a un buffer y se mezcla una
 *  sola vez — exactamente lo que hace `stroke()`. Un grupo POR SILUETA, no uno
 *  para todas: en el lienzo también hay un `stroke()` por silueta, así que los
 *  cruces entre vecinos sí se suman en los dos. */
const siluetasSvg = () => {
  const bg = getBackground('desert');
  const d = (l) => `M${l.map(([u, v]) => `${u.toFixed(1)} ${v.toFixed(1)}`).join('L')}`;
  const grupo = (lineas, attrs) => `<g ${attrs}>${lineas.map((l) => `<path d='${d(l)}'/>`).join('')}</g>`;

  // TODAS las sombras primero y los cuerpos después: silueta a silueta, la
  // sombra de la de atrás pasaría por delante de la de delante.
  const sombras = SILUETAS.map((c) =>
    grupo(
      trazosDeSilueta(c).map((l) => l.map(comoSombra)),
      `opacity='${DESIERTO.sombra.alfa}' stroke-width='${(grosorDeSilueta(c) * 1.04).toFixed(1)}'`,
    ),
  ).join('');

  const cuerpos = SILUETAS.map((c) => {
    const lineas = trazosDeSilueta(c);
    const g = grosorDeSilueta(c);
    // El filo de luz: el MISMO trazo, más fino y corrido hacia la luna. Lo que
    // se ve es la franja que asoma por ese canto; el resto lo tapa la silueta.
    // Es lo que separa «una silueta negra» de «un cactus iluminado por un lado».
    return (
      grupo(lineas, `stroke-width='${g}'`) +
      grupo(
        lineas.map((l) => l.map(comoFilo(c))),
        `stroke='${bg.luzLuna}' opacity='${DESIERTO.filo.alfa}' stroke-width='${(g * DESIERTO.filo.grueso).toFixed(2)}'`,
      )
    );
  }).join('');

  // Los atributos comunes van en el grupo de fuera y no repetidos en cada
  // `<path>`: el mismo dibujo pasa de 4,1 KB a 2,2 KB, y esto viaja en un
  // atributo `style` en línea.
  return comoDataUri(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${VB_SIL_W} ${VB_SIL_H}'>` +
      `<g fill='none' stroke='${bg.silueta}' stroke-linecap='round' stroke-linejoin='round'>` +
      `${sombras}${cuerpos}</g></svg>`,
  );
};

/** La arena y su cresta iluminada, a pantalla completa.
 *
 *  Ésta sí va con `preserveAspectRatio='none'` y `100% 100%`: una duna es una
 *  curva suave sin forma propia, así que estirarla con la pantalla es correcto
 *  —es lo que ya hacen `water` y `mist`— y a cambio el `viewBox` de 100×100 cae
 *  exactamente sobre las fracciones del lienzo, con lo que el horizonte queda a
 *  la misma altura en los dos motores sin una sola conversión.
 *
 *  La cresta es un trazo PROPIO sobre la misma curva y no la primera parada del
 *  relleno. Un degradado vertical reparte su parada de arriba por el `bbox` del
 *  path, o sea por el punto más alto de la curva y no A LO LARGO de ella, así
 *  que una «cresta iluminada» hecha así sencillamente no existe. Y al ir casi
 *  horizontal, el estirado anisótropo le da el grueso del eje vertical, que es
 *  justo el que se quiere fijar. */
const arenaSvg = (grueso) => {
  const bg = getBackground('desert');
  const curva = curvaDeCresta();
  const alta = (Math.min(...DESIERTO.cresta.map((p) => p[1])) * 100).toFixed(2);
  const [a0, a1] = DESIERTO.crestaAlfa;
  return comoDataUri(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'>" +
      // `userSpaceOnUse` desde el punto más alto de la curva: con el `bbox` por
      // defecto, las tres paradas se repartirían por la caja del path y la arena
      // saldría más clara o más oscura según dónde estuviera la cresta.
      `<defs><linearGradient id='a' x1='0' y1='${alta}' x2='0' y2='100' gradientUnits='userSpaceOnUse'>` +
      `<stop offset='0' stop-color='${bg.arena[0]}'/>` +
      `<stop offset='.6' stop-color='${bg.arena[1]}'/>` +
      `<stop offset='1' stop-color='${bg.arena[2]}'/></linearGradient>` +
      `<linearGradient id='c'><stop offset='0' stop-color='${bg.luzArena}' stop-opacity='${a0}'/>` +
      `<stop offset='1' stop-color='${bg.luzArena}' stop-opacity='${a1}'/></linearGradient></defs>` +
      `<path d='${curva}V100H0Z' fill='url(#a)'/>` +
      `<path d='${curva}' fill='none' stroke='url(#c)' stroke-width='${(grueso * 100).toFixed(2)}'/></svg>`,
  );
};

/** El claro de luna, como valor CSS.
 *
 *  Es una elipse y no un círculo, y da igual: es un lavado SIN FORMA, el mismo
 *  papel que juegan los halos de `aurora`. Lo que no podía deformarse era el
 *  disco, y por eso ése va en un SVG. Aquí una elipse ancha en una pantalla
 *  apaisada hasta viene bien, que es donde hay cielo que lavar. */
const claroDeLunaCss = () => {
  const bg = getBackground('desert');
  return `radial-gradient(ellipse 110% 72% at ${DESIERTO.luna.x * 100}% ${DESIERTO.luna.y * 100}%, ${bg.glow} 0%, rgba(0,0,0,0) 72%)`;
};

/** Dónde y a qué tamaño va la capa de la luna.
 *
 *  Los dos porcentajes se DESPEJAN de la identidad del posicionamiento, no se
 *  escriben: el centro de una capa colocada al `p` mide `p(1−W) + W/2` del
 *  contenedor, así que `p = (cx − W/2) / (1 − W)`. Pueden salir por encima del
 *  100 % o negativos, que es CSS válido y es lo que hace que el disco caiga en
 *  el mismo punto en una pastilla de 44 px y en un proyector. */
const sitioDeLuna = ([W, H]) => {
  const p = (DESIERTO.luna.x - W / 2) / (1 - W);
  const q = (DESIERTO.luna.y - H / 2) / (1 - H);
  return `${(p * 100).toFixed(2)}% ${(q * 100).toFixed(2)}% / ${(W * 100).toFixed(1)}% ${(H * 100).toFixed(1)}%`;
};

/**
 * Las capas CSS del desierto, memorizadas.
 *
 * Orden: en CSS la PRIMERA es la de arriba, al revés que en el canvas, donde lo
 * último dibujado queda encima. De delante hacia atrás: cactus y sus sombras →
 * arena con su cresta → [claro de luna, sólo en la muestra] → luna → cielo.
 *
 * EL CLARO DE LUNA NO ESTÁ EN LA VERSIÓN DE PANTALLA, y es deliberado: ahí lo
 * pinta `.proyeccion--desert::before`, que es la capa que respira, y metido en
 * las dos se lavaría dos veces la zona de la luna. En la muestra sí, porque es
 * una imagen quieta y es lo único que a 44 px dice que hay una luna.
 */
const capasGuardadas = {};
const capasDeDesierto = (muestra = false) => {
  const clave = muestra ? 'muestra' : 'pantalla';
  if (capasGuardadas[clave]) return capasGuardadas[clave];
  const bg = getBackground('desert');
  const esc = muestra ? DESIERTO.escalaMuestra : DESIERTO.escala;
  const grueso = muestra ? DESIERTO.crestaGruesoMuestra : DESIERTO.crestaGrueso;
  capasGuardadas[clave] = [
    `${siluetasSvg()} no-repeat ${DESIERTO.ancla * 100}% ${PIE_VB}% / auto ${esc * 100}%`,
    `${arenaSvg(grueso)} no-repeat 0 0 / 100% 100%`,
    ...(muestra ? [claroDeLunaCss()] : []),
    `${lunaSvg()} no-repeat ${sitioDeLuna(muestra ? DESIERTO.luna.cajaMuestra : DESIERTO.luna.caja)}`,
    `linear-gradient(180deg, ${bg.stops[0]} 0%, ${bg.stops[1]} ${(DESIERTO.cieloHasta * 50).toFixed(0)}%, ${bg.stops[2]} ${(DESIERTO.cieloHasta * 100).toFixed(0)}%)`,
  ].join(',');
  return capasGuardadas[clave];
};

/**
 * Estrellas fugaces del desierto.
 *
 * Tabla propia y no la de `nebula`, aunque el dibujo sea el mismo. Dos motivos
 * y los dos se ven: allí dos de las tres arrancan arriba a la derecha, que es
 * justo donde aquí está la luna —una fugaz saliendo del halo no se lee como una
 * fugaz, se lee como un defecto—, y allí caen hasta 0,52h, que en este cielo ya
 * es arena. Lo que SÍ se comparte es `pintarFugaces`: el dibujo en un solo
 * sitio y la coreografía en cada cielo.
 */
const FUGACES_DESIERTO = [
  { t0: 0.1, dura: 0.09, x: 0.1, y: 0.06, dx: 0.24, dy: 0.22, estela: 0.13 },
  { t0: 0.44, dura: 0.08, x: 0.46, y: 0.04, dx: -0.22, dy: 0.2, estela: 0.11 },
  { t0: 0.78, dura: 0.1, x: 0.3, y: 0.2, dx: -0.22, dy: 0.24, estela: 0.16 },
];

/**
 * Noche en el desierto bajo el claro de luna.
 *
 * El orden de pintura es el de la escena, de lejos a cerca: cielo → claro de
 * luna → luna → estrellas → arena y su cresta → sombras → cactus y sus filos →
 * calima rasante → fugaces.
 *
 * En movimiento se mueve lo que de verdad se mueve en un desierto de noche: las
 * fugaces, el titileo, el claro de luna al respirar el aire y la calima del
 * horizonte. La arena y los cactus se quedan QUIETOS, y no es pereza: un
 * saguaro es madera, pesa toneladas y el que se meciera sería el fallo; y una
 * duna que ondula se lee como agua.
 */
const pintarDesierto = (ctx, bg, w, h, t = 0) => {
  const unidad = Math.max(1, w / 540);
  const lx = w * DESIERTO.luna.x;
  const ly = h * DESIERTO.luna.y;

  // ── El cielo ───────────────────────────────────────────────────────────────
  // Vertical y no en diagonal, por lo mismo que `clouds`: un cielo se aclara
  // hacia el horizonte, no hacia una esquina. Y muere EN el horizonte; más
  // abajo el canvas clava la última parada, igual que hace CSS.
  const cielo = ctx.createLinearGradient(0, 0, 0, h * DESIERTO.cieloHasta);
  bg.stops.forEach((c, i) => cielo.addColorStop(i / (bg.stops.length - 1), c));
  ctx.fillStyle = cielo;
  ctx.fillRect(0, 0, w, h);

  // ── El claro de luna ───────────────────────────────────────────────────────
  // Lo que de verdad se ve de una luna llena no es el disco: es esto, medio
  // cielo lavado alrededor. Y es lo que justifica que la tinta del texto sea
  // clara en un fondo que por abajo es casi negro.
  //
  // Respira con un coseno de una vuelta —vale 0 en t=0 y en t=1—, así que la
  // imagen fija no se mueve ni un píxel y el bucle del vídeo cierra sin salto.
  const respiro = 1 + 0.05 * (1 - Math.cos(t * Math.PI * 2));
  const rClaro = w * 0.92 * respiro;
  const claro = ctx.createRadialGradient(lx, ly, 0, lx, ly, rClaro);
  claro.addColorStop(0, bg.glow);
  claro.addColorStop(0.45, conAlfa(bg.ink, 0.05));
  claro.addColorStop(1, conAlfa(bg.ink, 0));
  ctx.fillStyle = claro;
  // Sólo la caja del propio halo, como en `pintarNebulosa`: más allá del último
  // `addColorStop` el gradiente ya es transparente, así que pintar la lámina
  // entera es escribir dos millones de píxeles para nada. Da igual en una
  // imagen; en veinticinco fotogramas por segundo, no.
  ctx.fillRect(lx - rClaro, ly - rClaro, rClaro * 2, rClaro * 2);

  // ── La luna ────────────────────────────────────────────────────────────────
  // El halo apretado, con las mismas paradas y la misma proporción (50/11) que
  // el `viewBox` del SVG: así el disco y su aureola son el mismo dibujo en los
  // dos motores.
  const rLuna = h * DESIERTO.luna.r;
  const rHalo = rLuna * (50 / 11);
  const halo = ctx.createRadialGradient(lx, ly, 0, lx, ly, rHalo);
  halo.addColorStop(0.2, conAlfa(bg.luna, 0.4));
  halo.addColorStop(0.4, conAlfa(bg.luna, 0.11));
  halo.addColorStop(1, conAlfa(bg.luna, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(lx - rHalo, ly - rHalo, rHalo * 2, rHalo * 2);

  ctx.save();
  ctx.fillStyle = bg.luna;
  ctx.beginPath();
  ctx.arc(lx, ly, rLuna, 0, Math.PI * 2);
  ctx.fill();
  // Los mares, de la misma tabla que el SVG, convertidos del `viewBox` (disco
  // en (50,50) con r=11) a píxeles. Sin ellos la luna es un círculo blanco, y
  // un círculo blanco no se lee como la luna.
  ctx.globalAlpha = 0.46;
  ctx.fillStyle = bg.maresColor;
  for (const [mx, my, mr] of DESIERTO.mares) {
    ctx.beginPath();
    ctx.arc(lx + ((mx - 50) / 11) * rLuna, ly + ((my - 50) / 11) * rLuna, (mr / 11) * rLuna, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ── Las estrellas ──────────────────────────────────────────────────────────
  //
  // Generador congruencial lineal con SEMILLA FIJA, igual que la nebulosa:
  // compartir el mismo versículo dos veces tiene que dar la misma imagen, o
  // parece un fallo. Y la vista previa se repinta en cada tecla (trampa 19).
  let semilla = 20261223;
  const aleatorio = () => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
  };

  // La fase y el ritmo salen del ÍNDICE y no del generador: una llamada más a
  // `aleatorio()` desplazaría la secuencia y movería de sitio todas las
  // estrellas siguientes, con lo que la imagen fija dejaría de ser la misma.
  //
  // **Vale 1 en t=0 y en t=1, y las dos cosas hacen falta.** Un coseno con un
  // número ENTERO de vueltas y sin fase: en los dos extremos vale 1, así que la
  // imagen fija sale con las estrellas a brillo pleno —que es como estaban
  // antes de que esto se moviera— Y el bucle del vídeo cierra sin salto. La
  // forma obvia, un seno con fase por estrella y una guarda `t ? … : 1`, hace de
  // t=0 un caso especial: el último fotograma del clip lleva su titileo y el
  // primero el brillo pleno, así que al repetirse el cielo ENTERO parpadea una
  // vez por vuelta. Medido: les pasa también a `nebula`, `clouds` y `mist`, que
  // son anteriores a este fondo.
  //
  // Lo que separa unas estrellas de otras es la amplitud y el número de
  // vueltas, no la fase. Arrancan todas del máximo y se desfasan solas.
  const titileo = (i) => 1 - (0.2 + 0.25 * ((i % 5) / 4)) * ((1 - Math.cos(t * Math.PI * 2 * (2 + (i % 3)))) / 2);

  const crestaAlta = Math.min(...DESIERTO.cresta.map((p) => p[1]));

  ctx.save();
  ctx.fillStyle = bg.ink;
  for (let i = 0; i < 120; i += 1) {
    const x = aleatorio() * w;
    // Hasta el punto más alto de la cresta y NI UN PÍXEL más abajo. Una
    // estrella enterrada en la arena no da ningún error y no se ve hasta que la
    // ve alguien.
    const y = aleatorio() * h * (crestaAlta - 0.02);
    const r = (0.35 + aleatorio() * 0.95) * unidad;
    // La luna se come las estrellas de alrededor, y eso también es lo que hace
    // que se lea como una luna y no como un farol pegado al cielo.
    const cerca = Math.min(1, Math.hypot(x - lx, y - ly) / (h * 0.14));
    ctx.globalAlpha = (0.2 + aleatorio() * 0.42) * titileo(i) * cerca;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ── La arena ───────────────────────────────────────────────────────────────
  const p = DESIERTO.cresta;
  const arena = ctx.createLinearGradient(0, crestaAlta * h, 0, h);
  arena.addColorStop(0, bg.arena[0]);
  arena.addColorStop(0.6, bg.arena[1]);
  arena.addColorStop(1, bg.arena[2]);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p[0][0] * w, p[0][1] * h);
  for (const s of tramosDeCresta(p)) ctx.quadraticCurveTo(s.cx * w, s.cy * h, s.x * w, s.y * h);
  ctx.lineTo(p.at(-1)[0] * w, p.at(-1)[1] * h);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = arena;
  ctx.fill();
  ctx.restore();

  // El filo rasante de la cresta. Es LO QUE HACE EXISTIR AL HORIZONTE: el
  // escalón de luminosidad entre el cielo y la arena son 12,6 L*, suficiente en
  // un monitor, y este trazo añade otros 17 justo en la línea, que es lo que
  // sobrevive a un proyector de iglesia y al submuestreo de croma de un estado
  // de WhatsApp. Más fuerte a la derecha, que es donde está la luna.
  const filoCresta = ctx.createLinearGradient(0, 0, w, 0);
  filoCresta.addColorStop(0, conAlfa(bg.luzArena, DESIERTO.crestaAlfa[0]));
  filoCresta.addColorStop(1, conAlfa(bg.luzArena, DESIERTO.crestaAlfa[1]));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p[0][0] * w, p[0][1] * h);
  for (const s of tramosDeCresta(p)) ctx.quadraticCurveTo(s.cx * w, s.cy * h, s.x * w, s.y * h);
  ctx.lineTo(p.at(-1)[0] * w, p.at(-1)[1] * h);
  ctx.strokeStyle = filoCresta;
  ctx.lineWidth = Math.max(1, h * DESIERTO.crestaGrueso);
  ctx.stroke();
  ctx.restore();

  // ── Los cactus y sus sombras ───────────────────────────────────────────────
  const esc = (DESIERTO.escala * h) / VB_SIL_H;
  const x0 = DESIERTO.ancla * w - DESIERTO.ancla * VB_SIL_W * esc;
  const y0 = DESIERTO.pie * h - PIE_VB * esc;

  const trazar = (lineas) => {
    ctx.beginPath();
    for (const l of lineas) {
      l.forEach(([u, v], i) => {
        const x = x0 + u * esc;
        const y = y0 + v * esc;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    }
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Todas las sombras antes que todos los cuerpos. Y UN solo `stroke()` por
  // silueta: el canvas pinta la región entera una vez, así que los solapes
  // internos no se suman — que es lo que el `<g opacity>` del SVG replica.
  for (const c of SILUETAS) {
    trazar(trazosDeSilueta(c).map((l) => l.map(comoSombra)));
    ctx.strokeStyle = conAlfa(bg.silueta, DESIERTO.sombra.alfa);
    ctx.lineWidth = grosorDeSilueta(c) * 1.04 * esc;
    ctx.stroke();
  }

  for (const c of SILUETAS) {
    const lineas = trazosDeSilueta(c);
    const g = grosorDeSilueta(c);
    trazar(lineas);
    ctx.strokeStyle = bg.silueta;
    ctx.lineWidth = g * esc;
    ctx.stroke();

    trazar(lineas.map((l) => l.map(comoFilo(c))));
    ctx.strokeStyle = conAlfa(bg.luzLuna, DESIERTO.filo.alfa);
    ctx.lineWidth = g * DESIERTO.filo.grueso * esc;
    ctx.stroke();
  }
  ctx.restore();

  // ── La calima del horizonte ────────────────────────────────────────────────
  //
  // Tres manchas rasantes y muy tenues que van y vienen. Es lo único que se
  // mueve DE LADO en la escena, y lo que hace que el fondo no parezca una foto
  // en los cinco a diez segundos que un versículo está en pantalla.
  //
  // Va POR DELANTE de los cactus a propósito: la calima de un desierto pasa de
  // verdad por delante de lo que hay a media distancia. Por eso la alfa es tan
  // baja — por encima de 0,15 deja de ser aire y parece un velo sucio pegado al
  // objetivo, y entonces sí le quita contraste al texto.
  const vaiven = Math.sin(t * Math.PI * 2);
  ctx.save();
  for (const [cx, cy, rx, a] of [
    [0.22, 0.627, 0.33, 0.13],
    [0.55, 0.633, 0.28, 0.1],
    [0.84, 0.61, 0.24, 0.08],
  ]) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, conAlfa(bg.luzArena, a));
    g.addColorStop(1, conAlfa(bg.luzArena, 0));
    ctx.save();
    // Una elipse muy aplastada es un círculo escalado: así el degradado sigue
    // siendo radial y el navegador no tiene que calcular nada dos veces.
    ctx.translate(w * cx + vaiven * w * 0.04, h * cy + vaiven * h * 0.005);
    ctx.scale(w * rx, h * 0.032);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  ctx.restore();

  // ── Estrellas fugaces ──────────────────────────────────────────────────────
  // Con su propia tabla: ver `FUGACES_DESIERTO`.
  pintarFugaces(ctx, bg, w, h, t, FUGACES_DESIERTO, unidad);
};

// ── Fotografías de fondo ────────────────────────────────────────────────────
//
// Son `milkyway` (una foto del repositorio) y `photo` (la que suba el usuario),
// y comparten todo menos de dónde salen los bytes. Lo que las separa de los
// demás fondos es que **hay que esperarlas**: el pintor es síncrono y la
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
 * Deja lista la foto de un fondo. Sin foto que bajar —los demás— resuelve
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
  shore: pintarOrilla,
  mist: pintarVapor,
  desert: pintarDesierto,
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
  // Hereda la tinta del fondo, así que se lee sobre todos sin comprobarlo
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
