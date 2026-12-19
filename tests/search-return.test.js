// El billete de vuelta a los resultados de una búsqueda.
//
// Por qué existe este test: el billete guarda el FORMULARIO y nunca los
// versículos. Medido sobre la VDC real, rehacer la búsqueda cuesta 8 ms con el
// índice caliente, mientras que la lista de «Dumnezeu» son 811 KB y la de «lui»
// 3.010 KB sobre un techo medido de 4.864 KB de `sessionStorage` para TODO el
// origen, compartido con las notas, los favoritos y el historial. Guardar la
// lista sería además incorrecto al cambiar de versión: las claves
// `libro-capítulo-versículo` no casan con la numeración de otra (trampa 96).
//
// El centinela de abajo es lo que impide que alguien «optimice» esto metiendo
// los resultados dentro: no daría ningún error, sólo llenaría la cuota del
// origen y rompería la vuelta en silencio al cambiar de Biblia.

globalThis.window ??= {};
globalThis.sessionStorage ??= {
  _d: new Map(),
  getItem(k) { return this._d.has(k) ? this._d.get(k) : null; },
  setItem(k, v) { this._d.set(k, String(v)); },
  removeItem(k) { this._d.delete(k); },
};

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardarVuelta, leerVuelta, olvidarVuelta, puedeVolver, vueltaVisible } from '../src/services/search-return.service.js';

// Las versiones reales: `vdc` es rumana, `rvl` y `es_pdt` españolas.
const LOCALES = { vdc: 'ro', rvl: 'es', es_pdt: 'es', en_kjv: 'en' };
const localeDe = (version) => LOCALES[version] || 'ro';

const formulario = (extra = {}) => ({
  searchText: 'pastorul',
  searchType: 'smart',
  testament: 'all',
  book: [],
  chapter: [],
  ...extra,
});

test('sólo se vuelve de una búsqueda por texto', () => {
  assert.equal(puedeVolver(formulario()), true);
  // Por referencia se eligió una sugerencia concreta: no hay lista a la que
  // volver, y además ese camino ya navega con pushState.
  assert.equal(puedeVolver(formulario({ searchType: 'reference' })), false);
  assert.equal(puedeVolver(formulario({ searchText: null })), false);
  assert.equal(puedeVolver(undefined), false);
});

test('el billete guarda el formulario y NUNCA los versículos', () => {
  olvidarVuelta();
  guardarVuelta({
    form: formulario({ book: [42] }),
    version: 'vdc',
    total: 22,
    tope: 400,
    clave: 'verse-42-10-11',
    desde: '/biblia/vdc/ioan/10/11',
  });

  const crudo = sessionStorage.getItem('robible:busqueda:vuelta');
  assert.ok(crudo, 'no se guardó nada');

  // Centinela: ni el texto de un versículo ni una lista pueden acabar aquí.
  assert.ok(!/"text"/.test(crudo), 'se ha colado el texto de algún versículo');
  assert.ok(!/"result"|"versiculos"|"verses"/.test(crudo), 'se ha colado una lista de resultados');
  // Y el peso tiene que seguir siendo de dos cifras largas, no de kilobytes.
  assert.ok(crudo.length < 300, `el billete pesa ${crudo.length} bytes: algo se ha colado`);

  const billete = leerVuelta(localeDe, 'vdc');
  assert.equal(billete.form.searchText, 'pastorul');
  assert.deepEqual(billete.form.book, [42], 'el ámbito es parte de lo que produjo la lista');
  assert.equal(billete.total, 22);
  assert.equal(billete.tope, 400, 'sin el tope, el resultado 400 no existe al volver');
  assert.equal(billete.clave, 'verse-42-10-11');
});

test('una búsqueda por referencia no emite billete', () => {
  olvidarVuelta();
  guardarVuelta({ form: formulario({ searchType: 'reference' }), version: 'vdc', desde: '/biblia/vdc/ioan/3/16' });
  assert.equal(leerVuelta(localeDe, 'vdc'), null);
});

test('cambiar de versión dentro del mismo idioma conserva el billete', () => {
  olvidarVuelta();
  guardarVuelta({ form: formulario({ searchText: 'pastor' }), version: 'rvl', desde: '/biblia/rvl/juan/10/11' });
  // Se rehace la búsqueda contra el texto nuevo, así que el resultado es
  // correcto aunque la numeración difiera (trampa 96).
  assert.ok(leerVuelta(localeDe, 'es_pdt'), 'rvl y es_pdt son las dos españolas');
});

test('cambiar de IDIOMA tira el billete', () => {
  olvidarVuelta();
  guardarVuelta({ form: formulario(), version: 'vdc', desde: '/biblia/vdc/ioan/10/11' });
  // «pastorul» en la KJV son cero resultados: el botón sería una promesa falsa.
  assert.equal(leerVuelta(localeDe, 'en_kjv'), null);
});

test('el botón sólo se ofrece en el versículo del que se salió', () => {
  const billete = { desde: '/biblia/vdc/ioan/10/11' };
  assert.equal(vueltaVisible(billete, '/biblia/vdc/ioan/10/11'), true);
  // Tras deslizar al capítulo siguiente, «volver a resultados» encima de un
  // capítulo que no tiene que ver con la búsqueda es ruido.
  assert.equal(vueltaVisible(billete, '/biblia/vdc/ioan/11'), false);
  assert.equal(vueltaVisible(billete, '/'), false);
  assert.equal(vueltaVisible(null, '/biblia/vdc/ioan/10/11'), false);
  assert.equal(vueltaVisible({ desde: null }, '/biblia/vdc/ioan/10/11'), false);
});

test('el billete NO se consume al leerlo, para que volver sea idempotente', () => {
  olvidarVuelta();
  guardarVuelta({ form: formulario(), version: 'vdc', desde: '/biblia/vdc/ioan/10/11' });
  assert.ok(leerVuelta(localeDe, 'vdc'));
  // Restaurar deja dos entradas de historial apuntando a `/`. Con un billete de
  // un solo uso, la primera pulsación de «atrás» después de volver no haría
  // nada en absoluto: ni cambio de pantalla, ni error.
  assert.ok(leerVuelta(localeDe, 'vdc'), 'leer no puede consumir el billete');
  olvidarVuelta();
  assert.equal(leerVuelta(localeDe, 'vdc'), null);
});

test('un billete corrupto no revienta la pantalla de lectura', () => {
  sessionStorage.setItem('robible:busqueda:vuelta', '{esto no es json');
  assert.equal(leerVuelta(localeDe, 'vdc'), null);
  sessionStorage.setItem('robible:busqueda:vuelta', '{"form":{"searchText":null}}');
  assert.equal(leerVuelta(localeDe, 'vdc'), null);
  olvidarVuelta();
});
