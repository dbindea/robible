<script>
  /**
   * Un bloque del documento que se corrige **en su sitio**.
   *
   * En lectura es el párrafo (o el título) de siempre, con su formato. Al
   * pedirlo —clic derecho, o doble clic, que es el gesto que existe en una
   * pantalla táctil— el bloque **se convierte** en un editor con el texto en
   * crudo, del alto del propio texto, y al guardar vuelve a ser el párrafo
   * formateado y se sigue leyendo.
   *
   * Nació como una franja fija abajo y duró un día: el propietario la probó y
   * el problema era justo el que esto resuelve — «es pequeña y no visualizo el
   * texto a cambiar, me hace cambiar la vista de la sección al textarea, volver
   * a buscarlo y cambiarlo». Un editor que no está donde está el texto obliga a
   * mirar dos sitios a la vez.
   *
   * **Guardar y Cerrar son dos cosas distintas y las dos hacen falta.** Mientras
   * se escribe no se toca nada: el texto vive en un borrador, y «Cerrar» lo tira
   * y deja el bloque como estaba. Un editor que guarda en cada tecla no tiene
   * forma de arrepentirse.
   */
  import { createEventDispatcher, tick } from 'svelte';
  import TextoFormateado from './TextoFormateado.svelte';
  import Icon from './Icon.svelte';
  import { _ } from '../services/i18n.service';
  import { alternarMarca, alternarSubtitulo, quitarMarcas } from '../services/sermon-content.service';

  export let texto = '';
  /** 'p' | 'h2' | 'h3'. Un título es un bloque más: también se corrige. */
  export let etiqueta = 'p';
  export let clase = '';
  /** Lo que va delante y NO se edita: el número del punto, «1.» o «1.1». */
  export let prefijo = '';
  /** Los títulos se pintan sin marcado, como en el PDF y en la vista pública. */
  export let plano = false;
  /** Sin esto el bloque es sólo lectura. Lo pone quien lo usa: el documento
   *  privado sí, la página pública nunca. */
  export let editable = false;

  const despachar = createEventDispatcher();

  let editando = false;
  let borrador = '';
  let area;

  const abrir = async (ev) => {
    if (!editable) return;
    ev?.preventDefault();
    borrador = texto;
    editando = true;
    await tick();
    if (area) {
      area.focus();
      area.setSelectionRange(area.value.length, area.value.length);
    }
  };

  const cerrar = () => {
    editando = false;
    borrador = '';
  };

  const guardar = () => {
    despachar('guardar', borrador);
    editando = false;
    borrador = '';
  };

  /**
   * Marca o pone subtítulo sobre lo que haya seleccionado en el borrador.
   *
   * Las dos funciones son las mismas que usa el paso 6, así que lo que se marca
   * aquí y lo que se marca allí no pueden salir distintos.
   */
  const transformar = async (fn) => {
    if (!area) return;
    const r = fn(borrador, area.selectionStart, area.selectionEnd);
    borrador = r.texto;
    await tick();
    area.focus();
    area.setSelectionRange(r.desde, r.hasta);
  };

  /** Ctrl/Cmd+N y Ctrl/Cmd+B marcan; Escape cierra sin guardar; Ctrl+Enter
   *  guarda, que es lo que la mano espera de un campo con botón de guardar. */
  const tecla = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      cerrar();
      return;
    }
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      guardar();
      return;
    }
    const t = (ev.key || '').toLowerCase();
    if (t !== 'n' && t !== 'b') return;
    ev.preventDefault();
    transformar(alternarMarca);
  };

  /**
   * El campo mide lo que mide el texto, y crece al escribir.
   *
   * Es media petición por sí solo: el editor tiene que ocupar lo que ocupaba el
   * párrafo, o se vuelve a mirar a dos sitios. Se mide con `scrollHeight` y no
   * contando líneas porque lo que cuenta es cómo se ha partido el texto en ESTE
   * ancho, que no se sabe hasta que está pintado.
   */
  const autoalto = (nodo) => {
    const ajustar = () => {
      nodo.style.height = 'auto';
      nodo.style.height = `${Math.max(nodo.scrollHeight, 48)}px`;
    };
    ajustar();
    nodo.addEventListener('input', ajustar);
    return {
      destroy() {
        nodo.removeEventListener('input', ajustar);
      },
    };
  };
</script>

