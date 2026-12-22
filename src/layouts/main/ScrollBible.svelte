<script>
  /**
   * Biblia a scroll (`/scroll`).
   *
   * Un versículo por pantalla, encajado, y el dedo hacia arriba. Es una pantalla
   * de LECTURA, y eso es todo lo que es.
   *
   * **Por qué existe como pantalla propia.** Nació dentro del Modo Proyección,
   * como un modo del móvil: la lámina ya sabía pintar un versículo a toda
   * pantalla y parecía gratis reutilizarla entera. No lo era. Para leer a scroll
   * había que pasar por `/proiectie` —el buscador de la iglesia, los botones de
   * proyector, el historial de lo proyectado— y nada de eso pinta nada en el
   * sofá. Desde el 21 sep 2026 son dos cosas separadas: `/proiectie` es para la
   * pantalla de la iglesia y `/scroll` es para leer.
   *
   * Lo único que sigue compartiendo con la proyección es la **lámina**
   * (`ProjectionSurface`) y los **ajustes de cómo se ve** (fondo, ocupación,
   * segundo idioma). Eso es dibujo, no funcionalidad: duplicarlo dejaría dos
   * láminas que se separan al primer retoque, que es justo lo que el componente
   * venía a evitar.
   *
   * **Qué se lee.** Lo que hubiera en pantalla al entrar, y hay dos casos:
   *
   *   búsqueda por palabras   los resultados, tal cual y en su orden. Son
   *                           versículos de libros distintos: aquí la lista se
   *                           acaba, porque «lo siguiente» no significa nada.
   *   lo demás                el capítulo desde el versículo en el que se
   *                           estaba, y **no se acaba nunca**: al llegar al
   *                           final engancha el capítulo siguiente, y luego el
   *                           libro siguiente.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import ProjectionControls from '../../components/ProjectionControls.svelte';
  import ProjectionSurface from '../../components/ProjectionSurface.svelte';
  import { parseBiblePath, getBookIdFromSlug } from '../../services/bible-route.service';
  import { _ } from '../../services/i18n.service';
  import { musicPlaying, musicService, siguienteAmbiente } from '../../services/music.service.js';
  import { navegarA } from '../../services/navigation.service';
  import {
    acotarOcupacion,
    cargarPreferencias,
    guardarPreferencias,
    leerOrigenScroll,
  } from '../../services/projection.service';
  import { getLastRead } from '../../services/reading-progress.service';
  import { formatReference, searchReferences } from '../../services/referenceSearch.service';
  import {
    QUIETO_MS,
    enLaFranja,
    franjaDeCapitulo,
    interpretarGesto,
  } from '../../services/scroll-gesto.service';
  import { applySeoMetadata } from '../../services/seo.service';
  import { keepScreenAwake } from '../../services/sermon-pulpit.service';
  import { textoDeVersiculo } from '../../services/versification.service';
  import {
    compareWithVersion,
    filter,
    getBibleVersionConfigOrDefault,
    initCompareVersion,
    selectedBibleVersion,
  } from '../../store/stores';
  import { musicVolume, ttsAmbient } from '../../store/ttsStore.js';
  import { BIBLE_VERSIONS } from '../../config/bible-versions.js';

  export let bible = [];
  export let map = {};
  export let compareBible = [];
  export let compareMap = {};
  /** Lo que hay en la lista de resultados ahora mismo, ya filtrado por Main. */
  export let result = [];

  $: versionConfig = getBibleVersionConfigOrDefault($selectedBibleVersion);
  $: versionSecundariaConfig = $compareWithVersion ? getBibleVersionConfigOrDefault($compareWithVersion) : null;

  // `noindex`: es una herramienta del dispositivo. El texto bíblico ya se
  // indexa en `/biblia/…`, y lo que se indexa de esto es la sección de la
  // portada que lo anuncia.
  $: applySeoMetadata({
    title: $_('app.scroll.seo_title'),
    description: $_('app.scroll.seo_description'),
    canonicalPath: '/scroll',
    versionConfig,
    robots: 'noindex, nofollow',
  });

  let prefs = cargarPreferencias();
  const persistir = () => guardarPreferencias(prefs);

  // ── Qué se lee ────────────────────────────────────────────────────────────
  //
  // `pasajes` es la lista viva: empieza con lo que había en pantalla y, si es
  // un capítulo, va creciendo por abajo conforme se lee.
  let pasajes = [];
  let indice = 0;
  /** El capítulo que se está recorriendo, o `null` si son resultados sueltos. */
  let recorriendo = null;

  const construirCapitulo = (book, chapter) => {
    const versos = bible?.[book]?.[chapter - 1] || [];
    const nombre = map[book] || '';
    return versos
      .map((texto, i) => ({
        book,
        chapter,
        verse: i + 1,
        texto: String(texto || '').trim(),
        referencia: `${nombre} ${chapter}:${i + 1}`,
      }))
      .filter((v) => v.texto);
  };

  /**
   * Una búsqueda por palabras es la que tiene texto y NO es por referencia.
   *
   * Importa la distinción: buscar «Ioan 3 16» deja en pantalla un capítulo y lo
   * que se quiere es seguir leyendo desde ahí; buscar «dragoste» deja cincuenta
   * versículos de treinta libros y lo que se quiere es verlos esos.
   */
  const esBusquedaDeTexto = (form) => !!String(form?.searchText || '').trim() && form?.searchType !== 'reference';

  /** De dónde venía: `/biblia/es/juan/3/16` da libro, capítulo y versículo. */
  const puntoDePartida = () => {
    const ruta = parseBiblePath(leerOrigenScroll());
    if (ruta?.bookSlug) {
      const book = getBookIdFromSlug(map, ruta.bookSlug);
      if (Number.isInteger(book) && book >= 0) {
        return { book, chapter: ruta.chapter || 1, verse: ruta.verse || 1 };
      }
    }
    // Sin origen utilizable, por donde se iba leyendo. El `+ 1` convierte el
    // índice de capítulo (base 0, como lo guarda la lectura) al número.
    const ultima = getLastRead();
    if (ultima) return { book: ultima.book, chapter: ultima.chapter + 1, verse: 1 };
    return { book: 0, chapter: 1, verse: 1 };
  };

  const arrancar = () => {
    const form = $filter;

    if (esBusquedaDeTexto(form) && result.length) {
      // Tal cual y en su orden: son los mismos que se veían en la lista.
      recorriendo = null;
      pasajes = result.map((v) => ({
        book: v.book,
        chapter: v.chapter,
        verse: v.index,
        texto: String(v.text || '').trim(),
        referencia: `${map[v.book] || ''} ${v.chapter}:${v.index}`,
      }));
      indice = 0;
      return;
    }

    const desde = puntoDePartida();
    const lista = construirCapitulo(desde.book, desde.chapter);
    if (!lista.length) return;
    recorriendo = { book: desde.book, chapter: desde.chapter };
    pasajes = lista;
    indice = Math.max(
      0,
      lista.findIndex((v) => v.verse === desde.verse),
    );
  };

  // ── Seguir leyendo sin fin ────────────────────────────────────────────────
  const MARGEN = 3;

  /** El capítulo de al lado, saltando de libro y dando la vuelta en Apocalipsa. */
  const capituloVecino = ({ book, chapter }, paso) => {
    const capsDe = (b) => bible?.[b]?.length || 0;
    if (paso > 0) {
      if (chapter < capsDe(book)) return { book, chapter: chapter + 1 };
      return { book: book + 1 < 66 ? book + 1 : 0, chapter: 1 };
    }
    if (chapter > 1) return { book, chapter: chapter - 1 };
    const anterior = book - 1 >= 0 ? book - 1 : 65;
    return { book: anterior, chapter: capsDe(anterior) || 1 };
  };

  /**
   * Se ha deslizado hasta otro versículo.
   *
   * Si queda poco para el final engancha el capítulo siguiente. Se añade AL
   * FINAL y nunca al principio: prepender obligaría a corregir el `scrollTop`
   * en el mismo fotograma y el salto se ve.
   */
  const alVerVersiculo = (visible) => {
    if (visible < 0 || visible >= pasajes.length) return;
    // Que CAMBIE el versículo a la vista es la prueba de que se ha desplazado:
    // esto se llama también al montar, con el versículo de partida, y dándolo
    // entonces por usado la pista no llegaría a verse nunca.
    if (visible !== indice) usarPistaScroll();
    indice = visible;
    if (!recorriendo || visible < pasajes.length - MARGEN) return;

    const destino = capituloVecino(recorriendo, 1);
    const lista = construirCapitulo(destino.book, destino.chapter);
    if (!lista.length) return;
    recorriendo = destino;
    pasajes = [...pasajes, ...lista];
  };

  /**
   * Saltar de capítulo. Hacia delante y hacia atrás.
   *
   * HISTORIA, porque esto parece una marcha atrás y no lo es. El 16 dic 2026 se
   * retiró el eje horizontal de esta pantalla, y lo que se retiró fueron **los
   * dos botones «‹ ›»** de media altura y las teclas ← →: se comían las dos
   * esquinas donde descansa el pulgar, justo encima del texto, en la única
   * pantalla pensada para usarse tumbado. Vuelve el 22 dic como GESTO, que no
   * ocupa un solo píxel, y acotado a una franja encima de la barra.
   *
   * HACIA ATRÁS NO ES SIMÉTRICO, y conviene saberlo antes de tocarlo. El
   * carrete sólo sabe añadir por el FINAL: prepender el capítulo anterior
   * obligaría a corregir el `scrollTop` en el mismo fotograma y el salto se ve.
   * Así que retroceder rehace la lista entera desde ese capítulo y recoloca —
   * la pantalla salta una vez, y es el precio aceptado por el propietario a
   * cambio de no tener que salir y volver a entrar para releer.
   *
   * `capituloVecino` ya cruza de libro y da la vuelta en Apocalipsa, así que
   * «de lo que toque el siguiente» sale gratis.
   */
  const irACapitulo = async (paso) => {
    // Con una búsqueda por palabras no hay capítulo que recorrer: son
    // versículos de libros distintos y «el siguiente» no significa nada.
    if (!recorriendo) return;

    const destino = capituloVecino(recorriendo, paso);
    const lista = construirCapitulo(destino.book, destino.chapter);
    if (!lista.length) return;

    recorriendo = destino;
    pasajes = lista;
    indice = 0;
    await lamina?.irAIndice?.(0);
  };

  // ── Lo que ve la lámina ───────────────────────────────────────────────────
  //
  // El segundo idioma se resuelve por REFERENCIA y no por posición: las
  // ediciones no numeran igual y pintar lo que caiga en el mismo índice pondría
  // dos textos distintos uno debajo del otro (CLAUDE.md, trampa 96).
  //
  // `prefs.invertido` se respeta aquí desde el 22 dic 2026, y antes no. Era un
  // fallo con una segunda mitad peor: el botón de «intercambiar idiomas» de la
  // barra no hacía NADA en esta pantalla —estos dos campos se construían sin
  // mirarlo— pero `persistir()` sí escribía `invertido: true` en unas
  // preferencias que son COMPARTIDAS con la proyección. O sea que pulsarlo en el
  // sofá no se notaba, y la siguiente proyección en la iglesia salía con los dos
  // idiomas al revés sin que nadie supiera por qué.
  //
  // El intercambio es por versículo y no global, igual que en `Projection`:
  // sólo se invierte si ESE versículo tiene texto secundario, porque la versión
  // de comparación puede no tenerlo (trampa 96) y entonces lo correcto es dejar
  // el hueco, no subir un vacío al sitio principal.
  $: versiculos = pasajes.map((p) => {
    const principalDe = { texto: p.texto, referencia: p.referencia, version: versionConfig?.bibleName || '' };
    const vacio = { texto: '', referencia: '', version: '' };

    if (!prefs.segundoIdioma) return { clave: `${p.book}-${p.chapter}-${p.verse}`, principal: principalDe, secundario: vacio };

    const otro = {
      texto: textoDeVersiculo(compareBible, $compareWithVersion, p.book, p.chapter, p.verse),
      referencia: compareMap?.[p.book] ? `${compareMap[p.book]} ${p.chapter}:${p.verse}` : '',
      version: versionSecundariaConfig?.bibleName || '',
    };

    const alReves = prefs.invertido && otro.texto;

    return {
      clave: `${p.book}-${p.chapter}-${p.verse}`,
      principal: alReves ? otro : principalDe,
      secundario: alReves ? principalDe : otro,
    };
  });

  $: principal = versiculos[indice]?.principal || { texto: '', referencia: '', version: '' };
  $: secundario = versiculos[indice]?.secundario || { texto: '', referencia: '', version: '' };

  // ── Ajustes ───────────────────────────────────────────────────────────────
  let panelAbierto = '';

  const cerrarPanel = () => {
    panelAbierto = '';
    mostrarControles();
  };
  const alternarPanel = (cual) => {
    panelAbierto = panelAbierto === cual ? '' : cual;
    mostrarControles();
  };
  const elegirFondo = (key) => {
    prefs.fondo = key;
    persistir();
    cerrarPanel();
  };
  const masGrande = () => {
    prefs.ocupacion = acotarOcupacion(prefs.ocupacion + 5);
    persistir();
  };
  const masPequeno = () => {
    prefs.ocupacion = acotarOcupacion(prefs.ocupacion - 5);
    persistir();
  };
  const fijarOcupacion = (valor) => {
    prefs.ocupacion = acotarOcupacion(valor);
    persistir();
  };

  const alternarSegundoIdioma = () => {
    prefs.segundoIdioma = !prefs.segundoIdioma;
    if (prefs.segundoIdioma && !$compareWithVersion) initCompareVersion();
    if (prefs.segundoIdioma && !$compareWithVersion) {
      const otra = BIBLE_VERSIONS.find((v) => v.value !== $selectedBibleVersion);
      if (otra) compareWithVersion.set(otra.value);
    }
    persistir();
  };
  const elegirSegundaVersion = (valor) => {
    compareWithVersion.set(valor);
    prefs.segundoIdioma = true;
    persistir();
    cerrarPanel();
  };
  const intercambiarIdiomas = () => {
    prefs.invertido = !prefs.invertido;
    persistir();
  };

  // ── El fondo musical ──────────────────────────────────────────────────────
  //
  // Comparte estado con el reproductor de la pantalla de lectura (`ttsAmbient`
  // y `musicVolume`, los dos persistidos): quien ya eligió un ambiente para
  // «Citește cu muzică» se lo encuentra aquí, y al revés. Dos preferencias
  // separadas obligarían a elegir lo mismo dos veces.
  //
  // El panel NO se cierra al elegir —como sí hace el de fondo— porque lo normal
  // es probar un ambiente, oírlo y pasar al siguiente; cerrándose habría que
  // volver a abrirlo entre uno y otro. Y pulsar el botón ES el gesto de usuario
  // que los navegadores exigen para dejar sonar audio.
  /**
   * Elegir ambiente, y volver a pulsar el que SUENA lo apaga.
   *
   * Antes no apagaba: `play(clave)` lleva dentro la guarda
   * `if (currentTrack === key && (sourceNode || progressionTimer)) return`, que
   * convertía la segunda pulsación en un no-op. **Esa guarda no se toca** —
   * evita recortar la pista al repintar y lleva las protecciones anti-race de
   * la trampa 12—: el interruptor va aquí, en quien llama.
   *
   * Se compara contra lo que está SONANDO (`$musicPlaying`) y no contra lo
   * elegido (`$ttsAmbient`): al entrar en esta pantalla la preferencia puede
   * decir «rugăciune» sin que suene nada, y entonces el primer toque «apagaría»
   * algo que nunca estuvo encendido.
   */
  const elegirAmbiente = async (clave) => {
    mostrarControles();

    const destino = siguienteAmbiente(clave, $musicPlaying);
    ttsAmbient.set(destino);

    if (destino === 'none') {
      musicService.stop();
      return;
    }

    await musicService.play(destino);
    musicService.setVolume($musicVolume);
  };
  // ── Buscar una referencia ─────────────────────────────────────────────────
  //
  // «Poder buscar tipo "Juan 2 4", no por palabras, sólo por versículos». El
  // motor ya existe y se reutiliza tal cual: `searchReferences` entiende esa
  // forma —`parseInput` trocea por espacios—, tolera erratas y abreviaturas, y
  // tiene 34 tests contra los `bible.map.json` reales.
  //
  // SE LE PASA `bible` SIEMPRE. Sin ese cuarto argumento no filtra lo que no
  // existe: medido contra la Cornilescu, «ioan 2 4» devuelve cinco sugerencias
  // y dos son imposibles, porque 2 Ioan y 3 Ioan tienen un solo capítulo.
  //
  // Los nombres de libro van en el idioma de la VERSIÓN que se está leyendo,
  // como en el panel lateral y en la consola: con la Cornilescu se escribe
  // «ioan», no «juan».
  //
  // Y es un diálogo propio, NO `Modal`. Tres razones y las tres son duras:
  // `.modal` es `z-index: 110` y la lámina `200`, los dos `fixed` y sin
  // contexto de apilamiento intermedio, así que existiría, recibiría el foco y
  // no se vería; `Modal` QUITA `drawer-open` del body al cerrarse y esta
  // pantalla la necesita mientras esté montada, o vuelve la barra de
  // desplazamiento del documento pintada encima de la lámina (trampa 87); y su
  // cristal usa tokens de PALETA, que aquí no valen —con Lumină puesta sobre el
  // fondo `night` saldría un panel casi blanco en mitad de una pantalla negra.
  let buscadorAbierto = false;
  let consulta = '';
  let sugerencias = [];
  let campoBusqueda = null;

  const abrirBuscador = async () => {
    buscadorAbierto = true;
    consulta = '';
    sugerencias = [];
    await tick();
    campoBusqueda?.focus();
  };

  const cerrarBuscador = () => {
    buscadorAbierto = false;
    consulta = '';
    sugerencias = [];
  };

  const buscarReferencia = () => {
    sugerencias = consulta.trim() ? searchReferences(consulta, map, 5, bible) : [];
  };

  /**
   * Saltar al versículo elegido.
   *
   * La recolocación es EXPLÍCITA (`lamina.irAIndice`) y no se puede dejar en
   * manos de la reactividad: `colocarReel` se guarda con la clave del primer
   * versículo, así que saltar dentro del MISMO capítulo reconstruye la lista
   * con la misma clave, el `scrollTop` no se toca y el salto no ocurre — sin
   * dar ningún error.
   */
  const irAReferencia = async (match) => {
    const capitulo = match.chapter || 1;
    const lista = construirCapitulo(match.book, capitulo);
    if (!lista.length) return;

    // Si lo que se estaba leyendo era una búsqueda por palabras, esa lista se
    // pierde: son versículos de libros distintos y no hay forma de volver a
    // ellos desde aquí. Se avisa, porque desaparecer sin más parece un fallo.
    if (!recorriendo) avisar($_('app.scroll.search_left_results'));

    cerrarBuscador();
    recorriendo = { book: match.book, chapter: capitulo };
    pasajes = lista;
    indice = Math.min(Math.max((match.verse || 1) - 1, 0), lista.length - 1);
    await lamina?.irAIndice?.(indice);
  };

  /**
   * El aviso de que se ha dejado atrás una búsqueda por palabras.
   *
   * El temporizador se arma al ponerlo y NO en un bloque reactivo: un `$:` que
   * asigna a su propia dependencia es exactamente la forma de un bucle, y el
   * analizador lo avisa con razón.
   */
  let avisoSalto = '';
  let avisoTimer;
  const avisar = (texto) => {
    avisoSalto = texto;
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => { avisoSalto = ''; }, 4000);
  };

  const teclaEnBuscador = (e) => {
    if (e.key === 'Enter' && sugerencias.length) {
      e.preventDefault();
      irAReferencia(sugerencias[0]);
    }
  };

  const fijarVolumenMusica = (valor) => {
    musicVolume.set(valor);
    musicService.setVolume(valor);
  };

  /** Salir es VOLVER: al capítulo, a la búsqueda, a donde se estaba. */
  const salir = () => navegarA(leerOrigenScroll() || '/');

  // ── La barra de ajustes ───────────────────────────────────────────────────
  //
  // Reescrito el 22 dic 2026 a petición del propietario: «la barra de abajo no
  // me gusta cómo interactúa». Tres reglas, y cada una resuelve una queja:
  //
  //   un TOQUE en la pantalla la enseña, y otro la esconde
  //   deslizar DE LADO SOBRE ELLA la esconde, en los dos sentidos
  //   el scroll vertical no la despierta
  //
  // Y ya NO se esconde sola. Tenía un temporizador de 8 s que, además de
  // competir con el interruptor, se comía el panel mientras se usaba: ni los
  // botones de ocupación ni el deslizador de volumen lo rearmaban, así que
  // abrir el panel de fondos y mirarlos tranquilamente hacía desaparecer todo a
  // media frase. Con un interruptor explícito, un temporizador que quita la
  // barra por su cuenta sólo puede estorbar.
  //
  // La decisión de qué significa cada gesto vive en `scroll-gesto.service.js`,
  // fuera del componente, porque es lo único de esta pantalla que se puede
  // probar sin un navegador — y el umbral mal puesto es un fallo silencioso.
  let controlesVisibles = true;
  /** 'izq' | 'der' — de qué borde entra la barra, la del lado del gesto. */
  let ladoControles = 'der';

  // ── «¿Se está moviendo el carrete?» ───────────────────────────────────────
  //
  // Es la tercera condición del toque y la que de verdad lo hace usable: el
  // toque con el que se FRENA un scroll inercial es idéntico a uno deliberado
  // por distancia y por duración. Sin esto vuelve el fallo de diciembre, con la
  // barra saliendo sola cada dos o tres versículos (CLAUDE.md, trampa 101).
  let carreteQuieto = true;
  let quietoTimer;
  /** La lámina, para poder recolocar el carrete a la fuerza (ver `irACapitulo`). */
  let lamina = null;

  const alDesplazarCarrete = () => {
    carreteQuieto = false;
    clearTimeout(quietoTimer);
    quietoTimer = setTimeout(() => { carreteQuieto = true; }, QUIETO_MS);
  };
  // ── Las pistas de gesto ───────────────────────────────────────────────────
  //
  // Dos cosas que no se adivinan: que la barra se esconde deslizando de lado, y
  // que se avanza de versículo subiendo el dedo. Cada una tiene su flecha y
  // cada una desaparece cuando se ha hecho ESE gesto, no el otro.
  //
  // En `sessionStorage` y no en `localStorage`: «una vez usadas, ya no en esta
  // sesión». Que vuelvan a salir mañana no molesta y ayuda a quien lo olvidó —
  // que es por lo que nunca se persistieron en el dispositivo. Y en
  // `sessionStorage` y no en una variable del componente porque salir a un
  // capítulo y volver a entrar es la misma sesión: con el estado del componente
  // la pista reaparecía cada vez que se remontaba la pantalla.
  const PISTA_BARRA = 'robible:scroll:pista-barra';
  const PISTA_SCROLL = 'robible:scroll:pista-scroll';
  const yaUsada = (clave) => {
    try {
      return sessionStorage.getItem(clave) === '1';
    } catch {
      // Modo privado o almacenamiento bloqueado: se enseña la pista, que es el
      // lado inofensivo de equivocarse.
      return false;
    }
  };
  const darPorUsada = (clave) => {
    try {
      sessionStorage.setItem(clave, '1');
    } catch {
      /* igual que arriba */
    }
  };

  let pistaGesto = !yaUsada(PISTA_BARRA);
  let pistaScroll = !yaUsada(PISTA_SCROLL);

  const usarPistaBarra = () => {
    if (!pistaGesto) return;
    pistaGesto = false;
    darPorUsada(PISTA_BARRA);
  };
  const usarPistaScroll = () => {
    if (!pistaScroll) return;
    pistaScroll = false;
    darPorUsada(PISTA_SCROLL);
  };

  const mostrarControles = () => {
    controlesVisibles = true;
  };

  const ocultarControles = () => {
    panelAbierto = '';
    controlesVisibles = false;
  };

  let toqueInicio = null;

  /**
   * La franja de cambio de capítulo se mide de la barra, no se escribe a ojo:
   * crece con el ancho (`clamp(2.2rem, 10.5vw, 2.75rem)`), así que en un móvil
   * de 320 px y en uno de 430 no está en el mismo sitio.
   *
   * Se busca por clase y no con `bind:this` porque la barra la pinta
   * `ProjectionControls` dentro del `<slot>` de la lámina. La clase literal
   * sobrevive al scoping de Svelte.
   */
  const rectDeLaBarra = () => document.querySelector('.controles')?.getBoundingClientRect() || null;

  const alEmpezarToque = (e) => {
    const t = e.touches?.[0];
    if (!t) {
      toqueInicio = null;
      return;
    }

    // De dónde SALE el gesto decide qué significa. Los `.panel` no están dentro
    // de `.controles` —son hermanos—, de ahí las dos clases: sin ellos, un
    // arrastre del deslizador de volumen escondería la barra debajo del dedo.
    const sobreLaBarra = !!e.target?.closest?.('.controles, .panel');

    toqueInicio = {
      x: t.clientX,
      y: t.clientY,
      ms: Date.now(),
      sobreLaBarra,
      enLaFranja: enLaFranja(t.clientY, franjaDeCapitulo(rectDeLaBarra())),
    };
  };

  const alTerminarToque = (e) => {
    const inicio = toqueInicio;
    toqueInicio = null;
    const t = e.changedTouches?.[0];
    if (!inicio || !t) return;

    const dx = t.clientX - inicio.x;
    const dy = t.clientY - inicio.y;

    const intencion = interpretarGesto({
      dx,
      dy,
      ms: Date.now() - inicio.ms,
      sobreLaBarra: inicio.sobreLaBarra,
      enLaFranja: inicio.enLaFranja,
      carreteQuieto,
    });

    if (intencion === 'ocultar-barra') {
      usarPistaBarra();
      ocultarControles();
      return;
    }

    if (intencion === 'capitulo-siguiente' || intencion === 'capitulo-anterior') {
      irACapitulo(intencion === 'capitulo-siguiente' ? 1 : -1);
      return;
    }

    if (intencion !== 'alternar-barra') return;

    if (controlesVisibles) {
      ocultarControles();
      return;
    }
    ladoControles = dx > 0 ? 'izq' : 'der';
    mostrarControles();
  };

  // Con ratón sí vale mover el puntero: no hay dedo que se confunda con un
  // gesto de lectura, y en un escritorio la barra no tapa casi nada.
  const alMoverRaton = () => mostrarControles();

  // ── Teclado ───────────────────────────────────────────────────────────────
  //
  // Sólo Escape. El versículo lo mueve el desplazamiento del propio carrete, y
  // el eje horizontal —que en la proyección cambia de capítulo— se retiró de
  // aquí con sus botones: ← y → vuelven a hacer lo que hacen en cualquier
  // página, que es mover el cursor.
  const alPulsarTecla = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;

    // Escape pasa SIEMPRE, también desde un campo de texto: si no, con el foco
    // dentro del buscador no habría forma de cerrarlo con el teclado, que es
    // justo donde está el foco al abrirlo. El resto de teclas sí se ceden al
    // campo, para no secuestrar lo que se está escribiendo.
    const donde = e.target?.tagName;
    const escribiendo = donde === 'INPUT' || donde === 'TEXTAREA' || e.target?.isContentEditable;
    if (escribiendo && e.key !== 'Escape') return;

    if (e.key === 'Escape') {
      e.preventDefault();
      // De dentro hacia fuera: primero el buscador, luego el panel abierto y
      // sólo al final se sale de la pantalla. Con el orden al revés, cerrar el
      // buscador te echaba de la lectura.
      if (buscadorAbierto) cerrarBuscador();
      else if (panelAbierto) panelAbierto = '';
      else salir();
    }
  };

  // ── Ciclo de vida ─────────────────────────────────────────────────────────
  let soltarPantalla = null;

  onMount(() => {
    prefs = cargarPreferencias();
    if (prefs.segundoIdioma) initCompareVersion();
    arrancar();
    mostrarControles();

    // Leyendo, la pantalla no se puede apagar a los treinta segundos.
    soltarPantalla = keepScreenAwake().release;

    // La lámina es `fixed inset:0`, pero la página de debajo sigue siendo alta
    // y el navegador pintaría su barra de desplazamiento encima. Se reutiliza
    // la clase que ya usa `Modal.svelte`.
    document.body.classList.add('drawer-open');
    window.addEventListener('keydown', alPulsarTecla);

    return () => {
      window.removeEventListener('keydown', alPulsarTecla);
    };
  });

  onDestroy(() => {
    clearTimeout(quietoTimer);
    clearTimeout(avisoTimer);
    if (soltarPantalla) soltarPantalla();
    if (typeof document !== 'undefined') document.body.classList.remove('drawer-open');
    // La música se para al salir, igual que hace `TtsPlayer`: el servicio es un
    // módulo y sobrevive a la navegación, así que sin esto el ambiente seguiría
    // sonando sobre el índice temático o el perfil, sin ningún control a la
    // vista para apagarlo. El ambiente elegido sí se recuerda.
    musicService.stop();
  });
