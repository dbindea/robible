<script>
  /**
   * La lámina que ve la congregación. Nada más.
   *
   * Se extrajo de `Projection.svelte` el 16 sep 2026 porque ahora la pintan
   * DOS ventanas: la del operador (proyección en una sola pantalla) y la que
   * se manda al proyector (`/proiectie?ecran=1`). Con el marcado duplicado,
   * un cambio de tamaño o de color en una habría dejado las dos pantallas
   * distintas sin que nadie lo notara hasta el culto.
   *
   * No sabe nada de Biblias, de búsquedas ni de canales: recibe el texto ya
   * resuelto y lo pinta. Los controles, las zonas táctiles y los paneles se
   * pasan por el slot, porque sólo existen en la ventana del operador.
   *
   * Colores propios y no los de la paleta activa: la pantalla de una iglesia
   * los necesita tenga el operador puesta Sepia, Lumină o Nocturn. Cada fondo
   * trae su `ink` y su `accent` ya comprobados contra él.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import { fade, fly, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { backgroundCss, capasDeOrilla, getBackground, orionSvg } from '../services/verse-image.service';
  import { OCUPACION_POR_DEFECTO } from '../services/projection.service';
  import { leerImagenBlanco } from '../services/projection-blank.service';

  /** `{ texto, referencia, version }` — lo que va grande, arriba. */
  export let principal = { texto: '', referencia: '', version: '' };
  /** `{ texto, referencia, version }` — el segundo idioma. Puede ir vacío. */
  export let secundario = { texto: '', referencia: '', version: '' };
  /** Clave del fondo (`IMAGE_BACKGROUNDS`). */
  export let fondoKey = 'night';
  /** Qué porcentaje de la pantalla llena el texto. Ver `autoajustar`. */
  export let ocupacion = OCUPACION_POR_DEFECTO;
  /** 'none' | 'fade' | 'slide' | 'zoom' */
  export let animacion = 'fade';
  /** Cambiarlo vuelve a montar la lámina, que es lo que dispara la animación. */
  export let indice = 0;
  export let enNegro = false;
  /**
   * Marca de tiempo de la imagen que la iglesia haya puesto para la pantalla en
   * blanco. No viaja la imagen, sólo el sello: la imagen la lee cada ventana de
   * su propio disco (ver `projection-blank.service.js`).
   */
  export let selloBlanco = '';

  /**
   * Modo lectura del móvil: la lista entera de versículos, uno por pantalla y
   * con scroll.
   *
   * Cuando llega, la lámina deja de pintar un solo versículo y pinta una
   * diapositiva por cada uno, encajadas con `scroll-snap`. Es el mismo marcado y
   * los mismos estilos —por eso vive aquí y no en `Projection.svelte`—, sólo que
   * repetido: duplicarlo fuera habría dejado dos láminas que se separan al
   * primer ajuste.
   *
   * `null` en la ventana del proyector y en la consola: allí manda el operador,
   * no el dedo.
   */
  export let versiculos = null;
  /** Avisa de qué versículo ha quedado a la vista al desplazarse. */
  export let onVisible = () => {};
  /**
   * Avisa de CADA evento de desplazamiento, no sólo de los que cambian de
   * versículo. Lo usa `/scroll` para saber si el carrete se está moviendo; la
   * proyección no lo pasa y se queda en el no-op.
   */
  export let onScroll = () => {};
  /**
   * Si se pinta la hora arriba a la derecha. La proyección sí; la Biblia a
   * scroll no, porque ahí esa esquina es de la X de salir y la hora no hace la
   * falta que hace en el atril.
   */
  export let conReloj = true;

  $: esReel = Array.isArray(versiculos) && versiculos.length > 0;

  /**
   * La lista que se pinta, sea una lámina o doscientas.
   *
   * En proyección tiene un elemento; en el modo lectura, uno por versículo. Así
   * el marcado de la lámina se escribe una sola vez.
   */
  $: laminas = esReel
    ? versiculos
    : principal.texto
      ? [{ clave: `${principal.referencia}#${indice}`, principal, secundario }]
      : [];

  // ── Desplazamiento del modo lectura ───────────────────────────────────────
  let cajaReel = null;
  let ultimoVisible = -1;
  let claveBase = '';

  /**
   * Qué versículo ha quedado encajado. Se deduce del `scrollTop` y no con un
   * `IntersectionObserver` por diapositiva: con `scroll-snap` cada una mide
   * exactamente una pantalla, así que una división da la respuesta exacta y sin
   * doscientos observadores.
   */
  const alDesplazar = () => {
    if (!esReel || !cajaReel) return;

    // `onScroll` salta en CADA evento y `onVisible` sólo cuando cambia el
    // versículo. Son cosas distintas y `/scroll` necesita las dos: para
    // distinguir un toque deliberado del que se da para FRENAR un carrete en
    // inercia hace falta saber si se estaba moviendo, y entre dos versículos
    // encajados hay muchos eventos de desplazamiento y ningún cambio de índice.
    onScroll();

    const alto = cajaReel.clientHeight || 1;
    const visible = Math.round(cajaReel.scrollTop / alto);
    if (visible === ultimoVisible) return;
    ultimoVisible = visible;
    onVisible(visible);
  };

  /**
   * Coloca la lista en el versículo elegido al entrar, y sólo entonces.
   *
   * Se dispara con la clave del PRIMER versículo, no con `indice`: `indice` lo
   * mueve el propio desplazamiento, y volver a colocar en cada cambio sería
   * pelearse con el dedo del usuario. Añadir el capítulo siguiente al final
   * tampoco cambia esa clave, que es justo lo que hace posible el scroll
   * infinito sin saltos.
   */
  const colocarReel = async (clave) => {
    if (!clave || clave === claveBase) return;
    claveBase = clave;
    // Se espera al pintado ANTES de mirar el contenedor: la primera vez que
    // esto corre, el `bind:this` todavía no se ha resuelto. Y el nodo se copia
    // a una variable local antes de escribirle, o el analizador lo lee como
    // «esta función modifica una variable reactiva» y avisa de un bucle que no
    // existe — aquí sólo se mueve el scroll de un elemento.
    await tick();
    const caja = cajaReel;
    if (!caja) return;
    ultimoVisible = indice;
    caja.scrollTop = indice * caja.clientHeight;
  };

  $: if (esReel) colocarReel(versiculos[0]?.clave);

  /**
   * Recoloca el carrete a la fuerza, en el índice que haya ahora.
   *
   * Hace falta porque `colocarReel` se guarda con `claveBase` y NO actúa si la
   * clave del primer versículo no cambia. Esa guarda es correcta —sin ella,
   * enganchar el capítulo siguiente se pelearía con el dedo del usuario— pero
   * deja fuera el caso de saltar a otro versículo DEL MISMO capítulo, que es lo
   * que hace el buscador de referencias la mitad de las veces: la lista se
   * reconstruye con la misma clave inicial, el `scrollTop` no se toca y el
   * siguiente evento de desplazamiento devuelve el índice a donde estaba. El
   * salto simplemente no ocurre, y no da ningún error.
   */
  export const irAIndice = async (destino) => {
    await tick();
    const caja = cajaReel;
    if (!caja) return;
    ultimoVisible = destino;
    caja.scrollTop = destino * caja.clientHeight;
  };

  $: fondo = getBackground(fondoKey);
  $: fondoCss = backgroundCss(fondo);
  // La clave del fondo animado, si lo es. Enciende la capa de abajo; el resto
  // de fondos no tienen ninguna y no pagan nada por ello.
  $: animado = fondo?.animado || '';

  /**
   * Una sola transición para las cuatro opciones, elegida en tiempo de
   * ejecución. Antes había un `in:fade` en la lámina y otro `in:fly`/`in:scale`
   * en un `<div>` interior según el ajuste; con una sola función no hay dos
   * capas que puedan discrepar.
   *
   * **Tiene que usarse con `|global`.** En Svelte las transiciones son locales
   * por defecto, y «local» significa que NO se reproducen cuando quien crea el
   * elemento es un bloque contenedor — que es justo el caso: lo recrea el
   * `{#key indice}` al cambiar de versículo. El síntoma era exacto: animaba el
   * primer versículo (montaje) y ninguno de los siguientes.
   */
  const animarEntrada = (node, { tipo }) => {
    switch (tipo) {
      case 'fade':
        return fade(node, { duration: 260, easing: cubicOut });
      // Sube un poco al entrar: leído de lejos, el movimiento vertical se nota
      // más que el horizontal y no arrastra la vista fuera de la pantalla.
      case 'slide':
        return fly(node, { y: 34, duration: 320, easing: cubicOut });
      case 'zoom':
        return scale(node, { start: 0.94, duration: 300, easing: cubicOut, opacity: 0 });
      default:
        return { duration: 0 };
    }
  };

  // ── Autoajuste ────────────────────────────────────────────────────────────
  //
  // El tamaño de letra NO es un ajuste del usuario: lo que se elige es cuánto
  // de la pantalla tiene que llenar el texto, y la letra sale de ahí.
  //
  // Por qué. Antes había un multiplicador fijo sobre un `clamp()` de `vw`+`vh`,
  // así que un versículo de seis palabras y otro de sesenta salían con el mismo
  // cuerpo: el corto se perdía en mitad de una pantalla vacía y el largo se
  // salía por abajo. En una pantalla de iglesia eso se corrige a mano, con
  // prisa y delante de todo el mundo. Ahora cada versículo busca el cuerpo más
  // grande que quepa en la caja, así que todos ocupan lo mismo.
  //
  // Se hace midiendo y no con una fórmula sobre el número de caracteres: el
  // ancho de la caja, el idioma, si hay segundo idioma y dónde caen los saltos
  // de línea cambian el resultado, y sólo el navegador sabe todo eso.
  const CUERPO_MINIMO = 12;
  const CUERPO_MAXIMO = 420;
  /** Doce pasadas dejan el error por debajo de 0,1 px sobre ese rango. */
  const PASADAS = 12;

  /**
   * Busca por bisección el mayor `--cuerpo` que no desborde la caja.
   *
   * La caja es `.lamina`, cuya altura la limita `max-height` en función de
   * `--ocupacion`; con `overflow: hidden`, desbordar significa
   * `scrollHeight > clientHeight`. La relación entre cuerpo y alto es monótona
   * —más letra nunca ocupa menos—, que es lo que hace válida la bisección.
   */
  const medirYAjustar = (nodo) => {
    if (!nodo || !nodo.isConnected) return;
    let bajo = CUERPO_MINIMO;
    let alto = CUERPO_MAXIMO;
    let mejor = CUERPO_MINIMO;
    for (let i = 0; i < PASADAS; i += 1) {
      const medio = (bajo + alto) / 2;
      nodo.style.setProperty('--cuerpo', `${medio}px`);
      // Leer `scrollHeight` fuerza el recálculo, así que no hace falta nada más.
      if (nodo.scrollHeight <= nodo.clientHeight + 1) {
        mejor = medio;
        bajo = medio;
      } else {
        alto = medio;
      }
    }
    nodo.style.setProperty('--cuerpo', `${mejor}px`);
  };

  /**
   * Acción de Svelte, y no un `bind:this` con un bloque reactivo, porque la
   * lámina vive dentro de un `{#key}`: se destruye y se vuelve a crear en cada
   * versículo, y la acción sigue ese ciclo sola.
   */
  const autoajustar = (nodo) => {
    let pendiente = 0;
    // En el modo lectura hay una lámina por versículo y un capítulo son hasta
    // 176: medirlas todas al montar son dos mil pasadas de maquetación de golpe
    // y el móvil se queda pillado. Sólo se mide lo que está cerca de la
    // ventana, y lo demás espera a que se acerque.
    let cerca = true;
    const ajustar = () => {
      if (!cerca) return;
      cancelAnimationFrame(pendiente);
      // Tras el pintado: antes de él la caja todavía no tiene su alto final.
      pendiente = requestAnimationFrame(() => medirYAjustar(nodo));
    };

    let mirilla = null;
    if (typeof IntersectionObserver !== 'undefined') {
      cerca = false;
      // Un margen de una pantalla por arriba y por abajo: cuando la diapositiva
      // entra de verdad, ya está ajustada y no se ve crecer la letra.
      mirilla = new IntersectionObserver(
        (entradas) => {
          const visible = entradas.some((e) => e.isIntersecting);
          if (!visible || cerca) return;
          cerca = true;
          ajustar();
        },
        { rootMargin: '100% 0px' },
      );
      mirilla.observe(nodo);
    }

    ajustar();
    // Con una tipografía que llega tarde, lo medido era la de sustitución y el
    // texto quedaba una talla por debajo el resto del culto.
    document.fonts?.ready?.then(ajustar).catch(() => {});

    // Se observa el CONTENEDOR, no la lámina: observar la lámina sería un bucle
    // —la ajustamos, cambia de tamaño, vuelve a disparar—. El contenedor sólo
    // cambia cuando cambia la ventana, que es justo cuando hay que repetirlo.
    const contenedor = nodo.parentElement;
    const observador = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(ajustar) : null;
    if (observador && contenedor) observador.observe(contenedor);

    return {
      update: ajustar,
      destroy: () => {
        cancelAnimationFrame(pendiente);
        observador?.disconnect();
        mirilla?.disconnect();
      },
    };
  };

  // ── Reloj ─────────────────────────────────────────────────────────────────
  //
  // Arriba a la derecha y con el mismo tratamiento tenue que la marca: el que
  // predica mira a la pantalla, no a su muñeca, y saber la hora sin buscarla es
  // media razón por la que un culto acaba a tiempo. Un poco mayor que la marca
  // porque esto sí se lee a propósito.
  let hora = '';

  const ponerHora = () => {
    hora = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // ── Imagen de la pantalla en blanco ───────────────────────────────────────
  //
  // Se relee del disco cada vez que cambia el sello. La URL de objeto anterior
  // se revoca: sin eso, cambiar de imagen varias veces deja todos los blobs
  // vivos en una pantalla que está encendida una hora.
  let urlBlanco = '';
  let selloCargado = null;

  const cargarBlanco = async (sello) => {
    if (sello === selloCargado) return;
    selloCargado = sello;
    const anterior = urlBlanco;
    urlBlanco = sello ? await leerImagenBlanco() : '';
    if (anterior) URL.revokeObjectURL(anterior);
  };

  $: cargarBlanco(selloBlanco);

  let relojTimer;
  onMount(() => {
    ponerHora();
    // Cada quince segundos: el minuto cambia como mucho con ese retraso y no
    // hay ningún coste en una pantalla que está encendida una hora seguida.
    relojTimer = setInterval(ponerHora, 15000);
  });
  onDestroy(() => {
    clearInterval(relojTimer);
    if (urlBlanco) URL.revokeObjectURL(urlBlanco);
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- Una directiva `class:` por fondo animado, y no `proyeccion--{animado}`: con
     el nombre construido, Svelte no ve estas clases escritas en la plantilla y
     poda sus estilos como CSS muerto (CLAUDE.md, trampa 21). Al añadir un fondo
     animado hay que añadir aquí su línea. -->
<div
  class="proyeccion"
  class:proyeccion--negro={enNegro}
  class:proyeccion--nebula={animado === 'nebula' && !enNegro}
  class:proyeccion--water={animado === 'water' && !enNegro}
  class:proyeccion--clouds={animado === 'clouds' && !enNegro}
  class:proyeccion--shore={animado === 'shore' && !enNegro}
  class:proyeccion--mist={animado === 'mist' && !enNegro}
  class:proyeccion--desert={animado === 'desert' && !enNegro}
  class:proyeccion--milkyway={animado === 'milkyway' && !enNegro}
  style="--ocupacion: {ocupacion}; --fondo: {fondoCss}; --tinta: {fondo.ink}; --acento: {fondo.accent}; --orion: {orionSvg()}; --crestas: {capasDeOrilla()
    .crestas}; --espuma: {capasDeOrilla().espuma}; --palmeras: {capasDeOrilla().palmeras}"
  on:mousemove
  on:touchstart
  on:touchend
  on:wheel
>
  <!-- Las estrellas van en TRES capas y no en una, que es lo que hace que
       titilen en vez de latir. Con las doce en un solo elemento sólo cabe una
       animación, así que se encienden y se apagan todas a la vez y el cielo
       entero parece respirar — el efecto de una bombilla con mal contacto, no
       el de un cielo. Repartidas en tres grupos con el ciclo desfasado, en
       cualquier instante hay unas subiendo y otras bajando.
       Son elementos de verdad y no pseudo porque `.proyeccion` sólo tiene dos y
       las dos están ocupadas: `::before` son las nubes de la nebulosa. -->
  {#if animado === 'nebula' && !enNegro}
    <span class="estrellas estrellas--a" aria-hidden="true"></span>
    <span class="estrellas estrellas--b" aria-hidden="true"></span>
    <span class="estrellas estrellas--c" aria-hidden="true"></span>
    <!-- Orión. El dibujo lo da el servicio a partir de las coordenadas
         celestes reales, las mismas que usa el canvas: en un SVG con `viewBox`
         para que no se estire al pasar de la pantalla apaisada de la iglesia a
         un móvil en vertical. -->
    <span class="orion" aria-hidden="true"></span>
    <!-- Y las fugaces. Tres, con el ciclo largo y desfasado: lo que las hace
         parecer de verdad es que no se repitan nunca a la vez y que pasen
         bastante tiempo sin pasar nada. -->
    <span class="fugaz fugaz--a" aria-hidden="true"></span>
    <span class="fugaz fugaz--b" aria-hidden="true"></span>
    <span class="fugaz fugaz--c" aria-hidden="true"></span>
  {/if}

  <!-- Las palmeras de la orilla. Son un elemento de verdad y no un pseudo
       porque `.proyeccion` sólo tiene dos y en este fondo las dos están
       ocupadas por el agua, igual que le pasa a la nebulosa. Y llevan
       `z-index: 1` porque una `::after` se pinta DESPUÉS de cualquier hijo:
       sin él, la espuma cruzaría los troncos por delante.

       El dibujo lo da el servicio a partir de la MISMA tabla que usa el canvas
       —tronco, ocho hojas, inclinación y comba—, y trae dentro su anclaje y su
       tamaño: el margen va metido en el `viewBox`, que es lo que hace que el
       pie caiga en el mismo sitio en la pantalla apaisada de la iglesia y en un
       móvil en vertical, sin que la palmera se estire. Es el mismo problema que
       resolvió el `auto 74%` de Orión.

       Tiene que ir ANTES de `.reel`, que lleva el mismo `z-index`: entre dos
       capas con el mismo valor decide el orden del árbol, así que movido
       después, las palmeras taparían el versículo. -->
  {#if animado === 'shore' && !enNegro}
    <span class="palmeras" aria-hidden="true"></span>
  {/if}

  <!-- El cielo del desierto: estrellas y fugaces. El resto del dibujo —luna,
       arena, cresta, cactus y sus sombras— es ESTÁTICO y va dentro de `--fondo`,
       así que aquí sólo están las capas que se mueven. Las dos pseudo del fondo
       se las llevan el claro de luna y la calima.

       Las estrellas comparten la clase `.estrellas` con las de la nebulosa —el
       sitio y el titileo son los mismos— y traen sus propias posiciones: las de
       allí bajan hasta el 88 % y aquí el punto más alto de la cresta está en el
       60,8 %, así que la mitad saldrían enterradas en la arena. -->
  {#if animado === 'desert' && !enNegro}
    <span class="estrellas estrellas--d" aria-hidden="true"></span>
    <span class="estrellas estrellas--e" aria-hidden="true"></span>
    <span class="estrellas estrellas--f" aria-hidden="true"></span>
    <!-- Y las fugaces, que es lo que se pidió. Ninguna sale del cuadrante de la
         luna: una fugaz saliendo del halo no se lee como una fugaz, se lee como
         un defecto. -->
    <span class="fugaz fugaz--d" aria-hidden="true"></span>
    <span class="fugaz fugaz--e" aria-hidden="true"></span>
    <span class="fugaz fugaz--f" aria-hidden="true"></span>
  {/if}

  <!-- La pantalla en blanco con la imagen de la iglesia. Va `contain` y no
       `cover`: lo normal es un logotipo, y recortarlo para llenar la pantalla
       sería cortarle el nombre. Lo que sobra queda en el negro de debajo. -->
  {#if enNegro && urlBlanco}
    <img class="blanco" src={urlBlanco} alt="" />
  {/if}

  {#if !enNegro && laminas.length}
    <!-- Un solo `{#each}` para los dos modos, y el marcado de la lámina escrito
         UNA vez. En proyección la lista tiene un elemento; en el modo lectura
         del móvil, uno por versículo. Duplicarlo habría dejado dos láminas que
         se separan al primer ajuste, que es justo el motivo por el que este
         componente existe.

         La clave hace de `{#key}`: al cambiar, Svelte destruye el bloque y crea
         otro, que es lo que dispara la transición de entrada. Lleva la
         referencia ADEMÁS del índice porque al pasar al capítulo siguiente el
         índice vuelve a 0, y en un capítulo de un solo versículo sería 0 antes
         y 0 después — misma clave, ninguna transición. -->
    <div class="reel" class:reel--scroll={esReel} bind:this={cajaReel} on:scroll={alDesplazar}>
      {#each laminas as l (l.clave)}
        <div class="diapo">
          <!-- `use:autoajustar` recibe los textos y la ocupación para que su
               `update` se dispare cuando cambian: dentro no los usa, los mide
               del DOM ya pintado. Sin pasárselos, cambiar la ocupación no
               reajustaría nada hasta el versículo siguiente. -->
          <figure
            class="lamina"
            class:lamina--dos={!!l.secundario?.texto}
            use:autoajustar={{ ocupacion, l }}
            in:animarEntrada|global={{ tipo: esReel ? 'none' : animacion }}
          >
            <!-- Cada texto con SU referencia justo debajo, y la versión entre
                 paréntesis. Hasta el 18 sep 2026 había una sola referencia al
                 pie de la lámina y sin nombre de versión: con dos idiomas en
                 pantalla eso no vale, porque la referencia de arriba parecía la
                 de los dos textos y nada decía qué Biblia era cada uno. -->
            <div class="bloque">
              <blockquote class="lamina__texto">{l.principal.texto}</blockquote>
              <p class="lamina__ref">
                {l.principal.referencia}
                {#if l.principal.version}
                  <span class="lamina__version">({l.principal.version})</span>
                {/if}
              </p>
            </div>

            {#if l.secundario?.texto}
              <!-- El mismo filete corto y centrado que lleva la imagen para
                   compartir encima de la referencia. Aquí separa los dos
                   idiomas: pegados, y con el segundo ya bastante más pequeño,
                   se leían como un solo párrafo que cambia de letra a media
                   frase. -->
              <hr class="lamina__filete" />
              <div class="bloque bloque--secundario">
                <blockquote class="lamina__texto lamina__texto--secundario">{l.secundario.texto}</blockquote>
                <p class="lamina__ref lamina__ref--secundaria">
                  {l.secundario.referencia}
                  {#if l.secundario.version}
                    <span class="lamina__version">({l.secundario.version})</span>
                  {/if}
                </p>
              </div>
            {/if}
          </figure>
        </div>
      {/each}
    </div>
  {/if}

  <!-- Controles, zonas táctiles y paneles: sólo los pone la ventana del
       operador. La que va al proyector no lleva ni uno. -->
  <slot />

  <!-- Marca de agua. La aplicación es gratuita y esto es toda su publicidad:
       quien vea el versículo en la pantalla de la iglesia sabe de dónde sale.
       Va tenue a propósito —compite con el texto si se nota demasiado— y
       desaparece con la pantalla en negro, que existe justamente para que no
       se vea nada. -->
  <!-- La hora, arriba a la derecha y tenue como la marca. Desaparece con la
       pantalla en negro, que existe para que no se vea nada.

       Y NO SE PINTA LEYENDO (22 dic 2026): el reloj se puso para el atril,
       donde saber la hora es media razón de que un culto acabe a tiempo. En el
       sofá no hace esa falta —el móvil ya la trae arriba— y esa esquina la
       necesita la X de salir, que antes vivía en la barra. -->
  {#if conReloj && !enNegro && hora}
    <p class="reloj" aria-hidden="true">{hora}</p>
  {/if}

  {#if !enNegro}
    <p class="marca" aria-hidden="true">robible.com</p>
  {/if}
</div>

<style lang="scss">
  // Sin `padding`: lo pone `.diapo`, que es quien contiene la lámina. Aquí
  // sumaría al `inset: 0` del carril y dejaría el texto en una caja más
  // estrecha de lo pedido.
  .proyeccion {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: var(--fondo, #0b0d10);
    color: var(--tinta, #f2f4f7);
    cursor: default;
  }

  // Negro de verdad: es el «apaga la pantalla» de entre canto y canto, así que
  // ignora el fondo elegido a propósito. Si la iglesia ha puesto una imagen, va
  // encima de este negro.
  .proyeccion--negro {
    background: #000;
  }

  .blanco {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    object-fit: contain;
    // Como todo lo que se pinta encima de las mitades táctiles: sin esto se
    // traga el toque que avanza de versículo.
    pointer-events: none;
  }

  /* ── Los fondos que se mueven ───────────────────────────────────────────
     Van en una capa aparte (`::before`) y no en el `background` del div: el
     fondo estático tiene que seguir siendo el mismo que pinta el canvas de la
     imagen compartida y que la muestra del selector, así que el movimiento se
     añade ENCIMA en vez de sustituirlo.

     Los ciclos van de 13 a 110 segundos según el motivo: unas olas se mueven
     deprisa y unas nubes no. Empezaron todos en 90-120 —«que no se note»— y
     eso resultó ser demasiado: **un versículo está en pantalla entre
     cinco y diez segundos**, así que en todo el tiempo que alguien mira la
     diapositiva el fondo recorría un 5 % de su ciclo y parecía una imagen
     fija. Si se va a mover, tiene que moverse lo bastante para que se aprecie
     dentro de esa ventana; lo que no puede es cambiar de ritmo ni dar saltos,
     que es lo que roba la atención de verdad. */
  /* TODAS las capas animadas declaran aquí `content` y `position`, las dos
     pseudo de cada fondo. Estaban repartidas —cada `::after` repetía las suyas—
     y al de agua se le olvidaron: la ola de fondo tenía su dibujo, su tamaño y
     su animación, y no se veía NADA, porque un pseudoelemento sin `content` no
     existe. Un fallo así no da error ni aviso; se cazó midiendo cuánto se movía
     cada capa y encontrando una parada en cero. En un solo sitio no vuelve a
     pasar. (La `::after` de nebulosa queda fuera a propósito: son las estrellas,
     van quietas y con su propio encuadre.) */
  .proyeccion--nebula::before,
  .proyeccion--water::before,
  .proyeccion--water::after,
  .proyeccion--clouds::before,
  .proyeccion--clouds::after,
  .proyeccion--shore::before,
  .proyeccion--shore::after,
  .proyeccion--mist::before,
  .proyeccion--mist::after,
  .proyeccion--desert::before,
  .proyeccion--desert::after {
    content: '';
    position: absolute;
    // Se sale del marco por los cuatro lados para que al desplazarse no asome
    // ningún borde de la capa. Las cuatro capas de la orilla y del desierto lo
    // pisan con `inset: 0` y allí está explicado por qué.
    inset: -25%;
    pointer-events: none;
    will-change: transform;
  }

  .proyeccion--nebula::before {
    background:
      radial-gradient(ellipse 38% 30% at 26% 32%, rgba(108, 92, 224, 0.4) 0%, rgba(0, 0, 0, 0) 68%),
      radial-gradient(ellipse 34% 26% at 74% 64%, rgba(46, 134, 216, 0.32) 0%, rgba(0, 0, 0, 0) 68%),
      radial-gradient(ellipse 28% 22% at 56% 16%, rgba(180, 85, 200, 0.26) 0%, rgba(0, 0, 0, 0) 68%);
    animation: nebulosa 18s ease-in-out infinite alternate;
  }

  /* Las estrellas TITILAN desde el 17 sep 2026, en ciclo de 5 segundos.
     Antes iban quietas a propósito —un parpadeo es justo el movimiento que roba
     la vista mientras se lee— y es una decisión de producto que se ha revertido:
     lo pidió el propietario. Se ha conservado lo que hacía que aquella razón
     tuviera sentido: la oscilación no baja del 30 %, así que ninguna estrella
     llega a desaparecer, y el ciclo es largo y suave. Lo que molesta de un
     parpadeo es el corte, no el brillo.

     Van aparte de las nubes para que no se estiren con su escala —unas
     estrellas que crecen delatan el truco—, y son posiciones fijas y no una
     trama repetida: repetida se le ve la rejilla. El pintor del canvas las
     dibuja también, ahí quietas: una imagen para compartir es una foto. */
  .estrellas {
    position: absolute;
    inset: 0;
    pointer-events: none;
    // Sólo cambia la opacidad, que el compositor resuelve sin repintar nada.
    will-change: opacity;
    animation: titilar 5s ease-in-out infinite;
  }

  .estrellas--a {
    background-image:
      radial-gradient(1.5px 1.5px at 12% 18%, rgba(244, 247, 255, 0.75), transparent),
      radial-gradient(1px 1px at 56% 78%, rgba(244, 247, 255, 0.5), transparent),
      radial-gradient(1.5px 1.5px at 88% 84%, rgba(244, 247, 255, 0.6), transparent),
      radial-gradient(1px 1px at 63% 8%, rgba(244, 247, 255, 0.55), transparent);
  }

  // Los retardos son NEGATIVOS: así los tres grupos arrancan ya repartidos por
  // el ciclo. Con retardos positivos, los cinco primeros segundos las doce
  // estrellas estarían a la vez en el mismo punto de la animación, que es
  // exactamente lo que se quería evitar.
  .estrellas--b {
    animation-delay: -1.7s;
    background-image:
      radial-gradient(1px 1px at 27% 61%, rgba(244, 247, 255, 0.55), transparent),
      radial-gradient(2px 2px at 68% 26%, rgba(244, 247, 255, 0.8), transparent),
      radial-gradient(1px 1px at 33% 88%, rgba(244, 247, 255, 0.5), transparent),
      radial-gradient(1px 1px at 94% 34%, rgba(244, 247, 255, 0.45), transparent);
  }

  .estrellas--c {
    animation-delay: -3.4s;
    background-image:
      radial-gradient(1.5px 1.5px at 41% 12%, rgba(244, 247, 255, 0.65), transparent),
      radial-gradient(1px 1px at 79% 55%, rgba(244, 247, 255, 0.45), transparent),
      radial-gradient(1.5px 1.5px at 8% 72%, rgba(244, 247, 255, 0.5), transparent),
      radial-gradient(1px 1px at 47% 44%, rgba(244, 247, 255, 0.4), transparent);
  }

  /* Orión. El SVG llega por `--orion` desde el servicio, que lo dibuja a partir
     de las ascensiones rectas y declinaciones reales: aquí sólo se coloca.

     `auto 74%` es la clave de que no se deforme — se fija el ALTO y el ancho
     sale solo del `viewBox`. Con `cover` o con `100% 100%` la constelación se
     estiraría a lo ancho en la pantalla apaisada de una iglesia, que es donde
     más se nota: el cinturón dejaría de ser tres estrellas en fila. */
  .orion {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image: var(--orion);
    background-repeat: no-repeat;
    background-position: 58% 46%;
    background-size: auto 74%;
    will-change: opacity;
    animation: titilar 7s ease-in-out infinite;
    animation-delay: -2.2s;
  }

  /* ── Estrellas fugaces ──────────────────────────────────────────────────
     Una franja fina con un degradado que se desvanece hacia atrás: eso es la
     estela. Se mueve con `transform`, que el compositor resuelve sin repintar.

     El ciclo es LARGO y la caída ocupa una porción mínima de él, que es lo que
     hace que parezca una estrella fugaz y no un limpiaparabrisas. Los tres
     periodos son primos entre sí por el mismo motivo que los de los fondos
     animados (trampa 47): así no vuelven a coincidir en todo un culto. */
  .fugaz {
    position: absolute;
    top: 0;
    left: 0;
    width: 16%;
    height: 2px;
    pointer-events: none;
    opacity: 0;
    border-radius: 2px;
    background: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(244, 247, 255, 0.85) 100%);
    will-change: transform, opacity;
  }

  .fugaz--a {
    animation: fugaz-a 23s linear infinite;
  }

  .fugaz--b {
    width: 11%;
    animation: fugaz-b 31s linear infinite;
    animation-delay: -9s;
  }

  .fugaz--c {
    width: 19%;
    animation: fugaz-c 37s linear infinite;
    animation-delay: -21s;
  }

  /* Cada una recorre su trozo de cielo en poco más de un segundo de un ciclo de
     medio minuto. La rotación va DENTRO del `transform` junto a la traslación:
     en una declaración aparte, la última gana y la estela saldría horizontal
     mientras cae en diagonal. */
  @keyframes fugaz-a {
    0%,
    4% {
      opacity: 0;
      transform: translate(82vw, 4vh) rotate(131deg);
    }
    5% {
      opacity: 0.9;
    }
    8.5% {
      opacity: 0;
      transform: translate(52vw, 38vh) rotate(131deg);
    }
    100% {
      opacity: 0;
      transform: translate(52vw, 38vh) rotate(131deg);
    }
  }

  @keyframes fugaz-b {
    0%,
    3% {
      opacity: 0;
      transform: translate(20vw, 12vh) rotate(45deg);
    }
    4% {
      opacity: 0.8;
    }
    6.5% {
      opacity: 0;
      transform: translate(46vw, 38vh) rotate(45deg);
    }
    100% {
      opacity: 0;
      transform: translate(46vw, 38vh) rotate(45deg);
    }
  }

  @keyframes fugaz-c {
    0%,
    2% {
      opacity: 0;
      transform: translate(95vw, 26vh) rotate(146deg);
    }
    3% {
      opacity: 0.85;
    }
    6% {
      opacity: 0;
      transform: translate(57vw, 52vh) rotate(146deg);
    }
    100% {
      opacity: 0;
      transform: translate(57vw, 52vh) rotate(146deg);
    }
  }

  /* ── La Vía Láctea ──────────────────────────────────────────────────────
     Es una FOTOGRAFÍA, así que no hay nada que sintetizar: lo que se mueve es
     el encuadre, igual que en el canvas, donde la foto se dibuja a 1,07 y se
     mece dentro de ese margen.

     Lo que se anima es `transform` y NO `background-position`/`background-size`
     — con ésos el navegador vuelve a componer la imagen entera en cada
     fotograma, y esto se pinta a 1920×1080 en el proyector de una iglesia
     durante una hora. Con `transform` lo resuelve el compositor.

     Lleva su propia `inset: 0` en vez del `-25%` de las demás capas: aquél
     existe para que una capa que se DESPLAZA no asome su borde, y aquí el
     margen ya lo da el `scale`. Con los dos, la foto se vería a un 150 % de
     cerca y de las montañas no quedaría nada. */
  .proyeccion--milkyway::before {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: var(--fondo);
    background-size: cover;
    /* 70 % y no abajo del todo. La foto es 9:16 y la pantalla de una iglesia
       16:9, así que el `cover` la amplía hasta dejar a la vista sólo un tercio
       de su alto: anclada abajo, ese tercio eran LAS MONTAÑAS, con el pico
       cortado detrás del versículo y nada de cielo. Medido a 1280×720 contra
       100 %, 58 % y 45 %. En un móvil en vertical se ve casi la foto entera, así
       que allí este número apenas cambia nada. */
    background-position: 50% 70%;
    will-change: transform;
    animation: via-lactea 29s ease-in-out infinite;
  }

  @keyframes via-lactea {
    0%,
    100% {
      transform: scale(1.07) translate(0, 0);
    }
    50% {
      transform: scale(1.1) translate(-1.1%, 1.4%);
    }
  }

  /* Cinco segundos de encendido a apagado y vuelta: el ciclo COMPLETO son los
     cinco, no diez. Por eso no lleva `alternate` —que duplicaría la duración—
     sino una curva propia con el mínimo en el 50 %. */
  @keyframes titilar {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.3;
    }
  }

  /* ── Agua, nubes y vapor: sin mosaico ───────────────────────────────────
     Los tres se dibujaban repitiendo una baldosa en horizontal, y eso traía
     dos problemas que se veían en la pantalla grande:

     - **Un corte recto que se desliza.** El borde de la baldosa es una línea
       perfectamente horizontal, y al moverse cruzaba la proyección de lado a
       lado. Es lo que delataba el truco.
     - **Simetría.** Una baldosa que se repite es, por definición, un patrón: a
       los pocos segundos se le ve el ritmo. Las nubes salían circulares y la
       niebla acompasada, cuando lo que se pide es justo lo contrario — humo,
       que no se sabe adónde va.

     Ahora no hay baldosa: cada capa es UNA sola imagen, más ancha y más alta
     que la pantalla (`no-repeat`), y se mueve poco y en `alternate` — va y
     vuelve por el mismo camino, así que no hay salto de bucle ni borde que
     pueda entrar en cuadro.

     Lo que rompe la simetría son tres cosas a la vez: formas de proporciones
     distintas y posiciones sin orden, `filter: blur()` que las funde en manchas
     irregulares, y dos capas girando en sentidos contrarios con periodos que no
     son múltiplos entre sí. Los pares son primos entre sí a propósito (17/26,
     19/27, 23/31), así que en `alternate` tardan un cuarto de hora largo en
     volver a coincidir: un culto se acaba antes de que se repita un fotograma.

     Esos números bajaron a la mitad el 17 sep 2026. Estaban en 37 y 53 y el
     cálculo de arriba salía mal: a 4 % de recorrido en 37 segundos, el agua se
     desplazaba unos pocos píxeles en los diez que dura la diapositiva. Ahora el
     recorrido es el doble y el ciclo la mitad — cuatro veces más rápido, que es
     donde el movimiento empieza a verse sin llegar a distraer. */

  /* ── Agua ──────────────────────────────────────────────────────────── */
  .proyeccion--water::before,
  .proyeccion--water::after {
    inset: 0 -20%;
  }

  /* Las crestas son curvas irregulares escritas a mano —amplitudes desiguales,
     ningún periodo exacto—, no una senoide: una senoide perfecta se reconoce
     como dibujo, y el mar no tiene dos olas iguales. */
  .proyeccion--water::before {
    background-image:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 80' preserveAspectRatio='none'%3E%3Cpath d='M0 26 C 22 12 44 32 68 24 S 104 8 132 26 S 172 38 198 22 S 226 14 240 28 V80 H0 Z' fill='%235FD4E4' fill-opacity='.20'/%3E%3C/svg%3E"),
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 80' preserveAspectRatio='none'%3E%3Cpath d='M0 34 C 30 22 52 44 84 34 S 128 18 160 36 S 206 46 240 30 V80 H0 Z' fill='%235FD4E4' fill-opacity='.13'/%3E%3C/svg%3E");
    background-size:
      190% 46%,
      210% 64%;
    background-repeat: no-repeat, no-repeat;
    background-position:
      0 100%,
      0 100%;
    animation: agua-cerca 17s ease-in-out infinite alternate;
  }

  .proyeccion--water::after {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 80' preserveAspectRatio='none'%3E%3Cpath d='M0 40 C 44 28 78 50 120 40 S 190 26 240 42 V80 H0 Z' fill='%235FD4E4' fill-opacity='.08'/%3E%3C/svg%3E");
    background-size: 230% 82%;
    background-repeat: no-repeat;
    background-position: 0 100%;
    animation: agua-lejos 26s ease-in-out infinite alternate;
  }

  /* El recorrido es el DOBLE que antes y en la mitad de tiempo, porque con 4%
     en 37 s el agua avanzaba tres píxeles mientras se leía el versículo y
     parecía una foto. La cresta sube y baja además de ir de lado: sin ese
     componente vertical, una ola que se desplaza en horizontal se lee como un
     dibujo arrastrado, no como agua. */
  @keyframes agua-cerca {
    from {
      transform: translate3d(-8%, 1.6%, 0);
    }
    to {
      transform: translate3d(8%, -1.6%, 0);
    }
  }

  @keyframes agua-lejos {
    from {
      transform: translate3d(6%, -1.1%, 0);
    }
    to {
      transform: translate3d(-6%, 1.1%, 0);
    }
  }

  /* ── Nubes ─────────────────────────────────────────────────────────────
     Sin las pequeñas, que parecían pompas de jabón, y las grandes bien
     difuminadas. El desenfoque va sobre una capa que sólo se transforma, así
     que el navegador lo rasteriza una vez y a partir de ahí sólo compone: no
     se vuelve a calcular en cada fotograma. */
  .proyeccion--clouds::before,
  .proyeccion--clouds::after {
    filter: blur(26px);
  }

  .proyeccion--clouds::before {
    background-image:
      radial-gradient(ellipse 19% 13% at 18% 26%, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0) 64%),
      radial-gradient(ellipse 13% 17% at 31% 19%, rgba(255, 255, 255, 0.88), rgba(255, 255, 255, 0) 66%),
      radial-gradient(ellipse 24% 10% at 62% 33%, rgba(255, 255, 255, 0.9), rgba(255, 255, 255, 0) 62%),
      radial-gradient(ellipse 11% 15% at 73% 24%, rgba(255, 255, 255, 0.8), rgba(255, 255, 255, 0) 66%),
      radial-gradient(ellipse 17% 9% at 88% 44%, rgba(255, 255, 255, 0.72), rgba(255, 255, 255, 0) 64%);
    background-repeat: no-repeat;
    animation: nubes-a 19s ease-in-out infinite alternate;
  }

  .proyeccion--clouds::after {
    background-image:
      radial-gradient(ellipse 27% 11% at 34% 61%, rgba(255, 255, 255, 0.7), rgba(255, 255, 255, 0) 66%),
      radial-gradient(ellipse 15% 18% at 12% 72%, rgba(255, 255, 255, 0.6), rgba(255, 255, 255, 0) 68%),
      radial-gradient(ellipse 21% 12% at 79% 68%, rgba(255, 255, 255, 0.66), rgba(255, 255, 255, 0) 66%);
    background-repeat: no-repeat;
    animation: nubes-b 27s ease-in-out infinite alternate;
  }

  // Giro además del desplazamiento: es lo que hace que dos manchas que se
  // cruzan no vuelvan a cruzarse igual, y lo que le quita el aire de «círculos
  // que van de lado». El recorrido se dobló y el ciclo se partió por la mitad
  // por lo mismo que el agua: en diez segundos hay que ver que se mueven.
  @keyframes nubes-a {
    from {
      transform: translate3d(-10%, -3%, 0) rotate(-2.4deg) scale(1.02);
    }
    to {
      transform: translate3d(10%, 3%, 0) rotate(2.4deg) scale(1.16);
    }
  }

  @keyframes nubes-b {
    from {
      transform: translate3d(8%, 2.4%, 0) rotate(3deg) scale(1.14);
    }
    to {
      transform: translate3d(-8%, -2.4%, 0) rotate(-3deg) scale(1);
    }
  }

  /* ── Orilla del mar ─────────────────────────────────────────────────────
     Aquí NO hay ni un data URI: las tres capas llegan por `--crestas`,
     `--espuma` y `--palmeras`, que el servicio genera desde las mismas
     funciones que usa el pintor del canvas. Es el camino de `--orion` llevado
     al final, y la razón es la de siempre: una curva escrita a mano en los dos
     sitios se separa el día que alguien corrija una de las dos, y eso no se ve
     hasta el culto.

     El reparto de motivos no es decorativo, es LA regla de este fondo: lo que
     se mueve vive sólo aquí, lo que no se mueve vive sólo en el fondo del div
     (cielo, sol, mar y arena). Nada se pinta en los dos. `water` sí lo hace
     —sus crestas están en el `swatch` y en su `::before`, a escalas
     horizontales distintas— y se le ve: cada ola es una pareja de líneas que se
     separa al deslizarse. Aquí la arena lleva la línea de agua y ningún filo
     blanco, y el filo lo pone la espuma, que es quien se mueve. */
  .proyeccion--shore::before,
  .proyeccion--shore::after {
    /* `inset: 0` en LUGAR del −25 % compartido, y esto es lo que sostiene toda
       la geometría. El −25 % existe para que una capa que se desplaza no asome
       su borde, y lo paga haciendo que la capa mida el 150 % de la pantalla:
       entonces un `background-size` o un `background-position` en tanto por
       ciento ya no se refiere a la pantalla sino a la capa, y hay que corregir
       a mano. Estas dos no lo necesitan porque su dibujo es una banda sobre
       transparente —no tienen borde que pueda asomar—, así que a `inset: 0` un
       645 del `viewBox` es el 64,5 % de la pantalla y se acabó la aritmética.
       Mismo recurso que `.proyeccion--water` con su `inset: 0 -20%`, llevado a
       los dos ejes. */
    inset: 0;
  }

  /* Las crestas, que se deslizan de lado. El dibujo mide el 128 % del ancho
     —por eso el servicio lo muestrea con `aPantalla`, para que la longitud de
     onda en pantalla sea la del canvas—, y el recorrido es ±4 %, así que sus
     extremos nunca entran en cuadro. */
  .proyeccion--shore::before {
    background: var(--crestas);
    animation: orilla-crestas 19s ease-in-out infinite alternate;
  }

  /* Y la espuma viva: la lámina que baja por la arena mojada y drena. Va
     DESPUÉS del `::before` a propósito: es la capa más cercana de las dos, y la
     que cruza los troncos, así que tiene que quedar por debajo de las palmeras
     —que es lo que resuelve el `z-index: 1` de abajo— y por encima de las
     crestas, que están mar adentro.

     No se desplaza de lado: tiene que quedarse sobre la línea de agua que la
     arena lleva debajo. Sólo baja y sube. */
  .proyeccion--shore::after {
    background: var(--espuma);
    animation: orilla-espuma 13s ease-in-out infinite;
  }

  /* Las palmeras. Son un `<span>` y no un pseudoelemento porque `.proyeccion`
     sólo tiene dos y aquí las dos están ocupadas por el agua — lo mismo que le
     pasa a la nebulosa con sus estrellas y con Orión.

     **El `z-index: 1` no es adorno y el orden del árbol no basta.** Una
     `::after` se formatea como el ÚLTIMO hijo del elemento, así que se pinta
     después de cualquier hijo de verdad: sin esto, la espuma —blanco al 44 %
     con su filo al 72 %— cruzaría los dos troncos durante todo su recorrido,
     que es justo lo que el reparto de capas viene a evitar. Con `z-index: 1`
     queda por encima de las dos pseudo, y por debajo del versículo porque
     `.reel` lleva el mismo 1 y va DESPUÉS en la plantilla — el mismo apilado
     que ya usa `.blanco`.

     El dibujo llega por `--palmeras` desde el servicio, que lo saca de la misma
     tabla que usa el canvas, y trae ya el anclaje y el tamaño: no hay ni un
     número de colocación escrito aquí que pueda separarse del pintor. */
  .palmeras {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background: var(--palmeras);
    will-change: transform;
    /* El viento. `skewX` y NO `rotate`: una rotación movería también el pie de
       la palmera, que está clavado en la arena, y se le vería deslizarse por
       ella. La cizalla deja quieto lo que toca el borde de abajo y mece lo que
       se levanta de él, en proporción — que es lo que hace el viento de verdad
       y lo que el canvas repite punto a punto. Medio grado mueve la copa unos
       catorce píxeles en vertical y el pie dos, o sea nada. */
    transform-origin: 50% 100%;
    animation: palmeras-viento 29s ease-in-out infinite alternate;
  }

  /* Los tres periodos son 13, 19 y 29: primos, y por tanto primos entre sí, así
     que no vuelve a repetirse un fotograma en todo un culto. Y cortos, que es
     la lección de los 37 y 53 segundos originales — un versículo está en
     pantalla entre cinco y diez, y con ciclos largos el fondo recorre un 5 % del
     suyo y parece una foto.

     La espuma es la más rápida a propósito, y es el único motivo de este fondo
     que el propietario pidió ver moverse: 13 s con un perfil asimétrico (pico al
     32 %: entra deprisa en 4,2 s y drena en 8,8) y SIN `alternate`, así que no
     se invierte el sentido. `alternate` sobre unos fotogramas simétricos es un
     PÉNDULO —sube y baja por el mismo camino y a la misma velocidad— y una ola
     no hace eso. El bucle cierra porque el 0 % y el 100 % son la misma posición
     y la curva llega a los dos con pendiente cero.

     Si en la pantalla grande distrae, la palanca es el periodo (13 → 17, que
     sigue siendo primo con 19 y 29) y no la amplitud, que es lo que hace que se
     lea como una ola y no como una franja que tiembla. */
  @keyframes orilla-crestas {
    from {
      transform: translate3d(-4%, 0.5%, 0);
    }
    to {
      transform: translate3d(4%, -0.5%, 0);
    }
  }

  /* El 3 % es el mismo `SUBIDA` del pintor, y se mide contra la pantalla porque
     esta capa va a `inset: 0`. El reposo es el 0 %, o sea la ola RETIRADA: con
     la animación parada el `transform` vuelve a `none`, que es exactamente ese
     fotograma y exactamente lo que pinta el canvas con t = 0. */
  @keyframes orilla-espuma {
    0% {
      transform: translate3d(0, 0, 0);
    }
    32% {
      transform: translate3d(-0.6%, 3%, 0);
    }
    100% {
      transform: translate3d(0, 0, 0);
    }
  }

  @keyframes palmeras-viento {
    from {
      transform: skewX(-0.55deg);
    }
    to {
      transform: skewX(0.55deg);
    }
  }

  /* ── Vapor ─────────────────────────────────────────────────────────────
     Humo de verdad, y por eso GRANULADO: la textura sale de `feTurbulence`,
     el ruido fractal de SVG, y no de degradados. Unas manchas difusas dan
     bruma; el humo tiene grano, hebras y densidad desigual, y eso no se
     consigue con `radial-gradient` por muchos que se acumulen — era lo que
     quedaba redondo y predecible.

     La receta del filtro: `feTurbulence` genera ruido en color y
     `feColorMatrix` lo convierte en blanco con alfa variable (la última fila,
     `1 0 0 0 0`, toma el canal rojo del ruido como transparencia). El
     resultado es humo blanco irregular sobre fondo transparente.

     Son TRES primitivas encadenadas, y ninguna sobra — se llegó a ellas
     descartando las versiones más simples, que se veían así:

     - `feTurbulence` solo, con las frecuencias muy desiguales (mucha en X, poca
       en Y): sale una cortina de rayas verticales regularmente espaciadas, una
       empalizada. El ruido anisótropo extremo peina, no humea.
     - Con las frecuencias al revés (poca en X, mucha en Y) salen bandas
       HORIZONTALES cruzando la pantalla: justo el «corte deslizante» del que se
       venía huyendo. Ojo con el orden, que es `x y` y **frecuencia alta =
       detalle fino**.

     Lo que sí funciona es un ruido de proporción suave —apenas el doble de alto
     que de ancho— DEFORMADO por un segundo ruido de escala grande
     (`feDisplacementMap`). Esa deformación es la que curva los penachos y hace
     que no se repitan: es la diferencia entre una textura y humo.

     `feComponentTransfer` decide cuánto se recorta. El ruido en crudo se agolpa
     alrededor del medio y pinta un velo gris parejo; la tabla estira esa franja
     central. Va SUAVE a propósito: con una curva dura salen jirones de bordes
     marcados, y el humo de un cigarrillo no tiene bordes.

     El `filter` lleva región ampliada (`x/y/width/height`): la de por defecto
     es un 10 % alrededor, y al desplazar 110 unidades entraban los bordes
     transparentes y el humo se cortaba en seco por los lados.

     **Humo de tabaco, no vapor granulado** (17 sep 2026). Hubo una versión con
     grano —un ruido fino multiplicado encima con `feComposite`— que daba humo de
     partículas, como el de una hoguera. Se retiró por decisión del propietario:
     lo que se quiere es la cinta translúcida y difuminada de un cigarrillo. La
     forma es la misma; lo que cambia es que el grano se fue y el desenfoque
     subió de 1 px a 16. Si vuelve a hacer falta, está en el historial de git.

     La máscara los deja densos junto al suelo y deshechos arriba, que es lo
     que los hace humo que se levanta y no una bruma parada. */
  .proyeccion--mist::before,
  .proyeccion--mist::after {
    -webkit-mask-image: linear-gradient(to top, #000 4%, rgba(0, 0, 0, 0.42) 30%, transparent 70%);
    mask-image: linear-gradient(to top, #000 4%, rgba(0, 0, 0, 0.42) 30%, transparent 70%);
  }

  .proyeccion--mist::before {
    // Desenfoque generoso: es lo que convierte el ruido en cinta de humo. El
    // desenfoque va sobre una capa que sólo se transforma, así que el navegador
    // lo rasteriza una vez y a partir de ahí sólo compone.
    filter: blur(16px);
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='700' height='700'%3E%3Cfilter id='h' x='-30%25' y='-30%25' width='160%25' height='160%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.014 0.007' numOctaves='5' seed='17' result='humo'/%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.0035' numOctaves='2' seed='9' result='remolino'/%3E%3CfeDisplacementMap in='humo' in2='remolino' scale='110' xChannelSelector='R' yChannelSelector='G'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 1 0 0 0 0'/%3E%3CfeComponentTransfer%3E%3CfeFuncA type='table' tableValues='0 0.06 0.3 0.68 1'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='700' height='700' filter='url(%23h)' opacity='.6'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-size: 150% 120%;
    background-position: 50% 100%;
    animation: vapor-a 15s ease-in-out infinite alternate;
  }

  .proyeccion--mist::after {
    filter: blur(26px);
    // Otras semillas y otra escala de deformación: dos capas del mismo ruido se
    // delatarían como una sola moviéndose en paralelo. Ésta va más difusa y más
    // ancha, y hace de penacho de fondo para que el de delante se recorte contra
    // algo en vez de contra el verde liso.
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='700' height='700'%3E%3Cfilter id='h2' x='-30%25' y='-30%25' width='160%25' height='160%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.009 0.005' numOctaves='4' seed='53' result='humo'/%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.0025' numOctaves='2' seed='31' result='remolino'/%3E%3CfeDisplacementMap in='humo' in2='remolino' scale='150' xChannelSelector='G' yChannelSelector='B'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 1 0 0 0 0'/%3E%3CfeComponentTransfer%3E%3CfeFuncA type='table' tableValues='0 0.05 0.26 0.62 1'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='700' height='700' filter='url(%23h2)' opacity='.45'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-size: 190% 140%;
    background-position: 50% 100%;
    animation: vapor-b 19s ease-in-out infinite alternate;
  }

  // Sube y se abre: el recorrido vertical manda sobre el lateral, y la escala
  // ensancha el penacho conforme sube, como hace el humo de verdad.
  //
  // El recorrido se amplió y los ciclos se acortaron el 18 sep 2026: con 20 %
  // de subida en 23 segundos, un versículo que está en pantalla entre cinco y
  // diez recorría una octava parte del ciclo y el campo parecía una foto. Ahora
  // sube un 31 % en 15 segundos, que es casi cuatro veces más deprisa por
  // segundo visible.
  //
  // El tope del recorrido son 16 %, y no es un número redondo: las capas llevan
  // `inset: -25%`, así que miden el 150 % del contenedor y un 16 % de su propio
  // alto son 24 % del contenedor — justo por dentro del sangrado. Más allá
  // asomaría el borde de la capa por abajo.
  @keyframes vapor-a {
    from {
      transform: translate3d(-4%, 15%, 0) rotate(-1.6deg) scale(1);
    }
    to {
      transform: translate3d(4%, -16%, 0) rotate(1.6deg) scale(1.3);
    }
  }

  @keyframes vapor-b {
    from {
      transform: translate3d(5%, 13%, 0) rotate(2.2deg) scale(1.24);
    }
    to {
      transform: translate3d(-5%, -16%, 0) rotate(-2.2deg) scale(1);
    }
  }

  /* ── Noche en el desierto ───────────────────────────────────────────────
     Casi todo el dibujo —cielo, luna, arena, cresta iluminada, cactus y sus
     sombras— es estático y vive en `--fondo`, generado por el servicio desde
     las mismas tablas Y LOS MISMOS COLORES que el lienzo. Aquí sólo van las DOS
     capas que se mueven, más las estrellas y las fugaces, que son `<span>`.

     Y se mueve muy poco a propósito. Un desierto de noche ESTÁ quieto: un
     saguaro es madera y no se mece, y una duna que ondula se lee como agua. Lo
     que de verdad se mueve en esa escena, y es lo que se mueve aquí, son cuatro
     cosas: el claro de luna al respirar el aire, la calima rasante del
     horizonte, el titileo y las fugaces. Con eso ya no parece una foto en los
     cinco a diez segundos que un versículo está en pantalla, que es el criterio
     de la trampa 47, y no hay nada que pueda robarle la vista a quien lee. */
  .proyeccion--desert::before {
    /* `inset: 0` y NO el −25 % que hereda de la regla compartida. Aquél existe
       para que una capa que se DESPLAZA no asome su borde, y ésta no se
       desplaza: sólo respira con `scale`, que ya se da su propio margen. Y hay
       un motivo más fuerte: en una caja del 150 % corrida un 25 %, un
       `at 78% 11.5%` se pinta en el 92 % / 42 % del contenedor, o sea que el
       claro de luna se iría al borde y bajaría a media pantalla. Mismo criterio
       que `milkyway`. */
    inset: 0;
    /* El claro de luna: medio cielo lavado alrededor del disco. Junto con las
       sombras es lo que hace la escena «bajo el claro de luna», y lo que
       justifica que la tinta del texto sea clara. Está AQUÍ y no en el `swatch`
       de pantalla porque es la capa que respira; en la muestra de 44 px sí va
       dentro, que allí no hay `::before` y es lo único que dice que hay una
       luna. En la imagen compartida lo pinta el pintor.

       `at 78% 11.5%` CASA EXACTAMENTE con el disco, que la capa de la luna
       lleva su caja medida en porcentaje de los DOS ejes: así el centro cae en
       0,78w / 0,115h en cualquier proporción de pantalla. Con un `auto 15%` el
       ancho dependería del alto y el disco se correría en apaisado mientras
       este halo se queda donde está. */
    background: radial-gradient(ellipse 110% 72% at 78% 11.5%, rgba(206, 224, 255, 0.22) 0%, rgba(0, 0, 0, 0) 72%);
    /* El origen es LA LUNA y no el centro de la capa. Sin esto, al escalar, el
       halo se separa del disco —que es estático— un 3,5 % del alto contra un
       radio de 1,85 %, o sea el doble: una luna descentrada dentro de su propio
       resplandor, y además apareciendo despacio, a mitad del ciclo. */
    transform-origin: 78% 11.5%;
    animation: desierto-claro 19s ease-in-out infinite alternate;
  }

  .proyeccion--desert::after {
    /* También `inset: 0`, y esto es la otra mitad del arreglo. Con el −25 %
       heredado hacía falta compensar cada porcentaje (`1,5·P − 25`), que es un
       cálculo invisible que se rompe en cuanto alguien «limpia» el sangrado.
       Sin él, los porcentajes de las tres manchas SON las fracciones del
       contenedor y se leen contra la tabla `cresta` del servicio. Y no asoma
       ningún borde porque estos tres degradados ya son transparentes en los
       extremos: no hay canto que esconder, que es para lo único que existe el
       −25 %. */
    inset: 0;
    /* La calima rasante del horizonte, lo único de la escena que va de un lado a
       otro. Por delante de los cactus a propósito: la calima de un desierto pasa
       de verdad por delante de lo que hay a media distancia. La alfa es baja
       porque por encima de 0,15 deja de ser aire, parece un velo sucio y empieza
       a quitarle contraste al texto. */
    background:
      radial-gradient(ellipse 33% 3.2% at 22% 62.7%, rgba(216, 201, 174, 0.13) 0%, rgba(0, 0, 0, 0) 72%),
      radial-gradient(ellipse 28% 3.2% at 55% 63.3%, rgba(216, 201, 174, 0.1) 0%, rgba(0, 0, 0, 0) 72%),
      radial-gradient(ellipse 24% 3.2% at 84% 61%, rgba(216, 201, 174, 0.08) 0%, rgba(0, 0, 0, 0) 72%);
    animation: desierto-calima 23s ease-in-out infinite alternate;
  }

  /* Las estrellas del desierto. Mismo mecanismo que las de la nebulosa —tres
     grupos con el ciclo desfasado, para que el cielo titile en vez de latir— y
     por eso reutilizan la clase `.estrellas`, que ya trae el sitio, el
     `pointer-events` y la animación.

     Lo que NO se puede reutilizar son las POSICIONES: las de la nebulosa bajan
     hasta el 88 % y aquí el punto más alto de la cresta está en el 60,8 %, así
     que la mitad saldrían enterradas en la arena. Y ninguna cae cerca de la luna
     (78 % / 11,5 %), que allí el claro se las come. */
  .estrellas--d {
    animation-delay: -0.9s;
    background-image:
      radial-gradient(1.5px 1.5px at 14% 22%, rgba(238, 242, 251, 0.75), transparent),
      radial-gradient(1px 1px at 52% 7%, rgba(238, 242, 251, 0.5), transparent),
      radial-gradient(1.5px 1.5px at 86% 31%, rgba(238, 242, 251, 0.6), transparent),
      radial-gradient(1px 1px at 40% 38%, rgba(238, 242, 251, 0.55), transparent);
  }

  .estrellas--e {
    animation-delay: -2.6s;
    background-image:
      radial-gradient(1px 1px at 26% 13%, rgba(238, 242, 251, 0.55), transparent),
      radial-gradient(2px 2px at 68% 42%, rgba(238, 242, 251, 0.78), transparent),
      radial-gradient(1px 1px at 33% 51%, rgba(238, 242, 251, 0.48), transparent),
      radial-gradient(1px 1px at 94% 24%, rgba(238, 242, 251, 0.45), transparent);
  }

  .estrellas--f {
    animation-delay: -4.1s;
    background-image:
      radial-gradient(1.5px 1.5px at 8% 44%, rgba(238, 242, 251, 0.62), transparent),
      radial-gradient(1px 1px at 48% 26%, rgba(238, 242, 251, 0.45), transparent),
      radial-gradient(1.5px 1.5px at 76% 53%, rgba(238, 242, 251, 0.5), transparent),
      radial-gradient(1px 1px at 61% 49%, rgba(238, 242, 251, 0.4), transparent);
  }

  /* Las fugaces del desierto. Reutilizan `.fugaz` —la franja con la estela y el
     `will-change`— y traen su propio recorrido: ninguna sale del cuadrante de la
     luna, que es por donde pasan dos de las tres de la nebulosa. Una fugaz
     saliendo del halo no se lee como una fugaz, se lee como un defecto. Y las
     tres acaban por encima del 44 %, o sea sobre cielo.

     Los periodos son primos entre sí y distintos de los de la nebulosa
     (23/31/37) y de los de las otras dos capas (19 y 23): 21, 29 y 43. Los
     retardos, NEGATIVOS, para que no arranquen las tres a la vez. */
  .fugaz--d {
    width: 13%;
    animation: fugaz-d 21s linear infinite;
  }

  .fugaz--e {
    width: 11%;
    animation: fugaz-e 29s linear infinite;
    animation-delay: -11s;
  }

  .fugaz--f {
    width: 16%;
    animation: fugaz-f 43s linear infinite;
    animation-delay: -27s;
  }

  // Respira y nada más: el DISCO de la luna no cambia de tamaño en ningún
  // momento. Una luna que crece y mengua no es poético, es un fallo de render,
  // y en una pantalla de diez metros se ve antes que el versículo.
  @keyframes desierto-claro {
    from {
      transform: scale(1);
    }
    to {
      transform: scale(1.1);
    }
  }

  // La calima va de lado y apenas sube. Con `inset: 0` el 4 % es del propio
  // ancho de la capa, o sea del contenedor, y no asoma ningún borde porque los
  // tres degradados ya son transparentes en los extremos.
  @keyframes desierto-calima {
    from {
      transform: translate3d(-4%, 0.5%, 0);
    }
    to {
      transform: translate3d(4%, -0.5%, 0);
    }
  }

  /* Cada una cruza su trozo de cielo en poco más de un segundo de un ciclo de
     medio minuto. La rotación va DENTRO del `transform` junto a la traslación:
     en una declaración aparte gana la última y la estela saldría horizontal
     mientras cae en diagonal.

     Los ángulos están resueltos para la pantalla apaisada de la iglesia, que es
     donde se ven: `vw` y `vh` no miden lo mismo, así que el ángulo real de la
     caída depende de la proporción de la ventana y aquí sólo cabe uno. En un
     móvil en vertical la estela queda unos grados fuera del eje de la caída, y
     eso no lo nota nadie en un segundo. */
  @keyframes fugaz-d {
    0%,
    4% {
      opacity: 0;
      transform: translate(10vw, 6vh) rotate(27deg);
    }
    5% {
      opacity: 0.9;
    }
    8.5% {
      opacity: 0;
      transform: translate(34vw, 28vh) rotate(27deg);
    }
    100% {
      opacity: 0;
      transform: translate(34vw, 28vh) rotate(27deg);
    }
  }

  @keyframes fugaz-e {
    0%,
    3% {
      opacity: 0;
      transform: translate(46vw, 4vh) rotate(153deg);
    }
    4% {
      opacity: 0.8;
    }
    6.5% {
      opacity: 0;
      transform: translate(24vw, 24vh) rotate(153deg);
    }
    100% {
      opacity: 0;
      transform: translate(24vw, 24vh) rotate(153deg);
    }
  }

  @keyframes fugaz-f {
    0%,
    2% {
      opacity: 0;
      transform: translate(30vw, 20vh) rotate(148deg);
    }
    3% {
      opacity: 0.85;
    }
    6% {
      opacity: 0;
      transform: translate(8vw, 44vh) rotate(148deg);
    }
    100% {
      opacity: 0;
      transform: translate(8vw, 44vh) rotate(148deg);
    }
  }
  // Deriva y un punto de escala: las nubes se separan y se juntan sin llegar a
  // cruzarse, que es lo que haría que se notara el bucle. El recorrido cabe de
  // sobra en el margen que da `inset: -25%`.
  @keyframes nebulosa {
    from {
      transform: translate3d(-5%, -3%, 0) scale(1);
    }
    to {
      transform: translate3d(5%, 3.5%, 0) scale(1.14);
    }
  }

  // Quien pide menos movimiento se queda con el fondo quieto. No pierde nada:
  // el dibujo es el mismo, sólo deja de derivar.
  @media (prefers-reduced-motion: reduce) {
    .proyeccion--nebula::before,
    .proyeccion--water::before,
    .proyeccion--water::after,
    .proyeccion--clouds::before,
    .proyeccion--clouds::after,
    .proyeccion--shore::before,
    .proyeccion--shore::after,
    .proyeccion--mist::before,
    .proyeccion--mist::after,
    .proyeccion--desert::before,
    .proyeccion--desert::after,
    // Las palmeras se quedan rectas: el reposo de la cizalla es el punto medio,
    // que es la figura sin inclinar y lo que pinta el canvas con t = 0.
    .palmeras,
    // Las estrellas se quedan encendidas del todo, no a medio brillo: sin la
    // animación, la opacidad vuelve a su valor de reposo, que es 1.
    .estrellas,
    // Las fugaces, en cambio, DESAPARECEN, y es lo correcto: su opacidad de
    // reposo es 0 porque fuera de la caída no se ven. Quien pide menos
    // movimiento se queda con un cielo quieto, que es lo que ha pedido. Estaban
    // fuera de este bloque desde que existen, y son el movimiento más brusco de
    // todo el fichero.
    .fugaz {
      animation: none;
    }
  }

  // `position: relative` y `z-index`, o la capa animada de arriba le pasa por
  // encima: una caja posicionada se pinta después que sus hermanas normales,
  // así que las nubes quedaban delante del versículo.
  // La CAJA del autoajuste: mide `--ocupacion` por ciento de la pantalla, y
  // dentro de ella la bisección busca la letra más grande que quepa. El `min()`
  // con el 100 % es el que impide que al 100 % se salga por el relleno del
  // contenedor, que es lo que deja aire alrededor del texto.
  //
  // `overflow: hidden` no es sólo estética: es lo que hace que `scrollHeight`
  // signifique «cuánto ocuparía» y `clientHeight` «cuánto cabe». Sin él la
  // medida no distingue una cosa de la otra.
  // El carril de las láminas. Con una sola es un contenedor centrado y no hace
  // nada; con la lista del modo lectura se convierte en el scroll.
  //
  // `inset: 0` se resuelve contra la caja de relleno del padre, o sea que cubre
  // también su relleno: por eso el aire alrededor del texto lo pone `.diapo` y
  // `.proyeccion` se queda sin `padding`. Puestos los dos, se sumaban.
  .reel {
    position: absolute;
    inset: 0;
    z-index: 1;
  }

  .reel--scroll {
    overflow-y: auto;
    // El eje horizontal, cerrado. `overflow-y: auto` a secas deja el otro en
    // `auto` por defecto —así lo exige la especificación cuando uno de los dos
    // deja de ser `visible`—, y basta con que una diapositiva se pase un píxel
    // para que el carrete admita arrastres de lado. Aquí no hay nada a los
    // lados desde que se retiraron las flechas de capítulo, así que cualquier
    // desplazamiento horizontal sólo puede ser un accidente del pulgar.
    overflow-x: hidden;
    // El rebote se queda DENTRO del carrete. Sin esto, en Android tirar hacia
    // abajo estando en el primer versículo puede disparar el «pull to refresh»
    // del navegador: la página se recarga y se pierde el punto de lectura —el
    // origen de vuelta sobrevive en `sessionStorage`, pero por dónde ibas no—.
    // `ChapterPicker` y `Compare` ya lo llevaban; este carrete era el único
    // contenedor desplazable del proyecto sin ello.
    overscroll-behavior-y: contain;
    // Una pantalla por versículo, encajada: es lo que hace que se lea como un
    // pase y no como una página larga en la que el texto se parte por la mitad.
    scroll-snap-type: y mandatory;
    -webkit-overflow-scrolling: touch;
    // Sin barra a la vista: es una pantalla de lectura, no un documento.
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .diapo {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    // El relleno que antes llevaba `.proyeccion`.
    padding: clamp(1.5rem, 5vw, 4rem);
    scroll-snap-align: center;
    scroll-snap-stop: always;
  }

  .lamina {
    position: relative;
    width: min(100%, calc(var(--ocupacion, 80) * 1vw));
    max-height: min(100%, calc(var(--ocupacion, 80) * 1vh));
    overflow: hidden;
    margin: 0;
    text-align: center;
    // No recibe clics, por lo mismo que la marca de agua: las dos mitades que
    // avanzan y retroceden van DEBAJO (llegan por el slot, después, pero sin
    // `z-index`, y un `z-index: 1` gana a un `auto` aunque vaya antes en el
    // DOM). Sin esto, el versículo —que en un móvil ocupa casi toda la
    // pantalla— se tragaba el toque y sólo avanzaba dando en los márgenes.
    // Dentro no hay nada que pulsar: es una cita, un filete y la referencia.
    pointer-events: none;
  }

  // Todo cuelga de `--cuerpo`, que lo escribe la bisección del autoajuste. Las
  // proporciones son fijas y los tamaños absolutos ya no existen: el `clamp()`
  // de `vw`+`vh` que había aquí daba la misma letra a un versículo de seis
  // palabras y a uno de sesenta.
  //
  // Los márgenes también van en proporción al cuerpo. Con un margen en `vh` y
  // una letra que cambia de tamaño en cada versículo, el hueco entre el texto y
  // la referencia bailaba de una diapositiva a otra.
  // Sin margen inferior: ahora debajo va su propia referencia, y el hueco lo
  // pone ella. Con los dos, el versículo y su referencia quedaban tan separados
  // como los dos idiomas entre sí y no se leían como una unidad.
  .lamina__texto {
    margin: 0;
    font-size: var(--cuerpo, 3rem);
    font-weight: 600;
    line-height: 1.3;
    text-wrap: balance;
  }

  // El segundo idioma: más pequeño, debajo y con menos peso — pero LEGIBLE.
  // Estuvo al 58 % del principal y en una pantalla de iglesia eso no se leía
  // desde las últimas filas: quien sigue el texto en el segundo idioma tiene el
  // mismo derecho a leerlo que el resto. Al 72 % se lee sin llegar a discutirle
  // el sitio al principal.
  .lamina__texto--secundario {
    font-size: calc(var(--cuerpo, 3rem) * 0.72);
    font-weight: 400;
    opacity: 0.9;
  }

  // El filete entre los dos idiomas. Corto, centrado y en el acento del fondo
  // al 55 %: exactamente el de la imagen para compartir, que es de donde salió.
  .lamina__filete {
    width: min(18%, 9rem);
    height: 0;
    margin: calc(var(--cuerpo, 3rem) * 0.42) auto;
    border: 0;
    border-top: 2px solid var(--acento, #f0c674);
    opacity: 0.55;
  }

  // Cada texto con su referencia forman un bloque. Existe para que la
  // referencia quede pegada a SU traducción y no flotando entre las dos.
  .bloque {
    margin: 0;
  }

  // La referencia va en proporción al cuerpo, pero acotada: con un versículo
  // corto el cuerpo se dispara y una referencia proporcional competiría con el
  // texto, que es lo único que hay que leer.
  .lamina__ref {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: 0.45em;
    margin: calc(var(--cuerpo, 3rem) * 0.16) 0 0;
    color: var(--acento, #f0c674);
    font-size: clamp(0.95rem, calc(var(--cuerpo, 3rem) * 0.3), 2.1rem);
    font-weight: 700;
    // Las mayúsculas espaciadas la separan del versículo sin necesidad de
    // hacerla más grande: se lee como un pie, no como parte del texto.
    letter-spacing: 0.04em;
  }

  // La del segundo idioma, algo menor: acompaña a un texto que ya va al 72 %.
  .lamina__ref--secundaria {
    font-size: clamp(0.85rem, calc(var(--cuerpo, 3rem) * 0.22), 1.6rem);
  }

  // El nombre de la Biblia, entre paréntesis y en la tinta del fondo en vez del
  // acento: es un dato de procedencia, no la referencia. Al 62 % de opacidad se
  // lee de cerca y no le quita sitio al versículo desde la última fila.
  .lamina__version {
    color: var(--tinta, #f2f4f7);
    opacity: 0.62;
    font-size: 0.78em;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  // ── Marca de agua ─────────────────────────────────────────────────────────
  //
  // Hereda la tinta del fondo elegido, así que se lee sobre todos sin
  // comprobarlo a mano. Al 38 %: suficiente para reconocerla de cerca, poco
  // para que compita con el versículo desde la última fila.
  .marca {
    position: absolute;
    right: 1rem;
    bottom: 0.9rem;
    margin: 0;
    color: var(--tinta, #f2f4f7);
    opacity: 0.38;
    font-size: clamp(0.7rem, 0.9vw, 1rem);
    font-weight: 600;
    letter-spacing: 0.03em;
    // No recibe clics: está justo donde la mitad derecha avanza de versículo.
    pointer-events: none;
    transition: opacity var(--motion-base, 200ms) ease;
  }

  // ── Reloj ─────────────────────────────────────────────────────────────────
  //
  // Mismo tratamiento que la marca —hereda la tinta del fondo, así que se lee
  // sobre todos sin comprobarlo a mano— pero algo mayor: la marca se
  // reconoce, la hora se lee. Arriba a la derecha, donde no hay nada más: la
  // pista de montaje va arriba al centro y los controles abajo.
  .reloj {
    position: absolute;
    top: 0.9rem;
    right: 1rem;
    margin: 0;
    color: var(--tinta, #f2f4f7);
    opacity: 0.38;
    font-size: clamp(1rem, 1.5vw, 1.9rem);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
    // Sin esto se traga el toque de la mitad derecha, que es la que avanza.
    pointer-events: none;
  }

  // Con los controles a la vista, la marca se aparta: comparten esquina y
  // superpuestas no se entiende ninguna de las dos. `:global` porque los
  // controles llegan por el slot y los pinta el padre, así que el scoping de
  // Svelte no los ve al compilar (CLAUDE.md, trampa 21).
  .proyeccion:has(:global(.controles):not(:global(.controles--ocultos))) .marca {
    opacity: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .marca {
      transition: none;
    }
  }

  // En vertical, el relleno lateral de escritorio se comía media línea por
  // lado. El de abajo reserva la franja de los controles.
  @media (max-width: 40rem) {
    .diapo {
      padding: 1.25rem 1rem 4.5rem;
    }

    // **En el móvil el ancho lo manda la pantalla, no la ocupación.**
    //
    // En vertical, el 70 % de 390 px son 273 px: el texto salía en una columna
    // estrecha, con seis o siete letras por línea y quince líneas, y el
    // autoajuste tenía que bajar el cuerpo para que cupieran. El resultado eran
    // palabras grandes en una tira larguísima — lo contrario de lo que se
    // quiere.
    //
    // Con el ancho entero, cada línea lleva el triple de texto, hacen falta
    // muchas menos líneas y el autoajuste puede subir el cuerpo. Es lo que hace
    // la imagen para compartir, que usa el 78 % del ancho del lienzo y reparte
    // el resto como margen. La ocupación sigue gobernando el ALTO.
    .lamina {
      width: 100%;
      max-width: 100%;
    }
  }
</style>
