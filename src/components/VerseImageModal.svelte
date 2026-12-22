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
    canvasToBlob,
    drawVerseImage,
    ensureFontsReady,
    getBackground,
    shareVerseImage,
  } from '../services/verse-image.service';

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
      drawVerseImage(canvas, { text, reference, versionName, autor, formatKey, backgroundKey });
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
    render();
  }

  const pickBackground = (key) => {
    backgroundKey = key;
    if (typeof window !== 'undefined') localStorage.setItem(KEY_BACKGROUND, key);
  };

  const pickFormat = (key) => {
    formatKey = key;
    if (typeof window !== 'undefined') localStorage.setItem(KEY_FORMAT, key);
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
  // Los fondos que sólo son un degradado se dibujan con sus `stops`. Los que
  // tienen dibujo propio traen su `swatch` en CSS: con los `stops` a secas,
  // «aurora» y «rays» saldrían como dos rectángulos oscuros idénticos y no se
  // podría elegir entre ellos sin abrir la vista previa uno a uno.
  const swatchStyle = (key) => {
    const bg = getBackground(key);
    return `background: ${bg.swatch || `linear-gradient(140deg, ${bg.stops.join(', ')})`};`;
  };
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

    <fieldset class="share-image__group">
      <legend>{$_('app.share.background')}</legend>
      <div class="share-image__swatches">
        {#each IMAGE_BACKGROUNDS as bg (bg.key)}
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
        {/each}
      </div>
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
    <button type="button" class="share-image__submit" on:click={share} disabled={rendering || sharing}>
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
