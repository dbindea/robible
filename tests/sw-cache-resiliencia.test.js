// Lo que el service worker tiene que hacer cuando el alojamiento miente.
//
// Estos no son tests de cortesía: cada uno reproduce un fallo que se midió en
// un navegador el 21 dic 2026, con la cuota de funciones de Netlify agotada y
// `robible.com` devolviendo 503 en TODO —la portada, el bundle con hash, el
// manifiesto y hasta /sw.js—. Lo que se descubrió aquel día:
//
//   1. Con un 503 o un 429, `networkFirst` le entregaba el error al usuario
//      teniendo la aplicación entera en el disco. O sea que quien tenía la PWA
//      instalada con la Biblia descargada tampoco podía abrirla.
//   2. Con un 200 + HTML (página de suspensión, interstitial del CDN, o el
//      catch-all `/*` → index.html del propio alojamiento), una sola visita a
//      `/` sustituía el casco precacheado por la página de aviso. Después, sin
//      conexión, el icono y cualquier URL sin entrada propia servían «Site
//      suspended» con la Biblia intacta en el disco.
//   3. Una instalación a medias se daba por buena (`Promise.allSettled`) y el
//      `activate` borraba la caché anterior: el usuario se quedaba sin Biblia
//      habiéndola tenido cinco minutos antes.
//   4. El `activate` borraba además `robible-proiectie`, con el logotipo que
//      sube la iglesia, que no se puede regenerar.
//
// Los cuatro vuelven con un cambio de una línea y el síntoma tarda un
// despliegue en aparecer, así que aquí se ejecutan las funciones de verdad,
// extraídas del propio public/sw.js. Mismo arnés que sw-traducciones.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { sellar } from '../scripts/stamp-sw.mjs';

const RAIZ = path.join(import.meta.dirname, '..');
const sw = readFileSync(path.join(RAIZ, 'public', 'sw.js'), 'utf8');

// La versión de la caché se LEE del service worker, no se escribe aquí.
//
// Estuvo escrita a mano en catorce sitios, y como cada cambio de `public/sw.js`
// obliga a bumpear `CACHE_NAME` (trampa 2), este fichero entero fallaba en cada
// bump por un motivo que no tiene nada que ver con lo que vigila. Un test que
// falla por mantenimiento acaba actualizándose a ciegas, que es justo lo que no
// puede pasar con el único arnés que ejecuta `install` y `activate` de verdad.
const VERSION_ACTUAL = sw.match(/CACHE_NAME = '(robible-v\d+)'/)?.[1];
if (!VERSION_ACTUAL) throw new Error('No se encuentra CACHE_NAME en public/sw.js');
const ACTUAL = VERSION_ACTUAL;
const ANTERIOR = `robible-v${Number(ACTUAL.slice('robible-v'.length)) - 1}`;

const ORIGEN = 'https://robible.com';
const claveDe = (peticion) => (typeof peticion === 'string' ? new URL(peticion, ORIGEN).href : peticion.url);

// ── Almacén de cachés falso ──────────────────────────────────────────────────
//
// Imita lo que de verdad importa de la Cache API: que `caches.match` sin nombre
// busca en TODAS las cachés (de eso depende que una Biblia guardada en
// DATOS_CACHE se encuentre desde `cacheFirst`), y que `caches.keys()` devuelve
// los nombres en orden de creación.
const crearAlmacen = (inicial = {}) => {
  const cachés = new Map();

  const abrir = (nombre) => {
    if (!cachés.has(nombre)) cachés.set(nombre, new Map());
    const almacen = cachés.get(nombre);
    return {
      put: async (peticion, respuesta) => almacen.set(claveDe(peticion), respuesta),
      match: async (peticion) => almacen.get(claveDe(peticion)),
      keys: async () => [...almacen.keys()].map((url) => ({ url })),
      delete: async (peticion) => almacen.delete(claveDe(peticion)),
    };
  };

  for (const [nombre, entradas] of Object.entries(inicial)) {
    const almacen = cachés.get(nombre) || new Map();
    cachés.set(nombre, almacen);
    for (const [ruta, valor] of Object.entries(entradas)) almacen.set(claveDe(ruta), valor);
  }

  return {
    cachés,
    nombres: () => [...cachés.keys()],
    contenido: (nombre) => [...(cachés.get(nombre) || new Map()).keys()].map((u) => new URL(u).pathname),
    api: {
      open: async (nombre) => abrir(nombre),
      keys: async () => [...cachés.keys()],
      delete: async (nombre) => cachés.delete(nombre),
      match: async (peticion) => {
        for (const almacen of cachés.values()) {
          const encontrada = almacen.get(claveDe(peticion));
          if (encontrada) return encontrada;
        }
        return undefined;
      },
    },
  };
};

