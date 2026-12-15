// Documento de preparación, recuento y generación de la schiță.
//
// Por qué importa cubrirlo: si `normalizeContent` deja de completar un campo,
// la pantalla de preparación revienta con el trabajo del predicador dentro; y
// si la generación de la schiță pierde un punto, él lo descubre en el púlpito.

globalThis.crypto ??= (await import('node:crypto')).webcrypto;

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STEPS,
  alternarMarca,
  alternarSubtitulo,
  bloquesDe,
  citasDe,
  clavesATexto,
  textoAClaves,
  collectReferences,
  countWords,
  etiquetaDeReferencia,
  emptyContent,
  estimatedMinutes,
  generateOutline,
  insertarCita,
  marcadas,
  movePoint,
  newPoint,
  newSubpoint,
  quitarMarcas,
  normalizeContent,
  normalizeOutline,
  outlineWordCount,
  segmentarTexto,
  sermonWordCount,
  stepCompletion,
  subtituloDe,
} from '../src/services/sermon-content.service.js';

// ── Forma del documento ─────────────────────────────────

test('los pasos son los siete previstos y en orden', () => {
  // 'intro' NO es un paso: se escribe dentro de 'development', en la misma
  // pantalla y antes de los puntos. Sigue yendo antes que ellos —al revés de
  // lo que enseña el curso, que la deja para el final— pero sin pantalla
  // propia. Ver la nota de STEPS.
  assert.deepEqual(STEPS, ['text', 'observation', 'context', 'idea', 'structure', 'development', 'final']);
  assert.ok(!STEPS.includes('intro'), 'la introducción dejó de ser un paso');
});

test('el documento vacío trae todas las claves', () => {
  const c = emptyContent();
  // `intro` y `diagram` siguen en el documento aunque no tengan paso propio:
  // lo que cambió es dónde se editan, no lo que se guarda.
  for (const clave of ['marks', 'observation', 'context', 'idea', 'structure', 'development', 'intro', 'diagram', 'conclusion']) {
    assert.ok(clave in c, `falta ${clave}`);
  }
});

test('normalizeContent completa lo que falte sin perder lo que hay', () => {
  // Un documento guardado por una versión anterior de la app.
  const viejo = { idea: { central: 'Auzirea și împlinirea' }, intro: 'Două case' };
  const c = normalizeContent(viejo);

  assert.equal(c.idea.central, 'Auzirea și împlinirea', 'no debe perder lo escrito');
  assert.equal(c.idea.purpose, '', 'lo que falta se completa vacío');
  assert.deepEqual(c.structure, [], 'y los arrays también');
  assert.equal(c.intro, 'Două case');
});

test('normalizeContent aguanta basura sin reventar', () => {
  for (const entrada of [null, undefined, '', 'no soy json', '{roto', 42, []]) {
    const c = normalizeContent(entrada);
    assert.ok(Array.isArray(c.structure), `falló con ${JSON.stringify(entrada)}`);
    assert.equal(typeof c.idea.central, 'string');
  }
});

test('normalizeContent acepta el JSON tal como se guarda', () => {
  const original = { ...emptyContent(), intro: 'Text' };
  const c = normalizeContent(JSON.stringify(original));
  assert.equal(c.intro, 'Text');
});

// ── Progreso ────────────────────────────────────────────

test('stepCompletion marca sólo lo que tiene algo escrito', () => {
  const c = emptyContent();
  let hecho = stepCompletion(c);
  assert.equal(Object.values(hecho).every((v) => v === false), true, 'un documento vacío no tiene nada hecho');

  c.idea.central = 'Ceva';
  c.structure.push(newPoint('Omul înțelept'));
  hecho = stepCompletion(c);
  assert.equal(hecho.idea, true);
  assert.equal(hecho.structure, true);
  assert.equal(hecho.observation, false);
});

test('los espacios en blanco no cuentan como progreso', () => {
  const c = emptyContent();
  c.observation.repeats = '   ';
  assert.equal(stepCompletion(c).observation, false);
});

test('intro y final son pasos independientes: uno no completa el otro', () => {
  // Antes eran el mismo paso (FINALIZARE); separarlos y que uno diera por
  // hecho al otro habría sido peor que no separarlos.
  const c = emptyContent();
  c.intro = 'Toți trecem prin încercări.';
  let hecho = stepCompletion(c);
  assert.equal(hecho.intro, true);
  assert.equal(hecho.final, false, 'la introducción no debe marcar la conclusión como hecha');

  const c2 = emptyContent();
  c2.conclusion = 'Bucurați-vă.';
  hecho = stepCompletion(c2);
  assert.equal(hecho.final, true);
  assert.equal(hecho.intro, false);
});

// ── Estructura ──────────────────────────────────────────

test('los puntos y subpuntos reciben identificadores únicos', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newPoint().id));
  assert.equal(ids.size, 200);
  assert.ok(newPoint().id.startsWith('p_'));
  assert.ok(newSubpoint().id.startsWith('s_'));
});

test('movePoint reordena sin tocar el array original', () => {
  const original = [newPoint('A'), newPoint('B'), newPoint('C')];
  const movido = movePoint(original, 0, 1);
  assert.equal(movido[0].title, 'B');
  assert.equal(movido[1].title, 'A');
  assert.equal(original[0].title, 'A', 'el original no debe mutar');
});

test('movePoint no se sale por los extremos', () => {
  const l = [newPoint('A'), newPoint('B')];
  assert.equal(movePoint(l, 0, -1), l, 'subir el primero no hace nada');
  assert.equal(movePoint(l, 1, 1), l, 'bajar el último tampoco');
});

// ── Recuento ────────────────────────────────────────────

test('countWords cuenta palabras, no espacios', () => {
  assert.equal(countWords('una dos tres'), 3);
  assert.equal(countWords('  una   dos  '), 2);
  assert.equal(countWords(''), 0);
  assert.equal(countWords(null), 0);
});

test('el recuento suma todo lo que se predica', () => {
  const c = emptyContent();
  c.intro = 'una dos tres';           // 3
  c.conclusion = 'cuatro cinco';       // 2
  const p = newPoint('seis siete');    // 2
  c.structure.push(p);
  c.development[p.id] = { explain: 'ocho', illustrate: 'nueve diez', apply: '' }; // 3

  assert.equal(sermonWordCount(c), 10);
});

test('el recuento no cuenta lo que no se predica', () => {
  const c = emptyContent();
  // La observación y el contexto son notas de estudio: no se leen en el púlpito.
  c.observation.repeats = 'esto no se predica en voz alta jamás';
  c.context.historical = 'ni esto tampoco';
  assert.equal(sermonWordCount(c), 0);
});

test('la estimación de minutos usa el ritmo de la especificación', () => {
  // 1.927 palabras ≈ 29 minutos, que es la referencia del documento original.
  assert.equal(estimatedMinutes(1927), 29);
  assert.equal(estimatedMinutes(0), 1, 'nunca menos de un minuto');
});

// ── Schiță ──────────────────────────────────────────────

test('la schiță se genera desde la estructura ya escrita', () => {
  const c = emptyContent();
  c.idea.central = 'Auzirea plus împlinirea';
  c.idea.purpose = 'Să pună în practică ce aud';
  const p1 = newPoint('Omul înțelept ascultă');
  const p2 = newPoint('Furtuna descoperă temelia');
  c.structure.push(p1, p2);
  c.development[p1.id] = { explain: 'Aude. Face.', illustrate: 'Două case', apply: '' };

  const o = generateOutline(c);
  assert.equal(o.idea, 'Auzirea plus împlinirea');
  assert.equal(o.points.length, 2, 'no debe perder ningún punto');
  assert.equal(o.points[0].title, 'OMUL ÎNȚELEPT ASCULTĂ', 'los títulos van en mayúsculas para el púlpito');
  // Seis palabras: justo el suelo de `PALABRAS_MINIMAS`, así que sale ENTERA y
  // sin puntos suspensivos. Es la excepción declarada a la regla del recorte —
  // una frase de seis palabras ya es un apunte, y dejarla en cinco no ahorra
  // renglón ninguno. Con el suelo en cuatro salía «Să pună în practică…», que es
  // exactamente lo que el propietario pidió corregir el 14 dic 2026: «necesito
  // más palabras en las frases cortas para que capte sentido».
  assert.equal(o.application, 'Să pună în practică ce aud');
});

