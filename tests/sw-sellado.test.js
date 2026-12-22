// El sellado del service worker en cada build.
//
// Un navegador instala un service worker nuevo sólo si el fichero cambia de
// BYTES, y `public/sw.js` es estático: entre dos despliegues era byte a byte
// idéntico salvo que alguien editara `CACHE_NAME` a mano. Medido en el
// historial: `robible-v43` el 17 nov y `robible-v44` el 16 dic, un mes con
// varios despliegues de por medio. La trampa 2 declara ese bump obligatorio
// desde siempre y nada lo comprobaba.
//
// Lo que estos tests protegen NO es que el número suba —eso es trivial— sino la
// FORMA del nombre, que es donde está el daño: `activate` borra por lista
// blanca con `/^robible-v\d+$/`, y un nombre que no case deja las cachés viejas
// sin borrar y se salta el rescate de las Biblias, que son 9,8 MB de descarga
// por despliegue.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { sellar, FORMA_DE_CACHE } from '../scripts/stamp-sw.mjs';

const SW = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('el build sella el service worker', () => {
  // El guardia que de verdad hace falta. Antes de esto, el bump de `CACHE_NAME`
  // era manual y la trampa 2 lo declaraba obligatorio sin que nada lo
  // comprobara: v43 el 17 nov, v44 el 16 dic. Ahora lo hace el build, así que lo
  // único que queda por vigilar es que siga enganchado — si alguien quita el
  // paso, los tests de abajo seguirían pasando (prueban `sellar`, no el cableado)
  // y volveríamos al punto de partida sin que nada avisara.
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(
    pkg.scripts.build,
    /node scripts\/stamp-sw\.mjs/,
    'sin este paso, dist/sw.js es byte a byte idéntico entre despliegues y el navegador '
      + 'no instala nunca la versión nueva',
  );
});

test('el script y el service worker están de acuerdo en la forma del nombre', () => {
  // Las dos copias de la expresión tienen que decir lo mismo. Si alguien
  // ensancha la del service worker para admitir un sufijo, este test obliga a
  // tocar también el script — y al revés. Son el mismo invariante escrito dos
  // veces porque el service worker no puede importar nada.
  const enElSw = SW.match(/const ES_CACHE_VERSIONADA = \(clave\) => (\/.*?\/)\.test\(clave\)/);
  assert.ok(enElSw, 'no se encuentra ES_CACHE_VERSIONADA en public/sw.js');
  assert.equal(
    enElSw[1],
    FORMA_DE_CACHE.toString(),
    'scripts/stamp-sw.mjs y public/sw.js tienen que exigir la misma forma de nombre de caché',
  );
});

test('sellar cambia los bytes del fichero', () => {
  // Es lo único que hace que el navegador se entere de que hay versión nueva.
  const { fuente } = sellar(SW, 1800000000);
  assert.notEqual(fuente, SW, 'si el fichero no cambia de bytes, no hay actualización que ofrecer');
});

test('el nombre sellado sigue casando con la lista blanca del activate', () => {
  const { fuente, nombre } = sellar(SW, 1800000000);
  assert.equal(nombre, 'robible-v1800000000');
  assert.match(nombre, FORMA_DE_CACHE);
  assert.match(fuente, /^const CACHE_NAME = 'robible-v1800000000';/m);
});

test('el sello es mayor que el número escrito a mano: nunca retrocede', () => {
  // `public/sw.js` se queda como suelo editable a mano. Si el sello fuera menor
  // —por ejemplo un contador que empieza en 1— un despliegue podría "volver" a
  // una versión de caché anterior y el activate borraría la nueva.
  const aMano = Number(SW.match(/const CACHE_NAME = 'robible-v(\d+)';/)[1]);
  const ahora = Math.floor(Date.UTC(2026, 11, 22) / 1000);
  assert.ok(ahora > aMano, `el sello (${ahora}) tiene que ser mayor que el número a mano (${aMano})`);
});

test('un sello con hash se rechaza en vez de romper el rescate de las Biblias', () => {
  // Éste es el test que importa. Meter el hash del build en el nombre es lo
  // natural y es exactamente lo que no se puede hacer: el nombre deja de casar
  // con la lista blanca, `activate` no borra nada y el rescate de las Biblias
  // no encuentra la caché anterior. El fallo sería silencioso — la aplicación
  // funciona, sólo que cada despliegue cuesta 9,8 MB de descarga.
  assert.throws(() => sellar(SW, 'a1b2c3'), /no casa con/);
  assert.throws(() => sellar(SW, '46-a1b2c3'), /no casa con/);
});

test('si la declaración cambia de forma, falla en vez de no hacer nada', () => {
  // Un reemplazo que no encuentra su patrón devuelve el texto intacto y no da
  // ningún error: el build saldría en verde y el service worker no se
  // actualizaría nunca más. Tiene que doler.
  assert.throws(() => sellar('const CACHE_NAME = "robible-v46";', 1800000000), /No se encuentra/);
  assert.throws(() => sellar('// sin declaración', 1800000000), /No se encuentra/);
});
