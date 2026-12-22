// Los gestos de la Biblia a scroll.
//
// Esta pantalla no tenía NI UN test: toda la decisión vivía dentro del
// `.svelte`. Y es el peor sitio para no tenerlos, porque un umbral mal puesto
// no da ningún error — sólo hace que la barra salga encima del versículo que
// estás leyendo, que es exactamente la queja que originó este cambio.
//
// El caso que más importa es el último: el toque con el que se FRENA un scroll
// inercial. Por distancia y por duración es idéntico a un toque deliberado, así
// que la única forma de distinguirlos es saber si el carrete se estaba
// moviendo. Es la condición que ya costó un fallo visto en producción en
// diciembre de 2026 (CLAUDE.md, trampa 101).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DESLIZAMIENTO_MINIMO,
  FRANJA_EN_BARRAS,
  TOQUE_MAXIMO_MS,
  TOQUE_MAXIMO_PX,
  enLaFranja,
  franjaDeCapitulo,
  interpretarGesto,
} from '../src/services/scroll-gesto.service.js';

// ── El toque-interruptor ────────────────────────────────────────────────────

test('un toque limpio alterna la barra', () => {
  assert.equal(interpretarGesto({ dx: 2, dy: 3, ms: 90, carreteQuieto: true }), 'alternar-barra');
});

test('el toque que frena un scroll inercial NO alterna la barra', () => {
  // Éste es el fallo de diciembre de 2026 con otro nombre. Mismo recorrido y
  // misma duración que el de arriba: lo único que cambia es que el carrete
  // venía moviéndose. Sin esta condición, la barra salía sola cada dos o tres
  // versículos mientras se leía.
  assert.equal(interpretarGesto({ dx: 2, dy: 3, ms: 90, carreteQuieto: false }), null);
});

test('un arrastre no es un toque, aunque sea rápido', () => {
  assert.equal(interpretarGesto({ dx: 0, dy: TOQUE_MAXIMO_PX + 1, ms: 80, carreteQuieto: true }), null);
  assert.equal(interpretarGesto({ dx: TOQUE_MAXIMO_PX + 1, dy: 0, ms: 80, carreteQuieto: true }), null);
});

test('un dedo apoyado no es un toque, aunque no se mueva', () => {
  assert.equal(interpretarGesto({ dx: 1, dy: 1, ms: TOQUE_MAXIMO_MS + 1, carreteQuieto: true }), null);
});

test('el scroll vertical no despierta la barra', () => {
  // «No aparece con scroll vertical», literal de la petición.
  for (const dy of [40, 120, 400, -300]) {
    assert.equal(interpretarGesto({ dx: 0, dy, ms: 300, carreteQuieto: false }), null, `dy=${dy}`);
  }
});

// ── El deslizamiento sobre la barra ─────────────────────────────────────────

test('deslizar sobre la barra la esconde, en los DOS sentidos', () => {
  for (const dx of [DESLIZAMIENTO_MINIMO, -DESLIZAMIENTO_MINIMO, 200, -200]) {
    assert.equal(interpretarGesto({ dx, dy: 4, ms: 200, sobreLaBarra: true }), 'ocultar-barra', `dx=${dx}`);
  }
});

test('un toque sobre la barra no hace nada: es para pulsar sus botones', () => {
  // Sin esta guarda, pulsar «+» dispararía el interruptor, la barra se
  // ocultaría y el `click` posterior caería sobre un elemento que ya tiene
  // `pointer-events: none`. Los seis botones dejarían de funcionar.
  assert.equal(interpretarGesto({ dx: 1, dy: 1, ms: 80, sobreLaBarra: true, carreteQuieto: true }), null);
});

test('un roce corto sobre la barra tampoco la esconde', () => {
  assert.equal(interpretarGesto({ dx: DESLIZAMIENTO_MINIMO - 1, dy: 0, ms: 150, sobreLaBarra: true }), null);
});

// ── La franja de cambio de capítulo ─────────────────────────────────────────

test('deslizar a la izquierda en la franja avanza de capítulo', () => {
  assert.equal(interpretarGesto({ dx: -120, dy: 10, ms: 220, enLaFranja: true }), 'capitulo-siguiente');
});

test('y a la derecha retrocede', () => {
  assert.equal(interpretarGesto({ dx: 120, dy: 10, ms: 220, enLaFranja: true }), 'capitulo-anterior');
});

test('fuera de la franja, un deslizamiento lateral no cambia de capítulo', () => {
  // Si cambiara en toda la pantalla, el roce lateral de un scroll hecho con el
  // pulgar acabaría saltando de capítulo a mitad de lectura.
  assert.equal(interpretarGesto({ dx: -120, dy: 10, ms: 220, enLaFranja: false }), null);
});

test('la diagonal de un scroll con el pulgar no cambia de capítulo', () => {
  // 100 px de lado parecen muchos, pero con 200 en vertical es un scroll.
  assert.equal(interpretarGesto({ dx: -100, dy: 200, ms: 300, enLaFranja: true }), null);
});

test('la barra manda sobre la franja', () => {
  // La barra vive DENTRO del rango de la franja por abajo. Si se evaluara
  // primero la franja, deslizar sobre la barra cambiaría de capítulo en vez de
  // esconderla.
  assert.equal(
    interpretarGesto({ dx: -120, dy: 0, ms: 200, sobreLaBarra: true, enLaFranja: true }),
    'ocultar-barra',
  );
});

// ── La geometría de la franja ───────────────────────────────────────────────

test('la franja son dos altos de barra, justo encima de ella', () => {
  const franja = franjaDeCapitulo({ top: 800, height: 50 });
  assert.deepEqual(franja, { arriba: 800 - 50 * FRANJA_EN_BARRAS, abajo: 800 });
  assert.equal(enLaFranja(750, franja), true);
  assert.equal(enLaFranja(699, franja), false, 'por encima de la franja, no');
  assert.equal(enLaFranja(801, franja), false, 'por debajo es la barra, no la franja');
});

test('la franja se mide de la barra, no de un número escrito a mano', () => {
  // La barra crece con el ancho (`clamp(2.2rem, 10.5vw, 2.75rem)`), así que en
  // un móvil de 320 px y en uno de 430 no mide lo mismo. Una franja fija caería
  // en sitios distintos en cada teléfono.
  const estrecha = franjaDeCapitulo({ top: 900, height: 35 });
  const ancha = franjaDeCapitulo({ top: 900, height: 44 });
  assert.notEqual(estrecha.arriba, ancha.arriba);
  assert.equal(ancha.abajo - ancha.arriba, 44 * FRANJA_EN_BARRAS);
});

test('sin barra que medir no hay franja, y nada cambia de capítulo', () => {
  assert.equal(franjaDeCapitulo(null), null);
  assert.equal(franjaDeCapitulo({ top: 10, height: 0 }), null);
  assert.equal(enLaFranja(500, null), false);
});