test('la schiță de una predicación real cabe en el púlpito', () => {
  // Es su razón de ser: 1.500-2.500 palabras de predicación frente a 150-250 de
  // schiță. Se construye una predicación de tamaño realista, porque con una
  // muestra de treinta palabras el ratio no dice nada: los recortes de
  // `claves()` son topes absolutos, no porcentajes.
  const parrafo = (n) => Array.from({ length: n }, (_, i) => `palabra${i}`).join(' ') + '.';

  const c = emptyContent();
  c.intro = `${parrafo(60)} ${parrafo(60)} ${parrafo(60)}`;
  c.conclusion = `${parrafo(50)} ${parrafo(50)}`;
  c.idea.central = 'Auzirea plus împlinirea';
  c.idea.purpose = parrafo(40);

  for (let i = 0; i < 3; i++) {
    const p = newPoint(`Punctul ${i + 1}`);
    p.subpoints = [newSubpoint('Subpunct unu'), newSubpoint('Subpunct doi')];
    c.structure.push(p);
    c.development[p.id] = {
      explain: `${parrafo(120)} ${parrafo(120)}`,
      illustrate: parrafo(100),
      apply: parrafo(80),
    };
  }

  const palabrasPredica = sermonWordCount(c);
  const palabrasSchita = outlineWordCount(generateOutline(c));

  assert.ok(palabrasPredica > 1500, `la muestra debería ser realista, son ${palabrasPredica} palabras`);
  assert.ok(
    palabrasSchita <= 250,
    `la schiță se ha ido de largo: ${palabrasSchita} palabras (el tope del púlpito son ~250)`,
  );
  assert.ok(
    palabrasSchita < palabrasPredica / 8,
    `la schiță (${palabrasSchita}) debería ser una fracción de la predicación (${palabrasPredica})`,
  );
});

test('el recuento de la schiță cuenta lo que se LEE, no la sintaxis', () => {
  // Mide sobre el texto limpio, igual que `sermonWordCount`. Contando la
  // cadena cruda, un rótulo sumaba una palabra de más (el `##` suelto) y una
  // cita una de menos, porque `3:16|Fiindcă` no tiene espacio en medio y
  // cuenta como un solo token. Con setenta claves la cuenta se va lo bastante
  // como para que el predicador no se fíe de ella.
  const soloClave = (k) => outlineWordCount({ points: [{ id: 'p', title: '', keywords: [k], refs: [] }] });

  assert.equal(soloClave('{{Ioan 3:16|Fiindcă atât de mult a iubit}}'), 8);
  assert.equal(soloClave('## ZIDIREA CASEI'), 2);
  assert.equal(soloClave('Aceasta este o *frază* normală'), 5);
});

test('un propósito largo no se cuela entero en la schiță', () => {
  // El propósito se escribe con calma en el estudio y puede ocupar un párrafo.
  // Volcarlo tal cual convertiría la schiță en el resumen largo que no debe ser.
  //
  // El tope se mide en CARACTERES y no en palabras desde el 14 dic 2026: lo que
  // hay que llenar es un renglón impreso, y ocho palabras cortas y ocho largas
  // no ocupan lo mismo. Ésta es la frase más larga de su grupo —es la única— así
  // que le toca el renglón entero, que son los ~64 caracteres de la columna.
  const c = emptyContent();
  c.idea.purpose = 'Quiero que el oyente entienda que la obediencia no es opcional, que la crea de verdad en su corazón, y que actúe en consecuencia toda la semana.';
  const o = generateOutline(c);
  assert.ok(
    o.application.length <= 66 && o.application.endsWith('…'),
    `la aplicación debería caber en un renglón y avisar del corte: "${o.application}"`,
  );
});

test('la schiță recorta las frases largas, y deja enteras las que caben en un renglón', () => {
  const linea = (intro) => generateOutline(Object.assign(emptyContent(), { intro })).intro[0];

  // Una frase de más de un renglón se recorta: en el atril es una guía, no un
  // texto para leer.
  const larga = linea(
    'Esta es una frase con bastantes más de seis palabras seguidas que no cabe de ninguna manera en un renglón impreso de la cartilla',
  );
  assert.ok(larga.endsWith('…'), `debería recortarse: ${larga}`);

  // Pero una que ya cabe en el renglón sale ENTERA desde el 15 dic 2026:
  // recortarla gasta exactamente el mismo papel —la misma línea impresa— y
  // cuesta el final de la idea. Se vio sobre el PDF de una predicación
  // publicada, donde la tesis del sermón se quedaba a tres palabras del final.
  const justa = 'Esta es una frase con bastantes más de seis palabras seguidas';
  assert.ok(justa.length < 64, 'el fixture tiene que caber en un renglón');
  assert.equal(linea(justa), justa);
});

test('generar la schiță de un documento vacío no revienta', () => {
  const o = generateOutline(emptyContent());
  assert.deepEqual(o.points, []);
  assert.equal(o.idea, '');
});

test('normalizeOutline aguanta basura', () => {
  for (const entrada of [null, '{roto', 42, 'texto']) {
    const o = normalizeOutline(entrada);
    assert.ok(Array.isArray(o.points), `falló con ${JSON.stringify(entrada)}`);
  }
});

// ── Referencias ─────────────────────────────────────────

test('se recogen todas las referencias citadas, sin repetir', () => {
  // Es lo que hay que dejar disponible sin conexión antes de subir al púlpito.
  const c = emptyContent();
  const p = newPoint('Punct');
  p.refs = [{ book: 58, chapter: 1, verse: 22, label: 'Iacov 1:22' }];
  c.structure.push(p);
  c.development[p.id] = {
    explain: '', illustrate: '', apply: '',
    refs: [
      { book: 58, chapter: 1, verse: 22, label: 'Iacov 1:22' }, // repetida
      { book: 39, chapter: 7, verse: 24, label: 'Matei 7:24' },
    ],
  };

  const refs = collectReferences(c);
  assert.equal(refs.length, 2, 'la repetida no debe contarse dos veces');
});

test('collectReferences ignora referencias mal formadas', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  p.refs = [null, {}, { chapter: 1 }, { book: 0, chapter: 1, verse: 1, label: 'Geneza 1:1' }];
  c.structure.push(p);
  const refs = collectReferences(c);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].book, 0, 'Génesis es el libro 0: un índice falsy no debe descartarse');
});

// ── Palabras marcadas a mano para la schiță ─────────────
//
// El corte automático adivina, y adivinar sobre el texto de una predicación
// sale mal: se queda con el principio de la frase, que casi nunca es lo que el
// predicador quiere ver desde el atril. Lo que marca con asteriscos manda.

test('marcadas saca las expresiones entre asteriscos, en orden', () => {
  const t = 'Dumnezeu nu cere *o credință perfectă*, ci *o credință care ascultă*.';
  assert.deepEqual(marcadas(t), ['o credință perfectă', 'o credință care ascultă']);
});

test('marcadas ignora asteriscos sueltos y marcas vacías', () => {
  // Un asterisco sin pareja es texto normal, no una marca a medias.
  assert.deepEqual(marcadas('esto * no marca nada'), []);
  assert.deepEqual(marcadas('ni ** esto'), []);
  assert.deepEqual(marcadas('ni *   * esto'), []);
});

test('una marca no cruza el salto de línea', () => {
  // Si lo hiciera, un asterisco olvidado se tragaría el resto del documento.
  assert.deepEqual(marcadas('empieza *aquí\ny sigue* abajo'), []);
});

test('quitarMarcas devuelve el texto limpio para leerlo', () => {
  assert.equal(quitarMarcas('la *fe* que *obedece*'), 'la fe que obedece');
  assert.equal(quitarMarcas(''), '');
  assert.equal(quitarMarcas(null), '');
});

// ── Citas en línea ────────────────────────────────────────
//
// Distinto de la marca con asteriscos: aquí no se destaca una palabra, se
// mete el VERSÍCULO ENTERO dentro del párrafo, en el sitio exacto donde se va
// a leer. Cubrir esto importa porque es justo la clase de fallo que no se ve
// hasta que se abre el PDF: si `quitarMarcas` no supiera de la sintaxis nueva,
// `{{Ioan 3:16|texto}}` se colaría tal cual en el documento impreso.