const json = (datos, estado = 200) =>
  new Response(JSON.stringify(datos), { status: estado, headers: { 'Content-Type': 'application/json' } });
const html = (cuerpo, estado = 200) =>
  new Response(cuerpo, { status: estado, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const APP_HTML = '<!doctype html><html><head><script type="module" src="/assets/index-abc.js"></script></head><body><div id="app"></div></body></html>';
const BIBLIA = Array.from({ length: 66 }, () => [['v']]);
const MAPA = Object.fromEntries(Array.from({ length: 66 }, (_, i) => [String(i + 1), `Libro ${i + 1}`]));

// El service worker es un script clásico sin exports: se envuelve entero en una
// función, se le inyectan los globales que en Node no existen y se recogen de
// paso los manejadores que registra con `addEventListener`.
// `fuente` se puede sustituir para ejecutar el mismo ciclo de vida contra el
// service worker SELLADO —el que de verdad se despliega, con `CACHE_NAME`
// reescrito por `scripts/stamp-sw.mjs`— en vez de contra el del repositorio.
const cargarSW = ({ almacen, fetch: fetchFalso, fuente = sw }) => {
  const oyentes = {};
  const self = {
    addEventListener: (nombre, fn) => { oyentes[nombre] = fn; },
    clients: { claim: async () => {} },
    location: { origin: ORIGEN },
    registration: {},
    skipWaiting: async () => {},
  };

  const cuerpo = `${fuente}
return { networkFirst, putInCache, cacheFirst, traduccionesDeRed, pareceLoPedido, esFicheroDeBiblia, ES_CACHE_VERSIONADA, CACHE_NAME, DATOS_CACHE, TOPE_NAVEGACION };`;
  const api = new Function('self', 'caches', 'fetch', cuerpo)(self, almacen.api, fetchFalso);

  // Ejecuta un manejador de ciclo de vida y espera a lo que registre en
  // `waitUntil`, que es donde vive todo el trabajo de verdad.
  const disparar = async (nombre) => {
    const pendientes = [];
    await oyentes[nombre]({ waitUntil: (p) => pendientes.push(p) });
    return Promise.all(pendientes);
  };

  return { ...api, disparar, oyentes };
};

const peticion = (ruta, extra = {}) => ({ url: new URL(ruta, ORIGEN).href, mode: 'no-cors', method: 'GET', ...extra });
const evento = () => ({ waitUntil: () => {} });

// ── 1. La cuota agotada no puede quitarle la Biblia a quien la tiene ─────────

for (const estado of [503, 429, 500, 502]) {
  test(`un ${estado} sirve la copia guardada en vez del error`, async () => {
    const almacen = crearAlmacen({ [ACTUAL]: { '/global.css': new Response('body{}') } });
    const sw = cargarSW({ almacen, fetch: async () => new Response('Usage exceeded', { status: estado }) });

    const r = await sw.networkFirst(evento(), peticion('/global.css'));

    assert.equal(r.status, 200, `con ${estado} debe servirse la copia guardada`);
    assert.equal(await r.clone().text(), 'body{}');
  });
}

// Cuarta causa de «ver una clave en crudo», que no estaba en la trampa 3 y que
// se descubrió mirando el navegador, no los tests: con el alojamiento
// devolviendo 503, `traduccionesDeRed` entregaba el error como si fuera el
// fichero y la interfaz entera salía con `app.nav.menu_label` y compañía.
test('un 503 en /lang/ sirve la traducción guardada, no el error', async () => {
  const buena = { app: { nav: { menu_label: 'Meniu' } } };
  const almacen = crearAlmacen({ [ACTUAL]: { '/lang/ro.json': json(buena) } });
  const sw = cargarSW({ almacen, fetch: async () => new Response('Usage exceeded', { status: 503 }) });

  // `/lang/*` no va por networkFirst sino por su propio camino (red primero con
  // tope), que es donde estaba el agujero.
  const r = await sw.traduccionesDeRed(evento(), peticion('/lang/ro.json'));

  assert.deepEqual(await r.clone().json(), buena, 'con 503 se sirve lo guardado');
});

test('un 429 en /lang/ tampoco sustituye la traducción guardada', async () => {
  const buena = { app: { nav: { menu_label: 'Meniu' } } };
  const almacen = crearAlmacen({ [ACTUAL]: { '/lang/ro.json': json(buena) } });
  const sw = cargarSW({ almacen, fetch: async () => new Response('Too Many Requests', { status: 429 }) });

  await sw.traduccionesDeRed(evento(), peticion('/lang/ro.json'));

  const guardada = await almacen.api.match('/lang/ro.json');
  assert.deepEqual(await guardada.clone().json(), buena, 'y la copia buena sigue intacta');
});

for (const ruta of ['/', '/biblia/vdc/ioan/3', '/biblia/vdc/ioan', '/versete/dragoste', '/scroll']) {
  test(`en ${ruta}, un 200 que no es la aplicación no gana a la copia guardada`, async () => {
    const almacen = crearAlmacen({ [ACTUAL]: { '/': html(APP_HTML), [ruta]: html(APP_HTML) } });
    const sw = cargarSW({ almacen, fetch: async () => html('<h1>This site has been suspended</h1>') });

    const r = await sw.networkFirst(evento(), peticion(ruta, { mode: 'navigate' }));

    assert.match(await r.clone().text(), /id="app"/, 'tiene que abrirse la aplicación, no la página del alojamiento');
  });
}

// `verse-meta`, `topic-meta`, `sermon-meta` y `sermons-index-meta` devuelven
// HTML legítimo SIN `id="app"`: su cuerpo entero es un `location.replace`. Si la
// comprobación del casco se aplicara a toda navegación, las rompería a las
// cuatro — por eso existe `ES_RUTA_DE_FUNCION`.
for (const ruta of ['/biblia/vdc/ioan/3/16', '/verse/vdc/42/3/16', '/tema/dragoste', '/predica/mi-predica', '/predici']) {
  test(`${ruta} la sirve una función y se entrega tal cual`, async () => {
    const cascara = html(
      '<html><head><script>window.location.replace("/?version=vdc#verse-42-3-16")</script></head><body></body></html>',
    );
    const almacen = crearAlmacen({ [ACTUAL]: { '/': html(APP_HTML) } });
    const sw = cargarSW({ almacen, fetch: async () => cascara });

    const r = await sw.networkFirst(evento(), peticion(ruta, { mode: 'navigate' }));

    assert.match(await r.clone().text(), /location\.replace/);
  });
}

test('un 404 NO cae a la caché: un subrecurso que no existe tiene que decirlo', async () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => new Response('nope', { status: 404 }) });

  const r = await sw.networkFirst(evento(), peticion('/no-existe.txt'));

  assert.equal(r.status, 404);
});

