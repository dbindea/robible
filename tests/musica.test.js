// El catálogo de música y la regla del interruptor.
//
// No había NI UN test de música en el repositorio (`grep -rln "AMBIENCES"
// tests/` no devolvía nada), y es un sitio donde los fallos son silenciosos:
// una clave renombrada deja la música apagada sin que nada falle, y un MP3 que
// no está se resuelve cayendo a la síntesis «porque no tener fichero es el
// estado normal, no un error».
//
// El módulo importa `svelte/store`, que funciona en Node sin navegador. Lo que
// no se toca aquí es el AudioContext: estos tests son del catálogo y de la
// decisión, no del sonido.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

import { AMBIENCES, migrateAmbience, siguienteAmbiente } from '../src/services/music.service.js';

// ── El interruptor ──────────────────────────────────────────────────────────

test('pulsar el ambiente que SUENA lo apaga', () => {
  assert.equal(siguienteAmbiente('liniste', 'liniste'), 'none');
});

test('pulsar otro cambia a ése', () => {
  assert.equal(siguienteAmbiente('ebraica', 'liniste'), 'ebraica');
});

test('se compara contra lo que suena, NO contra lo elegido', () => {
  // Al entrar en la pantalla de lectura, la preferencia guardada puede decir
  // «rugaciune» sin que suene nada: esa pantalla no arranca música al montarse.
  // Comparando contra la preferencia, el primer toque apagaría algo que nunca
  // estuvo encendido y haría falta un segundo toque para oír música.
  assert.equal(siguienteAmbiente('rugaciune', 'none'), 'rugaciune');
});

test('el silencio siempre calla, se pulse cuando se pulse', () => {
  assert.equal(siguienteAmbiente('none', 'none'), 'none');
  assert.equal(siguienteAmbiente('none', 'liniste'), 'none');
});

// ── El catálogo ─────────────────────────────────────────────────────────────

test('las claves internas son las tres de siempre', () => {
  // Centinela de la trampa: renombrar una clave deja la música apagada en
  // silencio. `robible:tts:ambient` guarda el valor literal y `migrateAmbience`
  // manda a 'none' lo que no reconoce; además los MP3 se llaman como la clave.
  // Los NOMBRES que se ven en pantalla son otra cosa y viven en
  // `app.tts.ambient_<clave>` de los cuatro ficheros de idioma.
  assert.deepEqual(AMBIENCES.map((a) => a.key), ['ebraica', 'rugaciune', 'liniste']);
});

test('cada ambiente apunta a un MP3 que se llama como su clave', () => {
  for (const a of AMBIENCES) {
    assert.equal(a.url, `/assets/audio/${a.key}.mp3`, `${a.key} tiene que apuntar a su propio fichero`);
  }
});

test('«ebraica» se sintetiza y las otras dos tienen fichero', () => {
  // `ebraica` es el modo frigio dominante y suena sintetizado A PROPÓSITO
  // (trampa 12): poner ahí una pista ambiental corriente cumple el fichero y
  // convierte el nombre en mentira. Si algún día aparece `ebraica.mp3`, este
  // test falla y obliga a comprobar que de verdad es frigia dominante.
  const hay = (k) => existsSync(new URL(`../public/assets/audio/${k}.mp3`, import.meta.url));
  assert.equal(hay('ebraica'), false, 'ebraica se sintetiza: no debería haber MP3');
  assert.equal(hay('rugaciune'), true);
  assert.equal(hay('liniste'), true);
});

test('cada ambiente tiene su propia tónica', () => {
  // Con los tres en Do sonaban a lo mismo y cambiar de ambiente no se notaba.
  const raices = AMBIENCES.map((a) => a.root);
  assert.equal(new Set(raices).size, raices.length, 'dos ambientes con la misma tónica suenan igual');
});

// ── La migración de lo guardado ─────────────────────────────────────────────

test('un valor del catálogo antiguo cae en lo más parecido, no en el silencio', () => {
  assert.equal(migrateAmbience('prayer'), 'rugaciune');
  assert.equal(migrateAmbience('procedural'), 'rugaciune');
});

test('las claves de hoy se respetan', () => {
  for (const a of AMBIENCES) assert.equal(migrateAmbience(a.key), a.key);
  assert.equal(migrateAmbience('none'), 'none');
});

test('lo que no se reconoce cae al silencio', () => {
  assert.equal(migrateAmbience('inventado'), 'none');
  assert.equal(migrateAmbience(''), 'none');
  assert.equal(migrateAmbience(undefined), 'none');
});

// ── Las etiquetas, que son lo que se renombró ───────────────────────────────

test('los cuatro idiomas tienen nombre para los tres ambientes y para el silencio', () => {
  // Se piden con plantilla (`app.tts.ambient_${a.key}`), así que
  // `tests/i18n-keys.test.js` NO las ve: una clave que falte sale en crudo en
  // pantalla con los tests en verde (trampas 34 y 77). Éste sí las ve.
  const claves = ['ambient_none', ...AMBIENCES.map((a) => `ambient_${a.key}`)];

  for (const idioma of ['ro', 'es', 'en', 'zh']) {
    const tts = JSON.parse(readFileSync(new URL(`../public/lang/${idioma}.json`, import.meta.url), 'utf8')).app.tts;
    for (const clave of claves) {
      assert.ok(tts[clave]?.trim(), `falta app.tts.${clave} en ${idioma}.json`);
    }
  }
});

test('el nombre del silencio y el del ambiente «liniste» están cruzados a propósito', () => {
  // Decisión del propietario el 22 dic 2026: la clave interna `liniste` se
  // enseña como «Muzică» y el SILENCIO se llama «Liniște». Leído en el código
  // parece un error, así que queda escrito aquí: si alguien lo «arregla»
  // renombrando claves, rompe la música de quien ya tenía una elegida.
  const ro = JSON.parse(readFileSync(new URL('../public/lang/ro.json', import.meta.url), 'utf8')).app.tts;
  assert.match(ro.ambient_none, /^Liniște$/i, 'el silencio se llama Liniște en rumano');
  assert.ok(!/liniște/i.test(ro.ambient_liniste), 'y el ambiente `liniste` NO se llama así');
});

test('el deslizador de volumen no se llama igual que un ambiente', () => {
  // `volume_music` valía «Muzică»/«Música», que es ahora el nombre del ambiente
  // `liniste`: los dos quedaban en la misma caja del panel con la misma
  // palabra. Pasó a ser «Volum»/«Volumen», que además es lo que es.
  for (const idioma of ['ro', 'es', 'en', 'zh']) {
    const tts = JSON.parse(readFileSync(new URL(`../public/lang/${idioma}.json`, import.meta.url), 'utf8')).app.tts;
    const nombres = ['ambient_none', ...AMBIENCES.map((a) => `ambient_${a.key}`)].map((k) => tts[k].toLowerCase());
    assert.ok(
      !nombres.includes(tts.volume_music.toLowerCase()),
      `en ${idioma}, «${tts.volume_music}» es a la vez el volumen y un ambiente`,
    );
  }
});