test('insertarCita mete la referencia y el versículo en el cursor', () => {
  const r = insertarCita('Textul spune că ', 16, 16, { label: 'Ioan 3:16', text: 'Fiindcă atât de mult a iubit Dumnezeu lumea…' });
  assert.equal(r.texto, 'Textul spune că {{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea…}}');
  assert.equal(r.cursor, r.texto.length, 'el cursor queda al final de lo insertado');
});

test('insertarCita sustituye la selección en vez de sumarse a ella', () => {
  // «la cita» ocupa los índices 9..16 de la frase de abajo.
  const r = insertarCita('pon aquí la cita después', 9, 16, { label: 'X 1:1', text: 'texto' });
  assert.equal(r.texto, 'pon aquí {{X 1:1|texto}} después');
});

test('quitarMarcas aplana una cita en línea a "referencia: versículo"', () => {
  const t = 'Textul spune că {{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea}}, și asta schimbă totul.';
  assert.equal(
    quitarMarcas(t),
    'Textul spune că Ioan 3:16: Fiindcă atât de mult a iubit Dumnezeu lumea, și asta schimbă totul.',
  );
});

// ── La tercera sintaxis: el subtítulo del predicador ────
//
// `## Zidirea casei` al principio de una línea. Es de LÍNEA y no de
// delimitadores, así que no puede chocar con `*marca*` ni con `{{cita}}`.

test('subtituloDe reconoce el rótulo y exige el espacio detrás', () => {
  assert.equal(subtituloDe('## Zidirea casei'), 'Zidirea casei');
  assert.equal(subtituloDe('   ###  Terminarea casei  '), 'Terminarea casei');
  // Sin espacio no es un rótulo: «#1 problema» es texto normal.
  assert.equal(subtituloDe('#1 problema'), '');
  assert.equal(subtituloDe('texto ## en medio'), '');
  assert.equal(subtituloDe('##'), '');
});

test('quitarMarcas no deja escapar la almohadilla en ningún caso', () => {
  // El gemelo del test de las llaves: la tercera sintaxis nace con la misma
  // red que las otras dos. Si un `##` llega a pantalla, es la trampa 33 otra
  // vez — y la vez anterior se vio en una predicación ya publicada.
  const t = 'Primul rând.\n## Zidirea casei\nAl doilea rând cu *marcaj* și {{Rom 8:28|text}}.';
  const limpio = quitarMarcas(t);
  assert.ok(!limpio.includes('#'), `se coló una almohadilla: ${limpio}`);
  assert.ok(limpio.includes('Zidirea casei'), 'el texto del rótulo tiene que quedarse');
  assert.ok(!limpio.includes('*') && !limpio.includes('{{'), limpio);
});

test('bloquesDe parte por línea en blanco y conserva el salto simple', () => {
  // Es la respuesta a «no tengo cómo poner párrafo nuevo»: la línea en blanco
  // deja de imprimirse como un renglón vacío y pasa a ser un párrafo.
  const bloques = bloquesDe('Primul paragraf.\ncu salt simplu\n\nAl doilea paragraf.');
  assert.deepEqual(bloques, [
    { tipo: 'parrafo', texto: 'Primul paragraf.\ncu salt simplu' },
    { tipo: 'parrafo', texto: 'Al doilea paragraf.' },
  ]);
});

test('un subtítulo a media línea parte el párrafo en dos', () => {
  const bloques = bloquesDe('Antes.\n## Zidirea casei\nDespués.');
  assert.deepEqual(bloques, [
    { tipo: 'parrafo', texto: 'Antes.' },
    { tipo: 'subtitulo', texto: 'Zidirea casei' },
    { tipo: 'parrafo', texto: 'Después.' },
  ]);
});

test('una cita en mitad de la frase se queda EN LÍNEA; sola en su línea sale a bloque', () => {
  // Sacar a bloque una cita que está entre comas dejaría el resto de la frase
  // huérfano en un párrafo que empieza por «, y asta…».
  const enMedio = bloquesDe('Textul spune că {{Ioan 3:16|Dumnezeu a iubit lumea}}, și asta schimbă tot.');
  assert.deepEqual(enMedio, [
    { tipo: 'parrafo', texto: 'Textul spune că {{Ioan 3:16|Dumnezeu a iubit lumea}}, și asta schimbă tot.' },
  ]);

  const sola = bloquesDe('{{Ioan 3:16|Dumnezeu a iubit lumea}}');
  assert.deepEqual(sola, [{ tipo: 'cita', label: 'Ioan 3:16', texto: 'Dumnezeu a iubit lumea' }]);
});

test('el punto que cierra la frase se queda pegado al versículo', () => {
  // «Domnul spune: {{…}}.» es como se escribe casi siempre. El punto suelto no
  // puede abrir un párrafo nuevo con un carácter dentro.
  const bloques = bloquesDe('Domnul spune: {{Ioan 3:16|Dumnezeu a iubit lumea}}.');
  assert.deepEqual(bloques, [
    { tipo: 'parrafo', texto: 'Domnul spune:' },
    { tipo: 'cita', label: 'Ioan 3:16', texto: 'Dumnezeu a iubit lumea.' },
  ]);
});

test('alternarSubtitulo pone y quita sobre la línea del cursor', () => {
  const texto = 'una\nTerminarea casei\ntres';
  const puesto = alternarSubtitulo(texto, 6, 6); // cursor dentro de la 2ª línea
  assert.equal(puesto.texto, 'una\n## Terminarea casei\ntres');
  assert.equal(puesto.texto.slice(puesto.desde, puesto.hasta), '## Terminarea casei');

  // El mismo botón quita, y el texto vuelve a estar exactamente como estaba.
  assert.equal(alternarSubtitulo(puesto.texto, 6, 6).texto, texto);
});

test('un subtítulo entra en la schiță CONSERVANDO el marcador de rótulo', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = { explain: '## Zidirea casei\nPrima frază.', illustrate: '', apply: '', refs: [] };

  const [clave, frase] = generateOutline(c).points[0].keywords;
  // En mayúsculas y CON su `##` desde el 2 nov 2026. Antes se convertía en una
  // marca entera (`*ZIDIREA CASEI*`) y entonces era indistinguible de una
  // frase marcada: quien la pintaba le ponía el guion de un elemento más de la
  // lista. Con el marcador, el que imprime sabe que es un rótulo y lo saca sin
  // guion, que es justo lo que pidió el propietario.
  assert.equal(clave, '## ZIDIREA CASEI');
  assert.equal(frase, 'Prima frază');
  // Y el marcador NO llega nunca al papel: lo quita quien lo pinta.
  assert.equal(quitarMarcas(clave), 'ZIDIREA CASEI');
});

test('un subtítulo con una marca dentro no imprime los asteriscos', () => {
  // Marcar una palabra y convertir después esa línea en subtítulo es un gesto
  // de lo más normal, y dejaba `ZIDIREA *CASEI*` en el papel y
  // `*ZIDIREA *CASEI**` —asteriscos impares— en la schiță, que en el púlpito
  // se traga en negrita el resto de la línea.
  assert.deepEqual(bloquesDe('## Zidirea *casei*'), [{ tipo: 'subtitulo', texto: 'Zidirea casei' }]);

  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = { explain: '## Zidirea *casei*', illustrate: '', apply: '', refs: [] };
  assert.deepEqual(generateOutline(c).points[0].keywords, ['## ZIDIREA CASEI']);

  // Pero el botón de la interfaz NO le toca el marcado al predicador: lo que
  // quita es la almohadilla y nada más.
  assert.equal(subtituloDe('## Zidirea *casei*'), 'Zidirea *casei*');
});