test('sin red, una navegación cae al casco; un subrecurso no se disfraza de casco', async () => {
  const almacen = crearAlmacen({ [ACTUAL]: { '/': html(APP_HTML) } });
  const sw = cargarSW({ almacen, fetch: async () => { throw new TypeError('offline'); } });

  const nav = await sw.networkFirst(evento(), peticion('/biblia/vdc/naum/2', { mode: 'navigate' }));
  assert.match(await nav.clone().text(), /id="app"/);

  await assert.rejects(() => sw.networkFirst(evento(), peticion('/sw.js')), /offline/);
});

test('con la red colgada se sirve lo guardado dentro del tope', async () => {
  const almacen = crearAlmacen({ [ACTUAL]: { '/icon.css': new Response('.icon{}') } });
  const sw = cargarSW({ almacen, fetch: () => new Promise(() => {}) });

  const t0 = Date.now();
  const r = await sw.networkFirst(evento(), peticion('/icon.css'));

  assert.equal(await r.clone().text(), '.icon{}');
  assert.ok(Date.now() - t0 < sw.TOPE_NAVEGACION + 1500, 'no debe esperar indefinidamente');
});

// ── 2. Una respuesta con 200 que no es el recurso no se guarda ───────────────

test('un 200 con HTML no se guarda como bible.json', async () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => html('<h1>Site suspended</h1>') });

  await sw.putInCache(peticion('/data/vdc/bible.json'), html('<h1>Site suspended</h1>'));

  assert.equal(await almacen.api.match('/data/vdc/bible.json'), undefined);
});

test('un 200 con HTML no sustituye una traducción buena', async () => {
  const almacen = crearAlmacen({ [ACTUAL]: { '/lang/ro.json': json({ app: { loading: 'Se încarcă...' } }) } });
  const sw = cargarSW({ almacen, fetch: async () => html('<h1>Site suspended</h1>') });

  await sw.putInCache(peticion('/lang/ro.json'), html('<h1>Site suspended</h1>'));

  const guardada = await almacen.api.match('/lang/ro.json');
  assert.deepEqual(await guardada.clone().json(), { app: { loading: 'Se încarcă...' } });
});

