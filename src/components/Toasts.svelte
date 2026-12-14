<script>
  /**
   * La pila de avisos efímeros. Se monta UNA vez, en `App.svelte`.
   *
   * El aspecto viene del `.toast` que ya tenían Result y Compare —recuadro
   * abajo a la derecha con un filete de color a la izquierda— porque es el que
   * los usuarios de RoBible ya reconocen. Lo que cambia es que ahora hay uno
   * solo: dos pintores de la misma cosa acaban enseñando cosas distintas, y el
   * que se descubre tarde es siempre el que menos se usa.
   *
   * Quién lo dispara y con qué nivel, en `toastStore.js`.
   */
  import { fly } from 'svelte/transition';
  import { _ } from '../services/i18n.service';
  import { toasts, cerrarToast } from '../store/toastStore';
</script>

<!-- `aria-live` en el contenedor y no en cada aviso: el lector de pantalla
     tiene que estar escuchando ANTES de que llegue el mensaje, y un elemento
     que nace ya con su `aria-live` puesto no se anuncia en todos. Por eso la
     región existe siempre, aunque esté vacía. -->
<div class="toasts" aria-live="polite" aria-atomic="false">
  {#each $toasts as t (t.id)}
    <div
      class="toast toast--{t.nivel}"
      role={t.nivel === 'error' ? 'alert' : 'status'}
      transition:fly={{ y: 16, duration: 180 }}
    >
      <p class="toast__texto">{t.mensaje}</p>
      <!-- Reutiliza la clave de cerrar que ya existe en los cuatro idiomas: una
           clave nueva es una ocasión más de que falte en uno (trampa 34). -->
      <button type="button" class="toast__cerrar" aria-label={$_('app.share.close')} on:click={() => cerrarToast(t.id)}>
        ×
      </button>
    </div>
  {/each}
</div>

<style lang="scss">
  /* Por encima de los diálogos (110) para que un aviso lanzado desde dentro de
     uno se vea, y por debajo del Modo Amvon y de la proyección (200), que no
     admiten nada encima: ahí delante hay una congregación.

     `pointer-events: none` en el contenedor y `auto` en cada aviso: la columna
     ocupa toda la altura de la pantalla y sin esto se tragaría los clics de lo
     que haya debajo, aunque no se vea nada. */
  .toasts {
    position: fixed;
    right: 1rem;
    bottom: calc(1rem + var(--player-offset, 0px));
    left: 1rem;
    z-index: 150;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    align-items: flex-end;
    justify-content: flex-end;
    pointer-events: none;
  }

  .toast {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    max-width: min(26rem, 100%);
    padding: 0.7rem 0.6rem 0.7rem 0.9rem;
    border-left: 0.3rem solid var(--color-accent);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    box-shadow: var(--box-shadow-down);
    color: var(--color-ink);
    pointer-events: auto;
  }

  /* El color va en el FILETE y no en el fondo. Un fondo verde o rojo obliga a
     recalcular el contraste del texto en las cinco paletas, y en las oscuras
     acaba siendo un rectángulo encendido en mitad de la pantalla. Con el filete,
     el texto se lee siempre sobre la superficie de la paleta. */
  .toast--exito {
    border-left-color: var(--color-success);
  }

  .toast--error {
    border-left-color: var(--color-danger);
  }

  .toast__texto {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.4;
  }

  /* 24 px de objetivo táctil, que es el mínimo de la WCAG 2.5.8 (trampa 53). */
  .toast__cerrar {
    flex: 0 0 auto;
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--color-ink-soft);
    font-size: 1.1rem;
    line-height: 1;
    cursor: pointer;
  }

  .toast__cerrar:hover {
    background: var(--wash-hover);
    color: var(--color-ink);
  }
</style>
