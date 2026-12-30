// El centrado de la etiqueta de un botón, y la trampa que lo rompe en silencio.
//
// EL MECANISMO. Un `<button>` a secas centra su etiqueta solo: la hoja de
// estilos del navegador le da `text-align: center`. En cuanto alguien lo hace
// `display: flex` —y hay que hacerlo para ponerle un icono al lado— ese
// `text-align` DEJA DE PINTAR NADA: el texto pasa a ser un ítem anónimo del
// flex, sus dimensiones son las de su contenido, y quien reparte el espacio
// sobrante es `justify-content`. Sin decir nada vale `normal`, o sea pegado a
// la izquierda.
//
// POR QUÉ NO SE VE. Mientras el botón mide lo que mide su texto no sobra
// espacio y no hay nada que notar. Salta el día que crece —`flex: 1` en una
// media query, `width: 100%`, una rejilla que estira— y entonces la etiqueta
// se queda contra el borde con el resto del botón vacío. Eso es lo que se vio
// el 30 dic 2026 en el diálogo del versículo del día, que además tenía escrito
// un `text-align: center` al lado sin efecto ninguno: leerlo hacía pensar que
// el centrado estaba resuelto.
//
// Medido entonces en el navegador, a 390 px: «Distribuie» a 36 px de su sitio,
// «Vezi în context» a 20 y «Nu mai afișa» a 121.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const DIR = fileURLToPath(new URL('../src/', import.meta.url));
const global_ = readFileSync(new URL('../public/global.css', import.meta.url), 'utf8');

const svelte = [];
(function rec(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) rec(p);
    else if (e.name.endsWith('.svelte')) svelte.push(p);
  }
})(DIR);

const partes = (ruta) => {
  const s = readFileSync(ruta, 'utf8');
  const i = s.search(/<style[\s>]/);
  return i < 0 ? null : { plantilla: s.slice(0, i), estilo: s.slice(i) };
};

/**
 * Reglas CSS/SCSS con sus declaraciones PROPIAS, saltándose lo anidado.
 *
 * No vale una regex plana del tipo `selector \{ [^{}]* \}`: en cuanto la regla
 * contiene un `&:hover { … }` —y aquí casi todas lo contienen— deja de casar
 * entera y el barrido se queda sin verla. Costó un falso verde: el test daba
 * por bueno un botón con `display: flex` y `text-align: center` escritos uno
 * debajo del otro, porque la regla llevaba un `&:hover` debajo.
 *
 * Se recorre contando llaves: de cada regla se queda el selector y el texto de
 * SU nivel, que es donde están sus declaraciones.
 */
const sinComentarios = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, ' ')   // bloque: puede llevar llaves de ejemplo
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1'); // línea de SCSS, sin comerse `https://`

const reglas = (estilo) => {
  const texto = sinComentarios(estilo);
  const salida = [];
  const pila = [];
  let buffer = '';
  for (const c of texto) {
    if (c === '{') {
      // El buffer trae [declaraciones del padre][selector del hijo]: lo que va
      // detrás del último `;` es el selector, lo de delante es del padre.
      const corte = buffer.lastIndexOf(';');
      if (pila.length) pila[pila.length - 1].decls += buffer.slice(0, corte + 1);
      pila.push({ sel: buffer.slice(corte + 1).trim().replace(/\s+/g, ' '), decls: '' });
      buffer = '';
    } else if (c === '}') {
      const r = pila.pop();
      if (r) {
        r.decls += buffer;
        if (r.sel) salida.push(r);
      }
      buffer = '';
    } else {
      buffer += c;
    }
  }
  return salida;
};

const ES_FLEX = /display\s*:\s*(inline-)?(flex|grid)/;
const CENTRA = /justify-content\s*:\s*center|place-items\s*:[^;]*center|place-content\s*:[^;]*center/;

