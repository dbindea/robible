<script>
  /**
   * Diálogo para compartir un versículo como imagen.
   *
   * El dibujo vive en verse-image.service.js; aquí solo está la elección de
   * fondo y formato, la vista previa y el disparo de la hoja de compartir.
   *
   * Detalle importante: el PNG se genera en cuanto cambia la vista previa, no
   * al pulsar "Compartir". iOS Safari exige que navigator.share se llame dentro
   * del gesto del usuario, y un `await canvas.toBlob()` en medio ya rompe esa
   * condición: la hoja de compartir no llegaba a abrirse.
   */
  import { onMount } from 'svelte';
  import Modal from './Modal.svelte';
  import { _ } from '../services/i18n.service';
  import {
    IMAGE_BACKGROUNDS,
    IMAGE_FORMATS,
    backgroundCss,
    buildFileName,
    canvasToBlob,
    drawVerseImage,
    ensureFontsReady,
    esFondoAnimado,
    esFondoDeFoto,
    fijarFotoPropia,
    getBackground,
    precargarFondo,
    shareVerseImage,
  } from '../services/verse-image.service';
  import { SEGUNDOS, compartirVideo, elegirFormato, grabarVideo } from '../services/verse-video.service';
  import { pistaParaVideo } from '../services/music.service.js';
  import { ttsAmbient } from '../store/ttsStore.js';

  export let open = false;
  export let text = '';
  export let reference = '';
  export let versionName = '';
  export let onClose = () => {};
  /** Notifica el resultado para que el llamante enseñe su propio toast. */
  export let onResult = () => {};
  /**
   * Modo «texto propio»: el texto se escribe aquí en vez de venir de un
   * versículo, y se puede firmar.
   *
   * Es EFÍMERO por decisión del propietario (22 dic 2026): se escribe y se
   * comparte, sin tabla ni servicio ni sincronización. Lo que escribió la vez
   * anterior no vuelve.
   */
  export let editable = false;

  /** Lo que se está escribiendo. `text` sigue siendo lo que se dibuja. */
  let borrador = '';
  let autor = '';
  let debounce;

  // Al abrir en modo propio se parte de lo que hubiera (normalmente vacío). No
  // se sincroniza después: el campo es el dueño del texto mientras está abierto,
  // igual que el `textarea` de las palabras clave de la schiță — derivarlo del
  // valor dibujado devolvería el cursor al final en cada tecla.
  $: if (open && editable && borrador === '' && text) borrador = text;

  /**
   * La vista previa se repinta con ANTIRREBOTE.
   *
   * Hasta ahora `text` era una prop que no cambiaba con el diálogo abierto, así
   * que el bloque reactivo saltaba una vez. Con un campo dentro, cada tecla
   * dispara `drawVerseImage` + `canvasToBlob` de un PNG de 1080×1920 — y con el
   * fondo `mist` eso es ruido fractal de cinco octavas sobre medio millón de
   * píxeles más un desenfoque. 250 ms es lo que separa «se ve mientras
   * escribes» de «se calienta el teléfono».
   */
  const escribir = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { text = borrador; }, 250);
  };

  const KEY_BACKGROUND = 'robible:verseImage:background';
  const KEY_FORMAT = 'robible:verseImage:format';

  const readPref = (key, fallback) => {
    if (typeof window === 'undefined') return fallback;
    return localStorage.getItem(key) || fallback;
  };

  let backgroundKey = readPref(KEY_BACKGROUND, IMAGE_BACKGROUNDS[0].key);
  let formatKey = readPref(KEY_FORMAT, IMAGE_FORMATS[0].key);

  let canvas;
  let blob = null;
  let rendering = false;
  let fontsReady = false;
  let sharing = false;

  // ── Fondos de fotografía ──────────────────────────────────────────────────
  //
  // Son `milkyway` (la del repositorio) y `photo` (la que suba el usuario). Los
  // dos ajustes se guardan POR FONDO y no en una pareja global: la Vía Láctea
  // ya viene oscura y no quiere oscurecerse más, mientras que una foto propia
  // nace a un tercio porque una playa al mediodía deja el texto blanco
  // ilegible. Con un solo valor, elegir uno estropeaba el otro.
  const KEY_AJUSTE = (clave, cual) => `robible:verseImage:${cual}:${clave}`;

  let desenfoque = 0;
  let oscurecer = 0;
  /** Miniatura de la foto elegida, para pintar su botón del selector. */
  let miniaturaFoto = '';
  let avisoFoto = '';
  let campoFoto;

  /** Lo que acepta una foto propia. Es el tope del fichero, no del lienzo. */
  const MAX_FOTO = 12 * 1024 * 1024;

  const leerAjustes = (clave) => {
    const bg = getBackground(clave);
    desenfoque = Number(readPref(KEY_AJUSTE(clave, 'blur'), '0')) || 0;
    const guardado = typeof window === 'undefined' ? null : localStorage.getItem(KEY_AJUSTE(clave, 'dark'));
    oscurecer = guardado === null ? (bg.oscurecerPorDefecto ?? 0) : Number(guardado) || 0;
  };
  leerAjustes(backgroundKey);

  const guardarAjuste = (cual, valor) => {
    if (typeof window !== 'undefined') localStorage.setItem(KEY_AJUSTE(backgroundKey, cual), String(valor));
  };

  $: fondoDeFoto = esFondoDeFoto(backgroundKey);
  $: esFotoPropia = Boolean(getBackground(backgroundKey).propia);

  /**
   * Guarda la foto que elige el usuario y la deja como fondo.
   *
   * No sale del dispositivo: el mismo criterio que la imagen de la pantalla en
   * blanco del proyector. Y no se persiste entre sesiones a propósito — el
   * texto propio ya es efímero por decisión del propietario, y una foto suya
   * guardada sin pedirlo es más de lo que se pidió.
   */
  const elegirFoto = async (evento) => {
    const fichero = evento.target?.files?.[0];
    evento.target.value = '';
    if (!fichero) return;

    avisoFoto = '';
    if (!String(fichero.type || '').startsWith('image/')) {
      avisoFoto = $_('app.share.photo_bad_type');
      return;
    }
    if (fichero.size > MAX_FOTO) {
      avisoFoto = $_('app.share.photo_too_big');
      return;
    }

    try {
      await fijarFotoPropia(fichero);
      miniaturaFoto = await hacerMiniatura(fichero);
      pickBackground('photo');
    } catch {
      avisoFoto = $_('app.share.failed');
    }
  };

  /**
   * Una miniatura para el botón del selector, que mide 44 px.
   *
   * Pintar ahí la foto entera significaría tener un `<img>` de varios megas
   * dentro de un cuadradito; y la URL de objeto habría que revocarla a mano
   * (trampa 100). Un data URI de 72 px no hay que revocarlo nunca.
   */
  const hacerMiniatura = async (fichero) => {
    if (typeof document === 'undefined') return '';
    const url = URL.createObjectURL(fichero);
    try {
      const img = await new Promise((listo, falla) => {
        const i = new Image();
        i.onload = () => listo(i);
        i.onerror = () => falla(new Error('no_carga'));
        i.src = url;
      });
      const lado = 72;
      const c = document.createElement('canvas');
      c.width = lado;
      c.height = lado;
      const escala = Math.max(lado / img.width, lado / img.height);
      const dw = img.width * escala;
      const dh = img.height * escala;
      c.getContext('2d').drawImage(img, (lado - dw) / 2, (lado - dh) / 2, dw, dh);
      return c.toDataURL('image/jpeg', 0.72);
    } catch {
      return '';
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  onMount(async () => {
    await ensureFontsReady();
    fontsReady = true;
  });

  const render = async () => {
    // En modo propio se pinta también con el texto vacío: el fondo ya es la
    // vista previa de lo que se va a escribir, y no pintar nada deja un hueco
    // gris que parece que algo falla.
    if (!canvas || !open || (!text && !editable)) return;
    rendering = true;
    blob = null;
    try {
      // Los fondos de fotografía hay que bajarlos antes de poder pintarlos. Con
      // los demás esto resuelve en el acto, así que no cuesta nada
      // llamarlo siempre; y si la descarga falla, el pintor usa su degradado.
      await precargarFondo(backgroundKey);
      drawVerseImage(canvas, {
        text, reference, versionName, autor, formatKey, backgroundKey, desenfoque, oscurecer,
      });
      blob = await canvasToBlob(canvas);
    } catch (e) {
      console.warn('No se pudo generar la imagen del versículo:', e.message);
    } finally {
      rendering = false;
    }
  };

  // Redibuja al abrir y cada vez que cambia una de las opciones. `fontsReady`
  // entra en la dependencia para repintar cuando Open Sans termina de cargar:
  // el primer render en frío salía con la tipografía del sistema.
  $: if (open && canvas && fontsReady && (text || editable)) {
    void backgroundKey;
    void formatKey;
    void autor;
    void desenfoque;
    void oscurecer;
    render();
  }

  const pickBackground = (key) => {
    backgroundKey = key;
    leerAjustes(key);
    if (typeof window !== 'undefined') localStorage.setItem(KEY_BACKGROUND, key);
  };

  /**
   * El botón de la foto propia hace DOS cosas según el estado, y es a
   * propósito: sin foto todavía, elegirla como fondo no enseñaría nada, así
   * que abre el selector de ficheros; con una puesta, se comporta como
   * cualquier otro fondo.
   */
  const tocarFotoPropia = () => {
    if (miniaturaFoto) pickBackground('photo');
    else campoFoto?.click();
  };

  const pickFormat = (key) => {
    formatKey = key;
    if (typeof window !== 'undefined') localStorage.setItem(KEY_FORMAT, key);
  };

  // ── Vídeo ─────────────────────────────────────────────────────────────────
  //
  // Sólo con los fondos que se mueven: los demás se quedarían diez segundos
  // quietos y el vídeo parecería una foto rota.
  //
  // Y en DOS pulsaciones, que no es un descuido de interfaz. `MediaRecorder`
  // graba en tiempo real, así que el clip cuesta diez segundos de reloj: no se
  // puede pregenerar en cada cambio de la vista previa como se hace con el PNG
  // para salvar el gesto de `navigator.share` (trampa 19). Generar primero y
  // compartir después es lo único que conserva la hoja nativa.
  $: hayVideo = esFondoAnimado(backgroundKey) && Boolean(elegirFormato());

  let grabando = false;
  let avanceVideo = 0;
  let videoBlob = null;
  let videoFormato = null;
  let avisoVideo = '';

  // Un cambio de fondo, de formato, de texto o de uno de los dos ajustes de la
  // foto invalida el vídeo ya grabado: si no, se compartiría un clip que no es
  // el que se está viendo. Las dependencias van con `void` y no en un `||`
  // porque `desenfoque` vale 0 lo más del tiempo y un cero no activa nada.
  $: {
    void backgroundKey;
    void formatKey;
    void text;
    void autor;
    void desenfoque;
    void oscurecer;
    videoBlob = null;
  }

  const generarVideo = async () => {
    if (grabando || !canvas) return;
    grabando = true;
    avanceVideo = 0;
    videoBlob = null;
    avisoVideo = '';

    let audio = null;
    try {
      // La foto, si el fondo es una. Normalmente ya está —`render()` la pide al
      // elegir el fondo— pero pulsando deprisa se puede llegar aquí antes, y
      // entonces salen diez segundos de vídeo con el degradado de respaldo en
      // vez de la fotografía, sin ningún aviso.
      await precargarFondo(backgroundKey);

      // La música que el usuario tenga elegida. Si es un ambiente sintetizado
      // —o ninguno— el vídeo sale mudo, que es el lado inofensivo.
      if ($ttsAmbient && $ttsAmbient !== 'none') {
        audio = await pistaParaVideo($ttsAmbient, { segundos: SEGUNDOS });
      }

      const { blob: hecho, formato } = await grabarVideo({
        lienzo: canvas,
        segundos: SEGUNDOS,
        audio: audio?.stream || null,
        onAvance: (v) => { avanceVideo = v; },
        pintar: (t) => drawVerseImage(canvas, {
          text, reference, versionName, autor, formatKey, backgroundKey, t, desenfoque, oscurecer,
        }),
      });

      videoBlob = hecho;
      videoFormato = formato;
    } catch (e) {
      console.warn('No se pudo grabar el vídeo:', e.message);
      // Salirse de la aplicación durante la grabación la aborta, y conviene
      // que el aviso lo diga: el motivo es que el navegador deja de dar
      // fotogramas y el clip saldría de dos segundos.
      avisoVideo = e.message === 'pagina_escondida'
        ? $_('app.share.video_stay')
        : '';
      if (!avisoVideo) onResult('failed');
    } finally {
      audio?.detener?.();
      grabando = false;
      // Se deja el lienzo como estaba, o la vista previa se queda en el último
      // fotograma del clip en vez de en la imagen que se va a compartir.
      render();
    }
  };

  const compartirElVideo = async () => {
    if (!videoBlob) return;
    try {
      const canal = await compartirVideo(videoBlob, {
        nombre: buildFileName(reference || text).replace(/\.png$/, ''),
        formato: videoFormato,
        texto: reference ? `${reference} — robible.com` : 'robible.com',
      });
      if (canal !== 'cancelled') onResult(canal);
      if (canal === 'shared') onClose();
    } catch (e) {
      console.warn('No se pudo compartir el vídeo:', e.message);
      onResult('failed');
    }
  };

  const share = async () => {
    if (sharing) return;
    sharing = true;
    try {
      // Si la vista previa aún no ha terminado, se genera aquí. En ese camino
      // se pierde el gesto en iOS y acaba descargando, que es el fallback.
      const listo = blob || (canvas ? await canvasToBlob(canvas) : null);
      if (!listo) {
        onResult('failed');
        return;
      }
      // Sin referencia, el texto que acompaña a la imagen en la hoja nativa
      // salía como « — robible.com», con el guion suelto.
      const pie = reference ? `${reference} — robible.com` : 'robible.com';
      const canal = await shareVerseImage(listo, { reference, text: pie, contenido: text });
      if (canal !== 'cancelled') onResult(canal);
      if (canal === 'shared') onClose();
    } catch (e) {
      console.warn('No se pudo compartir la imagen:', e.message);
      onResult('failed');
    } finally {
      sharing = false;
    }
  };

  // Muestra de cada fondo en el selector.
  //
  // Delega en `backgroundCss` con `muestra`, que es lo que ya hacen el panel de
  // la proyección y la rejilla de `/proiectie-biserici`. Antes leía `bg.swatch`
  // a pelo, y eso se quedó corto en cuanto un fondo necesitó DOS versiones de
  // su dibujo:
  //
  //   · el desierto trae una reducción propia (`muestra`), porque la de
  //     pantalla completa encogida cuarenta veces deja la luna en 0,8 px;
  //   · la orilla reparte sus motivos entre el fondo del div y las capas
  //     animadas, así que sin pasar por aquí la pastilla anunciaría «Orilla con
  //     palmeras» con una playa sin una sola palmera.
  //
  // De paso, los cuatro degradados ganan su halo, su bokeh y la viñeta, que es
  // lo que de verdad lleva la imagen generada: la muestra pasa a ser más fiel,
  // no menos.
  const swatchStyle = (key) => `background: ${backgroundCss(getBackground(key), { muestra: true })};`;
</script>

<Modal
  {open}
  eyebrow={$_('app.share.eyebrow')}
  title={reference || (editable ? $_('app.share.own_text') : '')}
  size="md"
  fitContent
  {onClose}
>
  <div class="share-image">
    <div class="share-image__preview" class:share-image__preview--busy={rendering}>
      <canvas bind:this={canvas} class="share-image__canvas" class:share-image__canvas--square={formatKey === 'square'}></canvas>
    </div>

    <!-- Modo «texto propio»: la frase se escribe aquí. El campo es el dueño del
         texto mientras el diálogo está abierto y la vista previa se repinta con
         antirrebote — sin él, cada tecla rehace un PNG de 1080×1920. -->
    {#if editable}
      <div class="share-image__campos">
        <label class="share-image__campo">
          <span>{$_('app.share.own_text')}</span>
          <textarea
            bind:value={borrador}
            on:input={escribir}
            rows="3"
            maxlength="280"
            data-autofocus
            placeholder={$_('app.share.own_text_placeholder')}
          ></textarea>
        </label>
        <label class="share-image__campo">
          <span>{$_('app.share.own_author')}</span>
          <input bind:value={autor} type="text" maxlength="40" placeholder={$_('app.share.own_author_placeholder')} />
        </label>
      </div>
    {/if}

    <!-- Pasar a texto propio desde el mismo diálogo. Es el punto de entrada
         más barato: no inventa una ruta —que serían cuatro ficheros, trampa
         11— y se encuentra donde la gente ya viene a compartir. Si acaba
         mereciendo sitio propio en el menú, el modo ya está hecho y sólo
         cambiaría desde dónde se abre. -->
    {#if !editable}
      <button type="button" class="share-image__propio" on:click={() => { editable = true; borrador = ''; text = ''; reference = ''; versionName = ''; }}>
        {$_('app.share.own_text_cta')}
      </button>
    {/if}

    {#if avisoVideo}
      <p class="share-image__aviso" role="alert">{avisoVideo}</p>
    {/if}

    <fieldset class="share-image__group">
      <legend>{$_('app.share.background')}</legend>
      <div class="share-image__swatches">
        {#each IMAGE_BACKGROUNDS as bg (bg.key)}
          {#if bg.propia}
            <!-- El de la foto propia no es una muestra más: mientras no haya
                 ninguna elegida enseña un «+», porque un cuadradito gris no
                 dice que ahí se puede subir algo. -->
            <button
              type="button"
              class="share-image__swatch share-image__swatch--propia"
              class:share-image__swatch--active={backgroundKey === bg.key}
              class:share-image__swatch--vacia={!miniaturaFoto}
              style={miniaturaFoto ? `background-image: url(${miniaturaFoto})` : swatchStyle(bg.key)}
              title={$_('app.share.backgrounds.photo')}
              aria-label={$_(miniaturaFoto ? 'app.share.backgrounds.photo' : 'app.share.photo_pick')}
              aria-pressed={backgroundKey === bg.key}
              on:click={tocarFotoPropia}
            >
              {#if !miniaturaFoto}<span aria-hidden="true">+</span>{/if}
            </button>
          {:else}
            <button
              type="button"
              class="share-image__swatch"
              class:share-image__swatch--active={backgroundKey === bg.key}
              style={swatchStyle(bg.key)}
              title={$_(`app.share.backgrounds.${bg.key}`)}
              aria-label={$_(`app.share.backgrounds.${bg.key}`)}
              aria-pressed={backgroundKey === bg.key}
              on:click={() => pickBackground(bg.key)}
            ></button>
          {/if}
        {/each}
      </div>

      <!-- El campo de fichero va escondido y lo dispara el botón de arriba: un
           `<input type=file>` desnudo no se puede vestir y rompería la fila de
           muestras. -->
      <input
        bind:this={campoFoto}
        class="share-image__fichero"
        type="file"
        accept="image/*"
        tabindex="-1"
        aria-hidden="true"
        on:change={elegirFoto}
      />

      {#if avisoFoto}
        <p class="share-image__aviso" role="alert">{avisoFoto}</p>
      {/if}

      <!-- Los dos ajustes, sólo con un fondo que sea una fotografía: sobre un
           degradado no hay nada que desenfocar. Se guardan por fondo. -->
      {#if fondoDeFoto}
        <div class="share-image__ajustes">
          <label class="share-image__ajuste">
            <span>{$_('app.share.photo_blur')}</span>
            <input
              type="range"
              min="0"
              max="24"
              step="1"
              bind:value={desenfoque}
              on:change={() => guardarAjuste('blur', desenfoque)}
              style="--range-fill: {(desenfoque / 24) * 100}%"
            />
          </label>
          <label class="share-image__ajuste">
            <span>{$_('app.share.photo_darken')}</span>
            <input
              type="range"
              min="0"
              max="0.8"
              step="0.05"
              bind:value={oscurecer}
              on:change={() => guardarAjuste('dark', oscurecer)}
              style="--range-fill: {(oscurecer / 0.8) * 100}%"
            />
          </label>
          {#if esFotoPropia}
            <button type="button" class="share-image__refoto" on:click={() => campoFoto?.click()}>
              {$_('app.share.photo_change')}
            </button>
            <p class="share-image__nota">{$_('app.share.photo_hint')}</p>
          {/if}
        </div>
      {/if}
    </fieldset>

    <fieldset class="share-image__group">
      <legend>{$_('app.share.format')}</legend>
      <div class="share-image__formats">
        {#each IMAGE_FORMATS as format (format.key)}
          <button
            type="button"
            class="share-image__format"
            class:share-image__format--active={formatKey === format.key}
            aria-pressed={formatKey === format.key}
            on:click={() => pickFormat(format.key)}
          >
            {$_(`app.share.format_${format.key}`)}
          </button>
        {/each}
      </div>
    </fieldset>

    <p class="share-image__hint">{$_('app.share.hint')}</p>
  </div>

  <svelte:fragment slot="footer">
    <button type="button" class="share-image__cancel" on:click={onClose}>
      {$_('app.share.close')}
    </button>

    <!-- El vídeo va en DOS pulsaciones, y el botón lo dice: grabar cuesta diez
         segundos de reloj, así que no se puede pregenerar como el PNG. Si se
         generara y compartiera de un tirón, se perdería la activación del
         gesto y acabaría descargando en vez de abrir la hoja nativa. -->
    {#if hayVideo}
      {#if videoBlob}
        <button type="button" class="share-image__submit" on:click={compartirElVideo}>
          {$_('app.share.video_share')}
        </button>
      {:else}
        <button type="button" class="share-image__video" on:click={generarVideo} disabled={grabando || rendering}>
          {grabando ? `${Math.round(avanceVideo * 100)} %` : $_('app.share.video_make')}
        </button>
      {/if}
    {/if}

    <button type="button" class="share-image__submit" on:click={share} disabled={rendering || sharing || grabando}>
      {rendering ? $_('app.share.preparing') : $_('app.share.share')}
    </button>
  </svelte:fragment>
</Modal>

<style lang="scss">
  .share-image {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .share-image__preview {
    display: grid;
    place-items: center;
    padding: 0.6rem;
    border-radius: var(--radius-md);
    background: var(--color-surface-sunken);
    transition: opacity var(--motion-base) ease;

    &--busy {
      opacity: 0.55;
    }
  }

  // El canvas es de 1080 px de ancho; aquí se escala por altura para que la
  // proporción 9:16 quepa en el modal sin empujar el pie fuera de la pantalla.
  .share-image__canvas {
    height: min(46vh, 22rem);
    width: auto;
    max-width: 100%;
    border-radius: var(--radius-md);
    box-shadow: var(--box-shadow-down);

    &--square {
      height: min(34vh, 17rem);
    }
  }

  // El botón de grabar. Se distingue del de compartir porque no es la acción
  // final: deja un fichero hecho y después hay que compartirlo.
  .share-image__video {
    padding: 0.5rem 0.9rem;
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-accent-ink, var(--color-ink));
    font: inherit;
    font-weight: 600;
    cursor: pointer;

    &:disabled {
      cursor: progress;
      opacity: 0.7;
    }
  }

  .share-image__aviso {
    margin: 0;
    padding: 0.5rem 0.7rem;
    border-left: 3px solid var(--color-danger, #c0392b);
    border-radius: 0.3rem;
    background: var(--wash-hover);
    color: var(--color-ink);
    font-size: 0.88rem;
  }

  .share-image__propio {
    align-self: start;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    color: var(--color-accent-ink, var(--color-ink));
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      background: var(--wash-hover);
    }
  }

  // Los campos del modo «texto propio». Aquí sí van los tokens de la paleta:
  // esto es un diálogo de la aplicación, no la capa de proyección.
  .share-image__campos {
    display: grid;
    gap: 0.6rem;
  }

  .share-image__campo {
    display: grid;
    gap: 0.25rem;

    span {
      color: var(--color-ink-soft, var(--color-ink));
      font-size: 0.82rem;
      font-weight: 600;
    }

    textarea,
    input {
      width: 100%;
      padding: 0.55rem 0.7rem;
      border: 1px solid var(--color-line-strong);
      border-radius: 0.35rem;
      background: var(--color-page);
      color: var(--color-ink);
      font: inherit;
      font-size: 0.95rem;
      resize: vertical;
    }
  }

  .share-image__group {
    margin: 0;
    padding: 0;
    border: 0;

    legend {
      padding: 0 0 0.35rem;
      font-size: var(--font-size-tiny);
      font-weight: 600;
      letter-spacing: var(--letter-spacing-eyebrow);
      text-transform: uppercase;
      color: var(--color-ink-soft);
    }
  }

  .share-image__swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .share-image__swatch {
    width: 2.4rem;
    height: 2.4rem;
    border: 2px solid transparent;
    border-radius: var(--radius-pill);
    box-shadow: inset 0 0 0 1px var(--shadow-tint), var(--box-shadow-up);
    cursor: pointer;
    transition: var(--transition), transform var(--motion-fast) ease;

    &:hover {
      transform: translateY(-1px);
    }

    &--active {
      border-color: var(--color-accent);
      box-shadow: inset 0 0 0 1px var(--shadow-tint), 0 0 0 3px color-mix(in srgb, var(--color-accent) 25%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }

    /* La foto propia. Con una elegida, la muestra ES la foto —de ahí el
       `background-size`, que el estilo en línea sólo pone la imagen—; sin
       ninguna, un «+» centrado y el borde discontinuo que ya dice en toda la
       aplicación «aquí se añade algo». */
    &--propia {
      background-position: center;
      background-size: cover;
      display: grid;
      place-items: center;
      padding: 0;
    }

    &--vacia {
      border-style: dashed;
      border-color: var(--color-line-strong);
      color: var(--color-ink-soft);
      font-size: 1.1rem;
      font-weight: 600;
      line-height: 1;
    }
  }

  /* Fuera de la vista pero NO `display: none`: ocultándolo del todo hay
     navegadores que no abren el selector al llamar a `click()`. */
  .share-image__fichero {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .share-image__ajustes {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-top: 0.85rem;
  }

  .share-image__ajuste {
    display: grid;
    grid-template-columns: 6.5rem 1fr;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.85rem;
    color: var(--color-ink-soft);

    input[type='range'] {
      width: 100%;
    }
  }

  .share-image__refoto {
    align-self: flex-start;
    padding: 0.4rem 0.8rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: 0.85rem;
    cursor: pointer;
    transition: var(--transition);

    &:hover {
      background: var(--wash-hover);
    }
  }

  .share-image__nota {
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-ink-soft);
  }

  .share-image__formats {
    display: flex;
    gap: 0.5rem;
  }

  .share-image__format {
    flex: 1;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-ink);
    font-size: var(--font-size-small);
    font-weight: 600;
    cursor: pointer;
    transition: var(--transition);

    &:hover {
      border-color: var(--color-accent);
    }

    &--active {
      border-color: var(--color-accent);
      background: color-mix(in srgb, var(--color-accent) 12%, transparent);
      color: var(--color-accent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
  }

  .share-image__hint {
    margin: 0;
    font-size: var(--font-size-tiny);
    color: var(--color-ink-soft);
  }

  .share-image__cancel,
  .share-image__submit {
    padding: 0.5rem 1.1rem;
    border-radius: var(--radius-pill);
    font-size: var(--font-size-small);
    font-weight: 700;
    cursor: pointer;
    transition: var(--transition);
  }

  .share-image__cancel {
    border: 1px solid var(--color-line);
    background: transparent;
    color: var(--color-ink);

    &:hover {
      border-color: var(--color-accent);
      color: var(--color-accent);
    }
  }

  .share-image__submit {
    border: 1px solid var(--color-accent);
    background: var(--color-accent-solid);
    color: var(--color-on-primary);

    &:hover:not(:disabled) {
      background: var(--color-accent-hover);
      border-color: var(--color-accent-hover);
    }

    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  }
</style>
