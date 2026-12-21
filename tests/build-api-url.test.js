// La URL del backend en el build de producción
//
// Qué pasó el 21 dic 2026, que es el motivo de que este fichero exista: mientras
// el frontend lo compilaba Netlify, `VITE_API_BASE_URL` vivía en sus variables de
// entorno y el `.env.local` de cada máquina —que apunta a 127.0.0.1:8787— no
// estaba en su checkout. Al pasar el sitio a Cloudflare Workers, `npm run build`
// pasó a ejecutarse en la máquina de quien despliega, y Vite carga `.env.local`
// TAMBIÉN en el build de producción: el primer despliegue subió un bundle que
// llamaba al localhost de quien lo compiló.
//
// Y el síntoma no se ve: leer la Biblia funciona perfectamente, porque es
// fichero. Lo que se rompe es entrar en la cuenta, sincronizar entre
// dispositivos y guardar predicaciones en el servidor, y los servicios caen a
// localStorage SIN AVISAR (es el fallback por diseño, ver `withFallback`). O sea
// que alguien puede dar el despliegue por bueno, como pasó, mirando la pantalla.
//
// Lo que se comprueba aquí es que `.env.production` siga poniendo la URL buena.
// No se compila nada: el test tarda milisegundos y falla por el motivo correcto
// —alguien borró el fichero o lo apuntó a otro sitio—, que es lo que hace falta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const FICHERO = join(RAIZ, '.env.production');
const API = 'https://robible-api.robible.workers.dev';

const leerVariables = (ruta) => {
  const mapa = new Map();
  for (const linea of readFileSync(ruta, 'utf8').split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) continue;
    const corte = limpia.indexOf('=');
    if (corte === -1) continue;
    mapa.set(limpia.slice(0, corte).trim(), limpia.slice(corte + 1).trim());
  }
  return mapa;
};

test('.env.production existe y está en el repo', () => {
  assert.ok(
    existsSync(FICHERO),
    'Falta `.env.production`. Sin él, `npm run build` hereda el `.env.local` de la ' +
      'máquina y el bundle de producción sale apuntando a 127.0.0.1:8787.',
  );
});

test('VITE_API_BASE_URL apunta al worker de producción', () => {
  const url = leerVariables(FICHERO).get('VITE_API_BASE_URL');
  assert.equal(url, API);
});

test('la URL de producción no es un localhost', () => {
  const url = leerVariables(FICHERO).get('VITE_API_BASE_URL') ?? '';
  // Un localhost aquí es el fallo exacto del 21 dic 2026. Y tiene que ser
  // https: la página va por https, así que una URL http la bloquea el navegador
  // por contenido mixto antes incluso de intentar la petición.
  assert.ok(!/127\.0\.0\.1|localhost/.test(url), `URL de desarrollo en producción: ${url}`);
  assert.ok(url.startsWith('https://'), `La URL de producción tiene que ir por https: ${url}`);
});

test('el fichero no está ignorado por git', () => {
  // Los patrones de `.gitignore` son `.env`, `.env.local` y `.env.*.local`.
  // `.env.production` no casa con ninguno a propósito: si alguien añade
  // `.env.*` para «limpiar», este fichero desaparece del repo y el fallo vuelve
  // en el siguiente despliegue hecho desde una máquina con `.env.local`.
  const patrones = readFileSync(join(RAIZ, '.gitignore'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  for (const patron of patrones) {
    assert.notEqual(
      patron,
      '.env.*',
      '`.gitignore` tiene un `.env.*` que se lleva por delante `.env.production`.',
    );
    assert.notEqual(
      patron,
      '.env.production',
      '`.env.production` tiene que estar en el repo: es la única copia de la URL del backend.',
    );
  }
});
