// Los avisos efímeros de toda la aplicación.
//
// Se prueba porque ahora lo usan ocho pantallas: lo que antes era un `<p>` en
// cada una es una cola compartida, y una cola tiene estados que un `<p>` no
// tenía —se acumulan, caducan, se repiten—. Un fallo aquí no se ve como un
// error, se ve como un botón que no hace nada, que es justo lo que había antes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { toasts, mostrarToast, cerrarToast, toastExito, toastError } from '../src/store/toastStore.js';

const limpiar = () => {
  for (const t of get(toasts)) cerrarToast(t.id);
};

test('un aviso entra con su nivel y se puede quitar', () => {
  limpiar();
  const id = toastExito('Guardado');
  const [t] = get(toasts);
  assert.equal(t.mensaje, 'Guardado');
  assert.equal(t.nivel, 'exito');
  cerrarToast(id);
  assert.equal(get(toasts).length, 0);
});

test('un mensaje vacío no se enseña', () => {
  // Una clave de traducción que falta llega aquí como cadena vacía o como la
  // clave misma. Vacío sería un recuadro en blanco tapando la pantalla.
  limpiar();
  assert.equal(mostrarToast(''), null);
  assert.equal(mostrarToast('   '), null);
  assert.equal(get(toasts).length, 0);
});

test('el mismo mensaje dos veces no se apila', () => {
  // Pulsar «copiar» tres veces daría tres recuadros iguales, uno debajo de
  // otro, y el tercero empujaría fuera de la pantalla a lo que hubiera encima.
  limpiar();
  toastExito('Enlace copiado');
  toastExito('Enlace copiado');
  toastExito('Enlace copiado');
  assert.equal(get(toasts).length, 1);
  limpiar();
});

test('no se acumulan más de tres', () => {
  limpiar();
  for (const n of ['uno', 'dos', 'tres', 'cuatro', 'cinco']) toastExito(n);
  const lista = get(toasts);
  assert.equal(lista.length, 3);
  // Se quedan los ÚLTIMOS: lo que acaba de pasar es lo que explica la pantalla.
  assert.deepEqual(
    lista.map((t) => t.mensaje),
    ['tres', 'cuatro', 'cinco'],
  );
  limpiar();
});

test('un error dura más que una confirmación', () => {
  // Un «guardado» se entiende de reojo; un error hay que leerlo y decidir qué
  // hacer. No es cosmético: con la misma duración, el aviso de que algo NO se
  // ha guardado se va antes de que a uno le dé tiempo a entenderlo.
  limpiar();
  const falsos = [];
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => {
    falsos.push(ms);
    return originalSetTimeout(() => {}, 0);
  };
  try {
    toastExito('bien');
    toastError('mal');
  } finally {
    globalThis.setTimeout = originalSetTimeout;
  }
  assert.ok(falsos[1] > falsos[0], `el error (${falsos[1]}ms) debería durar más que el éxito (${falsos[0]}ms)`);
  limpiar();
});