test('una marca que envuelve una cita no deja las llaves a la vista', () => {
  // Se selecciona una frase entera que ya llevaba un versículo insertado y se
  // pulsa «Marchează». La cita tiene que seguir siendo una cita dentro de la
  // negrita, no un trozo de sintaxis.
  const seg = segmentarTexto('*Domnul spune {{Ioan 3:16|Dumnezeu a iubit}} si noi ascultam*');
  assert.ok(!seg.some((s) => s.texto.includes('{{') || s.texto.includes('|')), JSON.stringify(seg));
  assert.ok(seg.some((s) => s.texto === 'Ioan 3:16 ' && s.cita && s.bold));
  assert.ok(seg.some((s) => s.texto === 'Dumnezeu a iubit' && s.italica));
  assert.ok(seg.every((s) => s.bold || s.cita), 'todo lo demás va en negrita, que es lo que se marcó');
});

test('una marca que se traga el punto final no parte los asteriscos', () => {
  // Marcar una frase entera con el ratón se lleva el punto dentro. Partiendo
  // por puntos a ciegas quedaba `*Dumnezeu zidește casa` por un lado —marca
  // sin cerrar— y la frase siguiente por otro.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: '*Dumnezeu zidește casa.* Omul doar ascultă.',
    illustrate: '', apply: '', refs: [],
  };

  const claves = generateOutline(c).points[0].keywords;
  assert.deepEqual(claves, ['*Dumnezeu zidește casa.*', 'Omul doar ascultă']);
  for (const k of claves) {
    assert.equal((k.match(/\*/g) || []).length % 2, 0, `asteriscos impares en «${k}»`);
  }
});

test('quitarMarcas no deja escapar la sintaxis de llaves en ningún caso', () => {
  const t = 'Uno *marcado* y otro {{Rom 8:28|texto}} en la misma frase.';
  const limpio = quitarMarcas(t);
  assert.ok(!limpio.includes('{{') && !limpio.includes('}}'), `se coló la sintaxis: ${limpio}`);
  assert.ok(!limpio.includes('*'), `se coló un asterisco: ${limpio}`);
});

test('segmentarTexto separa negrita (marca) y cursiva (cita) del resto', () => {
  const t = 'Antes *destacado* y luego {{Ioan 3:16|Dumnezeu a iubit lumea}} y fin.';
  const seg = segmentarTexto(t);
  assert.deepEqual(seg, [
    { texto: 'Antes ' },
    { texto: 'destacado', bold: true },
    { texto: ' y luego ' },
    { texto: 'Ioan 3:16 ', bold: true, cita: true },
    { texto: 'Dumnezeu a iubit lumea', italica: true, cita: true },
    { texto: ' y fin.' },
  ]);
});

test('segmentarTexto sobre texto plano devuelve un único segmento', () => {
  assert.deepEqual(segmentarTexto('nada especial aquí'), [{ texto: 'nada especial aquí' }]);
  assert.deepEqual(segmentarTexto(''), [{ texto: '' }]);
});

test('una cita en línea cuenta como palabras predicadas', () => {
  const c = emptyContent();
  const p = newPoint('Un punto');
  c.structure.push(p);
  c.development[p.id] = {
    explain: 'Textul spune că {{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea}}.',
    illustrate: '', apply: '', refs: [],
  };
  // El recuento de `sermonWordCount` opera sobre el texto en bruto (ver el
  // comentario del propio archivo): no debe dar menos que las palabras que
  // hay de verdad en la explicación completa.
  assert.ok(sermonWordCount(c) >= 8, 'la cita insertada no está contando como predicada');
});

// El 11 sep 2026 se cambió a propósito: antes, en cuanto había algo marcado
// en el desarrollo, la schiță enseñaba SÓLO lo marcado y tiraba el comienzo
// de la frase; el predicador quiere las dos cosas — el arranque para
// situarse, y lo marcado para no perder el matiz — así que van juntas en la
// misma línea, y los asteriscos de lo marcado SÍ llegan a `keywords` (antes
// se prohibía expresamente). Lo pintan `TextoFormateado` y `runsDeTexto`
// (PDF) en negrita; no son texto plano suelto en ningún sitio.
test('la schiță combina el comienzo de la frase con lo marcado, no uno u otro', () => {
  const c = emptyContent();
  const p = newPoint('Omul înțelept');
  c.structure.push(p);
  c.development[p.id] = {
    explain: 'Una primera frase larga que el corte automático cogería entera. Pero lo que importa es *la roca*.',
    illustrate: '', apply: '', refs: [],
  };

  const o = generateOutline(c);
  // La regla del 14 dic 2026: sin nada marcado, la frase se recorta a la parte
  // del renglón que le toca por su longitud; con algo marcado, tres palabras
  // PRINCIPALES de arranque más lo marcado.
  //
  // «lo» y «es» no cuentan como palabras de arranque —no sitúan la frase— pero
  // SÍ se imprimen: desde el 15 dic 2026 lo que sale es el trozo literal que
  // contiene las cinco principales, no las cinco principales sueltas. Antes
  // salía «Pero que importa *la roca*», que no es español. Y no lleva puntos
  // suspensivos delante de la marca porque no se ha dejado fuera ninguna
  // palabra principal: unos puntos que no tapan nada mandan al predicador a
  // buscar un texto que no existe.
  // La primera cabe en un renglón, así que sale entera (15 dic 2026).
  assert.deepEqual(o.points[0].keywords, [
    'Una primera frase larga que el corte automático cogería entera',
    'Pero lo que importa es *la roca*',
  ]);
});

test('una frase se recorta a la parte del renglón que le toca', () => {
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  // Ésta mide 50 caracteres, así que cabe en el renglón y sale entera: el techo
  // de `PORCION_MAXIMA` sólo manda a partir del renglón, porque por debajo
  // recortar no ahorra ni una línea impresa (15 dic 2026).
  assert.deepEqual(claves('Nouă cuvinte exacte are această frază de aici acum'), [
    'Nouă cuvinte exacte are această frază de aici acum',
  ]);

  // Por encima del renglón sí: ni la más larga de su grupo sale entera.
  const [pasada] = claves(
    'Nouă cuvinte exacte are această frază de aici acum și încă vreo câteva pe deasupra ca să treacă de un rând',
  );
  assert.ok(pasada.endsWith('…'), `pasado el renglón se recorta: ${pasada}`);

  // Dos frases en el mismo grupo, las dos por encima del renglón: la corta se
  // recorta MÁS, en proporción a lo que mide contra la larga. Es la regla 1 —
  // lo que se ve de cada línea dice de un vistazo cuánto texto hay debajo.
  const dos = claves(
    'Aceasta este fraza cea mai lungă din tot grupul și ocupă un rând întreg al cartonașului de la amvon, ' +
      'ba chiar mai mult decât atât, aproape două rânduri bune. ' +
      'Iar aceasta este ceva mai scurtă decât prima, dar tot nu încape într-un singur rând.',
  );
  assert.equal(dos.length, 2);
  assert.ok(dos[0].length > dos[1].length, `la larga debería enseñar más: ${JSON.stringify(dos)}`);
  assert.ok(dos.every((l) => l.endsWith('…')), 'las dos van recortadas');
});

test('una frase corta no se recorta hasta dejarla ilegible', () => {
  // El suelo de `PALABRAS_MINIMAS`: por debajo de cuatro palabras no hay nada
  // que resumir, y «Prima…» no es más breve que «Prima frază», es ilegible.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = { explain: 'Prima frază. A doua frază.', illustrate: '', apply: '', refs: [] };

  assert.deepEqual(generateOutline(c).points[0].keywords, ['Prima frază', 'A doua frază']);
});

test('una frase sin marcar es secundaria: con énfasis en el grupo, la corta no entra', () => {
  // La regla 3, y es la que más texto quita de la cartilla. La pidió el
  // propietario señalando una frase suya: «son frases secundarias que no
  // necesariamente las necesito en la schiță». Si él ha marcado dónde está lo
  // importante, una frase de apoyo sin marcar sobra en el atril.
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  const largaConMarca =
    'Poporul acesta a fost pregătit de Dumnezeu din vreme pentru a primi *Cuvântul întrupat* la plinirea vremii';
  const secundaria = 'Poporul evreu era un popor pregătit din timp';

  const con = claves(`${largaConMarca}. ${secundaria}.`);
  assert.equal(con.length, 1, `la secundaria debería quedarse fuera: ${JSON.stringify(con)}`);
  assert.ok(con[0].includes('*Cuvântul întrupat*'));

  // Pero sin una sola marca ni cita en todo el grupo, la regla NO se aplica: el
  // predicador no usa asteriscos y dejarle la schiță vacía es mucho peor que
  // dejársela larga.
  const sin = claves(`Prima frază lungă fără nicio marcă în tot grupul acesta. ${secundaria}.`);
  assert.equal(sin.length, 2, `sin énfasis entran las dos: ${JSON.stringify(sin)}`);
});