test('una navegación no se cachea nunca, ni cuando sale bien', async () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => html(APP_HTML) });

  await sw.putInCache(peticion('/biblia/vdc/ioan/3/16', { mode: 'navigate' }), html(APP_HTML));

  assert.equal(await almacen.api.match('/biblia/vdc/ioan/3/16'), undefined);
});

test('pareceLoPedido distingue por extensión y no estorba a lo demás', () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => new Response('') });

  assert.equal(sw.pareceLoPedido('/data/vdc/bible.json', html('x')), false);
  assert.equal(sw.pareceLoPedido('/data/vdc/bible.json', json([])), true);
  assert.equal(sw.pareceLoPedido('/site.webmanifest', html('x')), false);
  assert.equal(sw.pareceLoPedido('/assets/index.js', html('x')), false);
  assert.equal(sw.pareceLoPedido('/global.css', html('x')), false);
  // Lo que no se sabe reconocer se deja pasar: una fuente, una imagen, el casco.
  assert.equal(sw.pareceLoPedido('/assets/font/open-sans.woff2', new Response('')), true);
  assert.equal(sw.pareceLoPedido('/', html(APP_HTML)), true);
});

// ── 3. La instalación no se da por buena si falta lo esencial ───────────────

test('si el alojamiento no devuelve la aplicación, la instalación FALLA', async () => {
  const almacen = crearAlmacen({ [ANTERIOR]: { '/data/vdc/bible.json': json(BIBLIA) } });
  const sw = cargarSW({ almacen, fetch: async () => html('<h1>Site suspended</h1>') });

  // Falla por la Biblia, que es lo primero que se pide: lo que importa es que
  // la instalación NO resuelva, y que el motivo se entienda.
  await assert.rejects(() => sw.disparar('install'), /contenido inesperado/);

  // Y lo que ya estaba sigue ahí: la caché anterior no se toca en install.
  assert.ok(await almacen.api.match('/data/vdc/bible.json'));
});

test('con las Biblias ya rescatadas, el casco que no es la aplicación también hace fallar la instalación', async () => {
  const almacen = crearAlmacen({ 'robible-datos-v1': {
    '/data/vdc/bible.json': json(BIBLIA),
    '/data/vdc/bible.map.json': json(MAPA),
    '/data/rvl/bible.json': json(BIBLIA),
    '/data/rvl/bible.map.json': json(MAPA),
  } });
  const sw = cargarSW({ almacen, fetch: async () => html('<h1>Site suspended</h1>') });

  await assert.rejects(() => sw.disparar('install'), /no devolvió la aplicación/);
});

test('si una Biblia viene incompleta, la instalación FALLA y no se guarda', async () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({
    almacen,
    fetch: async (recurso) => {
      const ruta = typeof recurso === 'string' ? recurso : recurso.url;
      if (ruta.endsWith('bible.json')) return json([[['solo un libro']]]);
      if (ruta.endsWith('bible.map.json')) return json(MAPA);
      return html(APP_HTML);
    },
  });

  await assert.rejects(() => sw.disparar('install'), /contenido inesperado/);
  assert.equal(await almacen.api.match('/data/vdc/bible.json'), undefined);
});

test('una Biblia ya descargada no se vuelve a bajar', async () => {
  const almacen = crearAlmacen({ 'robible-datos-v1': {
    '/data/vdc/bible.json': json(BIBLIA),
    '/data/vdc/bible.map.json': json(MAPA),
    '/data/rvl/bible.json': json(BIBLIA),
    '/data/rvl/bible.map.json': json(MAPA),
  } });

  const pedidas = [];
  const sw = cargarSW({
    almacen,
    fetch: async (recurso) => {
      const ruta = typeof recurso === 'string' ? recurso : recurso.url;
      pedidas.push(new URL(ruta, ORIGEN).pathname);
      if (ruta.endsWith('.json')) return json({});
      return html(APP_HTML);
    },
  });

  await sw.disparar('install');

  const bibliasPedidas = pedidas.filter((p) => /bible(\.map)?\.json$/.test(p));
  assert.deepEqual(bibliasPedidas, [], 'no debe pedir ninguna Biblia que ya tiene');
});