/** ¿El selector viste un <button> o un <a> de la plantilla? */
const visteUnBoton = (sel, plantilla) => {
  const clases = [...sel.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  return clases.some((c) => new RegExp(`<(button|a)\\b[^>]*class="[^"]*\\b${c}\\b`).test(plantilla));
};

// ── El suelo de los diálogos ────────────────────────────────────────────────

test('el pie del diálogo centra la etiqueta de sus botones', () => {
  // Esta regla le pone `display: inline-flex` a TODOS los botones de TODOS los
  // pies de diálogo de la aplicación, así que es también la que les quita el
  // centrado que traían de fábrica. Tiene que devolvérselo.
  const modal = readFileSync(new URL('../src/components/Modal.svelte', import.meta.url), 'utf8');
  const i = modal.indexOf(':where(.modal__footer) :global(button)');
  assert.ok(i > 0, 'debería existir la regla base del pie');
  const bloque = modal.slice(i, modal.indexOf('}', i));
  assert.match(
    bloque,
    /justify-content\s*:\s*center/,
    'sin esto, un botón del pie que crezca —`flex: 1` en móvil— deja su '
    + 'etiqueta contra el borde izquierdo, y un `text-align: center` escrito '
    + 'en el diálogo no lo arregla porque sobre un contenedor flex no hace nada',
  );
});

// ── El falso amigo ──────────────────────────────────────────────────────────

test('ningún botón confía el centrado a `text-align` siendo contenedor flex', () => {
  const culpables = [];
  for (const f of svelte) {
    const p = partes(f);
    if (!p) continue;
    for (const { sel, decls } of reglas(p.estilo)) {
      if (!ES_FLEX.test(decls)) continue;
      if (!/text-align\s*:\s*center/.test(decls)) continue;
      if (CENTRA.test(decls)) continue;
      if (!visteUnBoton(sel, p.plantilla)) continue;
      culpables.push(`${f.replace(DIR, '')} → ${sel}`);
    }
  }
  assert.deepEqual(
    culpables,
    [],
    'estas reglas hacen el botón `display: flex` y centran con `text-align`, '
    + 'que ahí no pinta nada. Lo que centra es `justify-content: center`:\n  '
    + culpables.join('\n  '),
  );
});

// ── La clase compartida ─────────────────────────────────────────────────────

test('`.boton` lo define el sistema de diseño y nadie más', () => {
  // Estuvo copiada en `Profile`, `Memorize` y `CuratedTopic` con el mismo
  // nombre y tres formas distintas —en una era la acción neutra y en las otras
  // dos la principal—, y sólo una de las tres centraba. El scoping de Svelte
  // las mantenía separadas, así que nada fallaba: la aplicación simplemente no
  // se parecía a sí misma.
  assert.match(global_, /^\.boton\s*\{/m, '`.boton` tiene que vivir en public/global.css');

  const redefinen = [];
  for (const f of svelte) {
    const p = partes(f);
    if (!p) continue;
    for (const { sel } of reglas(p.estilo)) {
      // `.boton` o `.boton--algo` como selector propio, no como parte de otro
      // nombre (`.prep__titulo-boton`) ni como descendiente (`.x .boton`).
      if (/(^|,\s*)\.boton(--[\w-]+)?\s*(,|$)/.test(sel)) redefinen.push(`${f.replace(DIR, '')} → ${sel}`);
    }
  }
  assert.deepEqual(
    redefinen,
    [],
    'estos componentes vuelven a definir `.boton`; la forma del botón es del '
    + 'sistema de diseño y aquí sólo se añaden modificadores con nombre propio:\n  '
    + redefinen.join('\n  '),
  );
});

test('la base y los modificadores de `.boton` siguen estando', () => {
  // Si alguien se lleva un modificador por delante, las plantillas que lo usan
  // no fallan: el botón se queda con la forma neutra y la pantalla pierde su
  // acción principal sin un solo error.
  for (const m of ['--primario', '--pequeno', '--grande', '--bloque']) {
    assert.match(global_, new RegExp(`^\\.boton${m}\\s*\\{`, 'm'), `falta .boton${m}`);
  }
  const base = global_.slice(global_.search(/^\.boton\s*\{/m));
  assert.match(base.slice(0, base.indexOf('}')), /justify-content\s*:\s*center/);
});

test('el relleno del botón principal es el acento SÓLIDO, no el acento', () => {
  // Lleva texto encima: el acento de la casa da 3.30:1 con blanco y AA pide
  // 4.5:1. Es la misma razón por la que existe `--color-accent-solid`.
  const i = global_.search(/^\.boton--primario\s*\{/m);
  const bloque = global_.slice(i, global_.indexOf('}', i));
  assert.match(bloque, /background:\s*var\(--color-accent-solid\)/);
  assert.match(bloque, /color:\s*var\(--color-on-primary\)/);
});
