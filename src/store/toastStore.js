// Los avisos efímeros de la aplicación, en un solo sitio.
//
// Antes cada pantalla se escribía el suyo: una variable `aviso`, un
// `setTimeout` para borrarla, un `<p role="status">` en mitad del marcado y sus
// propios estilos. Había **ocho copias** de eso —Sermons, SermonPrep, Index,
// Notes, Profile, Admin— y dos «toast» distintos con el mismo nombre en Result
// y Compare, cada uno con su aspecto.
//
// El problema no era la duplicación, que se aguanta, sino que **un aviso dentro
// del flujo de la página puede quedar fuera de la pantalla**. Es lo que pasaba
// al copiar el enlace de una predicación: el mensaje se escribía, duraba sus
// tres segundos y se borraba sin que nadie lo hubiera visto, porque estaba
// trescientos píxeles más abajo. Para el que copia, el botón no hacía nada.
//
// Aquí el aviso es una capa fija: se ve siempre, se vaya donde se vaya.
//
// Tres niveles, y el color no es decoración: dice si hay que hacer algo.
//   - `exito`  (verde)  → salió bien; se puede seguir.
//   - `error`  (rojo)   → no salió; lo que se intentaba no ha ocurrido.
//   - `info`   (acento) → ha pasado algo, no hay nada que hacer.
//
// No hay nivel «aviso» en ámbar a propósito: el ámbar ya significa «favorito»
// en esta aplicación (ver la trampa 16), y un cuarto nivel obligaría además a
// definir su token en las cinco paletas. Lo que avisa de que falta algo —«añade
// un punto antes de publicar»— es un error: la acción no se ha hecho.

import { writable } from 'svelte/store';

/** Cuánto dura un aviso en pantalla. Lo que se tarda en leer una línea mirando
 *  a otra parte; los errores aguantan más, que hay que entenderlos. */
const DURACION = { exito: 2600, info: 2600, error: 4200 };

/** Cuántos caben a la vez. Más de tres es una columna de mensajes tapando la
 *  pantalla, y el cuarto empuja fuera al primero sin que se haya leído. */
const MAXIMO = 3;

export const toasts = writable([]);

let siguienteId = 0;
const temporizadores = new Map();

export const cerrarToast = (id) => {
  clearTimeout(temporizadores.get(id));
  temporizadores.delete(id);
  toasts.update((lista) => lista.filter((t) => t.id !== id));
};

/**
 * Enseña un aviso.
 *
 * Devuelve su id por si hace falta quitarlo antes de tiempo (una operación
 * larga que termina, por ejemplo). Lo normal es no usarlo.
 */
export const mostrarToast = (mensaje, nivel = 'info', ms) => {
  const texto = String(mensaje ?? '').trim();
  // Una clave de traducción que no existe llega aquí como la clave misma, pero
  // vacío no se enseña: un recuadro en blanco sobre la pantalla no dice nada y
  // además tapa.
  if (!texto) return null;

  const id = ++siguienteId;
  const duracion = ms ?? DURACION[nivel] ?? DURACION.info;

  toasts.update((lista) => {
    // El mismo mensaje dos veces seguidas no se apila: pulsar «copiar» tres
    // veces daría tres recuadros iguales. Se queda el nuevo, con su cuenta
    // atrás reiniciada.
    const sinRepetido = lista.filter((t) => {
      if (t.mensaje !== texto) return true;
      clearTimeout(temporizadores.get(t.id));
      temporizadores.delete(t.id);
      return false;
    });
    return [...sinRepetido, { id, mensaje: texto, nivel }].slice(-MAXIMO);
  });

  temporizadores.set(
    id,
    setTimeout(() => cerrarToast(id), duracion),
  );
  return id;
};

export const toastExito = (mensaje, ms) => mostrarToast(mensaje, 'exito', ms);
export const toastError = (mensaje, ms) => mostrarToast(mensaje, 'error', ms);
export const toastInfo = (mensaje, ms) => mostrarToast(mensaje, 'info', ms);
