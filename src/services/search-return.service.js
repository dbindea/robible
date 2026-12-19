// ── El billete de vuelta a los resultados de una búsqueda ────────────────────
//
// Qué resuelve: buscas una palabra, encuentras doce versículos, abres uno y la
// búsqueda se ha ido. Para ver el siguiente había que reescribir el término o
// sacarlo del historial. Es el único sitio de la aplicación del que no se podía
// volver, y es porque es el único que no es una ruta: favoritos, notas, índice,
// temas y memorización abren el versículo con `pushState` sobre su propia ruta,
// así que desde ellos el botón «atrás» YA funcionaba.
//
// Qué se guarda: el FORMULARIO, no los versículos. Medido sobre la VDC real
// (31.102 versículos), rehacer la búsqueda cuesta 8 ms con el índice caliente
// —el `WeakMap` de `search-index.service.js` cuelga del array de la Biblia, que
// no cambia mientras se lee un versículo— mientras que guardar la lista son
// 811 KB para «Dumnezeu» y 3.010 KB para «lui», sobre un techo medido de
// 4.864 KB de `sessionStorage` para TODO el origen, compartido con las notas,
// los favoritos y el historial. Rehacer gana por cuatro órdenes de magnitud.
//
// Y guardar la lista sería además incorrecto: las claves `libro-capítulo-
// versículo` no casan con la numeración de otra versión (trampa 96).
//
// En `sessionStorage` y no en `localStorage`, igual que `guardarOrigenScroll`:
// es de este viaje, no del dispositivo. Sobrevive a una recarga, que es lo que
// hace falta; mañana, en otra pestaña, «volver a tu búsqueda» no significa nada.

const CLAVE = 'robible:busqueda:vuelta';

/**
 * Sólo se vuelve de una búsqueda POR TEXTO.
 *
 * Por referencia no hay lista a la que volver —se eligió una sugerencia
 * concreta— y además ese camino ya navega con `pushState`, así que el «atrás»
 * nativo funciona solo.
 */
export const puedeVolver = (form) => Boolean(form?.searchText && form.searchType !== 'reference');

/**
 * Se llama JUSTO ANTES de abandonar la búsqueda, que es cuando todavía se sabe.
 *
 * @param {object} billete
 * @param {object} billete.form el formulario VERBATIM que produjo esos resultados.
 *   Verbatim y no recalculado: el ámbito es parte de lo que produjo la lista.
 * @param {string} billete.version la versión bíblica, para decidir la caducidad
 * @param {number} billete.total cuántos resultados había
 * @param {number} billete.tope cuántos se habían desplegado («arată mai multe»)
 * @param {string} billete.clave el id en el DOM del versículo desde el que se fue
 * @param {string} billete.desde la ruta de ese versículo
 */
export const guardarVuelta = ({ form, version, total, tope, clave, desde }) => {
  if (typeof window === 'undefined') return;
  if (!puedeVolver(form)) return;
  try {
    sessionStorage.setItem(
      CLAVE,
      JSON.stringify({
        form: {
          searchText: form.searchText,
          searchType: form.searchType,
          testament: form.testament || 'all',
          book: Array.isArray(form.book) ? form.book : [],
          chapter: Array.isArray(form.chapter) ? form.chapter : [],
        },
        version: version || null,
        total: Number.isFinite(total) ? total : 0,
        tope: Number.isFinite(tope) ? tope : 0,
        clave: clave || null,
        desde: desde || null,
      }),
    );
  } catch {
    // Sin sessionStorage se pierde el botón de volver y nada más: la búsqueda
    // sigue funcionando igual.
  }
};

/**
 * El billete guardado, o `null`.
 *
 * `locale` es el idioma de la versión que hay puesta AHORA. Si no coincide con
 * el de la versión en la que se buscó, el billete se tira: «pastorul» en la KJV
 * son cero resultados, así que el botón sería una promesa falsa. Entre versiones
 * del mismo idioma sí se conserva — como se rehace la búsqueda en vez de
 * restaurar la lista, el resultado es correcto contra el texto nuevo.
 *
 * @param {(version: string) => string} localeDe cómo sacar el idioma de una versión
 * @param {string} versionActual la versión que hay puesta ahora
 */
export const leerVuelta = (localeDe, versionActual) => {
  if (typeof window === 'undefined') return null;
  let crudo;
  try {
    crudo = sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
  if (!crudo) return null;

  let billete;
  try {
    billete = JSON.parse(crudo);
  } catch {
    return null;
  }
  if (!puedeVolver(billete?.form)) return null;

  if (typeof localeDe === 'function' && billete.version && versionActual && billete.version !== versionActual) {
    if (localeDe(billete.version) !== localeDe(versionActual)) return null;
  }

  return billete;
};

export const olvidarVuelta = () => {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {
    /* nada que olvidar */
  }
};

/**
 * Si el botón de volver tiene sentido en la ruta donde estamos.
 *
 * El billete NO se consume al usarlo, a propósito: restaurar deja dos entradas
 * de historial apuntando a `/` —la de la búsqueda y la del versículo, que
 * `syncCurrentBiblePath` reescribe— y con un billete de un solo uso la primera
 * pulsación de «atrás» después de volver no haría absolutamente nada. Siendo
 * idempotente, volver dos veces es volver al mismo sitio.
 *
 * El precio de no consumirlo es que hay que decidir cuándo deja de ofrecerse, y
 * la respuesta es la ruta: el botón sólo vale en el versículo del que se salió.
 * Tras deslizar cinco capítulos, «Înapoi la rezultate» encima de un capítulo que
 * no tiene nada que ver con la búsqueda es ruido.
 */
export const vueltaVisible = (billete, rutaActual) =>
  Boolean(billete?.desde && rutaActual && billete.desde === rutaActual);