// ── Las reglas del 15 dic 2026, leídas de las predicaciones de producción ──
//
// «Quiero que revises las predicaciones de producción, interpretes el texto y
// establezcas reglas para las palabras cortas, las preposiciones, porque no
// quiero que se pierda el sentido.» Lo que sigue son esas reglas, cada una con
// el caso real que la motivó.

test('el rasero de «secundaria» se topa: una frase de renglón y medio no es de apoyo', () => {
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  // El caso real: en «Casa zidită pe stânca», que está PUBLICADA, un punto tenía
  // una frase de 250 caracteres y la regla 3 tiraba todo lo que no llegara a
  // 125 — o sea 23 de sus 28 frases, la tesis incluida. Medido sobre las cuatro
  // predicaciones de producción, se tiraba el 37,5 % y la más larga que llegó a
  // tirarse medía 189 caracteres.
  const monstruo =
    'Aceasta este fraza cea mai lungă a grupului și are nevoie de foarte multe cuvinte ' +
    'pentru a ajunge la lungimea pe care o avea fraza din predica publicată, care măsura ' +
    'două sute cincizeci de caractere și chiar ceva mai mult decât atât, exact ca fraza ' +
    'aceea care a dus la regula de față *marcat*';
  const tesis = 'Contrastul se află în aceste câteva cuvinte: face si nu face';

  assert.ok(monstruo.length > 240, 'el fixture tiene que ser de verdad muy largo');
  const con = claves(`${monstruo}. ${tesis}.`);
  assert.equal(con.length, 2, `la tesis no puede desaparecer: ${JSON.stringify(con)}`);

  // Lo que sí sigue siendo de apoyo es lo corto DE VERDAD: con el tope en
  // renglón y medio, lo más largo que puede tirarse son 47 caracteres.
  const corta = claves(`${monstruo}. Nicodim se întreba.`);
  assert.equal(corta.length, 1, `una frase de apunte sigue fuera: ${JSON.stringify(corta)}`);
});

test('una línea nunca termina en preposición, conjunción o artículo', () => {
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  // «Adevărata diferență NU se vede într-o…» y «…ca niste…»: la palabra que
  // anuncia algo, pegada a los puntos suspensivos, hace parecer que falta justo
  // una palabra ahí. Son líneas reales de producción.
  for (const frase of [
    'La fel si noi trebuie sa ne privim pe noi insine ca niste oameni care au primit o misiune pe durata vietii lor',
    'Acesta lucrare este una tainica si nu este facuta de oameni, dar este descoperita oamenilor lui Dumnezeu',
    'Cuvântul lui Dumnezeu se aseamănă cu planul unei case întocmit de cel mai bun Proiectant dintre toți',
  ]) {
    const [linea] = claves(`${frase}.`);
    assert.ok(linea.length < frase.length, `el fixture tiene que recortarse: ${linea}`);
    const ultima = linea
      .replace(/…$/, '')
      .split(/\s+/)
      .pop()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^\p{L}\p{N}]/gu, '');
    assert.ok(
      !['si', 'sa', 'ca', 'de', 'la', 'pe', 'cu', 'din', 'in', 'care', 'un', 'o', 'cel', 'mai', 'niste'].includes(
        ultima,
      ),
      `la línea no puede acabar en «${ultima}»: ${linea}`,
    );
  }
});

test('la bisagra de contraste enseña lo que la frase AFIRMA, no lo que descarta', () => {
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  // «No X, SINO Y» es la figura más repetida de estas predicaciones —52 de las
  // 280 frases de producción— y era la que peor quedaba: el recorte se lleva
  // siempre el principio, y el principio es justo la mitad que el predicador
  // está descartando. Esta frase salía como «Omul cu judecată nu este numit…».
  const [linea] = claves(
    'Omul cu judecată nu este numit înțelept pentru că știe mai multe despre construcții, ' +
      'ci pentru că răspunde corect la cuvintele lui Isus.',
  );
  assert.ok(linea.includes('ci'), `la bisagra tiene que salir: ${linea}`);
  assert.ok(linea.includes('răspunde'), `y con ella lo que afirma: ${linea}`);
  assert.ok(linea.startsWith('Omul cu judecată'), `sin perder lo que sitúa la frase: ${linea}`);

  // Una bisagra DÉBIL no basta por sí sola: «dar» sólo añade un contraste y no
  // esconde ninguna tesis detrás. Hace falta que lo de delante vaya negado.
  const [suave] = claves(
    'Auzirea este un privilegiu mare pentru toți cei care vin la casa Domnului, dar aduce și o responsabilitate.',
  );
  assert.ok(!suave.includes('…dar') && !suave.includes('… dar'), `sin negación no hay bisagra: ${suave}`);

  // Y si la bisagra va pegada al sujeto no se salta nada, así que no puede haber
  // puntos suspensivos: anunciarían un texto que no existe.
  const [pegada] = claves(
    'Omul duhovnicesc, dimpotrivă, poate să judece totul, şi el însuşi nu poate fi judecat de nimeni dintre oameni.',
  );
  assert.ok(pegada.startsWith('Omul duhovnicesc, dimpotrivă,'), `la coma se conserva: ${pegada}`);
  assert.ok(!pegada.slice(0, 32).includes('…'), `nada que anunciar, ningunos puntos: ${pegada}`);
});

test('el énfasis sin asteriscos también cuenta: MAYÚSCULAS, comillas y preguntas', () => {
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  // El predicador marca en mayúsculas y entrecomillando, no sólo con
  // asteriscos: contadas sobre las 280 frases de producción, 11 llevan una
  // palabra en mayúsculas y 26 un entrecomillado. Se reescriben como `*marca*`
  // para que las pinten igual el Modo Amvon, el PDF y la página pública, sin una
  // rama por consumidor.
  const [mayus] = claves('Construirea temeliei nu aduce aplauze pentru ca ea are loc in interior, unde este ZDROBIT EUL.');
  assert.ok(mayus.includes('*ZDROBIT EUL*'), `las mayúsculas son énfasis: ${mayus}`);

  const [comillas] = claves('Despre primul om, Isus spune "aude aceste cuvinte ale Mele si LE FACE" in text.');
  assert.ok(comillas.includes('*aude aceste cuvinte ale Mele si LE FACE*'), `el entrecomillado entero: ${comillas}`);
  assert.ok(!comillas.includes('"'), `y sin dejar comillas sueltas: ${comillas}`);

  // Una pregunta no se tira nunca por corta: la usa como subtítulo del punto.
  const conPregunta = claves(
    'Aceasta este fraza lunga a grupului care ocupa un rand intreg si ceva mai mult *marcat*. Ce suntem noi?',
  );
  assert.equal(conPregunta.length, 2, `la pregunta tiene que entrar: ${JSON.stringify(conPregunta)}`);

  // Pero donde el predicador YA ha marcado, no se le adivina nada más: él ya ha
  // dicho dónde está lo importante.
  const [suya] = claves('El este *obarsia intelepciunii* si de aceea trebuie sa fim GASITI credinciosi Lui mereu.');
  assert.ok(!suya.includes('*GASITI*'), `su marca manda: ${suya}`);
});

test('las palabras pequeñas de otro idioma no se comen el final de una frase rumana', () => {
  const claves = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords;
  };

  // La lista de funcionales es una sola para los cuatro idiomas, así que hay
  // colisiones: «sus» es posesivo en español y «arriba» en rumano, «el» es
  // artículo en español y «Él» en rumano. Las dos se quedaron fuera de la lista
  // — en una predicación cuyos tres puntos se titulan «EL ERA CUVÂNTUL», «EL ERA
  // VIAȚA» y «EL ERA LUMINA», recortar «El» es perder al sujeto del sermón.
  const [nastem] = claves(
    'Trebuie sa ne nastem de sus, sa experimentam reinoirea care o face El in viata noastra de zi cu zi.',
  );
  assert.ok(nastem.includes('de sus'), `«sus» es «arriba», no un posesivo: ${nastem}`);

  const [facut] = claves('Tot ceea ce vedem a fost facut de El, fiindca El este Cuvantul lui Dumnezeu in actiune.');
  assert.ok(/\bEl\b/.test(facut), `«El» no es el artículo español: ${facut}`);
});

