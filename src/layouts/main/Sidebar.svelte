<script>
  import Icon from '../../components/Icon.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { _ } from '../../services/i18n.service';
  import { ambitoDeBusqueda, createReferenceSearchForm, filter, selectedBibleVersion } from '../../store/stores';
  import { searchesStore } from '../../store/searchesStore';
  import { searchReferences, formatChapterVerse } from '../../services/referenceSearch.service';
  import { get } from 'svelte/store';
  import { getFilterResult } from '../../services/filter.service';
  import { navegarA } from '../../services/navigation.service';
  import {
    ordenarCandidatas,
    primeraVersionConResultados,
    olvidarVersionConsultada,
  } from '../../services/cross-version-search.service';
  import { versionesDisponibles } from '../../store/bibleVersionsStore';
  import { getBibleVersionConfigOrDefault } from '../../config/bible-versions';
  import { buildBiblePath } from '../../services/bible-route.service';
  import BookDrawer from './BookDrawer.svelte';
  import DictadoBoton from '../../components/DictadoBoton.svelte';

  export let map;
  /**
   * La Biblia cargada. Sólo se usa para que `searchReferences` descarte lo que
   * no existe: «ioan 4 4» ofrecía también 2 Ioan 4:4 y 3 Ioan 4:4, y esos dos
   * libros tienen UN capítulo. Sin ella el buscador funciona igual, pero
   * sugiriendo referencias que no llevan a ninguna parte.
   */
  export let bible = [];
  export let result = [];
  export let count = 0;

  let searchForm = {
    searchText: null,
    searchType: 'smart',
    testament: 'all',
    book: [],
    chapter: [],
  };

  // ── ¿El libro lo eligió el usuario, o viene de estar leyéndolo? ───────────
  //
  // `searchForm.book` llega de dos sitios que significan cosas distintas: del
  // cajón de libros (un ámbito elegido) y de `Result.svelte`, que escribe en el
  // store el libro del capítulo que se está leyendo. Para una búsqueda por
  // texto sólo vale lo primero; el porqué, con las cifras, en
  // `createTextSearchForm` (store/stores.js).
  //
  // Es una bandera del panel y no un campo del formulario a propósito: el
  // formulario se guarda en `localStorage` y viaja al servidor en las búsquedas
  // recientes, y «cómo llegó aquí este libro» no es parte de la búsqueda.
  let ambitoElegido = false;

  // ── Reference search state ────────────────────────────────────────────
  let referenceMatches = [];
  let referenceDropdownOpen = false;
  let referenceSelectedIdx = -1;

  function selectReferenceMatch(match) {
    if (!match) return;
    const version = $selectedBibleVersion;
    const versionConfig = getBibleVersionConfigOrDefault(version);

    // Una referencia de sólo libro —«ioan», que el desplegable ofrece con dos
    // letras— es el principio del libro, o sea el capítulo 1. Sin esto la
    // dirección se quedaba en `/biblia/vdc/ioan`, sin capítulo: en pantalla
    // salía Ioan 1 igualmente, pero sin «capitolul 1» en el título, sin las
    // flechas de capítulo y con una URL que compartida no lleva a lo que se ve.
    // El destino se calcula UNA vez y vale para la ruta y para el formulario.
    const destino = { book: match.book, chapter: Number.isInteger(match.chapter) ? match.chapter : 1 };
    const path = buildBiblePath({
      version: versionConfig.value,
      map,
      book: destino.book,
      chapter: destino.chapter,
      verse: match.verse,
    });

    // El texto se apunta ANTES de limpiarlo: es lo que va al historial.
    const textoBuscado = searchForm.searchText;

    // ── Irse a un versículo es ABANDONAR la búsqueda ──────────────────────
    //
    // Y el texto se va con ella. Si se queda, `Result.svelte` se niega a
    // sincronizar libro y capítulo desde la URL —su guarda es
    // `if (!searchForm.searchText)`— y el clic **parece no hacer nada**: la
    // dirección cambia y la pantalla se queda como estaba, con cero versículos
    // y el título de la búsqueda. Es la trampa 26 otra vez, por el otro lado.
    //
    // Antes no se notaba porque en modo referencia el texto no llegaba nunca al
    // store: el `on:input` del formulario sale antes de tiempo para ese modo.
    // Llega en dos caminos, y los dos son de hoy o de antes: cuando el panel
    // cambia solo al detectar una referencia, y cuando el usuario escribe
    // palabras —que sí se guardan— y cambia el radio a mano después.
    //
    // Y si el modo referencia lo pusimos nosotros, se devuelve el que tenía: se
    // tomó prestado para UNA navegación, y dejárselo puesto le obliga a
    // corregirlo a mano la próxima vez que quiera buscar palabras. No lo ve
    // cambiar porque en ese mismo instante la pantalla pasa a ser el capítulo.
    //
    // Y con el texto no basta: hay que dejar el libro y el capítulo del destino.
    // `syncCurrentBiblePath` (Result.svelte) reescribe la dirección a `/` cuando
    // no hay libro seleccionado, así que limpiando sólo el texto el clic llevaba
    // a la portada. El capítulo va en base 0 en el formulario y en base 1 en la
    // URL, que es el mismo par de índices que usa `Result.svelte` al
    // sincronizarse desde la dirección.
    cancelarFiltroPendiente();
    const tipoFinal = cambioAutomatico ? modoAntesDelCambio || 'smart' : searchForm.searchType;
    cambioAutomatico = false;
    textoRechazado = null;
    // El libro del destino NO es un ámbito elegido. Era la causa que el aviso de
    // «0 rezultate în …» describe desde el principio: buscabas «Ioan 3» por
    // referencia, escribías luego una palabra y la búsqueda se quedaba dentro de
    // Ioan sin que nada lo hubiera pedido.
    ambitoElegido = false;
    searchForm = createReferenceSearchForm(searchForm, destino, tipoFinal);
    if (searchTextInput) searchTextInput.value = '';
    filter.set({ ...searchForm });

    // `navegarA` y no un `pushState` a mano: era una de las copias que describe
    // la trampa 89, y le faltaban las dos cosas que aquí importan — despachar
    // `robibile:navigate` y no subir al principio cuando el destino es un
    // versículo, porque ahí manda el scroll de `Result.svelte`. Sin versículo
    // —«ioan 10»— sí se sube, que es el principio del capítulo.
    navegarA(path, { scrollTop: !match.verse });

    referenceDropdownOpen = false;
    referenceSelectedIdx = -1;
    referenceMatches = [];

    // Guardar en recientes
    if (textoBuscado) {
      searchesStore.save({
        searchText: textoBuscado,
        searchType: 'reference',
        testament: 'all',
        books: null,
        chapters: null,
        locale: currentLocale,
        version: currentVersion,
      });
    }
  }

  // Cambiar de modo resetea el ESTADO de la búsqueda anterior, pero nunca el
  // texto que ha escrito el usuario.
  //
  // Antes sí se borraba al cruzar de palabras a referencia, con el argumento de
  // que son sintaxis distintas. En la práctica el caso frecuente es el
  // contrario: alguien escribe "prov 3 4" buscando por palabras, se da cuenta
  // de que quería una referencia y cambia de modo. Borrarle el texto le obliga
  // a reescribirlo, que es justo lo que venía a evitar. Ahora se conserva y se
  // reinterpreta con el criterio del modo nuevo.
  function onSearchTypeChange() {
    // Lo ha elegido el usuario, así que ya no hay nada que explicarle sobre un
    // cambio que hicimos nosotros.
    cambioAutomatico = false;
    // Estado de la búsqueda anterior: fuera entero. Si algo de esto sobrevive,
    // el modo nuevo hereda sugerencias o desplegables que ya no le pertenecen.
    referenceDropdownOpen = false;
    referenceMatches = [];
    referenceSelectedIdx = -1;
    recentSearchesOpen = false;
    recentReferencesOpen = false;
    recentSearches = [];
    recentReferences = [];

    if (typeof window !== 'undefined') {
      // El libro y el capítulo se releen del STORE, no de la copia del panel.
      //
      // `searchForm` es una foto de `$filter` tomada UNA vez al montar (ver
      // `searchFormInit`), a propósito, para que teclear no se sobreescriba
      // solo. Pero el capítulo lo va cambiando `Result.svelte` conforme se lee,
      // así que la foto envejece: publicándola, pulsar un radio de modo
      // devolvía al store un capítulo de hace rato —o ninguno— y la lectura se
      // iba al capítulo 1 del libro. Medido: leyendo Geneza 12, pulsar «După
      // referință» dejaba la URL en `/` y Geneza 1 en pantalla.
      //
      // Y el texto NO se publica en modo referencia, que es lo que hace ese
      // modo de siempre: allí `$filter.searchText` está vacío y el capítulo se
      // sigue viendo detrás del desplegable. Publicarlo dejaba la pantalla en
      // blanco (ver `pasarAReferencia`).
      const enElStore = get(filter);
      searchForm = {
        ...searchForm,
        book: Array.isArray(enElStore.book) ? [...enElStore.book] : [],
        chapter: Array.isArray(enElStore.chapter) ? [...enElStore.chapter] : [],
      };
      // Refrescar el libro desde el store es traerse la LECTURA, no un ámbito:
      // por eso vuelve a pasar por `ambitoDeBusqueda`. Sin esto, cambiar de modo
      // con texto escrito acotaba la búsqueda al capítulo que se estaba leyendo.
      const textoPublicado = searchForm.searchType === 'reference' ? null : searchForm.searchText;
      filter.set({
        ...searchForm,
        searchText: textoPublicado,
        book: ambitoDeBusqueda({ ...searchForm, searchText: textoPublicado }, ambitoElegido),
      });
    }

    // Reinterpretar lo ya escrito con el criterio del modo nuevo. En modo
    // referencia hay que pedir las sugerencias a mano: el `on:input` no se
    // dispara porque el texto no ha cambiado, sólo su significado.
    if (searchForm.searchType === 'reference' && searchForm.searchText?.trim()) {
      handleReferenceInput();
    }
  }

  function handleReferenceInput() {
    if (searchForm.searchType !== 'reference') return;
    const text = searchForm.searchText || '';

    // Sugerencias e historial nunca a la vez: son dos listas distintas en el
    // mismo hueco de la pantalla y superpuestas no se entiende cuál manda.
    recentReferencesOpen = false;

    // No mostrar hasta que el usuario haya escrito algo
    if (text.trim().length < 2) {
      referenceMatches = [];
      referenceDropdownOpen = false;
      return;
    }

    const matches = searchReferences(text, map, 5, bible);
    referenceMatches = matches;
    referenceSelectedIdx = -1;
    referenceDropdownOpen = matches.length > 0;

    // Aquí no se navega solo. Antes, al quedar un único match con capítulo y
    // versículo, se saltaba directamente: escribiendo "Ioan 3:16" la app se te
    // llevaba en cuanto tecleabas el 1 de 16, porque "Ioan 3:1" ya era único.
    // El salto lo decide el usuario tocando la sugerencia.
  }

  function handleReferenceKeydown(e) {
    if (!referenceDropdownOpen || !referenceMatches.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      referenceSelectedIdx = (referenceSelectedIdx + 1) % referenceMatches.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      referenceSelectedIdx = (referenceSelectedIdx - 1 + referenceMatches.length) % referenceMatches.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const match = referenceSelectedIdx >= 0 ? referenceMatches[referenceSelectedIdx] : referenceMatches[0];
      selectReferenceMatch(match);
    } else if (e.key === 'Escape') {
      referenceDropdownOpen = false;
    }
  }

  function handleReferenceBlur() {
    // Cerrar dropdown con delay para permitir clicks
    setTimeout(() => {
      referenceDropdownOpen = false;
    }, 150);
  }

  let searchTextInput;
  let isBookDrawerOpen = false;
  let recentSearchesOpen = false;
  let recentReferencesOpen = false;
  let recentSearchesPanel;

  // Reactive: version y locale actuales (para filtrar busquedas por version/idioma)
  $: currentLocale = getBibleVersionConfigOrDefault($selectedBibleVersion)?.locale || 'ro';
  $: currentVersion = $selectedBibleVersion || 'vdc';

  // Inicializar searchForm desde el filtro solo una vez (no reactivo,
  // para que el input del usuario no se sobreescriba al teclear)
  let searchFormInit = false;
  $: if (!searchFormInit) {
    searchForm = { ...$filter };
    searchFormInit = true;
  }
  // El libro que se ENSEÑA como ámbito es el elegido, no el que se está
  // leyendo: si no, el botón decía «Ioan» por haber entrado a Ioan y el usuario
  // creía estar acotando algo que no había pedido. De paso, el aviso de «0
  // resultados en …» deja de salir cuando no hay ningún ámbito de verdad.
  // Se comparan las variables directamente, sin envolverlas en un helper, que
  // es lo único que el compilador sabe ver (trampa 23).
  $: selectedBook = ambitoElegido && Array.isArray(searchForm.book) ? (searchForm.book[0] ?? null) : null;
  $: selectedBookName =
    selectedBook !== null && selectedBook !== undefined
      ? map[selectedBook]
      : $_('app.sidebar.scope.' + searchForm.testament);

  // Nota historica: antes habia un cleanup aqui que reseteaba book/chapter
  // cuando testament='all' y book tenia elementos. Eso era para un bug de
  // localStorage legacy, PERO tambien disparaba al remontar Sidebar (cuando
  // el usuario sale de modo lectura con Escape), borrando el book que el
  // Result.svelte acaba de setear desde la URL → URL se reseteaba a /.
  // El radio on:change ya limpia book al cambiar de testament, asi que el
  // cleanup manual ya no es necesario.
  onMount(() => {
    if (window.matchMedia('(min-width: 58rem)').matches) {
      searchTextInput?.focus();
    }
    // Cuando el usuario hace click en un resultado de busqueda por palabras,
    // Result.svelte navega al versículo. En ese momento el form's on:change
    // se dispara (focus sale del input) y re-aplica el searchText, revirtiendo
    // la navegacion. Escuchamos el evento para limpiar el searchForm.
    const handleNavigationAway = (e) => {
      const detail = e?.detail;
      const newPath = detail?.pathname || window.location.pathname;
      // Si la nueva URL es un versiculo de biblia, limpiar el searchForm
      if (newPath && newPath.startsWith('/biblia/') && /\/\d+\/\d+$/.test(newPath)) {
        // Una búsqueda a medio vencer aquí volvería a poner el texto que se
        // acaba de abandonar, 150 ms después de haber navegado.
        cancelarFiltroPendiente();
        if (searchForm.searchText) {
          searchForm = { ...searchForm, searchText: null };
          if (searchTextInput) {
            searchTextInput.value = '';
          }
        }
      }
    };
    window.addEventListener('robibile:navigate', handleNavigationAway);

    // ── Volver a los resultados: rellenar el campo otra vez ─────────────────
    //
    // El panel siembra su `searchForm` de `$filter` UNA sola vez
    // (`searchFormInit`, a propósito, para que teclear no se sobreescriba) y
    // encima `handleNavigationAway` acaba de vaciar el `<input>` a mano. Así que
    // al restaurar la búsqueda desde `Result.svelte` hacen falta las dos cosas,
    // o los resultados vuelven con el buscador en blanco y la siguiente tecla
    // borra la búsqueda recién restaurada.
    //
    // Un listener y no una dependencia reactiva de `$filter`: reaccionar al
    // store es justo lo que `searchFormInit` existe para evitar.
    const restaurarBusqueda = (e) => {
      const form = e?.detail;
      if (!form?.searchText) return;
      cancelarFiltroPendiente();
      cambioAutomatico = false;
      textoRechazado = null;
      // El ámbito guardado en el billete es el que produjo esos resultados, así
      // que al volver vuelve a valer tal cual (ver `ambitoDeBusqueda`).
      ambitoElegido = Array.isArray(form.book) && form.book.length > 0;
      searchForm = {
        ...searchForm,
        searchText: form.searchText,
        searchType: form.searchType || 'smart',
        testament: form.testament || 'all',
        book: Array.isArray(form.book) ? [...form.book] : [],
        chapter: Array.isArray(form.chapter) ? [...form.chapter] : [],
      };
      if (searchTextInput) searchTextInput.value = form.searchText;
    };
    window.addEventListener('robible:restaurar-busqueda', restaurarBusqueda);

    return () => {
      window.removeEventListener('robibile:navigate', handleNavigationAway);
      window.removeEventListener('robible:restaurar-busqueda', restaurarBusqueda);
    };
  });

  const updateFilter = (form) => {
    // Cualquier actualización inmediata gana a la que estuviera esperando: sin
    // esto, borrar con el aspa y ver cómo el texto vuelve solo 150 ms después.
    cancelarFiltroPendiente();
    // El ámbito de una búsqueda por texto sólo vale si lo eligió el usuario
    // (ver `ambitoDeBusqueda`). Sin texto, `book` es el capítulo que se está
    // leyendo y se publica tal cual, como siempre.
    const nextForm = {
      ...form,
      chapter: [],
      book: ambitoDeBusqueda(form, ambitoElegido),
    };
    searchForm = nextForm;
    filter.set(nextForm);
    // NO guardar aquí — se guarda solo cuando el usuario termina de escribir
    // (ver saveCurrentSearchDebounced o selectRecentSearch)
  };

  // ── Un respiro antes de buscar ──────────────────────────────────────────
  //
  // Buscar cuesta hoy 3 ms (`search-index.service.js`), pero PINTAR el
  // resultado cuesta 60-85: son hasta 200 versículos, cada uno con sus siete
  // botones y sus consultas a notas, temas y subrayados. Tecleando «Dumnezeu»
  // eso son ocho repintados completos, siete de los cuales nadie llega a leer.
  //
  // Con 150 ms, escribir de corrido produce UNO. El campo sigue respondiendo al
  // instante porque su valor es estado local del componente: lo único que
  // espera es la búsqueda. Sólo se aplica al teclear; elegir un libro, borrar o
  // cambiar de ámbito siguen siendo inmediatos, que es lo que se espera de un
  // clic.
  const RESPIRO_BUSQUEDA = 150;
  let temporizadorFiltro = null;

  function cancelarFiltroPendiente() {
    if (temporizadorFiltro) {
      clearTimeout(temporizadorFiltro);
      temporizadorFiltro = null;
    }
  }

  /**
   * Enter en el buscador: aplicar ya, sin esperar el respiro de 150 ms.
   *
   * En modo referencia no hace nada aquí porque ya lo atiende
   * `handleReferenceKeydown`, que salta a la sugerencia elegida.
   */
  function alEnviarElFormulario() {
    if (searchForm.searchType === 'reference') return;
    cancelarFiltroPendiente();
    aplicarBusqueda();
  }

  const updateFilterConRespiro = () => {
    cancelarFiltroPendiente();
    temporizadorFiltro = setTimeout(() => {
      temporizadorFiltro = null;
      // Se lee `searchForm` al vencer y no una copia de ahora: lo que hay que
      // buscar es la última letra escrita, no la de hace 150 ms.
      aplicarBusqueda();
    }, RESPIRO_BUSQUEDA);
  };

  // ── Escribir una referencia sin haber cambiado de modo ───────────────────
  //
  // «Pongo juan 2 3 sin darme cuenta de que lo que quiero es por referencia».
  // Hoy eso son cero resultados y nada más: la aplicación sabe perfectamente
  // que «juan 2 3» es Juan 2:3 y se calla porque el usuario no marcó el radio
  // correcto. Elegir el modo antes de escribir es trabajo de la aplicación.
  //
  // El cambio es automático y sólo va en UN sentido, hacia la referencia, y
  // sólo cuando buscar las palabras no encuentra NADA: ahí no hay nada que
  // perder, la pantalla estaba vacía. Al revés —de referencia a palabras— se
  // ofrece con un botón y no se hace solo: escribiendo «iona si balena», la
  // primera palabra empareja un libro y la segunda ya no, así que el modo
  // cambiaría solo dos veces mientras se teclea una frase.
  const pareceReferencia = (texto) => {
    const limpio = (texto || '').trim();
    // Hace falta un nombre y un número. Sin número, «juan» es sólo una palabra
    // que alguien puede querer buscar —y buscarla es justo lo que ha pedido—.
    return limpio.length >= 3 && /\p{L}/u.test(limpio) && /\d/.test(limpio);
  };

  /** Las referencias que existen de verdad para lo escrito. */
  const referenciasDeTexto = (texto) =>
    pareceReferencia(texto) ? searchReferences(texto, map, 5, bible).filter((m) => m.chapter != null) : [];

  /** true si la búsqueda por palabras no devolvería absolutamente nada. */
  const sinResultadosComoPalabras = () =>
    getFilterResult(bible, map, { ...searchForm, searchType: 'smart' }).length === 0;

  // Lo que el usuario ya rechazó: si ha vuelto a las palabras a propósito, no
  // se le vuelve a cambiar el modo por seguir escribiendo lo mismo. Se compara
  // por prefijo y no por igualdad, porque lo normal tras volver es añadir algo
  // —«ioan 2 3» → «ioan 2 30»— y sería el mismo tirón otra vez.
  let textoRechazado = null;

  function aplicarBusqueda() {
    const texto = (searchForm.searchText || '').trim();
    if (textoRechazado && !texto.startsWith(textoRechazado)) textoRechazado = null;

    if (searchForm.searchType !== 'reference' && !textoRechazado) {
      const detectadas = referenciasDeTexto(searchForm.searchText);
      if (detectadas.length && sinResultadosComoPalabras()) {
        pasarAReferencia(detectadas);
        return;
      }
    }
    updateFilter(searchForm);
  }

  function pasarAReferencia(detectadas) {
    modoAntesDelCambio = searchForm.searchType;
    cambioAutomatico = true;
    searchForm = { ...searchForm, searchType: 'reference' };

    // El texto se queda en el campo y NO va al store, que es lo que hace el
    // modo referencia de toda la vida: allí el `on:input` del formulario sale
    // antes de tiempo y `$filter.searchText` nunca se llena.
    //
    // Publicarlo dejaba la pantalla en blanco y borraba el capítulo que se
    // estaba leyendo: `getFilterResult` no tiene caso para `reference` y
    // devuelve lista vacía, la plantilla de `Result` esconde a la vez el
    // capítulo (`!searchText`) y el recuento (`searchType !== 'reference'`), y
    // `syncCurrentBiblePath` reescribe la dirección a `/`. Quien escribiera una
    // referencia y cerrara el desplegable sin elegir —un Escape, un toque
    // fuera— se quedaba mirando una página vacía, sin su capítulo y sin manera
    // evidente de volver. Así el capítulo sigue detrás del desplegable.
    filter.set({ ...searchForm, searchText: null });
    referenceMatches = detectadas;
    referenceSelectedIdx = -1;
    referenceDropdownOpen = true;
    closeRecentSearches();
  }

  /** La vuelta: lo escrito no era una referencia, o no la quería. */
  const buscarComoPalabras = () => {
    cambioAutomatico = false;
    textoRechazado = (searchForm.searchText || '').trim() || null;
    referenceDropdownOpen = false;
    referenceMatches = [];
    updateFilter({ ...searchForm, searchType: 'smart' });
  };

  // ¿El modo referencia lo pusimos nosotros? Decide si se explica o no, y a
  // qué modo se vuelve cuando la referencia ya ha llevado a su versículo.
  let cambioAutomatico = false;
  let modoAntesDelCambio = 'smart';

  // En modo referencia, lo escrito no empareja ninguna: se ofrece buscarlo como
  // palabras, con el recuento por delante para que se vea que hay algo.
  $: resultadosComoPalabras =
    searchForm.searchType === 'reference' && !referenceMatches.length && (searchForm.searchText?.trim().length || 0) > 2
      ? getFilterResult(bible, map, { ...searchForm, searchType: 'smart' }).length
      : 0;

  // Debounce para guardar la búsqueda solo cuando el usuario deja de teclear
  let saveSearchTimer = null;
  const saveCurrentSearchDebounced = () => {
    if (saveSearchTimer) clearTimeout(saveSearchTimer);
    saveSearchTimer = setTimeout(() => {
      if (searchForm.searchText && searchForm.searchText.trim()) {
        searchesStore.save({
          searchText: searchForm.searchText,
          searchType: searchForm.searchType,
          testament: searchForm.testament,
          books: searchForm.book,
          chapters: searchForm.chapter,
          locale: currentLocale,
          version: currentVersion,
        });
      }
    }, 1500); // 1.5s después de la última tecla
  };

  onDestroy(() => {
    if (saveSearchTimer) clearTimeout(saveSearchTimer);
    cancelarFiltroPendiente();
    cancelarSugerenciaVersion();
    // La Biblia que se consultó para el aviso son megabytes que ya no hacen
    // falta: sin esto se quedaría viva mientras dure la pestaña.
    olvidarVersionConsultada();
  });

  const resetForm = () => {
    cambioAutomatico = false;
    textoRechazado = null;
    ambitoElegido = false;
    searchForm = {
      searchText: null,
      searchType: 'smart',
      testament: 'all',
      book: [],
      chapter: [],
    };
    updateFilter(searchForm);
  };

  const selectBook = (bookId) => {
    cancelarFiltroPendiente();
    // Aquí es donde el ámbito se elige de verdad: es el único sitio, junto con
    // una búsqueda guardada que ya lo traía, del que `ambitoElegido` sale true.
    ambitoElegido = true;
    searchForm = {
      ...searchForm,
      testament: 'all',
      book: [bookId],
      chapter: [],
    };
    filter.set({ ...searchForm });
  };

  const cleanBook = () => {
    ambitoElegido = false;
    searchForm.book = [];
    searchForm.chapter = [];
    updateFilter(searchForm);
  };

  const clearInput = () => {
    searchForm.searchText = null;
    cambioAutomatico = false;
    textoRechazado = null;
    updateFilter(searchForm);
    // Al vaciar el campo se vuelve al punto de partida, así que el historial
    // tiene sentido otra vez. Sólo si el campo sigue teniendo el foco: si el
    // usuario ha pulsado la X para irse, no le abrimos un panel encima.
    referenceMatches = [];
    referenceDropdownOpen = false;
    if (typeof document !== 'undefined' && document.activeElement === searchTextInput) {
      openRecentSearches();
    }
  };

  // ── Recent searches ────────────────────────────────
  let recentSearches = [];
  let recentReferences = [];

  const openRecentSearches = () => {
    // El historial es una ayuda para empezar, no para afinar: en cuanto hay
    // texto estorba, porque lo que el usuario quiere ver son los resultados o
    // las sugerencias de lo que está escribiendo.
    if (searchForm.searchText?.trim()) {
      closeRecentSearches();
      return;
    }
    // Solo abrir el dropdown correspondiente al modo actual
    if (searchForm.searchType === 'reference') {
      recentReferences = searchesStore.recentFiltered(8, {
        searchType: 'reference',
        locale: currentLocale,
        version: currentVersion,
      });
      recentReferencesOpen = recentReferences.length > 0;
      recentSearchesOpen = false;
    } else {
      recentSearches = searchesStore.recentFiltered(8, {
        searchType: searchForm.searchType,
        locale: currentLocale,
        version: currentVersion,
      });
      recentSearchesOpen = recentSearches.length > 0;
      recentReferencesOpen = false;
    }
  };

  const closeRecentSearches = () => {
    recentSearchesOpen = false;
    recentReferencesOpen = false;
  };

  const applyRecentSearch = (s) => {
    // Para busquedas por referencia, parsear y navegar
    if (s.searchType === 'reference') {
      const matches = searchReferences(s.searchText, map, 5, bible);
      if (matches.length === 1) {
        selectReferenceMatch(matches[0]);
      } else if (matches.length > 1) {
        // Restaurar el texto y mostrar el dropdown
        searchForm = {
          ...searchForm,
          searchText: s.searchText,
          searchType: 'reference',
        };
        referenceMatches = matches;
        referenceDropdownOpen = true;
        closeRecentSearches();
      } else {
        // Sin match, restaurar el texto
        searchForm = { ...searchForm, searchText: s.searchText, searchType: 'reference' };
        closeRecentSearches();
      }
      return;
    }
    // Busqueda normal: restaurar el form. El tipo guardado puede ser de los
    // viejos (`match`, `every`, `some`): todos son hoy el mismo modo.
    //
    // El ámbito guardado SÍ lo eligió el usuario en su día —se guarda al
    // terminar de escribir, con el libro que tuviera puesto—, así que al
    // restaurarlo vuelve a valer. Si la búsqueda se guardó sin libro, el ámbito
    // vuelve a ser toda la Biblia.
    ambitoElegido = Array.isArray(s.books) && s.books.length > 0;
    searchForm = {
      ...searchForm,
      searchText: s.searchText,
      searchType: 'smart',
      testament: s.testament || 'all',
      book: Array.isArray(s.books) ? s.books : [],
      chapter: Array.isArray(s.chapters) ? s.chapters : [],
    };
    updateFilter(searchForm);
    closeRecentSearches();
  };

  const deleteRecentSearch = async (e, id) => {
    e.stopPropagation();
    await searchesStore.remove(id);
    openRecentSearches();
    if (searchForm.searchType === 'reference') {
      if (recentReferences.length === 0) closeRecentSearches();
    } else {
      if (recentSearches.length === 0) closeRecentSearches();
    }
  };

  const handleInputFocus = () => {
    openRecentSearches();
  };

  // Un único manejador de `on:input` para los dos modos: así la regla del
  // historial (fuera en cuanto hay texto, de vuelta al vaciarlo) vive en un
  // solo sitio y no se desincroniza entre palabras y referencia.
  const handleSearchInput = () => {
    openRecentSearches(); // cierra si hay texto, reabre si el campo queda vacío

    if (searchForm.searchType === 'reference') {
      handleReferenceInput();
    } else {
      saveCurrentSearchDebounced();
    }
  };

  /**
   * Lo dictado entra en el campo como si se hubiera tecleado.
   *
   * Se pasa por `handleSearchInput` para que haga exactamente lo mismo que al
   * escribir —sugerencias de referencia o búsqueda por texto, según el modo—,
   * en vez de duplicar aquí esa decisión. Y sólo cuando el reconocedor da la
   * frase por terminada: con los parciales, el desplegable parpadeaba entero en
   * cada sílaba.
   */
  const alDictarBusqueda = (texto, final) => {
    searchForm.searchText = texto;
    if (!final) return;
    handleSearchInput();
    if (searchForm.searchType !== 'reference') updateFilter(searchForm);
  };

  /**
   * Quita el libro y el capítulo y repite la búsqueda en toda la Biblia.
   *
   * Es la salida del callejón: el usuario ve «0 resultados en Ioan» y con un
   * clic busca en los 66 libros, sin tener que averiguar dónde se quita ese
   * filtro ni entender que lo tenía puesto.
   */
  const buscarEnTodaLaBiblia = () => {
    ambitoElegido = false;
    updateFilter({ ...searchForm, testament: 'all', book: [], chapter: [] });
  };

  // ── Cero resultados porque la Biblia puesta es la de otro idioma ─────────
  //
  // «Soy rumano, busco una palabra en rumano y sin darme cuenta tengo la Biblia
  // en español»: el buscador devuelve cero y no hay nada que lo explique. Se
  // mira si alguna de las versiones activas sí tiene resultados y se ofrece el
  // cambio. El porqué de cuáles se prueban y de cuándo se baja algo está en
  // `cross-version-search.service.js`.
  //
  // Se espera medio segundo desde que la búsqueda se queda en cero: mientras se
  // escribe, el cero es lo normal —«dra» todavía no es «dragoste»— y buscar en
  // otra Biblia en cada tecla sería trabajo tirado.
  const ESPERA_OTRA_VERSION = 500;
  let sugerenciaVersion = null;
  let temporizadorVersion = null;
  let peticionVersion = 0;
  let abortoVersion = null;

  function cancelarSugerenciaVersion() {
    if (temporizadorVersion) clearTimeout(temporizadorVersion);
    temporizadorVersion = null;
    abortoVersion?.abort();
    abortoVersion = null;
  }

  /**
   * No lee nada que asigne, así que no puede realimentarse: depende del texto,
   * del recuento y de la versión, y sólo escribe en `sugerenciaVersion`.
   */
  function revisarOtrasVersiones(texto, tipo, cuantos, versionActual, disponibles) {
    cancelarSugerenciaVersion();
    const peticion = ++peticionVersion;
    sugerenciaVersion = null;

    if (tipo === 'reference' || !texto || texto.trim().length < 3 || cuantos > 0) return;

    temporizadorVersion = setTimeout(async () => {
      const candidatas = ordenarCandidatas(
        versionActual,
        (disponibles || []).map((v) => v.value),
      );
      if (!candidatas.length) return;
      abortoVersion = new AbortController();
      const encontrada = await primeraVersionConResultados({ ...searchForm }, candidatas, abortoVersion.signal);
      // El usuario ha seguido escribiendo mientras se buscaba: lo de antes ya no
      // vale, y pintarlo enseñaría un aviso sobre una búsqueda que ya no está.
      if (peticion === peticionVersion) sugerenciaVersion = encontrada;
    }, ESPERA_OTRA_VERSION);
  }

  $: revisarOtrasVersiones(searchForm.searchText, searchForm.searchType, count, $selectedBibleVersion, $versionesDisponibles);

  const irALaVersionSugerida = () => {
    if (!sugerenciaVersion) return;
    // Sólo cambiar la versión: el texto buscado vive en el store del filtro y
    // sobrevive a la recarga de la Biblia, así que los resultados salen solos.
    selectedBibleVersion.set(sugerenciaVersion.version);
    sugerenciaVersion = null;
  };

  const handleInputBlur = () => {
    // Delay para permitir click en los items del dropdown
    setTimeout(() => {
      if (recentSearchesPanel && !recentSearchesPanel.contains(document.activeElement)) {
        closeRecentSearches();
      }
    }, 150);
  };
