/**
 * Sella `dist/sw.js` con una versión de caché propia de este build.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUÉ EXISTE
 *
 * Un navegador instala un service worker nuevo sólo si el fichero cambia de
 * BYTES. `public/sw.js` es estático: entre dos despliegues es byte a byte
 * idéntico salvo que alguien edite `CACHE_NAME` a mano, así que `updatefound`
 * no se dispara, no hay nada en `waiting`, y quien tenga la PWA instalada se
 * queda con la versión anterior indefinidamente.
 *
 * La trampa 2 de CLAUDE.md declara ese bump obligatorio desde siempre y **nada
 * lo comprobaba**: medido en el historial del fichero, `robible-v43` el 17 nov
 * y `robible-v44` el 16 dic — un mes con varios despliegues de por medio y el
 * mismo nombre de caché. El propietario lo vivió como «en cada despliegue tengo
 * que purgar para ver la versión nueva».
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUÉ EL NÚMERO SIGUE SIENDO UN NÚMERO
 *
 * Lo natural sería meter el hash del build en el nombre. NO SE PUEDE: tanto el
 * borrado del `activate` como el RESCATE de las Biblias del `install` recorren
 * las claves filtrando por una LISTA BLANCA con la forma exacta
 * `/^robible-v\d+$/` (`ES_CACHE_VERSIONADA`). Un `robible-v46-a1b2c3` deja de
 * casar y queda invisible para los dos.
 *
 * Y OJO CON CUÁNDO MUERDE, que es lo que lo hace difícil de diagnosticar: en el
 * despliegue donde se comete el error no pasa nada. La caché anterior todavía
 * se llama `robible-v46`, así que el rescate la encuentra y las Biblias
 * sobreviven. El daño llega en el despliegue SIGUIENTE, cuando la anterior es
 * ya la del nombre con hash: entonces el rescate la salta, las siete Biblias
 * guardadas se pierden y el bump cuesta los 9,8 MB de las dos precacheadas —
 * justo lo que la trampa 2 cuenta que costó una vez y que el rescate existe
 * para evitar. Las cachés con hash tampoco se borran nunca y se acumulan.
 *
 * Por eso el sello son los segundos de la época: `\d+`, monótono, y mucho mayor
 * que cualquier número escrito a mano (46 → ~1.79e9), así que nunca retrocede.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUÉ SÓLO EN `dist/`
 *
 * `public/sw.js` NO se toca. Sigue siendo la fuente de verdad editable a mano y
 * la que leen los tests (`sw-cache-resiliencia.test.js` saca de ahí la versión
 * en vez de escribirla, para no actualizarse a ciegas). Si este script
 * reescribiera el fichero del repositorio, cada build dejaría el árbol sucio y
 * el número acabaría en el diff de todos los commits.
 */

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** La forma que exige `ES_CACHE_VERSIONADA` en `public/sw.js`. */
export const FORMA_DE_CACHE = /^robible-v\d+$/;

const DECLARACION = /^const CACHE_NAME = '(robible-v\d+)';/m;

/**
 * Devuelve el fuente del service worker con la versión sustituida.
 *
 * Función pura y exportada para poder probarla sin escribir en disco: lo que
 * hay que vigilar es que el nombre resultante siga casando con la lista blanca,
 * y eso es una afirmación sobre una cadena.
 */
export function sellar(fuente, sello) {
  const nombre = `robible-v${sello}`;

  if (!FORMA_DE_CACHE.test(nombre)) {
    throw new Error(
      `«${nombre}» no casa con ${FORMA_DE_CACHE}. El activate y el rescate de las Biblias filtran `
      + 'las claves por esa forma exacta, así que un nombre que no case queda invisible para los '
      + 'dos. Y no falla en este despliegue sino en el SIGUIENTE, cuando esta caché sea la '
      + 'anterior: entonces el rescate la salta y el bump cuesta 9,8 MB de descarga.',
    );
  }

  const actual = fuente.match(DECLARACION);
  if (!actual) {
    throw new Error(
      "No se encuentra `const CACHE_NAME = 'robible-v<n>';` en la primera línea de sw.js. "
      + 'Si la declaración ha cambiado de forma, hay que cambiar también este script y '
      + 'tests/sw-cache-resiliencia.test.js, que la lee igual.',
    );
  }

  return { fuente: fuente.replace(DECLARACION, `const CACHE_NAME = '${nombre}';`), anterior: actual[1], nombre };
}

async function main() {
  const destino = path.join(ROOT_DIR, 'dist', 'sw.js');
  const original = await readFile(destino, 'utf8');

  // Segundos y no milisegundos: son siete caracteres menos en un nombre que se
  // lee en la consola del navegador al depurar, y la resolución sobra — dos
  // despliegues no caben en el mismo segundo.
  const { fuente, anterior, nombre } = sellar(original, Math.floor(Date.now() / 1000));

  await writeFile(destino, fuente, 'utf8');
  console.log(`Service worker sellado: ${anterior} (public/sw.js) → ${nombre} (dist/sw.js).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