{#if editando}
  <div class="editable">
    <div class="editable__barra">
      <button type="button" class="editable__herramienta" on:click={() => transformar(alternarMarca)}>
        <Icon name="highlight" size="0.8rem" />
        {$_('app.sermons.mark_keyword')}
      </button>
      <button type="button" class="editable__herramienta" on:click={() => transformar(alternarSubtitulo)}>
        <Icon name="subtitle" size="0.8rem" />
        {$_('app.sermons.mark_subtitle')}
      </button>
      <span class="editable__hueco"></span>
      <button type="button" class="editable__cerrar" on:click={cerrar}>{$_('app.sermons.edit_inline_close')}</button>
      <button type="button" class="editable__guardar" on:click={guardar}>{$_('app.sermons.edit_inline_save')}</button>
    </div>
    <textarea bind:this={area} bind:value={borrador} on:keydown={tecla} use:autoalto spellcheck="true"></textarea>
  </div>
{:else}
  <!-- El manejador va en el bloque y no en un contenedor porque cada uno sabe
       qué campo es. `svelte:element` evita tener tres plantillas casi iguales
       para el párrafo, el título y el subtítulo. -->
  <svelte:element
    this={etiqueta}
    class="{clase} {editable ? 'editable--listo' : ''}"
    on:contextmenu={abrir}
    on:dblclick={abrir}
  >
    {#if prefijo}{prefijo}{/if}{#if plano}{quitarMarcas(texto)}{:else}<TextoFormateado {texto} />{/if}
  </svelte:element>
{/if}

<style lang="scss">
  /* Que se pueda tocar tiene que notarse, pero sin ruido: el documento se lee
     entero muchas más veces de las que se corrige. Sólo al pasar por encima. */
  .editable--listo {
    border-radius: var(--radius-sm);
    transition: background var(--motion-base) var(--ease-out);
  }

  .editable--listo:hover {
    background: var(--wash-hover);
    cursor: text;
  }

  .editable {
    margin: 0.5rem 0;
    padding: 0.5rem;
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface);

    textarea {
      display: block;
      width: 100%;
      padding: 0.5rem 0.6rem;
      border: 1px solid var(--color-line);
      border-radius: var(--radius-sm);
      background: var(--color-field);
      color: var(--color-ink);
      font-family: inherit;
      font-size: 1rem;
      line-height: 1.6;
      resize: vertical;
      overflow: hidden;
      transition: var(--transition);

      /* El foco del navegador es un marco negro de dos píxeles con esquinas
         rectas, y este campo **nace enfocado**: es lo primero que se ve al
         abrir el editor. Se sustituye por el mismo tratamiento que llevan los
         campos del paso 6 —borde de acento y un halo al 18 %— para que la
         pantalla no cambie de idioma visual al pasar de un sitio al otro.

         Quitar el `outline` sólo es legítimo porque lo que lo sustituye se ve
         igual de bien: el halo mide 3 px y el borde cambia de color, así que
         quien navega con el teclado sigue sabiendo dónde está. */
      &:focus-visible {
        outline: none;
        border-color: var(--color-accent);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 18%, transparent);
      }
    }
  }

  .editable__barra {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    margin-bottom: 0.45rem;
  }

  .editable__hueco {
    flex: 1 1 auto;
  }

  .editable__herramienta {
    display: inline-flex;
    gap: 0.3rem;
    align-items: center;
    padding: 0.3rem 0.6rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-ink-soft);
    font-size: var(--font-size-tiny);
    font-weight: 600;
    cursor: pointer;
  }

  .editable__herramienta:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }

  .editable__cerrar,
  .editable__guardar {
    padding: 0.35rem 0.85rem;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-small);
    font-weight: 700;
    cursor: pointer;
  }

  .editable__cerrar {
    border: 1px solid var(--color-line);
    background: transparent;
    color: var(--color-ink-soft);
  }

  .editable__guardar {
    border: 1px solid var(--color-accent-solid);
    background: var(--color-accent-solid);
    color: var(--color-on-primary);
  }

  /* Los cuatro botones del editor, con el mismo foco que el resto de la
     aplicación: anillo de acento separado del botón, que es el patrón de
     `.predica__accion` y compañía. Aquí sí es un `outline` y no un halo —el
     botón tiene fondo propio y el halo se confundiría con su relleno—. */
  .editable__herramienta:focus-visible,
  .editable__cerrar:focus-visible,
  .editable__guardar:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
</style>