test('varias marcas en una frase salen separadas, cada una con sus puntos', () => {
  // El propietario: «si en una frase marco varios textos en negrita, en el
  // resumen me los pones todos juntos y esto me confunde». Pegadas una detrás
  // de otra parecían una frase suya; con los puntos delante se ven como lo que
  // son, tres trozos sueltos de una frase.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain:
      'Dar pentru aceasta, noi pe *durata vietii* noastre va trebui sa *experimentam* innoirea, adica noua viata numita *Nasterea din Nou*.',
    illustrate: '', apply: '', refs: [],
  };

  // El arranque son cinco palabras principales desde el 14 dic 2026 y aquí sólo
  // hay cuatro («pe» es menuda), así que entran todas y la primera marca se queda
  // SIN puntos delante: no se ha dejado fuera nada que anunciar.
  //
  // Y el «pe» se imprime, aunque no cuente como principal: desde el 15 dic 2026
  // lo que sale es el trozo LITERAL de la frase, no sus palabras principales
  // sueltas. Antes salía «noi *durata vietii*», sin la preposición que las une.
  assert.deepEqual(generateOutline(c).points[0].keywords, [
    'Dar pentru aceasta, noi pe *durata vietii* …*experimentam* …*Nasterea din Nou*',
  ]);
});

test('entra CADA frase del campo, no las dos primeras', () => {
  // Antes el tope era dos frases de `explain` y una de `illustrate`/`apply`, y
  // el resto del desarrollo no llegaba al atril sin que nada lo avisara. El
  // propietario lo cambió el 2 nov 2026: entran todas.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: 'Prima. A doua. A treia. A patra.',
    illustrate: 'Una. Doua.',
    apply: 'Hai. Acum.',
    refs: [],
  };

  assert.deepEqual(generateOutline(c).points[0].keywords, [
    'Prima', 'A doua', 'A treia', 'A patra', 'Una', 'Doua', 'Hai', 'Acum',
  ]);
});

test('una marca más allá del recorte de palabras se añade igualmente', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  // La marca ("cuatro cinco seis siete") empieza dentro de las 5 primeras
  // palabras y termina después: el recorte tiene que alargarse para no
  // partirla por la mitad.
  c.development[p.id] = {
    explain: 'Uno dos tres *cuatro cinco seis siete* ocho.',
    illustrate: '', apply: '', refs: [],
  };

  const o = generateOutline(c);
  // El arranque son las palabras de ANTES de la marca, nunca las de dentro: si
  // se contaran desde el principio de la frase, «cuatro cinco» saldría dos
  // veces, una en el arranque y otra en negrita.
  //
  // Sin puntos suspensivos: las palabras de arranque son justo las que había
  // delante de la marca, así que no se ha dejado nada fuera. Y el «ocho» del
  // final entra porque la línea no llena el renglón: desde el 14 dic 2026 la
  // cola se añade mientras quepa, no sólo cuando la marca abre la frase.
  assert.deepEqual(o.points[0].keywords, ['Uno dos tres *cuatro cinco seis siete* ocho']);
});

test('sin nada marcado, la schiță sigue cortando como antes', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = { explain: 'Prima frază. A doua frază.', illustrate: '', apply: '', refs: [] };

  const o = generateOutline(c);
  assert.deepEqual(o.points[0].keywords, ['Prima frază', 'A doua frază']);
});

test('los subpuntos salen siempre, antes que el desarrollo del punto', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  p.subpoints = [newSubpoint('Ascultarea')];
  c.structure.push(p);
  c.development[p.id] = { explain: 'texto con *marca*', illustrate: '', apply: '', refs: [] };

  const o = generateOutline(c);
  assert.deepEqual(o.points[0].keywords, ['Ascultarea', 'texto con *marca*']);
});

// ── Citas insertadas en la schiță ────────────────────────

test('citasDe deja la cita COMO CITA, con la referencia y el arranque del versículo', () => {
  // Desde el 12 dic 2026 la cita no se mide en palabras sino en lo que cabe en
  // UN renglón impreso, referencia incluida (`CARACTERES_CITA`): va dos puntos
  // por debajo del resto, así que con ocho palabras fijas desperdiciaba media
  // línea. La coma de «lumea,» se va con el corte: «lumea,…» se lee como un
  // borrón. Y el «pe» del final también, desde el 14 dic 2026: una palabra de
  // dos letras colgando antes de los puntos hace parecer que falta justo una.
  //
  // Y sale con la sintaxis de cita, no como `*ref* texto`: es lo que hace que
  // la pinten con su barra vertical azul el Modo Amvon, el PDF de la schiță y
  // la pantalla, sin una rama por sitio.
  const t = 'Textul spune că {{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea, că a dat pe singurul Lui Fiu}}.';
  assert.deepEqual(citasDe(t), ['{{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea, că a dat…}}']);
});

test('el renglón de una cita no crece con la referencia: lo que sobra se recorta', () => {
  // Lo que se reparte es el renglón entero, así que una referencia larga deja
  // menos sitio para el versículo. Si no, «1 Corinteni 15:3-5» se derramaba a
  // una segunda línea y la cita gastaba el doble en un documento cuyas caras
  // van medidas al punto.
  const verso = 'Cuvântul lui Dumnezeu este viu şi lucrător, mai tăietor decât orice sabie cu două tăişuri';
  const [corta] = citasDe(`{{Ioan 1:1|${verso}}}`);
  const [larga] = citasDe(`{{Faptele Apostolilor 2:38|${verso}}}`);

  assert.ok(corta.length >= larga.length, `la referencia larga tiene que dejar menos texto: ${larga}`);
  // Y las dos líneas acaban midiendo casi lo mismo impresas.
  assert.ok(Math.abs(corta.length - larga.length) <= 10, `${corta}\n${larga}`);
});

test('citasDe no recorta un versículo ya corto', () => {
  assert.deepEqual(citasDe('{{Ioan 11:35|Isus a plâns}}'), ['{{Ioan 11:35|Isus a plâns}}']);
});

test('una cita sin texto no puede salir como cita, y cae a marca normal', () => {
  // `CITA` exige las DOS partes: `{{ref|}}` no empareja con nada y el renglón
  // se imprimiría con las llaves a la vista.
  assert.deepEqual(citasDe('{{Ioan 3:16|.}}'), ['*Ioan 3:16*']);
});

test('una cita insertada en el desarrollo llega a la schiță aunque no se marque nada', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: 'Textul spune că {{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea}}.',
    illustrate: '', apply: '', refs: [],
  };

  const o = generateOutline(c);
  // El punto final de la frase se queda pegado al versículo: la cita cierra la
  // línea, así que sale como bloque y ese punto no abre un párrafo nuevo con un
  // carácter dentro (ver `bloquesDe`).
  assert.ok(
    o.points[0].keywords.includes('{{Ioan 3:16|Fiindcă atât de mult a iubit Dumnezeu lumea.}}'),
    `la cita no llegó a la schiță: ${JSON.stringify(o.points[0].keywords)}`,
  );
});

test('una cita en la introducción o la conclusión también llega a la schiță', () => {
  const c = emptyContent();
  c.intro = 'Empezamos con {{Ioan 1:1|La început era Cuvântul}}.';
  c.conclusion = 'Terminamos con {{Apocalipsa 21:4|Dumnezeu va șterge orice lacrimă}}.';

  const o = generateOutline(c);
  assert.ok(o.intro.some((l) => l.startsWith('{{Ioan 1:1|')), JSON.stringify(o.intro));
  assert.ok(o.conclusion.includes('{{Apocalipsa 21:4|'), o.conclusion);
});

