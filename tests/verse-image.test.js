// Maquetación del texto de la imagen compartible.
//
// Se prueba solo la parte que no toca el canvas: partir en líneas y elegir el
// cuerpo de letra. El dibujo en sí necesita un navegador, pero es justo la
// parte que se ve a simple vista; lo que se rompe en silencio es esto — un
// versículo largo que se sale de la imagen o una línea que desborda el ancho.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  DESIERTO,
  FONDOS_DE_PANTALLA,
  IMAGE_BACKGROUNDS,
  IMAGE_FORMATS,
  ORION,
  backgroundCss,
  buildFileName,
  capasDeOrilla,
  desenfocarAlfa,
  drawVerseImage,
  fitTextBlock,
  getBackground,
  getFormat,
  posicionesDeOrion,
  orionSvg,
  siluetasDeDesierto,
  wrapTextLines,
} from '../src/services/verse-image.service.js';

// Medidor falso: cada carácter mide `ancho` px. Suficiente para comprobar la
// lógica de corte sin depender de una fuente real.
const medidorFalso = (ancho) => (str) => str.length * ancho;

test('wrapTextLines respeta el ancho máximo', () => {
  const lineas = wrapTextLines('uno dos tres cuatro cinco', 100, medidorFalso(10));
  for (const linea of lineas) {
    assert.ok(linea.length * 10 <= 100, `línea demasiado ancha: "${linea}"`);
  }
});

test('wrapTextLines no pierde ni duplica palabras', () => {
  const texto = 'Fiindcă atât de mult a iubit Dumnezeu lumea încât a dat pe singurul Lui Fiu';
  const lineas = wrapTextLines(texto, 120, medidorFalso(9));
  assert.equal(lineas.join(' '), texto);
});

test('wrapTextLines colapsa espacios repetidos y saltos de línea', () => {
  const lineas = wrapTextLines('  uno   dos \n tres  ', 1000, medidorFalso(1));
  assert.deepEqual(lineas, ['uno dos tres']);
});

test('wrapTextLines devuelve lista vacía si no hay texto', () => {
  assert.deepEqual(wrapTextLines('', 100, medidorFalso(10)), []);
  assert.deepEqual(wrapTextLines('   ', 100, medidorFalso(10)), []);
  assert.deepEqual(wrapTextLines(null, 100, medidorFalso(10)), []);
});

test('una palabra más ancha que la caja se queda sola en su línea', () => {
  // Partirla por la mitad se lee peor que dejar que sobresalga.
  const lineas = wrapTextLines('a supercalifragilistico b', 50, medidorFalso(10));
  assert.ok(lineas.includes('supercalifragilistico'));
});

test('fitTextBlock elige el cuerpo más grande que quepa', () => {
  const { fontSize, lines, truncated } = fitTextBlock({
    text: 'uno dos tres cuatro',
    maxWidth: 400,
    maxHeight: 400,
    maxFontSize: 80,
    minFontSize: 20,
    measureAt: (size) => medidorFalso(size / 2),
  });
  assert.equal(truncated, false);
  assert.ok(fontSize <= 80 && fontSize >= 20);
  assert.ok(lines.length >= 1);
});

test('fitTextBlock nunca devuelve un bloque más alto que la caja', () => {
  const maxHeight = 300;
  const lineHeightRatio = 1.36;
  const { fontSize, lines } = fitTextBlock({
    text: Array.from({ length: 60 }, (_, i) => `palabra${i}`).join(' '),
    maxWidth: 400,
    maxHeight,
    maxFontSize: 80,
    minFontSize: 20,
    lineHeightRatio,
    measureAt: (size) => medidorFalso(size / 2),
  });
  assert.ok(
    lines.length * fontSize * lineHeightRatio <= maxHeight,
    `el bloque se sale: ${lines.length} líneas de ${fontSize}px`,
  );
});

test('un texto imposible se recorta con puntos suspensivos', () => {
  const { lines, truncated } = fitTextBlock({
    text: Array.from({ length: 400 }, (_, i) => `palabra${i}`).join(' '),
    maxWidth: 200,
    maxHeight: 120,
    maxFontSize: 60,
    minFontSize: 30,
    measureAt: (size) => medidorFalso(size / 2),
  });
  assert.equal(truncated, true);
  assert.ok(lines.at(-1).endsWith('…'), 'la última línea debería cerrar con puntos suspensivos');
});