</script>

<BookDrawer
  open={isBookDrawerOpen}
  {map}
  {selectedBook}
  onClose={() => (isBookDrawerOpen = false)}
  onSelect={selectBook}
/>

<div class="sidebar sticky">
  <!-- `on:submit|preventDefault` no es una precaución teórica: sin él, pulsar
       Enter en el buscador SACA AL USUARIO DE LA APLICACIÓN.
       Este formulario tiene exactamente un campo de texto y ningún botón de
       enviar, que es la receta del envío implícito del HTML: el navegador hace
       una navegación de verdad a `?searchType=…&testament=…` —el texto ni
       siquiera viaja, el input no tiene `name`— y la aplicación se recarga
       entera, con la Biblia otra vez. Sin sesión iniciada, `main.js` remata
       mandando al visitante a `/landing`: se pierden la búsqueda, el capítulo y
       la sesión de lectura. Medido en el navegador; nunca hubo un `on:submit`
       aquí, así que llevaba así desde siempre.
       De paso, Enter deja de no hacer nada y aplica la búsqueda en el acto. -->
  <form
    on:submit|preventDefault={alEnviarElFormulario}
    on:change|stopPropagation={(e) => {
      // Igual que en `input`: sólo el campo de texto. El `change` de un radio
      // burbujea hasta aquí DESPUÉS de su propio manejador, así que volvía a
      // entrar en `updateFilter` —que fuerza `chapter: []`— y deshacía lo que
      // `onSearchTypeChange` acababa de conservar. Cada radio tiene su
      // manejador y sabe lo que le toca tocar: el de modo no cambia el ámbito,
      // y el de testamento sí lo limpia, a propósito, en `cleanBook`.
      if (e.target !== searchTextInput) return;
      if (searchForm.searchType !== 'reference') updateFilter(searchForm);
    }}
    on:input|stopPropagation={(e) => {
      // Sólo el campo de texto. Los radios disparan `input` ADEMÁS de `change`,
      // y por esa puerta entraban en `updateFilter`, que fuerza `chapter: []`:
      // pulsar un modo de búsqueda mientras se lee tiraba el capítulo. De los
      // radios se encarga `on:change`, que es quien sabe lo que cada uno toca.
      if (e.target !== searchTextInput) return;
      if (searchForm.searchType === 'reference') return;
      updateFilterConRespiro();
    }}
  >
    <div class="block-erase">
      <span class="filter-text"
        ><span class="filter-text__icono" aria-hidden="true"><Icon name="filter" /></span>{$_(
          'app.sidebar.filter',
        )}</span
      >
      <button class="button__erase" on:click|stopPropagation={resetForm} type="button">
        <span class="icon-delete icon--M" aria-hidden="true"></span>{$_('app.sidebar.clear_search')}
      </button>
    </div>

    <div class="divider"></div>
    <div class="input-search" class:input-search--with-dropdown={recentSearchesOpen || referenceDropdownOpen}>
      <input
        id="searchText"
        type="text"
        autocomplete="off"
        spellcheck="false"
        bind:value={searchForm.searchText}
        placeholder={searchForm.searchType === 'reference'
          ? $_('app.sidebar.form.reference_placeholder')
          : $_('app.sidebar.form.search_placeholder')}
        bind:this={searchTextInput}
        on:focus={handleInputFocus}
        on:blur={searchForm.searchType === 'reference' ? handleReferenceBlur : handleInputBlur}
        on:input={handleSearchInput}
        on:keydown={searchForm.searchType === 'reference' ? handleReferenceKeydown : undefined}
      />
      <!-- Dictar la búsqueda, DENTRO del campo y a la izquierda, donde empieza
           el texto: es lo que se hace antes de escribir. El aspa de borrar va
           al otro extremo, que es lo que se hace después. El modo lo decide el
           tipo activo: en «referencia» hay que convertir «trei șaisprezece» en
           «3 16»; en los demás el texto va tal cual. -->
      <span class="input-search__micro">
        <DictadoBoton
          modo={searchForm.searchType === 'reference' ? 'referencia' : 'libre'}
          locale={getBibleVersionConfigOrDefault($selectedBibleVersion)?.locale}
          etiqueta={searchForm.searchType === 'reference'
            ? $_('app.speech.start_reference')
            : $_('app.speech.start_phrase')}
          alDictar={alDictarBusqueda}
        />
      </span>
      <button class="clear-search" type="button" aria-label={$_('app.sidebar.clear_search_text')} on:click={clearInput}>
        <span class="icon-error icon--input" aria-hidden="true"></span>
      </button>
    </div>

    <!-- Reference search dropdown -->
    {#if searchForm.searchType === 'reference' && referenceDropdownOpen && referenceMatches.length > 0}
      <div class="reference-dropdown" role="listbox" aria-label={$_('app.sidebar.search_type.reference')}>
        {#each referenceMatches as match, idx (idx)}
          <button
            type="button"
            class="reference-option"
            class:reference-option--active={idx === referenceSelectedIdx}
            role="option"
            aria-selected={idx === referenceSelectedIdx}
            on:click={() => selectReferenceMatch(match)}
          >
            <span class="reference-option__book">{match.name}</span>
            {#if match.chapter}
              <!-- La parte numérica la compone el servicio: aquí se escribía a
                   mano y por eso un rango («ioan 3:16-18») se anunciaba como si
                   fuese un versículo suelto. -->
              <span class="reference-option__ref">{formatChapterVerse(match)}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}

    <!-- Las dos caras del modo referencia:
         · lo pusimos nosotros porque lo escrito era una referencia y como
           palabras no encontraba nada → se explica y se deja volver;
         · el usuario lo eligió pero lo escrito no es ninguna referencia → se
           ofrece buscarlo como palabras, con el recuento por delante.
         El botón es el mismo en los dos casos, así que van juntos. -->
    {#if searchForm.searchType === 'reference' && (cambioAutomatico || resultadosComoPalabras > 0)}
      <div class="pista" role="status">
        <p>
          {cambioAutomatico
            ? $_('app.sidebar.switched_to_reference')
            : $_('app.sidebar.not_a_reference')}
        </p>
        <!-- Con el cambio automático el recuento es cero —es justo por eso por
             lo que se cambió—, así que ahí el botón no lleva número: prometer
             «(0)» es peor que no prometer nada. -->
        <button type="button" on:click={buscarComoPalabras}>
          {resultadosComoPalabras > 0
            ? $_('app.sidebar.search_words_instead', { count: resultadosComoPalabras })
            : $_('app.sidebar.search_words_anyway')}
        </button>
      </div>
    {/if}

    <!-- Recent references dropdown (solo en modo referencia) -->
    {#if searchForm.searchType === 'reference' && recentReferencesOpen && recentReferences.length > 0}
      <div
        class="recent-searches"
        bind:this={recentSearchesPanel}
        role="listbox"
        aria-label={$_('app.sidebar.search_type.reference')}
      >
        {#each recentReferences as s (s.id)}
          <div
            class="recent-search-item"
            role="option"
            aria-selected="false"
            tabindex="0"
            on:click={() => applyRecentSearch(s)}
            on:keydown={(e) => e.key === 'Enter' && applyRecentSearch(s)}
          >
            <span class="recent-search-item__icon" aria-hidden="true">
              <Icon name="book" size="14px" />
            </span>
            <span class="recent-search-item__text">{s.searchText}</span>
            <button
              type="button"
              class="recent-search-item__delete"
              aria-label={$_('app.sidebar.recent_searches_delete')}
              on:click={(e) => deleteRecentSearch(e, s.id)}
            >
              <Icon name="close" size="12px" />
            </button>
          </div>
        {/each}
      </div>
    {/if}

    <!-- Recent word searches dropdown (solo en modos que no son referencia) -->
    {#if searchForm.searchType !== 'reference' && recentSearchesOpen && recentSearches.length > 0}
      <div
        class="recent-searches"
        bind:this={recentSearchesPanel}
        role="listbox"
        aria-label={$_('app.sidebar.recent_searches_label')}
      >
        {#each recentSearches as s (s.id)}
          <div
            class="recent-search-item"
            role="option"
            aria-selected="false"
            tabindex="0"
            on:click={() => applyRecentSearch(s)}
            on:keydown={(e) => e.key === 'Enter' && applyRecentSearch(s)}
          >
            <span class="recent-search-item__icon" aria-hidden="true">
              <Icon name="search" size="14px" />
            </span>
            <span class="recent-search-item__text">{s.searchText}</span>
            <button
              type="button"
              class="recent-search-item__delete"
              aria-label={$_('app.sidebar.recent_searches_delete')}
              on:click={(e) => deleteRecentSearch(e, s.id)}
            >
              <Icon name="close" size="12px" />
            </button>
          </div>
        {/each}
      </div>
    {/if}
    <!-- El recuento no tiene sentido buscando por referencia: allí no hay
         "N resultados", hay una lista corta de sugerencias que se toca. -->
    {#if searchForm.searchText && searchForm.searchType !== 'reference'}
      <p class="search-result-count" aria-live="polite">
        {$_('app.result.result_count_start')}
        <span>{result.length}</span>
        {$_('app.result.result_count_end', { total: count })}
      </p>

      <!-- Cero resultados con un libro puesto: casi siempre es que el ámbito se
           quedó de una búsqueda anterior. Pasaba sobre todo al venir de una
           búsqueda por referencia, que deja el libro seleccionado: escribías una
           palabra, no salía nada, y no había forma de ver que estabas buscando
           dentro de un solo libro.
           Se compara contra las variables directamente y no con un helper: el
           compilador no ve la dependencia envuelta en una función (trampa 23). -->
      {#if count === 0 && selectedBook !== null && selectedBook !== undefined}
        <div class="pista" role="status">
          <p>{$_('app.sidebar.no_results_in_book', { book: map[selectedBook] || '' })}</p>
          <button type="button" on:click={buscarEnTodaLaBiblia}>
            {$_('app.sidebar.search_whole_bible')}
          </button>
        </div>
        <!-- El libro pegado va primero: es la causa más probable y la que se
             arregla sin cambiar de Biblia. Si aun así no hay nada, en la
             siguiente pasada aparece el aviso de la versión. -->
      {:else if count === 0 && sugerenciaVersion}
        <div class="pista" role="status">
          <p>
            {$_('app.sidebar.no_results_in_version', {
              version: getBibleVersionConfigOrDefault($selectedBibleVersion)?.bibleName || '',
            })}
          </p>
          <button type="button" on:click={irALaVersionSugerida}>
            {$_('app.sidebar.search_in_version', {
              version: sugerenciaVersion.bibleName,
              count: sugerenciaVersion.count,
            })}
          </button>
        </div>
      {/if}
    {/if}

    <div class="margin-up">{$_('app.sidebar.search_type_label')}</div>

    <!-- Dos opciones, no cuatro.
         «Conține expresia» y «conține cuvintele» eran dos radios que obligaban
         a entender la diferencia ANTES de buscar, y la secuencia real era
         siempre la misma: se busca la expresión y, si sale poco, se amplía a
         las palabras. Eso lo hace ahora el buscador solo (`smart` en
         `filter.service.js`). «Oricare cuvânt» se había retirado ya el 15 sep
         2026 por devolver miles de versículos. Los tres tipos viejos siguen
         funcionando para las búsquedas guardadas y para el modo proyección. -->
    <label class="radio__label" for="smart">
      <input
        type="radio"
        id="smart"
        name="searchType"
        value="smart"
        bind:group={searchForm.searchType}
        on:change={onSearchTypeChange}
      />
      <span>{$_('app.sidebar.search_type.smart')}</span>
    </label>

    <label class="radio__label radio__label--with-badge" for="reference">
      <input
        type="radio"
        id="reference"
        name="searchType"
        value="reference"
        bind:group={searchForm.searchType}
        on:change={onSearchTypeChange}
      />
      <span>{$_('app.sidebar.search_type.reference')}<span class="badge-new">New</span></span>
    </label>

    <div class="margin-up">{$_('app.sidebar.search_scope_label')}</div>

    <label class="radio__label" for="all">
      <input
        type="radio"
        id="all"
        name="testament"
        value="all"
        bind:group={searchForm.testament}
        on:change={cleanBook}
      />
      <span>{$_('app.sidebar.scope.all')}</span>
    </label>

    <label class="radio__label" for="ot">
      <input type="radio" id="ot" name="testament" value="ot" bind:group={searchForm.testament} on:change={cleanBook} />
      <span>{$_('app.sidebar.scope.ot')}</span>
    </label>

    <label class="radio__label" for="nt">
      <input type="radio" id="nt" name="testament" value="nt" bind:group={searchForm.testament} on:change={cleanBook} />
      <span>{$_('app.sidebar.scope.nt')}</span>
    </label>

    <div class="book-picker">
      <div>
        <strong>{selectedBookName}</strong>
      </div>
      <button
        type="button"
        class:book-picker__button--active={selectedBook !== null && selectedBook !== undefined}
        class="book-picker__button"
        on:click={() => (isBookDrawerOpen = true)}
      >
        {$_('app.sidebar.choose_book')}
      </button>
    </div>
  </form>
</div>

<style lang="scss">
  * {
    font-weight: 300;
  }

  // El panel de filtros es la única superficie oscura de la app: texto claro.
  div {
    color: var(--color-on-sidebar);
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    max-height: 100dvh;
    overflow-y: auto;
    padding: 2rem;
    scrollbar-color: color-mix(in srgb, var(--color-on-sidebar) 35%, transparent) transparent;
  }

  input[type='text'] {
    height: var(--input-height);
    // Hueco a los dos lados: micrófono a la izquierda, aspa de borrar a la
    // derecha. Sin esto, el texto pasa por debajo de los dos.
    padding: 0 2.5rem 0 2.4rem;
    border: solid 1px color-mix(in srgb, var(--color-on-sidebar) 38%, transparent);
    background-color: var(--color-sidebar);
    color: var(--color-on-sidebar);
    outline: none;
    transition: var(--transition);
    width: 100%;
    min-width: 0;
    border-radius: 0.25rem;
  }

  input[type='text']:hover,
  input[type='text']:focus {
    border-color: var(--color-blue);
  }

  input[type='text']::placeholder {
    color: color-mix(in srgb, var(--color-on-sidebar) 72%, transparent);
  }

  .radio__label {
    align-items: center;
    display: inline-flex;
    gap: 0.5rem;
    margin-left: 1rem;
    line-height: 1.45;
    // 23 px de alto se quedaba justo por debajo del mínimo de WCAG 2.5.8.
    min-height: 1.5rem;

    // Contenedor del texto + badge New
    > span {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
    }

    input[type='radio'] {
      position: absolute;
      cursor: pointer;
      opacity: 0;
      + span {
        &:before {
          content: '';
          border-radius: 100%;
          border: 1px solid color-mix(in srgb, var(--color-on-sidebar) 62%, transparent);
          display: inline-block;
          width: 1.2em;
          height: 1.2em;
          top: -0.2em;
          margin-right: 1em;
          vertical-align: top;
          cursor: pointer;
          text-align: center;
          transition: all var(--motion-slow) ease;
        }
      }
      &:checked {
        + span {
          &:before {
            background-color: var(--color-blue);
            box-shadow: inset 0 0 0 4px color-mix(in srgb, var(--color-on-sidebar) 92%, transparent);
          }
        }
      }
      &:focus {
        + span {
          &:before {
            outline: 2px solid color-mix(in srgb, var(--color-on-sidebar) 70%, transparent);
            outline-offset: 2px;
            border-color: var(--color-blue);
          }
        }
      }
      &:disabled {
        + span {
          &:before {
            box-shadow: inset 0 0 0 4px color-mix(in srgb, var(--color-on-sidebar) 92%, transparent);
            border-color: color-mix(in srgb, var(--color-on-sidebar) 62%, transparent);
            background: color-mix(in srgb, var(--color-on-sidebar) 62%, transparent);
          }
        }
      }
      + span {
        &:empty {
          &:before {
            margin-right: 0;
          }
        }
      }
    }
  }

  .margin-up {
    padding-top: 0.5em;
  }

  label {
    cursor: pointer;
    display: block;
    margin-bottom: 0.2rem;
    color: color-mix(in srgb, var(--color-on-sidebar) 74%, transparent);
    font-size: 1rem;
  }

  .divider {
    border-top: 0.05rem var(--border-gray);
    margin-top: 0.5rem;
    margin-bottom: 1rem;
  }

  .block-erase {
    display: flex;
    gap: 1rem;
    justify-content: space-between;
    align-items: center;
  }

  // Mismo lenguaje visual que `.book-picker__button`: son los dos botones de
  // la barra lateral y estaban dibujados de dos maneras distintas.
  //
  // El de antes iba relleno de acento y su `:hover` era un resplandor
  // (`box-shadow: 0 0 4px 1px`, con desenfoque y en azul opaco), mientras que
  // el de elegir libro usa el anillo nítido y translúcido que lleva el resto de
  // la aplicación. Se unifica hacia el anillo: relleno sólido para borrar la
  // búsqueda pesaba más que la acción, que es secundaria y destructiva.
  .button__erase {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: max-content;
    height: var(--button-height);
    border: 1px solid color-mix(in srgb, var(--color-accent) 54%, transparent);
    border-radius: 0.25rem;
    background: color-mix(in srgb, var(--color-on-sidebar) 8%, transparent);
    color: var(--color-on-sidebar);
    font-size: 14px;
    font-weight: 600;
    transition: var(--transition);

    &:hover,
    &:focus-visible {
      background: color-mix(in srgb, var(--color-accent) 28%, transparent);
      border-color: var(--color-blue);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 18%, transparent);
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-on-sidebar) 70%, transparent);
      outline-offset: 2px;
    }
  }

  form {
    display: contents;
  }

  .book-picker {
    display: grid;
    gap: 0.75rem;
    border: 1px solid color-mix(in srgb, var(--color-on-sidebar) 28%, transparent);
    border-radius: 0.5rem;
    padding: 0.9rem;
    background-color: color-mix(in srgb, var(--color-on-sidebar) 7%, transparent);

    strong {
      display: block;
      color: var(--color-on-sidebar);
      font-size: 1rem;
      font-weight: 700;
      line-height: 1.3;
    }

    .book-picker__button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      width: 100%;
      min-height: 2.35rem;
      border: 1px solid color-mix(in srgb, var(--color-accent) 54%, transparent);
      background: color-mix(in srgb, var(--color-on-sidebar) 8%, transparent);
      color: var(--color-on-sidebar);
      font-size: 14px;
      font-weight: 600;
      border-radius: 0.25rem;
      transition: var(--transition);

      &:hover,
      &:focus-visible {
        background: color-mix(in srgb, var(--color-accent) 28%, transparent);
        border-color: var(--color-blue);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 18%, transparent);
      }

      // Libro seleccionado: acento de la marca, no verde. El verde queda
      // reservado para el resaltado de lectura.
      &--active {
        border-color: var(--color-accent);
        background: var(--color-accent-solid);
        color: var(--color-on-primary);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 22%, transparent);
      }
    }
  }

  .icon {
    &--M {
      font-size: 18px;
    }

    &--input {
      font-size: 22px;
      cursor: pointer;
      color: color-mix(in srgb, var(--color-on-sidebar) 80%, transparent);
      &:hover {
        color: var(--color-on-sidebar);
      }
    }
  }

  .input-search {
    display: flex;
    align-items: center;
    position: relative;
  }

  // El micrófono va DENTRO del campo, pegado al borde izquierdo, y el texto
  // empieza después. Antes colgaba fuera, a la derecha, y se leía como un botón
  // suelto del formulario en vez de como parte del buscador.
  //
  // El hueco se lo hace el `padding-left` del propio input, más abajo: un
  // control sobre el campo sin ese hueco acaba tapando las primeras letras en
  // cuanto alguien escribe.
  .input-search__micro {
    position: absolute;
    left: 0.3rem;
    // Ocupa TODO el alto del campo, aunque el botón sea más pequeño y vaya
    // centrado dentro. Es lo que hace que el `top: 100%` del mensaje de estado
    // caiga en el borde inferior del input y no a media altura, dentro de la
    // caja y encima del texto.
    top: 0;
    bottom: 0;
    display: inline-flex;
    align-items: center;
    z-index: 1;

    // El botón pierde su marco aquí: dentro del campo, un círculo con borde
    // propio parece un segundo campo. Se queda el icono a secas.
    :global(.dictado__boton) {
      width: 1.85rem;
      height: 1.85rem;
      border-color: transparent;
      background: transparent;
      color: color-mix(in srgb, var(--color-on-sidebar) 80%, transparent);
      --icon-size: 0.95rem;
    }

    :global(.dictado__boton:hover) {
      border-color: transparent;
      background: color-mix(in srgb, var(--color-on-sidebar) 12%, transparent);
      color: var(--color-on-sidebar);
    }

    // Mientras escucha sí se ve el relleno de acento: es la única señal de que
    // el micrófono está abierto.
    :global(.dictado__boton--activo) {
      background: var(--color-accent-solid);
      color: var(--color-on-primary);
    }

    // El aviso de privacidad se ancla a este contenedor, que está en el borde
    // izquierdo: desde aquí abre hacia la derecha, no hacia fuera de la pantalla.
    :global(.aviso) {
      right: auto;
      left: 0;
    }
  }

  // El mensaje de estado cuelga DEBAJO del campo. Va posicionado porque su
  // contenedor es el micrófono, que está absolutamente colocado dentro del
  // input: sin esto quedaría dentro de la caja, encima del texto.
  //
  // No se oculta —se probó y fue un error—: si el micrófono está bloqueado o el
  // navegador no ofrece el servicio, ese mensaje es lo único que lo explica.
  .input-search__micro :global(.dictado__estado) {
    position: absolute;
    top: 100%;
    left: 0;
    // Todo el ancho del campo, no `max-content`: el mensaje más largo —el de
    // «este navegador no permite dictar»— se salía por la derecha del panel.
    width: calc(100vw - 3rem);
    max-width: 17rem;
    margin: 0.45rem 0 0;
  }

  // Al ir posicionado, el mensaje NO ocupa espacio, así que se pintaba ENCIMA
  // de «Cum se face căutarea?». Se le reserva sitio al contenedor cuando lo hay.
  //
  // `:has()` es lo que permite reaccionar a un hijo que aparece y desaparece
  // sin tener que subir ese estado al componente padre. Donde no esté soportado
  // (navegadores de antes de 2023) simplemente no se reserva el hueco y se
  // vuelve al solapamiento, que es un fallo visual y no funcional.
  // La clase va en `:global()` porque la pinta el componente hijo y no esta
  // plantilla: sin eso Svelte poda las dos reglas como CSS muerto y el hueco no
  // se reserva nunca. Es la misma trampa que la landing con `.is-visible`.
  .input-search:has(:global(.dictado__estado)) {
    margin-bottom: 2.6rem;
  }

  // Dos líneas de mensaje necesitan más aire: el de «no permite dictar» ocupa
  // dos renglones en el ancho del panel.
  .input-search:has(:global(.dictado__estado--error)) {
    margin-bottom: 3.4rem;
  }

  .clear-search {
    display: grid;
    place-items: center;
    position: absolute;
    right: 0.35rem;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 0;
    background: transparent;

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-on-sidebar) 70%, transparent);
      outline-offset: 2px;
    }
  }

  // Los avisos del buscador: el libro que se quedó puesto, la Biblia de otro
  // idioma y el cambio a búsqueda por referencia. Filete de acento a la
  // izquierda para que se lean como una explicación y no como un error.
  .pista {
    margin: 0.5rem 0 0;
    padding: 0.55rem 0.7rem;
    border-left: 3px solid var(--color-accent);
    border-radius: 0.25rem;
    background: color-mix(in srgb, var(--color-on-sidebar) 10%, transparent);

    p {
      margin: 0 0 0.45rem;
      color: var(--color-on-sidebar);
      font-size: 0.78rem;
      line-height: 1.4;
    }

    button {
      // 2rem de alto: por encima del objetivo táctil mínimo, y el ancho
      // completo porque es la acción que se espera pulsar.
      width: 100%;
      min-height: 2rem;
      padding: 0.35rem 0.7rem;
      border: 1px solid var(--color-accent);
      border-radius: 0.25rem;
      background: var(--color-accent-solid);
      color: var(--color-on-primary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;

      &:hover {
        background: var(--color-accent-solid-hover);
      }
    }
  }

  .search-result-count {
    margin: 0.35rem 0 0;
    color: color-mix(in srgb, var(--color-on-sidebar) 68%, transparent);
    font-size: 0.78rem;
    line-height: 1.35;
    text-align: right;

    span {
      color: var(--color-on-sidebar);
      font-weight: 600;
    }
  }

  .recent-searches {
    position: relative;
    z-index: 10;
    background: var(--color-sidebar);
    border: 1px solid color-mix(in srgb, var(--color-on-sidebar) 22%, transparent);
    border-radius: 0.35rem;
    overflow: hidden;
    margin-top: -0.25rem;
    // 3 items × 2.75rem. El historial es una ayuda para arrancar, no una lista
    // que recorrer: enseñando tres se ve de un vistazo y en móvil no tapa el
    // teclado ni el resto del formulario. El resto sigue ahí, con scroll.
    max-height: 8.25rem;
    overflow-y: auto;
  }

  // Cada item ocupa 2.75rem; con max-height 8.25rem se ven 3 sin scroll
  .recent-search-item {
    min-height: 2.75rem;
  }

  // === Badge "New" para Por referencia ===
  .badge-new {
    display: inline-block;
    padding: 0.1rem 0.45rem;
    font-size: 0.62rem;
    font-weight: 700;
    color: var(--color-on-sidebar);
    background: var(--color-accent);
    border-radius: 0.3rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    line-height: 1.2;
    transform: rotate(-8deg);
    transform-origin: center;
    box-shadow: 0 1px 3px color-mix(in srgb, var(--color-accent) 30%, transparent);
    flex-shrink: 0;
  }

  // === Reference search dropdown ===
  .reference-dropdown {
    position: relative;
    z-index: 11;
    background: var(--color-sidebar);
    border: 1px solid color-mix(in srgb, var(--color-on-sidebar) 22%, transparent);
    border-radius: 0.35rem;
    overflow: hidden;
    margin-top: -0.25rem;
    max-height: 15rem;
    overflow-y: auto;
  }

  .reference-option {
    min-height: 2.75rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 0;
    background: transparent;
    color: color-mix(in srgb, var(--color-on-sidebar) 92%, transparent);
    font-size: 0.88rem;
    text-align: left;
    cursor: pointer;
    transition: background var(--motion-fast);
    font-family: inherit;
    border-bottom: 1px solid color-mix(in srgb, var(--color-on-sidebar) 8%, transparent);

    &:last-child {
      border-bottom: 0;
    }

    &__book {
      font-weight: 500;
    }

    &__ref {
      font-size: 0.78rem;
      color: var(--color-accent);
      font-weight: 600;
      background: color-mix(in srgb, var(--color-accent) 14%, transparent);
      padding: 0.1rem 0.4rem;
      border-radius: 0.25rem;
    }

    &:hover,
    &--active {
      background: color-mix(in srgb, var(--color-accent) 28%, transparent);
    }
  }

  .recent-search-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 0;
    background: transparent;
    color: color-mix(in srgb, var(--color-on-sidebar) 85%, transparent);
    font-size: 0.88rem;
    text-align: left;
    cursor: pointer;
    transition: background var(--motion-fast);
    font-family: inherit;
    font-weight: 300;

    &:hover,
    &:focus-visible {
      background: color-mix(in srgb, var(--color-accent) 28%, transparent);
      outline: none;
    }

    &__icon {
      flex-shrink: 0;
      color: color-mix(in srgb, var(--color-on-sidebar) 50%, transparent);
      display: grid;
      place-items: center;
    }

    &__text {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__delete {
      flex-shrink: 0;
      display: grid;
      place-items: center;
      width: 1.4rem;
      height: 1.4rem;
      border: 0;
      border-radius: 0.2rem;
      background: transparent;
      color: color-mix(in srgb, var(--color-on-sidebar) 40%, transparent);
      cursor: pointer;
      transition:
        color var(--motion-fast),
        background var(--motion-fast);
      padding: 0;

      &:hover,
      &:focus-visible {
        color: var(--color-on-sidebar);
        background: var(--color-danger-wash);
        outline: none;
      }
    }
  }

  .filter-text__icono {
    display: inline-flex;
    --icon-size: 0.95rem;
  }

  .filter-text {
    display: inline-flex;
    // `center` y no `flex-end`: con el embudo al lado, alinear por la base
    // dejaba el icono descolgado respecto al texto.
    align-items: center;
    gap: 0.4rem;
    font-weight: 600;
    font-size: 1.1rem;
  }

  @media (max-width: 58rem) {
    .sidebar {
      max-height: none;
      padding: 1.25rem;
    }

    .block-erase {
      flex-wrap: wrap;
    }

    .radio__label {
      margin-left: 0.25rem;
    }
  }
</style>