test('la cita llega a la schiță en el ORDEN en que está escrita', () => {
  // Antes `generateOutline` sacaba las frases de un campo y luego añadía sus
  // citas al final de la lista: desde el atril, el versículo aparecía después
  // de todo lo que venía detrás de él en el texto.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: 'Prima frază.\n{{Ioan 3:16|Dumnezeu a iubit lumea}}\nUltima frază.',
    illustrate: '', apply: '', refs: [],
  };

  assert.deepEqual(generateOutline(c).points[0].keywords, [
    'Prima frază',
    '{{Ioan 3:16|Dumnezeu a iubit lumea}}',
    'Ultima frază',
  ]);
});

test('también la cita que se queda EN LÍNEA, en mitad de una frase', () => {
  // Ésta seguía saliendo al final: como su texto trae puntos propios, se
  // sacaba del párrafo ANTES de trocearlo en frases y se añadía después. El
  // versículo aparecía en la schiță detrás de la frase que en el texto va
  // después de él, y desde el atril eso se lee en el orden equivocado.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: 'Prima frază. Textul spune că {{Ioan 3:16|Dumnezeu a iubit lumea}}, și asta schimbă tot. Ultima frază.',
    illustrate: '', apply: '', refs: [],
  };

  assert.deepEqual(generateOutline(c).points[0].keywords, [
    'Prima frază',
    'Textul spune că',
    '{{Ioan 3:16|Dumnezeu a iubit lumea}}',
    'și asta schimbă tot',
    'Ultima frază',
  ]);
});

// ── El botón de marcar ──────────────────────────────────

test('alternarMarca envuelve la selección y deja el cursor donde toca', () => {
  const r = alternarMarca('la fe que obedece', 3, 5); // "fe"
  assert.equal(r.texto, 'la *fe* que obedece');
  assert.equal(r.texto.slice(r.desde, r.hasta), '*fe*', 'la selección debe abarcar la marca nueva');
});

test('el mismo botón desmarca lo que ya estaba marcado', () => {
  const r = alternarMarca('la *fe* que obedece', 4, 6); // "fe", ya marcada
  assert.equal(r.texto, 'la fe que obedece');
});

test('marcar y desmarcar deja el texto exactamente como estaba', () => {
  const original = 'Dumnezeu ne cere ascultare';
  const puesto = alternarMarca(original, 17, 26);
  const quitado = alternarMarca(puesto.texto, puesto.desde + 1, puesto.hasta - 1);
  assert.equal(quitado.texto, original);
});

test('los espacios de la selección quedan fuera de la marca', () => {
  // Seleccionar arrastrando con el dedo casi siempre se lleva un espacio; con
  // él dentro, `*palabra *` no sería una marca válida.
  const r = alternarMarca('la fe que obedece', 2, 6); // " fe " con espacios
  assert.equal(r.texto, 'la *fe* que obedece');
});

test('una selección vacía no toca el texto', () => {
  const r = alternarMarca('sin cambios', 4, 4);
  assert.equal(r.texto, 'sin cambios');
});

// ── Referencias del desarrollo ──────────────────────────

test('la schiță muestra las referencias del punto y las del desarrollo', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  p.refs = [{ book: 58, chapter: 1, verse: 22, label: 'Iacov 1:22' }];
  c.structure.push(p);
  c.development[p.id] = {
    explain: '', illustrate: '', apply: '',
    refs: [{ book: 42, chapter: 14, verse: 15, label: 'Ioan 14:15' }],
  };

  const o = generateOutline(c);
  // Sin texto guardado no hay cita que formar, así que se quedan en una marca
  // a secas. Es el caso raro: el selector de referencias guarda el texto.
  assert.deepEqual(o.points[0].refs, ['*Iacov 1:22*', '*Ioan 14:15*']);
});

test('una referencia de apoyo lleva el arranque del versículo, con la misma regla', () => {
  // Hasta el 2 nov 2026 la schiță sólo decía «Ioan 3:16». En papel no se puede
  // tocar una referencia para abrirla, así que el predicador tenía delante un
  // código que no le decía qué dice el versículo.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: '', illustrate: '', apply: '',
    refs: [
      { label: 'Luca 6:46', text: 'De ce-Mi ziceţi: Doamne, Doamne, şi nu faceţi ce spun Eu?' },
      { label: 'Ioan 11:35', text: 'Isus plângea' },
    ],
  };

  const [largo, corto] = generateOutline(c).points[0].refs;
  // Lo que cabe en el renglón; aquí entra entero por los pelos.
  assert.equal(largo, '{{Luca 6:46|De ce-Mi ziceţi: Doamne, Doamne, şi nu faceţi ce spun Eu?}}');
  // …y sin puntos suspensivos que no significan nada cuando sobra sitio.
  assert.equal(corto, '{{Ioan 11:35|Isus plângea}}');
});

test('un versículo escrito a mano con su referencia marcada sale como cita', () => {
  // El predicador no siempre usa «+ Referință»: escribe «*Romani 12:2* Să nu
  // vă potriviţi…» dentro del campo. Hasta el 12 dic 2026 esa línea llegaba al
  // atril convertida en la referencia PELADA —la marca abre la frase, así que
  // el arranque queda vacío y la regla devolvía sólo lo marcado— y el
  // predicador tenía delante un código sin una palabra de lo que dice.
  const c = emptyContent();
  const p = newPoint('Punct');
  c.structure.push(p);
  c.development[p.id] = {
    explain: '*Romani 12:2* Să nu vă potriviţi chipului veacului acestuia, ci să vă prefaceţi, prin înnoirea minţii',
    illustrate: '',
    apply: '',
    refs: [],
  };

  // Y desde el 15 dic 2026 el «ci» no se queda colgando al final del renglón,
  // porque la bisagra de contraste trae consigo lo que la frase afirma: antes
  // salía «…veacului acestuia, ci…», que anuncia una oposición sin escribirla.
  assert.deepEqual(generateOutline(c).points[0].keywords, [
    '{{Romani 12:2|Să nu vă potriviţi chipului veacului acestuia, ci să vă prefaceţi, prin înnoirea minţii}}',
  ]);
});

test('una marca que no es una referencia sigue siendo una marca', () => {
  // El reconocedor tiene que dejar en paz lo que de verdad es un énfasis, que
  // es la inmensa mayoría de lo que se marca. Si se equivoca, una palabra
  // destacada aparece en el púlpito con la barra azul de un versículo.
  const linea = (explain) => {
    const c = emptyContent();
    const p = newPoint('Punct');
    c.structure.push(p);
    c.development[p.id] = { explain, illustrate: '', apply: '', refs: [] };
    return generateOutline(c).points[0].keywords[0];
  };

  // Y la línea no se queda en la marca pelada: cuando la marca ABRE la frase no
  // hay arranque que la sitúe, así que sigue con lo que viene detrás (las mismas
  // cinco palabras principales). Antes llegaban al atril como «LOGOS» a secas.
  //
  // La cola sale LITERAL desde el 15 dic 2026: «ceea ce vedem» y no «ceea
  // vedem», «de tăcere a lui Dumnezeu» y no «tăcere lui Dumnezeu». Las palabras
  // de dos letras siguen sin contar como principales —las cinco que se cuentan
  // son las mismas— pero se imprimen.
  assert.equal(linea('*Isaia 53 sacrificiul* este ceea ce vedem'), '*Isaia 53 sacrificiul* este ceea ce vedem');
  assert.equal(linea('*400 ani* de tăcere a lui Dumnezeu'), '*400 ani* de tăcere a lui Dumnezeu');
  assert.equal(linea('*LOGOS* este numele grecesc al Cuvântului'), '*LOGOS* este numele grecesc al Cuvântului');
  // Y una referencia que NO abre la frase es una referencia citada de pasada,
  // no el versículo que se va a leer. El «de» no cuenta como palabra de
  // arranque pero se imprime, igual que arriba.
  assert.equal(linea('Textul de azi este *Ioan 1:1-14*'), 'Textul de azi este *Ioan 1:1-14*');
});

test('el Modo Amvon puede sacar la etiqueta pelada de una referencia', () => {
  // El botón del púlpito abre el versículo buscándolo por su `label` en la
  // copia guardada en el dispositivo. Si le llega la línea con formato no
  // encuentra nada y el panel sale vacío delante de la congregación.
  assert.equal(etiquetaDeReferencia('{{Luca 6:46|De ce-Mi ziceţi: Doamne…}}'), 'Luca 6:46');
  assert.equal(etiquetaDeReferencia('*Matei 7:21*'), 'Matei 7:21');
  assert.equal(etiquetaDeReferencia(''), '');
});