test('install RESCATA las Biblias de una caché versionada anterior, incluidas las que no se precachean', async () => {
  const almacen = crearAlmacen({ [ANTERIOR]: {
    '/data/vdc/bible.json': json(BIBLIA),
    '/data/vdc/bible.map.json': json(MAPA),
    '/data/rvl/bible.json': json(BIBLIA),
    '/data/rvl/bible.map.json': json(MAPA),
    // Ésta el usuario la descargó a mano abriéndola una vez: no está en
    // CORE_ASSETS, así que si no se rescata no la repone nadie.
    '/data/zh_cuv/bible.json': json(BIBLIA),
    '/data/zh_cuv/bible.map.json': json(MAPA),
  } });

  const pedidas = [];
  const sw = cargarSW({
    almacen,
    fetch: async (recurso) => {
      const ruta = typeof recurso === 'string' ? recurso : recurso.url;
      pedidas.push(new URL(ruta, ORIGEN).pathname);
      if (ruta.endsWith('.json')) return json({});
      return html(APP_HTML);
    },
  });

  await sw.disparar('install');

  const datos = almacen.contenido('robible-datos-v1');
  assert.ok(datos.includes('/data/zh_cuv/bible.json'), 'la Biblia china tiene que sobrevivir al bump');
  assert.ok(datos.includes('/data/vdc/bible.json'));
  assert.deepEqual(
    pedidas.filter((p) => /bible(\.map)?\.json$/.test(p)),
    [],
    'y nada de eso se vuelve a descargar',
  );
});

// ── 4. El activate sólo caduca lo suyo ──────────────────────────────────────

test('activate borra las cachés versionadas viejas y NADA más', async () => {
  const almacen = crearAlmacen({
    'robible-v30': { '/': html('viejo') },
    [ANTERIOR]: { '/': html('viejo') },
    [ACTUAL]: { '/': html(APP_HTML) },
    'robible-datos-v1': { '/data/vdc/bible.json': json(BIBLIA) },
    'robible-proiectie': { '/__robible/projection-blank': new Response('png') },
    'robible-push-prefs': { '/__robible/push-prefs': json({ version: 'vdc' }) },
  });
  const sw = cargarSW({ almacen, fetch: async () => html(APP_HTML) });

  await sw.disparar('activate');

  const quedan = almacen.nombres().sort();
  assert.deepEqual(quedan, ['robible-datos-v1', 'robible-proiectie', 'robible-push-prefs', ACTUAL].sort());
});

test('el logotipo que sube la iglesia sobrevive a un despliegue', async () => {
  const almacen = crearAlmacen({
    [ANTERIOR]: { '/': html('viejo') },
    'robible-proiectie': { '/__robible/projection-blank': new Response('el png de la iglesia') },
  });
  const sw = cargarSW({ almacen, fetch: async () => html(APP_HTML) });

  await sw.disparar('activate');

  const logo = await almacen.api.match('/__robible/projection-blank');
  assert.ok(logo, 'no se puede regenerar: si se borra, se pierde');
  assert.equal(await logo.clone().text(), 'el png de la iglesia');
});

// ── 5. El service worker SELLADO, que es el que de verdad se despliega ──────
//
// `scripts/stamp-sw.mjs` reescribe `CACHE_NAME` en `dist/sw.js` en cada build,
// porque si no el fichero es byte a byte idéntico y el navegador no instala
// nada. El riesgo de ese sellado no es el número: es la FORMA del nombre, que
// el `activate` y el rescate filtran por lista blanca.
//
// Y el error se esconde un despliegue: con un nombre que no case, ÉSTE sale
// bien —la caché anterior todavía se llama `robible-v<n>` y el rescate la
// encuentra— y el daño aparece en el siguiente, cuando la anterior sea ya la
// del nombre malo. Por eso el ciclo de vida se ejecuta aquí contra el fuente ya
// sellado, en vez de fiarse de que el número suba.

