// El vídeo para compartir.
//
// Lo que se prueba aquí es la ELECCIÓN DE FORMATO, que es donde está el fallo
// caro: WhatsApp exige MP4 con H.264, y un `.webm` se envía y NO SE REPRODUCE
// — la peor forma de fallar, porque el usuario cree que ha publicado algo. Y
// `webm` es justo lo que `MediaRecorder` elige si no se le dice nada.
//
// La grabación en sí necesita un lienzo y un navegador, así que se comprueba
// en el navegador y no aquí.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FORMATOS, elegirFormato, soportaVideo } from '../src/services/verse-video.service.js';
import { FONDOS_ANIMADOS, esFondoAnimado, IMAGE_BACKGROUNDS } from '../src/services/verse-image.service.js';

/** Sustituye `MediaRecorder` por uno que acepte sólo los tipos dados. */
const conSoporte = (aceptados, fn) => {
  const antes = globalThis.MediaRecorder;
  const antesCanvas = globalThis.HTMLCanvasElement;
  globalThis.MediaRecorder = { isTypeSupported: (t) => aceptados.includes(t) };
  globalThis.HTMLCanvasElement = function () {};
  globalThis.HTMLCanvasElement.prototype.captureStream = () => {};
  try {
    return fn();
  } finally {
    globalThis.MediaRecorder = antes;
    globalThis.HTMLCanvasElement = antesCanvas;
  }
};

test('los MP4 van antes que los webm', () => {
  // El orden ES la política: el primero que el navegador acepte es el que se
  // usa, así que si un webm se colara delante, el vídeo saldría sin poder
  // reproducirse en WhatsApp aunque el navegador supiera hacer MP4.
  const primerWebm = FORMATOS.findIndex((f) => f.ext === 'webm');
  const ultimoMp4 = FORMATOS.map((f) => f.ext).lastIndexOf('mp4');
  assert.ok(ultimoMp4 < primerWebm, 'todos los MP4 tienen que ir antes que el primer webm');
});

test('cada formato dice si sirve para WhatsApp', () => {
  for (const f of FORMATOS) {
    assert.equal(f.paraWhatsapp, f.ext === 'mp4', `${f.mime} mal etiquetado`);
  }
});

test('se elige el MP4 cuando el navegador puede', () => {
  const elegido = conSoporte(
    ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9', 'video/webm'],
    () => elegirFormato(),
  );
  assert.equal(elegido.ext, 'mp4');
  assert.equal(elegido.paraWhatsapp, true);
});

test('un navegador que sólo hace webm devuelve webm, marcado como no apto', () => {
  // Devolver algo es mejor que no devolver nada: el usuario puede descargarlo.
  // Pero queda marcado para que la interfaz pueda avisar.
  const elegido = conSoporte(['video/webm;codecs=vp8', 'video/webm'], () => elegirFormato());
  assert.equal(elegido.ext, 'webm');
  assert.equal(elegido.paraWhatsapp, false);
});

test('sin ningún formato soportado no se inventa uno', () => {
  assert.equal(conSoporte([], () => elegirFormato()), null);
});

test('sin MediaRecorder no hay vídeo', () => {
  const antes = globalThis.MediaRecorder;
  delete globalThis.MediaRecorder;
  try {
    assert.equal(soportaVideo(), false);
    assert.equal(elegirFormato(), null);
  } finally {
    if (antes) globalThis.MediaRecorder = antes;
  }
});

// ── Qué fondos se ofrecen ───────────────────────────────────────────────────

test('los fondos con vídeo son exactamente los que se animan en la proyección', () => {
  // Si se ofreciera vídeo con un fondo estático, el resultado serían diez
  // segundos de una foto y parecería que la función está rota.
  const animadosEnElCatalogo = IMAGE_BACKGROUNDS.filter((b) => b.animado).map((b) => b.key).sort();
  assert.deepEqual([...FONDOS_ANIMADOS].sort(), animadosEnElCatalogo);
});

test('esFondoAnimado distingue, y una clave inventada no rompe', () => {
  assert.equal(esFondoAnimado('mist'), true);
  assert.equal(esFondoAnimado('water'), true);
  assert.equal(esFondoAnimado('ocean'), false);
  // `getBackground` cae al primero ante una clave desconocida, y el primero no
  // es animado: lo que no puede pasar es que lance. `dawn` es justamente eso
  // desde que se retiró el 22 dic 2026, así que vale de caso real.
  assert.equal(esFondoAnimado('no-existe'), false);
  assert.equal(esFondoAnimado('dawn'), false);
});