test('una referencia repetida no sale dos veces en la schiță', () => {
  const c = emptyContent();
  const p = newPoint('Punct');
  p.refs = [{ book: 58, chapter: 1, verse: 22, label: 'Iacov 1:22', text: 'Fiţi împlinitori ai Cuvântului' }];
  c.structure.push(p);
  c.development[p.id] = {
    explain: '', illustrate: '', apply: '',
    // La misma referencia con OTRO texto: se repite por etiqueta, no por
    // línea, o la deduplicación dejaría de funcionar en cuanto el texto
    // difiera en un carácter.
    refs: [{ book: 58, chapter: 1, verse: 22, label: 'Iacov 1:22', text: 'Otro texto cualquiera' }],
  };

  assert.deepEqual(generateOutline(c).points[0].refs, ['{{Iacov 1:22|Fiţi împlinitori ai Cuvântului}}']);
});

// ── Los titulares de la schiță nunca llevan la sintaxis de marcado ─────────
//
// El título del punto y la idea central son titulares: se leen enteros y de
// un vistazo, así que los asteriscos no aportan nada y se quitan siempre. El
// 8 sep 2026 salían literalmente ("1. Pastorul care poarta de *grija*") en la
// predicación publicada.
//
// Las palabras clave (`keywords`) son harina de otro costal, y cambió el 11
// sep 2026: ahí el asterisco SÍ llega tal cual desde el 11 sep 2026, a
// propósito, para que el púlpito y el PDF puedan pintar en negrita lo que el
// predicador marcó. No es el mismo bug: quien pinta `keywords` (`SermonPulpit`,
// `definirSchita`) pasa siempre por `TextoFormateado` o `runsDeTexto`, así que
// el asterisco nunca llega a la pantalla como carácter literal.
test('generateOutline deja el título y la idea limpios, pero conserva la marca en las palabras clave', () => {
  const outline = generateOutline({
    idea: { central: 'Cine tiene al Señor por *pastor* no carece de nada' },
    structure: [
      {
        id: 'p1',
        title: 'El Pastor que *cuida*',
        subpoints: [{ title: 'No me *faltará* nada' }],
        refs: [],
      },
    ],
    development: { p1: { explain: 'David escribe como *pastor*.', illustrate: '', apply: '' } },
  });

  const punto = outline.points[0];
  assert.equal(punto.title, 'EL PASTOR QUE CUIDA');
  assert.ok(!outline.idea.includes('*'), `la idea conserva asteriscos: ${outline.idea}`);
  assert.deepEqual(punto.keywords, ['No me faltará nada', 'David escribe como *pastor*']);
});

// ── El hueco que deja el predicador ──────────────────────
//
// «Déjame la posibilidad de dejar espacios: si pongo un salto de línea respétalo,
// pero no una línea entera porque se perdería mucho espacio, sino como media
// línea más o menos. En PDF me gustaría ver bloques de texto, y los saltos de
// línea para una línea vacía los pongo yo de una schiță ya auto-generada» — 14
// dic 2026. Hasta ese día `textoAClaves` los tiraba con un `filter(Boolean)`, así
// que no había forma de separar en bloques la cartilla recién generada: se
// escribía la línea en blanco, se guardaba y desaparecía.

test('una línea en blanco de la cartilla se guarda como hueco', () => {
  assert.deepEqual(textoAClaves('- Prima idee\n\n- A doua idee'), ['Prima idee', '', 'A doua idee']);
});

test('los huecos no se acumulan ni se quedan en los extremos', () => {
  // Las tres normalizaciones son para que el hueco no se convierta en el
  // problema que viene a resolver: tres saltos seguidos no son tres huecos, y
  // uno al principio o al final de una sección es papel gastado — se deja ahí sin
  // querer al borrar una línea.
  assert.deepEqual(textoAClaves('\n\n- Prima\n\n\n\n- A doua\n\n\n'), ['Prima', '', 'A doua']);
});

test('el hueco va y vuelve del textarea sin ganar un guion', () => {
  // Round-trip: un `- ` suelto en mitad del campo se lee como una línea que se
  // ha quedado a medio escribir, y además volvería a parsearse como línea vacía
  // en cada guardado.
  const claves = ['Prima idee', '', 'A doua idee'];
  const texto = clavesATexto(claves);
  assert.equal(texto, '- Prima idee\n\n- A doua idee');
  assert.deepEqual(textoAClaves(texto), claves);
});

test('la generación NO deja huecos: los pone el predicador', () => {
  // La aplicación y la conclusión se separaban con una línea en blanco entre cada
  // dos frases, que era su separador. Desde que una línea en blanco significa el
  // hueco de media línea, generarla aquí le metía al predicador un hueco entre
  // cada dos frases sin que él lo hubiera pedido.
  const c = emptyContent();
  c.idea.purpose = 'Prima frază a scopului acestei predici. A doua frază a scopului predicii.';
  c.conclusion = 'Prima frază a încheierii predicii. A doua frază a încheierii predicii.';

  const o = generateOutline(c);
  assert.ok(!/\n[ \t]*\n/.test(o.application), `la aplicación trae huecos: ${JSON.stringify(o.application)}`);
  assert.ok(!/\n[ \t]*\n/.test(o.conclusion), `la conclusión trae huecos: ${JSON.stringify(o.conclusion)}`);
  assert.equal(textoAClaves(o.application).length, 2, 'y siguen siendo dos líneas');
});

test('una schiță de la versión 1 se migra: sus líneas en blanco eran separadores', () => {
  // No se pueden distinguir por el contenido —el carácter es el mismo— así que se
  // distinguen por la versión, que es para lo que está. Sin esto, la cartilla de
  // quien ya tenía una schiță guardada saldría con un hueco entre cada dos
  // líneas de la aplicación y de la conclusión.
  const vieja = {
    version: 1,
    application: 'Prima frază\n\nA doua frază',
    conclusion: 'Prima\n\nA doua',
    base: { application: 'Prima frază\n\nA doua frază', conclusion: 'Prima\n\nA doua' },
  };
  const o = normalizeOutline(vieja);
  assert.equal(o.application, 'Prima frază\nA doua frază');
  assert.equal(o.conclusion, 'Prima\nA doua');
  // Y la `base` con ella, o la fusión vería un campo distinto de su instantánea
  // y creería que lo reescribió el predicador: no volvería a refrescarlo nunca.
  assert.equal(o.base.application, o.application);

  // La de hoy no se toca: ese hueco lo puso él.
  const nueva = normalizeOutline({ version: 2, application: 'Prima frază\n\nA doua frază', conclusion: '' });
  assert.equal(nueva.application, 'Prima frază\n\nA doua frază');
});

test('marcar dos veces seguidas desmarca, no dobla los asteriscos', () => {
  // Después de marcar, lo que queda seleccionado son los asteriscos incluidos,
  // así que la segunda pulsación llega con la marca DENTRO de la selección y no
  // alrededor. Sin tratar ese caso salía `**palabra**`, que ningún pintor
  // reconoce como marca: los asteriscos acababan impresos en la cartilla.
  //
  // Es fácil de encontrar desde que existe el atajo de teclado (Ctrl+N), donde
  // pulsar dos veces es un gesto normal.
  const texto = 'Dar pentru aceasta';
  const primera = alternarMarca(texto, 0, 10);
  assert.equal(primera.texto, '*Dar pentru* aceasta');

  // La segunda, con lo que la primera dejó seleccionado.
  const segunda = alternarMarca(primera.texto, primera.desde, primera.hasta);
  assert.equal(segunda.texto, texto, 'volver a pulsar tiene que dejarlo como estaba');
  assert.equal(segunda.texto.slice(segunda.desde, segunda.hasta), 'Dar pentru');

  // Y la forma de siempre —selección por dentro de los asteriscos— sigue igual.
  assert.equal(alternarMarca('*Dar pentru* aceasta', 1, 11).texto, texto);
});