</script>

<!-- `versiculos` es lo que convierte la lámina en la lista deslizable: sin él
     pintaría un solo versículo, que es lo que hace en el proyector. -->
<ProjectionSurface
  bind:this={lamina}
  {principal}
  {secundario}
  fondoKey={prefs.fondo}
  ocupacion={prefs.ocupacion}
  animacion="none"
  conReloj={false}
  {indice}
  {versiculos}
  onVisible={alVerVersiculo}
  onScroll={alDesplazarCarrete}
  on:mousemove={alMoverRaton}
  on:touchstart={alEmpezarToque}
  on:touchend={alTerminarToque}
>
  <!-- El gesto no se adivina, así que se dice una vez: sale con la barra
       mientras no se haya usado y desaparece en cuanto se desliza. -->
  {#if pistaGesto && controlesVisibles}
    <p class="pista-gesto">{$_('app.projection.swipe_hint')}</p>
  {/if}

  <!-- Que se avanza subiendo el dedo tampoco se adivina. La flecha va a la
       derecha y a media altura, pero BAJADA: justo ahí está el botón de
       capítulo siguiente, y encima de él sería una flecha más en el mismo
       sitio en vez de una pista. Apunta hacia arriba porque ése es el gesto —
       «un verset pe tot ecranul și degetul în sus». -->
  {#if pistaScroll}
    <span class="pista-scroll" aria-hidden="true"><Icon name="chevron-up" /></span>
  {/if}

  <!-- Salir, suelto arriba a la derecha (22 dic 2026). Sale de la barra a
       petición del propietario: allí compartía fila con los ajustes, y cerrar
       no es un ajuste.

       EL CONTRASTE no se resuelve con `--tinta`. La lámina la publica por
       fondo, pero el reloj y la marca la usan al 38 % y están para
       reconocerse, no para leerse: sobre `mist` —humo blanco en movimiento— o
       sobre `clouds`, un glifo suelto desaparece a ratos. Lo que vale sobre los
       once con UNA sola regla es repetir el tratamiento de la propia barra, la
       píldora oscura, que es justo lo que ella hace y por el mismo motivo. Y
       no depende de que todos los `ink` sean correctos, cosa que no vigila
       ningún test: `tests/contrast.test.js` sólo mide las cinco paletas.

       Su visibilidad es la MISMA variable que la de la barra, sin temporizador
       propio: el propietario pidió que estuviera «ligado a la barra de abajo,
       a la pulsación sobre pantalla, al slide sobre barra». -->
  <button
    type="button"
    class="salir-suelto"
    class:salir-suelto--oculto={!controlesVisibles}
    title={$_('app.scroll.exit')}
    aria-label={$_('app.scroll.exit')}
    on:click={salir}
  >
    <Icon name="close" />
  </button>

  <!-- El buscador de referencias. Diálogo propio y no `Modal`: el porqué, en
       el comentario de `abrirBuscador`. -->
  {#if buscadorAbierto}
    <!-- svelte-ignore a11y-click-events-have-key-events -->
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div class="velo" on:click={cerrarBuscador}></div>
    <div
      class="buscador"
      role="dialog"
      aria-modal="true"
      aria-label={$_('app.scroll.search_reference')}
    >
      <input
        bind:this={campoBusqueda}
        bind:value={consulta}
        on:input={buscarReferencia}
        on:keydown={teclaEnBuscador}
        type="text"
        inputmode="text"
        autocomplete="off"
        placeholder={$_('app.scroll.search_placeholder')}
        aria-label={$_('app.scroll.search_reference')}
      />
      {#if sugerencias.length}
        <ul class="buscador__lista">
          {#each sugerencias as s (`${s.book}-${s.chapter}-${s.verse}-${s.verseEnd ?? ''}`)}
            <li>
              <button type="button" on:click={() => irAReferencia(s)}>{formatReference(s)}</button>
            </li>
          {/each}
        </ul>
      {:else if consulta.trim()}
        <p class="buscador__vacio">{$_('app.scroll.search_empty')}</p>
      {/if}
    </div>
  {/if}

  <!-- Dejar atrás una búsqueda por palabras no puede pasar en silencio: la
       lista desaparece y parece un fallo. Va aquí dentro y no por el store de
       avisos porque los avisos son `z-index: 150` y la lámina 200. -->
  {#if avisoSalto}
    <p class="aviso-salto" role="status">{avisoSalto}</p>
  {/if}

  <!-- La misma botonera que la proyección, con lo de proyectar apagado: aquí no
       hay pantalla en negro, ni animación de entrada, ni contador de
       diapositivas. Lo que queda es cómo se ve el texto, que sí importa
       leyendo. -->
  <ProjectionControls
    {prefs}
    {panelAbierto}
    {indice}
    total={pasajes.length}
    visibles={controlesVisibles}
    lado={ladoControles}
    conPantallaCompleta={false}
    conProyeccion={false}
    conSalir={false}
    conBuscador={true}
    onBuscar={abrirBuscador}
    conMusica={true}
    ambiente={$musicPlaying}
    volumenMusica={$musicVolume}
    etiquetaSalir={$_('app.scroll.exit')}
    pistaDeslizar={pistaGesto}
    onPanel={alternarPanel}
    onAmbiente={elegirAmbiente}
    onVolumenMusica={fijarVolumenMusica}
    onSalir={salir}
    onMasGrande={masGrande}
    onMasPequeno={masPequeno}
    onOcupacion={fijarOcupacion}
    onFondo={elegirFondo}
    onSegundoIdioma={alternarSegundoIdioma}
    onSegundaVersion={elegirSegundaVersion}
    onIntercambiar={intercambiarIdiomas}
  />
</ProjectionSurface>

<style lang="scss">
  // Colores fijos y no los de la paleta, como todo lo que se pinta encima de la
  // lámina: ésta trae su propio fondo elegido entre once.

  // La X de salir, suelta arriba a la derecha. Repite la píldora de la barra
  // —mismo fondo, mismo borde, misma tinta— porque es lo único que garantiza
  // que se lea sobre todos los fondos sin escribir una regla por fondo. Esa
  // esquina está libre porque el reloj no se pinta leyendo (`conReloj={false}`).
  .salir-suelto {
    position: absolute;
    top: 1rem;
    right: 1rem;
    z-index: 2;
    display: inline-grid;
    place-items: center;
    // 2.5rem = 40px: por encima del mínimo de 24 px (WCAG 2.5.8) y algo mayor
    // que los botones de la barra, porque éste va solo y sin vecinos que
    // ayuden a situarlo.
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 50%;
    background: rgba(20, 24, 30, 0.86);
    color: #f2f4f7;
    cursor: pointer;
    transition: opacity var(--motion-base, 200ms) ease;
    --icon-size: 1.15rem;

    &:hover {
      background: rgba(32, 38, 46, 0.92);
    }
  }

  // Atada a la barra: la misma variable, sin temporizador propio.
  .salir-suelto--oculto {
    opacity: 0;
    pointer-events: none;
  }

  // ── El buscador de referencias ─────────────────────────────────────────────
  //
  // Colores fijos, como todo lo de esta capa: el cristal de `Modal` usa tokens
  // de paleta (`--glass-tint`, `--glass-blur`) y aquí no hay claro ni oscuro,
  // hay muchos fondos. Con Lumină puesta sobre el fondo `night`, ese cristal
  // saldría casi blanco en mitad de una pantalla negra.
  //
  // El desenfoque va DENTRO de `@supports` con el fondo opaco como base: sin
  // desenfoque, un fondo translúcido deja leer el texto de debajo a través del
  // panel. Y es una superficie fija, que es para lo único que vale el cristal
  // esmerilado (trampa 29) — una capa con `backdrop-filter` sobre un carrete de
  // ciento setenta diapositivas sería otra cosa.
  .velo {
    position: absolute;
    inset: 0;
    z-index: 3;
    background: rgba(8, 10, 14, 0.55);

    @supports (backdrop-filter: blur(1px)) {
      background: rgba(8, 10, 14, 0.38);
      backdrop-filter: blur(10px) saturate(130%);
    }
  }

  .buscador {
    position: absolute;
    top: 12vh;
    left: 50%;
    z-index: 4;
    width: min(26rem, calc(100vw - 2.5rem));
    padding: 0.85rem;
    transform: translateX(-50%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 0.6rem;
    background: #14181e;
    box-shadow: 0 1.5rem 3rem rgba(0, 0, 0, 0.45);

    input {
      width: 100%;
      padding: 0.6rem 0.75rem;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 0.4rem;
      background: rgba(255, 255, 255, 0.06);
      color: #f2f4f7;
      font: inherit;
      font-size: 1rem;

      &::placeholder {
        color: rgba(242, 244, 247, 0.5);
      }

      &:focus {
        outline: 2px solid rgba(255, 255, 255, 0.45);
        outline-offset: 1px;
      }
    }
  }

  .buscador__lista {
    margin: 0.6rem 0 0;
    padding: 0;
    list-style: none;

    button {
      display: block;
      width: 100%;
      padding: 0.55rem 0.6rem;
      border: 0;
      border-radius: 0.35rem;
      background: transparent;
      color: #f2f4f7;
      font: inherit;
      // 2.75rem de alto efectivo: muy por encima del mínimo de 24 px, porque
      // esto se pulsa con el pulgar y tumbado.
      font-size: 0.95rem;
      text-align: left;
      cursor: pointer;

      &:hover,
      &:focus-visible {
        background: rgba(255, 255, 255, 0.12);
      }
    }
  }

  .buscador__vacio {
    margin: 0.6rem 0 0;
    color: rgba(242, 244, 247, 0.62);
    font-size: 0.9rem;
  }

  .aviso-salto {
    position: absolute;
    bottom: 6.5rem;
    left: 50%;
    z-index: 3;
    max-width: min(26rem, calc(100vw - 2.5rem));
    margin: 0;
    padding: 0.55rem 0.9rem;
    transform: translateX(-50%);
    border-left: 3px solid #e0b24a;
    border-radius: 0.35rem;
    background: rgba(20, 24, 30, 0.92);
    color: #f2f4f7;
    font-size: 0.88rem;
    text-align: center;
  }

  .pista-gesto {
    position: absolute;
    left: 50%;
    bottom: 4.1rem;
    transform: translateX(-50%);
    z-index: 3;
    max-width: calc(100vw - 2rem);
    margin: 0;
    padding: 0.4rem 0.8rem;
    border-radius: var(--radius-pill);
    background: rgba(20, 24, 30, 0.86);
    color: #f2f4f7;
    font-size: 0.74rem;
    font-weight: 600;
    text-align: center;
    // Va sobre la zona por la que se desliza: sin esto se tragaría el gesto
    // que la explica.
    pointer-events: none;
  }

  /* La flecha de «sube el dedo».
     En el centro exacto del lateral derecho. Nació 4,5 rem más abajo para
     esquivar el botón de capítulo siguiente, que ocupaba justo esa altura; al
     retirarse ese botón la esquina quedó libre y vuelve a donde se pidió.
     Latido suave con una subida de 6 px: la mancha de opacidad dice «mírame» y
     el recorrido dice hacia dónde. Nunca recibe clics — se pinta sobre la zona
     por la que se desliza, que es lo que la trampa de las mitades táctiles de
     la proyección ya enseñó. */
  .pista-scroll {
    position: absolute;
    right: 1.55rem;
    top: 50%;
    z-index: 2;
    display: grid;
    place-items: center;
    color: #f2f4f7;
    pointer-events: none;
    --icon-size: 1.6rem;
    animation: pista-scroll 2.8s ease-in-out infinite;
  }

  // El centrado vertical va dentro de los fotogramas, no en una declaración
  // aparte: la animación pisa `transform` y la flecha se iría de sitio.
  @keyframes pista-scroll {
    0%,
    100% {
      opacity: 0.24;
      transform: translateY(-50%);
    }
    50% {
      opacity: 0.56;
      transform: translateY(calc(-50% - 6px));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pista-scroll {
      transform: translateY(-50%);
      opacity: 0.42;
      animation: none;
    }
  }

</style>