test('el texto recortado deja al menos una línea', () => {
  const { lines } = fitTextBlock({
    text: 'uno dos tres cuatro cinco seis siete ocho',
    maxWidth: 100,
    maxHeight: 1, // no cabe ni una línea
    maxFontSize: 40,
    minFontSize: 30,
    measureAt: (size) => medidorFalso(size / 2),
  });
  assert.ok(lines.length >= 1);
});

test('getFormat y getBackground caen al primero si la clave no existe', () => {
  assert.equal(getFormat('story').key, 'story');
  assert.equal(getFormat('no-existe').key, IMAGE_FORMATS[0].key);
  assert.equal(getBackground('ocean').key, 'ocean');
  assert.equal(getBackground('no-existe').key, IMAGE_BACKGROUNDS[0].key);
});

test('todos los fondos declaran los campos que usa el dibujo', () => {
  for (const bg of IMAGE_BACKGROUNDS) {
    assert.ok(Array.isArray(bg.stops) && bg.stops.length >= 2, `${bg.key}: faltan stops`);
    assert.match(bg.ink, /^#|^rgb/, `${bg.key}: ink inválido`);
    assert.ok(bg.glow, `${bg.key}: falta glow`);
    assert.ok(bg.accent, `${bg.key}: falta accent`);
  }
});

test('los formatos declarados son verticales o cuadrados', () => {
  for (const f of IMAGE_FORMATS) {
    assert.ok(f.width > 0 && f.height > 0);
    assert.ok(f.height >= f.width, `${f.key}: un formato apaisado no sirve para un estado`);
  }
});

test('buildFileName produce un nombre de archivo seguro', () => {
  assert.equal(buildFileName('Ioan 3:16'), 'robible-ioan-3-16.png');
  assert.equal(buildFileName('Cântarea cântărilor 8:7'), 'robible-cantarea-cantarilor-8-7.png');
  assert.equal(buildFileName('1 Corinteni 13:4'), 'robible-1-corinteni-13-4.png');
  assert.equal(buildFileName(''), 'robible-versiculo.png');
  // Nombres en alfabetos no latinos: no queda nada tras el filtro, pero el
  // fichero tiene que seguir teniendo nombre.
  assert.equal(buildFileName('約翰福音 3:16'), 'robible-3-16.png');
});

// ── Chino: el corte de línea no depende de los espacios ─────────────────────
//
// El chino no usa espacios, así que `split(/\s+/)` devolvía el versículo entero
// como una sola «palabra» y por tanto como una sola línea: en la imagen se veía
// una tira de texto con el principio y el final fuera del lienzo. El corte se
// hace ahora entre ideogramas, que es como se compone el chino de verdad.

/** Juan 3:16 en chino (Biblia china de unión). */
const JUAN_316_ZH =
  '神爱世人，甚至将他的独生子赐给他们，叫一切信他的，不至灭亡，反得永生。';

test('un versículo en chino se parte en varias líneas', () => {
  // 10 px por carácter, caja de 100 px → 10 caracteres por línea.
  const lineas = wrapTextLines(JUAN_316_ZH, 100, medidorFalso(10));

  assert.ok(lineas.length > 1, `esperaba varias líneas, hubo ${lineas.length}`);
  for (const linea of lineas) {
    assert.ok(linea.length <= 11, `línea demasiado ancha: "${linea}" (${linea.length})`);
  }
});

test('el chino no pierde ni añade caracteres al partirse', () => {
  const lineas = wrapTextLines(JUAN_316_ZH, 100, medidorFalso(10));
  // Sin espacios entre ideogramas: al unir hay que recuperar el original.
  assert.equal(lineas.join(''), JUAN_316_ZH);
});

test('la puntuación china no se queda huérfana al principio de línea', () => {
  const lineas = wrapTextLines(JUAN_316_ZH, 100, medidorFalso(10));
  for (const linea of lineas) {
    assert.ok(
      !'、。，．：；！？）」』'.includes(linea[0]),
      `una línea empieza por puntuación de cierre: "${linea}"`,
    );
  }
});

test('mezcla de chino y latín: los espacios latinos se conservan', () => {
  const lineas = wrapTextLines('Ioan 3:16 神爱世人', 1000, medidorFalso(1));
  assert.deepEqual(lineas, ['Ioan 3:16 神爱世人']);
});

test('el texto latino se sigue partiendo exactamente igual que antes', () => {
  // Misma expectativa que el test de arriba: la reescritura para chino no
  // podía cambiar el comportamiento de las cuatro lenguas latinas.
  const lineas = wrapTextLines('uno dos tres cuatro cinco', 100, medidorFalso(10));
  for (const linea of lineas) {
    assert.ok(linea.length * 10 <= 100, `línea demasiado ancha: "${linea}"`);
  }
  assert.equal(lineas.join(' '), 'uno dos tres cuatro cinco');
});

test('fitTextBlock reduce el cuerpo hasta que el chino cabe', () => {
  const r = fitTextBlock({
    text: JUAN_316_ZH,
    maxWidth: 400,
    maxHeight: 300,
    maxFontSize: 60,
    minFontSize: 20,
    measureAt: (fs) => (s) => s.length * fs,
  });
  assert.ok(r.lines.length > 1, 'el chino tiene que ocupar varias líneas');
  assert.ok(r.fontSize <= 60 && r.fontSize >= 20);
  assert.ok(
    r.lines.length * r.fontSize * 1.36 <= 300 || r.truncated,
    'o cabe en la caja o viene marcado como recortado',
  );
});

// ── El desenfoque del humo, hecho a mano ────────────────────────────────────
//
// `ctx.filter` NO existe en Safari de iOS, y el carácter entero del fondo
// `mist` es el desenfoque: sin él no sale humo, sale el ruido fractal en crudo.
// Estaba roto justo en la plataforma para la que existe compartir una imagen.
// Ahora se desenfoca el canal alfa a mano, que además es determinista.
//
// Un desenfoque mal hecho no da ningún error: pinta algo. Por eso estos tests
// comprueban las propiedades que lo distinguen de «algo».

const canal = (w, h, puntos = {}) => {
  const a = new Float32Array(w * h);
  for (const [i, v] of Object.entries(puntos)) a[Number(i)] = v;
  return a;
};

const suma = (a) => a.reduce((t, v) => t + v, 0);

test('el desenfoque reparte el valor sin inventar ni perder masa', () => {
  // Un impulso en el centro tiene que extenderse, y la suma total conservarse:
  // es lo que distingue un desenfoque de un aclarado o un oscurecido.
  const w = 41;
  const h = 41;
  const antes = canal(w, h, { [20 * w + 20]: 255 });
  const despues = Float32Array.from(antes);

  desenfocarAlfa(despues, w, h, 3);

  assert.ok(despues[20 * w + 20] < 255, 'el pico tiene que bajar');
  assert.ok(despues[20 * w + 22] > 0, 'y el valor aparecer en los vecinos');
  assert.ok(Math.abs(suma(despues) - suma(antes)) < 1, 'la masa total se conserva');
});

test('un canal plano se queda igual', () => {
  // Si los bordes se trataran mal, una zona uniforme saldría más oscura en el
  // perímetro: el síntoma sería un marco alrededor del humo.
  const w = 20;
  const h = 20;
  const plano = new Float32Array(w * h).fill(100);

  desenfocarAlfa(plano, w, h, 4);

  for (let i = 0; i < plano.length; i += 1) {
    assert.ok(Math.abs(plano[i] - 100) < 0.001, `el píxel ${i} vale ${plano[i]} y debería valer 100`);
  }
});

test('los bordes se extienden, no se envuelven', () => {
  // Envolviéndolos, el humo denso de abajo reaparecería ARRIBA del todo, donde
  // la máscara dice que no debe haber ninguno. Es el fallo que más se vería.
  const w = 9;
  const h = 9;
  const abajo = canal(w, h);
  for (let x = 0; x < w; x += 1) abajo[(h - 1) * w + x] = 255;

  desenfocarAlfa(abajo, w, h, 2);

  for (let x = 0; x < w; x += 1) {
    assert.equal(abajo[x], 0, 'la primera fila tiene que seguir vacía');
  }
  assert.ok(abajo[(h - 1) * w + 4] > 0, 'y la última conservar humo');
});

test('el desenfoque es el mismo en los dos ejes', () => {
  // El primer intento de este fondo salió «peinado» por un ruido anisótropo
  // (ver el comentario de pintarVapor). Un desenfoque que tratara distinto cada
  // eje volvería a producir eso, y es fácil de colar al compartir el bucle de
  // las dos pasadas.
  const n = 31;
  const centro = Math.floor(n / 2);
  const a = canal(n, n, { [centro * n + centro]: 255 });

  desenfocarAlfa(a, n, n, 3);

  for (let d = 1; d <= 5; d += 1) {
    assert.ok(
      Math.abs(a[centro * n + centro + d] - a[(centro + d) * n + centro]) < 0.001,
      `a ${d} píxeles, horizontal y vertical tienen que valer lo mismo`,
    );
  }
});

// ── El nombre del fichero con un texto propio ───────────────────────────────
//
// Desde el 22 dic 2026 la imagen puede llevar un texto propio y no una
// referencia, y entonces el nombre se siembra con el propio texto — si no,
// todos caerían en `robible-versiculo.png` y se pisarían unos a otros en la
// galería del teléfono. Con una referencia esto no entraba nunca; con una
// frase entera, sí.

test('un texto largo no produce un nombre de fichero interminable', () => {
  const nombre = buildFileName('No esperes el milagro sino sé parte del milagro que Dios quiere hacer hoy');
  assert.ok(nombre.length <= 52, `el nombre mide ${nombre.length}: ${nombre}`);
  assert.match(nombre, /^robible-[a-z0-9-]+\.png$/);
});

test('y no se corta a mitad de palabra', () => {
  const nombre = buildFileName('No esperes el milagro sino sé parte del milagro');
  const slug = nombre.replace(/^robible-|\.png$/g, '');
  // Cada trozo del slug tiene que ser una palabra entera del original.
  const palabras = 'no esperes el milagro sino se parte del milagro'.split(' ');
  for (const trozo of slug.split('-')) {
    assert.ok(palabras.includes(trozo), `«${trozo}» no es una palabra entera del texto`);
  }
});

test('una referencia normal sigue dando el nombre de siempre', () => {
  assert.equal(buildFileName('Ioan 3:16'), 'robible-ioan-3-16.png');
});

// ── Orión, la Vía Láctea y la foto propia (22 dic 2026) ─────────────────────
//
// Lo que se prueba aquí no es cómo queda —eso se mira— sino lo que se rompe en
// silencio: unas coordenadas celestes mal convertidas, un data URI que el
// navegador trunca sin avisar, o la foto del usuario colándose en el selector
// de la pantalla de una iglesia.

test('Orión sale dentro del lienzo y con la forma que tiene en el cielo', () => {
  // Las coordenadas van normalizadas a [0,1] y es lo que `pintarNebulosa`
  // supone al mapearlas: una fuera de rango sacaría esa estrella de la imagen
  // sin que nada fallara.
  for (const e of ORION) {
    assert.ok(e.x >= 0 && e.x <= 1, `x fuera de rango: ${e.x}`);
    assert.ok(e.y >= 0 && e.y <= 1, `y fuera de rango: ${e.y}`);
    assert.ok(Number.isFinite(e.mag), 'falta la magnitud');
    assert.match(e.color, /^#[0-9A-Fa-f]{6}$/, `color inválido: ${e.color}`);
  }

  // El cinturón son tres estrellas CASI en línea recta, y es lo que hace
  // reconocible a Orión de un vistazo. Si alguien toca una coordenada y las
  // desalinea, la constelación deja de leerse y no hay forma de notarlo salvo
  // mirando. Alnitak, Alnilam y Mintaka, por ese orden.
  const [, , mintaka, alnilam, alnitak] = ORION;
  // Distancia de Alnilam a la recta Alnitak-Mintaka, en fracción de esa recta.
  const dx = mintaka.x - alnitak.x;
  const dy = mintaka.y - alnitak.y;
  const largo = Math.hypot(dx, dy);
  const desvio = Math.abs(dy * (alnilam.x - alnitak.x) - dx * (alnilam.y - alnitak.y)) / largo;
  assert.ok(desvio < 0.02, `el cinturón se ha torcido: desvío ${desvio.toFixed(4)}`);

  // Y Rigel tiene que ser la más brillante: es la que ancla la figura.
  const masBrillante = ORION.reduce((a, b) => (a.mag <= b.mag ? a : b));
  assert.equal(masBrillante.mag, 0.13, 'Rigel ha dejado de ser la más brillante');
});

test('el SVG de Orión escapa lo que un url() de CSS no admite', () => {
  const svg = orionSvg();
  assert.ok(svg.startsWith('url("data:image/svg+xml,'), 'no es un data URI');

  // Las tres que importan. `#` es la peligrosa: sin escapar, el navegador lo
  // lee como el principio de un fragmento y se come el SVG desde el primer
  // color en adelante — o sea todas las estrellas, y sin ningún error.
  const cuerpo = svg.slice('url("data:image/svg+xml,'.length, -2);
  assert.ok(!cuerpo.includes('#'), 'hay una almohadilla sin escapar');
  assert.ok(!cuerpo.includes('<'), 'hay un menor-que sin escapar');
  assert.ok(!cuerpo.includes('>'), 'hay un mayor-que sin escapar');

  // Y que lleve de verdad las diez estrellas: una por `<circle>`, más el halo
  // de las nueve que no son la nebulosa.
  const circulos = cuerpo.split('%3Ccircle').length - 1;
  assert.equal(circulos, ORION.length * 2 - 1, 'faltan estrellas en el SVG');
});

test('la foto propia no se ofrece en la pantalla de la iglesia', () => {
  // `FONDOS_DE_PANTALLA` es lo que pintan el Modo Proyección y la Biblia a
  // scroll. La foto del usuario no está ahí porque la ventana del proyector es
  // OTRO documento y tendría que leerla de la Cache API y revocar su URL de
  // objeto en cada cambio de versículo.
  assert.ok(IMAGE_BACKGROUNDS.some((b) => b.key === 'photo'), 'falta el fondo de foto propia');
  assert.ok(!FONDOS_DE_PANTALLA.some((b) => b.key === 'photo'), 'la foto propia se ha colado en la proyección');
  // Todos los demás sí: quitar uno de la proyección sin querer no da síntoma.
  assert.equal(FONDOS_DE_PANTALLA.length, IMAGE_BACKGROUNDS.length - 1);
});

test('una fotografía da CSS distinto en la muestra y a pantalla completa', () => {
  // Es el fallo que se evitó al añadirla: con la foto de verdad, abrir el panel
  // de fondos se bajaba 326 KB para pintar un cuadrado de 44 px; con la
  // miniatura a pantalla completa, un proyector enseñaría 64 px estirados.
  const grande = backgroundCss('milkyway');
  const chica = backgroundCss('milkyway', { muestra: true });
  assert.notEqual(grande, chica);
  assert.ok(grande.includes('/assets/img/fondo/'), 'la pantalla completa no usa el fichero');
  assert.ok(!chica.includes('/assets/img/fondo/'), 'la muestra se baja el fichero entero');
  assert.ok(chica.includes('data:image/webp'), 'la muestra no lleva su miniatura');

  // Los que no son foto no cambian: el segundo argumento no puede alterarlos.
  assert.equal(backgroundCss('ocean'), backgroundCss('ocean', { muestra: true }));
});

test('la foto del repositorio lleva el nombre versionado que exige immutable', () => {
  // `/assets/*` se sirve con `Cache-Control: immutable` durante un año, y eso
  // sólo vale si la URL cambia de nombre al cambiar el contenido (trampa 3).
  // Sustituir la foto conservando el nombre dejaría a quien ya la tuviera con
  // la vieja durante un año y sin un solo síntoma.
  const conFichero = IMAGE_BACKGROUNDS.filter((b) => b.src);
  assert.ok(conFichero.length > 0, 'no hay ningún fondo con fichero');
  for (const bg of conFichero) {
    assert.match(bg.src, /-v\d+\.[a-z0-9]+$/, `${bg.key}: el fichero no está versionado`);
  }
});

test('los fondos retirados ya no tienen nombre en ningún idioma', () => {
  // Quitar una clave del catálogo no rompe nada, pero deja su nombre huérfano
  // en los cuatro ficheros de idioma (trampa 47). Y al revés es peor: un fondo
  // sin nombre sale con la clave en crudo en el `title` del botón.
  const claves = new Set(IMAGE_BACKGROUNDS.map((b) => b.key));
  for (const idioma of ['ro', 'es', 'en', 'zh']) {
    const json = JSON.parse(readFileSync(new URL(`../public/lang/${idioma}.json`, import.meta.url), 'utf8'));
    const nombres = Object.keys(json.app.share.backgrounds);
    assert.deepEqual(
      nombres.filter((k) => !claves.has(k)),
      [],
      `${idioma}: sobran nombres de fondos retirados`,
    );
    assert.deepEqual(
      [...claves].filter((k) => !nombres.includes(k)),
      [],
      `${idioma}: faltan nombres de fondos`,
    );
  }
});

test('en el desierto, las sombras son paralelas y caen hacia el espectador', () => {
  // Es LO QUE SE PIDIÓ («sombras debajo de cactus») y lo que convierte la escena
  // en «bajo el claro de luna» en vez de «de noche»: hay una fuente de luz y las
  // sombras huyen de ella. Los DOS signos se invierten con un carácter y ninguno
  // da error — la sombra se pinta igual, sólo que mal:
  //
  //  - el horizontal dejaría cactus iluminados por la derecha y con la sombra
  //    también a la derecha, que es físicamente imposible;
  //  - el vertical, porque con la luna DIBUJADA en el cielo la luz está más allá
  //    del sujeto y la sombra viene hacia la cámara, o sea BAJA en la imagen.
  //    Subiéndola, el cuadro afirma dos fuentes de luz contrarias a la vez.
  //
  // Lo que se comprueba es que sean PARALELAS, no que cada una apunte en
  // dirección contraria a su propio disco: con una fuente lejana —la luna lo
  // es— todas las sombras de una escena van en la misma dirección. Calcularlas
  // desde la posición del disco las haría converger, que es lo que hace una
  // farola a tres metros y no un astro.
  for (const f of [...IMAGE_FORMATS, { key: 'apaisado', width: 1920, height: 1080 }]) {
    const { suelo, fondoDeCapa, siluetas } = siluetasDeDesierto(f.width, f.height);
    assert.ok(Math.abs(suelo - DESIERTO.pie * f.height) < 1, `${f.key}: el suelo no cae en la constante`);
    for (const s of siluetas) {
      assert.ok(s.sombra.x < s.base.x, `${f.key}: la sombra cae hacia la luna`);
      assert.ok(s.sombra.y > s.base.y, `${f.key}: la sombra sube hacia el horizonte`);
      // Y no se sale de su propia capa por abajo, que es donde el `viewBox` se
      // acaba: lo que sobresalga, simplemente no se dibuja.
      assert.ok(s.sombra.y < fondoDeCapa, `${f.key}: la sombra se sale de la capa`);
      assert.ok(Math.abs(s.base.y - suelo) < 1, `${f.key}: la silueta no pisa la arena`);
    }
  }
});

test('las siluetas del desierto se colocan con las mismas constantes en los dos motores', () => {
  // La identidad del posicionamiento en porcentaje es lo que hace que el pie
  // caiga en 0,845h en una pantalla de iglesia, en un estado de WhatsApp y en la
  // pastilla de 44 px. En cuanto el porcentaje del `swatch` y la constante del
  // pintor dejan de ser el mismo número, los cactus flotan sobre la arena o se
  // entierran — y no hay forma de verlo salvo poniendo el selector y la pantalla
  // uno al lado del otro.
  const { swatch } = getBackground('desert');
  assert.ok(
    swatch.includes(`${DESIERTO.ancla * 100}% ${DESIERTO.pie * 100}% / auto ${DESIERTO.escala * 100}%`),
    'el ancla, el pie o la escala no salen de las constantes',
  );
});

test('el desierto trae dos dibujos: el de pantalla y el de la pastilla de 44 px', () => {
  // A 44 px el disco de la luna mediría 0,8 px de radio y el tronco del saguaro
  // 2 px: la pastilla quedaría en un degradado azul con dos motas, que es
  // exactamente el fallo que `swatch` existe para impedir. La reducción sube la
  // figura, engorda el filo de la cresta y mete el claro de luna, que es lo
  // único que de un vistazo dice «hay una luna ahí».
  //
  // Y el claro de luna NO está en la versión de pantalla a propósito: allí lo
  // pinta `.proyeccion--desert::before`, que es la capa que respira. Metido en
  // las dos, la zona de la luna se lavaría dos veces.
  const grande = backgroundCss('desert');
  const chica = backgroundCss('desert', { muestra: true });
  assert.notEqual(grande, chica);
  assert.ok(!grande.includes('rgba(206, 224, 255, 0.22) 0%'), 'el claro de luna se pinta dos veces en pantalla');
  assert.ok(chica.includes('rgba(206, 224, 255, 0.22) 0%'), 'la pastilla se ha quedado sin claro de luna');
});

test('el swatch de la orilla cuadra con la línea de agua que dibuja el SVG', () => {
  // El degradado cielo+mar del `swatch` es lo ÚNICO de este fondo escrito a
  // mano, y sus dos paradas duras son el horizonte y la orilla. El resto sale
  // generado de las mismas funciones que usa el pintor, así que si alguien toca
  // una constante y no la cadena, el cielo se parte a una altura en la imagen y
  // a otra en el proyector. Se compara contra el SVG generado y no contra una
  // constante exportada: lo que importa es que las dos copias digan lo mismo.
  const { swatch } = getBackground('shore');
  const { arena } = capasDeOrilla();
  const mil = /y1='(\d+)'/.exec(arena);
  assert.ok(mil, 'el SVG de la arena no declara dónde arranca su degradado');
  const orilla = Number(mil[1]) / 10;
  assert.ok(swatch.includes(`${orilla}%`), `el swatch no parte el mar en ${orilla}%, que es donde lo pone el SVG`);
});

test('ningún fondo deja un carácter sin escapar dentro de su data URI', () => {
  // `#` es el peligroso: sin escapar, el navegador lo toma por el principio de
  // un fragmento y se come el SVG desde el primer color — o sea el dibujo
  // entero, y sin un solo error. El test de `orionSvg` sólo mira ESA cadena, así
  // que compartir el helper no daba ni una línea de cobertura sobre los
  // generadores nuevos. Esto recorre el catálogo, así que el fondo siguiente
  // entra gratis, y de paso ejecuta los getters.
  const valores = [...IMAGE_BACKGROUNDS.flatMap((b) => [b.swatch, b.muestra]), ...Object.values(capasDeOrilla())];
  const conSvg = valores.filter((v) => typeof v === 'string' && v.includes('data:image/svg+xml'));
  assert.ok(conSvg.length >= 4, 'no se está mirando ningún SVG embebido');

  for (const css of conSvg) {
    for (const [, cuerpo] of css.matchAll(/url\("data:image\/svg\+xml,([^"]*)"\)/g)) {
      for (const ch of ['#', '<', '>']) {
        assert.ok(!cuerpo.includes(ch), `hay un "${ch}" sin escapar en un data URI`);
      }
      // Y ni un porcentaje que no sea un escape, que rompería el URI igual de
      // callando.
      assert.ok(!/%(?![0-9A-F]{2})/i.test(cuerpo), 'hay un % que no es un escape');
      assert.doesNotThrow(() => decodeURIComponent(cuerpo), 'el data URI no se puede descodificar');
    }
  }
});

/**
 * Un canvas de mentira que apunta todo lo que se le pide.
 *
 * No dibuja: acumula una huella de las llamadas y de los estilos, que es lo que
 * permite comparar dos fotogramas sin un navegador. Alcanza para los dos fondos
 * de abajo, que son degradados y caminos; un fondo con `getImageData` o con
 * fotografía necesitaría más.
 */
const canvasDeMentira = (w, h) => {
  const huella = [];
  // Se redondea A PROPÓSITO, y también dentro de las cadenas: un `rgba(…)` con
  // un alfa que difiere en el decimoquinto decimal no es un salto, es coma
  // flotante — `Math.cos(4 * Math.PI)` no da exactamente 1 porque `4 * Math.PI`
  // no es exactamente 4π. Cuatro decimales quedan muy por debajo de 1/255, que
  // es lo que distingue un canal de 8 bits: lo que este test busca es un salto
  // que se VEA, no uno que sólo exista en el número.
  const n = (v) =>
    typeof v === 'number'
      ? Math.round(v * 10000) / 10000
      : String(v).replace(/\d+\.\d+/g, (d) => String(Math.round(Number(d) * 10000) / 10000));
  const apunta =
    (nombre, devuelve) =>
    (...args) => {
      huella.push(`${nombre}(${args.map(n).join(',')})`);
      return devuelve ? devuelve() : undefined;
    };
  const degradado = () => ({ addColorStop: apunta('stop') });
  const ctx = {
    canvas: { width: w, height: h },
    createLinearGradient: apunta('linear', degradado),
    createRadialGradient: apunta('radial', degradado),
    measureText: (s) => ({ width: String(s).length * 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  for (const m of [
    'fillRect', 'clearRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'arc', 'arcTo',
    'quadraticCurveTo', 'bezierCurveTo', 'ellipse', 'rect', 'roundRect',
    'closePath', 'fill', 'stroke', 'save', 'restore', 'translate', 'scale', 'rotate',
    'clip', 'setTransform', 'resetTransform', 'drawImage', 'fillText', 'strokeText', 'putImageData',
  ]) {
    ctx[m] = apunta(m);
  }
  // Los estilos cuentan tanto como la geometría: una capa que cambia de alfa
  // entre el primer fotograma y el último salta igual que una que se mueve.
  for (const prop of ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'lineCap', 'lineJoin', 'font', 'textAlign', 'textBaseline', 'filter', 'shadowColor', 'shadowBlur']) {
    let valor;
    Object.defineProperty(ctx, prop, {
      get: () => valor,
      set: (v) => {
        valor = v;
        huella.push(`${prop}=${n(v)}`);
      },
    });
  }
  return { getContext: () => ctx, width: w, height: h, huella };
};

test('el bucle del vídeo cierra: el último fotograma empalma con el primero', () => {
  // `MediaRecorder` graba diez segundos y WhatsApp los repite, así que lo que no
  // empalme se ve EN CADA VUELTA. Y no da ningún error: el clip se genera igual.
  //
  // El fallo típico es una guarda que hace de `t = 0` un caso especial —se pone
  // para que la imagen fija salga quieta— y deja el último fotograma con el
  // movimiento a medias. Le pasó al titileo del desierto, donde el cielo entero
  // parpadeaba una vez por vuelta.
  //
  // `nebula`, `clouds` y `mist` NO están en esta lista y es a sabiendas: les
  // pasa lo mismo desde antes de que existiera este test, y arreglarlos cambia
  // el aspecto de tres fondos que ya están en producción. Queda apuntado en
  // CLAUDE.md; esto impide que el próximo fondo nazca con el mismo defecto.
  for (const key of ['shore', 'desert']) {
    const fotograma = (t) => {
      const c = canvasDeMentira(540, 960);
      drawVerseImage(c, {
        text: 'Text de probă pentru fundal',
        reference: 'Ioan 3:16',
        versionName: 'VDC',
        formatKey: 'story',
        backgroundKey: key,
        t,
      });
      return c.huella.join('|');
    };
    const primero = fotograma(0);
    assert.ok(primero.length > 500, `${key}: el canvas de mentira no ha recogido el dibujo`);
    assert.equal(primero, fotograma(1), `${key}: el bucle del vídeo salta al repetirse`);
    assert.notEqual(primero, fotograma(0.5), `${key}: el fondo no se mueve, el vídeo sería una foto`);
  }
});

test('la imagen compartida es exactamente el primer fotograma del vídeo', () => {
  // `t` sólo lo pasa el vídeo. Sin él —que es el camino de siempre, el del PNG—
  // el dibujo tiene que ser idéntico al de `t = 0`, o la imagen y el clip del
  // mismo versículo saldrían distintos y parecería un fallo del fondo.
  for (const key of ['shore', 'desert']) {
    const dibujar = (opts) => {
      const c = canvasDeMentira(540, 960);
      drawVerseImage(c, {
        text: 'Text de probă pentru fundal',
        reference: 'Ioan 3:16',
        versionName: 'VDC',
        formatKey: 'story',
        backgroundKey: key,
        ...opts,
      });
      return c.huella.join('|');
    };
    assert.equal(dibujar({}), dibujar({ t: 0 }), `${key}: la imagen fija no es el fotograma cero`);
  }
});

test('las diez estrellas de Orión caben en los dos formatos', () => {
  // Una estrella fuera del lienzo no da ningún error: simplemente no se pinta.
  // Y la primera que se iría es Rigel, que es la más brillante y la que ancla
  // la figura — ya pasó con el encuadre desplazado a la derecha, donde quedaba
  // a cuatro píxeles del borde. El margen pedido es holgado a propósito: las
  // brillantes llevan halo y puntas de difracción, que ocupan más que el punto.
  for (const f of IMAGE_FORMATS) {
    for (const e of posicionesDeOrion(f.width, f.height)) {
      const margen = Math.min(e.px, f.width - e.px, e.py, f.height - e.py);
      assert.ok(margen > 24, `${f.key}: una estrella de magnitud ${e.mag} se sale (margen ${Math.round(margen)}px)`);
    }
  }
});

test('el cinturón de Orión se queda en el tercio de arriba', () => {
  // Es la razón de ser de `ORION_CY`, y el invariante NO es «por encima del
  // texto»: la caja del texto arranca en 0,27h y el cinturón cae en 0,30-0,36h,
  // así que formalmente está dentro. Lo que lo salva es que el texto se centra
  // DENTRO de su caja, y con las cuatro a seis líneas de un versículo normal
  // empieza más abajo. Un versículo muy largo sí lo tapará, y se acepta.
  //
  // Lo que se protege aquí es lo que de verdad lo rompía: tener el cinturón a
  // media altura, donde hay texto con cualquier longitud. Centrado —que es
  // donde estaba— caía en 0,46h y Orión dejaba de reconocerse, porque el resto
  // de la figura puede quedar detrás pero el cinturón es LA señal.
  const alto = 1920;
  const cinturon = posicionesDeOrion(1080, alto).filter((e) => [2.23, 1.69, 1.77].includes(e.mag));
  assert.equal(cinturon.length, 3, 'el cinturón ya no son tres estrellas');
  for (const e of cinturon) {
    assert.ok(e.py < alto * 0.4, `el cinturón ha bajado al centro (${(e.py / alto).toFixed(3)}h)`);
  }
});