test('el service worker sellado sigue borrando lo viejo y rescatando las Biblias', async () => {
  const { fuente, nombre } = sellar(sw, 1800000000);

  const almacen = crearAlmacen({
    // La versión que el usuario tenía instalada pasa a ser la anterior.
    [ACTUAL]: {
      '/': html('viejo'),
      // Las dos que el service worker precachea (trampa 5). Tienen que estar
      // las dos: si falta una, `install` intenta descargarla y la validación la
      // rechaza con razón, que es lo que pasó al escribir este test.
      '/data/vdc/bible.json': json(BIBLIA),
      '/data/vdc/bible.map.json': json(MAPA),
      '/data/rvl/bible.json': json(BIBLIA),
      '/data/rvl/bible.map.json': json(MAPA),
      // Ésta la descargó a mano y no está en CORE_ASSETS: si no se rescata, no
      // la repone nadie.
      '/data/zh_cuv/bible.json': json(BIBLIA),
      '/data/zh_cuv/bible.map.json': json(MAPA),
    },
    'robible-proiectie': { '/__robible/projection-blank': new Response('el png de la iglesia') },
  });

  const pedidas = [];
  const swSellado = cargarSW({
    almacen,
    fuente,
    fetch: async (recurso) => {
      const ruta = typeof recurso === 'string' ? recurso : recurso.url;
      pedidas.push(new URL(ruta, ORIGEN).pathname);
      if (ruta.endsWith('.json')) return json({});
      return html(APP_HTML);
    },
  });

  assert.equal(swSellado.CACHE_NAME, nombre, 'el sellado tiene que llegar al service worker cargado');
  assert.equal(swSellado.ES_CACHE_VERSIONADA(nombre), true, 'o el activate no lo reconoce como suyo');

  await swSellado.disparar('install');
  await swSellado.disparar('activate');

  assert.deepEqual(
    almacen.nombres().sort(),
    ['robible-datos-v1', 'robible-proiectie', nombre].sort(),
    'la caché de la versión anterior se borra y las de nombre propio sobreviven',
  );

  const datos = almacen.contenido('robible-datos-v1');
  assert.ok(datos.includes('/data/zh_cuv/bible.json'), 'la Biblia china tiene que sobrevivir al sellado');
  assert.deepEqual(
    pedidas.filter((p) => /bible(\.map)?\.json$/.test(p)),
    [],
    'y el despliegue no puede costar ni un byte de Biblia',
  );
});

test('ES_CACHE_VERSIONADA sólo reconoce la forma robible-v<n>', () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => new Response('') });

  assert.equal(sw.ES_CACHE_VERSIONADA('robible-v44'), true);
  assert.equal(sw.ES_CACHE_VERSIONADA('robible-v7'), true);
  assert.equal(sw.ES_CACHE_VERSIONADA(sw.CACHE_NAME), true);
  assert.equal(sw.ES_CACHE_VERSIONADA(sw.DATOS_CACHE), false);
  assert.equal(sw.ES_CACHE_VERSIONADA('robible-proiectie'), false);
  assert.equal(sw.ES_CACHE_VERSIONADA('robible-push-prefs'), false);
  assert.equal(sw.ES_CACHE_VERSIONADA('robible-datos-v1'), false);
});

// ── 5. Qué va a la caché duradera y qué no ──────────────────────────────────

test('sólo las Biblias por versión son duraderas; los ficheros que cambian en cada release, no', () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => new Response('') });

  assert.equal(sw.esFicheroDeBiblia('/data/vdc/bible.json'), true);
  assert.equal(sw.esFicheroDeBiblia('/data/es_pdt/bible.map.json'), true);
  // Éstos los regeneran scripts/build-daily-verses.mjs y build-curated-topics.mjs
  // en cada release, y `cacheFirst` no revalida nunca: en la caché duradera se
  // quedarían congelados para siempre.
  assert.equal(sw.esFicheroDeBiblia('/data/daily-verses.json'), false);
  assert.equal(sw.esFicheroDeBiblia('/data/curated-topics.json'), false);
});

test('cacheFirst sin copia y sin red devuelve un 503 legible, no una promesa rechazada', async () => {
  const almacen = crearAlmacen();
  const sw = cargarSW({ almacen, fetch: async () => { throw new TypeError('offline'); } });

  const r = await sw.cacheFirst(peticion('/data/en_kjv/bible.json'));

  assert.equal(r.status, 503);
  assert.equal((await r.clone().json()).error, 'offline');
});

test('cacheFirst encuentra una Biblia guardada en la caché duradera', async () => {
  const almacen = crearAlmacen({ 'robible-datos-v1': { '/data/zh_cuv/bible.json': json(BIBLIA) } });
  let tocoLaRed = false;
  const sw = cargarSW({ almacen, fetch: async () => { tocoLaRed = true; return json([]); } });

  const r = await sw.cacheFirst(peticion('/data/zh_cuv/bible.json'));

  assert.equal((await r.clone().json()).length, 66);
  assert.equal(tocoLaRed, false, 'la Biblia está en disco: no se toca la red');
});
