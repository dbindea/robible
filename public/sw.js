const CACHE_NAME = 'robible-v45';

// ── Los datos bíblicos viven en una caché SIN versión ────────────────────────
//
// Y el `activate` no la borra nunca. Antes estaban dentro de la caché
// versionada, y eso costaba tres cosas a la vez en cada despliegue:
//
//   1. Las CINCO Biblias que no se precachean (en_kjv, zh_cuv y las tres
//      españolas) se borraban en silencio y `install` no las reponía, porque no
//      están en CORE_ASSETS. Quien leía en chino abría su versión de siempre en
//      la iglesia y no estaba.
//   2. Las dos que sí se precachean se volvían a bajar enteras —9,8 MB con
//      `cache: 'reload'`, que además se salta la caché HTTP— aunque no hubiera
//      cambiado un byte. Una Biblia no la cambia un despliegue de frontend: la
//      cambia `scripts/build-bible-data.mjs`.
//   3. Si esa descarga fallaba a medias, el `Promise.allSettled` de abajo daba
//      la instalación por buena igualmente y el `activate` borraba la copia
//      anterior. Resultado medido en banco de pruebas: el usuario se quedaba
//      SIN Biblia, con la pantalla de «versión inválida», habiéndola tenido
//      descargada cinco minutos antes.
//
// Con la caché aparte, un bump de CACHE_NAME ya no toca los datos. El precio es
// que una Biblia regenerada no llega sola: si algún día se reconstruye una, hay
// que cambiarle el nombre al fichero o subir DATOS_VERSION.
const DATOS_CACHE = 'robible-datos-v1';

// Cachés del proyecto que NO son de este fichero y que el `activate` tiene
// prohibido borrar. `robible-proiectie` guarda la imagen que la iglesia pone en
// la pantalla entre pasajes: la subió una persona y NO se puede regenerar.
// `robible-push-prefs` sí se recompone en cada arranque, pero borrarla deja la
// primera notificación del día anunciando el versículo de otra versión.
//
// Por eso el filtro de `activate` es una lista blanca con forma explícita
// (`robible-v<n>`) y no «todo lo que no sea CACHE_NAME»: así cualquier caché
// futura con nombre propio queda protegida por construcción.
const ES_CACHE_VERSIONADA = (clave) => /^robible-v\d+$/.test(clave);

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/global.css',
  '/icon.css',
  '/site.webmanifest',
  // Con el `?v=6`, tal y como los pide index.html.
  //
  // Estaban escritos sin el query y por eso NO SE SERVÍAN NUNCA de la caché:
  // `caches.match(request)` compara la URL entera, query incluida, así que las
  // seis entradas guardadas no casaban con ninguna petición. Sin conexión eran
  // seis peticiones condenadas a fallar en cada arranque y la PWA se quedaba
  // con el icono genérico. No se arregla quitando el `?v=6` del HTML: es el
  // único rompecachés de unos iconos que se sirven de la raíz sin hash.
  '/favicon.ico?v=6',
  '/favicon.svg?v=6',
  '/favicon.png?v=6',
  '/favicon-16x16.png?v=6',
  '/favicon-32x32.png?v=6',
  '/favicon-48x48.png?v=6',
  '/apple-touch-icon.png?v=6',
  // Y sin el query, que es como los pide el manifiesto y el manejador de push.
  '/favicon.ico',
  '/favicon.svg',
  '/favicon.png',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/favicon-48x48.png',
  '/apple-touch-icon.png',
  '/android-chrome-192x192.png',
  '/android-chrome-512x512.png',
  '/maskable-icon-192x192.png',
  '/maskable-icon-512x512.png',
  '/assets/img/logo.png',
  '/assets/font/open-sans-v28-latin-300.woff2',
  '/assets/font/open-sans-v28-latin-500.woff2',
  '/assets/font/open-sans-v28-latin-500italic.woff2',
  '/assets/font/open-sans-v28-latin-600.woff2',
  '/assets/font/open-sans-v28-latin-600italic.woff2',
  '/assets/font/open-sans-v28-latin-regular.woff2',
  '/assets/font/open-sans-v28-latin-700.woff2',
  '/assets/font/open-sans-v28-latin-700italic.woff2',
  '/assets/font/open-sans-v28-latin-italic.woff2',
  '/assets/icon/fonts/icomoon.eot?bx6h1k',
  '/assets/icon/fonts/icomoon.svg?bx6h1k',
  '/assets/icon/fonts/icomoon.ttf?bx6h1k',
  '/assets/icon/fonts/icomoon.woff?bx6h1k',
  // Los cuatro idiomas de la interfaz, no solo los dos con Biblia: pesan 96 KB
  // en total. Se precachean para que el aviso push pueda armar su texto sin
  // pestaña abierta y para que haya algo que servir sin conexión (ver el
  // comentario de traduccionesDeRed más abajo).
  '/lang/ro.json',
  '/lang/es.json',
  '/lang/en.json',
  '/lang/zh.json',
  // Lista de referencias del versículo del día (~9 KB). Se precachea para que
  // el diálogo aparezca también sin conexión: el texto sale de la Biblia, que
  // ya está en cache.
  '/data/daily-verses.json',
  '/data/curated-topics.json',
  // Las fotos de la landing (~67 KB las tres en webp).
  //
  // Van aquí porque la landing es LO PRIMERO que ve quien abre desde el icono
  // sin sesión, y sin ellas salía con los huecos en blanco: no las recoge
  // `cacheAppBuildAssets`, que sólo rastrea los `/assets/` escritos dentro de
  // index.html, y éstas las pinta Landing.svelte. Sólo el webp: el jpg es el
  // `<source>` de respaldo para navegadores que ya no existen, y ningún
  // navegador con service worker pide los dos.
  '/assets/img/landing/persona-leyendo.webp',
  '/assets/img/landing/libro-abierto-vela.webp',
  '/assets/img/landing/cruz.webp',
];

// ── Datos bíblicos: a la caché sin versión ───────────────────────────────────
//
// Solo se precachean las dos Biblias originales (~8,5 MB). Las de en_kjv y
// zh_cuv NO van aquí a propósito: sumarlas dejaría la instalación en ~17 MB
// para descargar cuatro Biblias de las que el usuario leerá una. Se cachean
// igualmente la primera vez que se abren, por la regla cache-first de /data/
// más abajo — la diferencia es que no están disponibles sin conexión hasta esa
// primera lectura. Y desde que viven en DATOS_CACHE, esa descarga ya no se
// pierde en el siguiente despliegue.
const DATOS_ASSETS = [
  '/data/vdc/bible.map.json',
  '/data/vdc/bible.json',
  '/data/rvl/bible.map.json',
  '/data/rvl/bible.json',
];

// Lo que la aplicación necesita para poder leer. Si algo de esto falta, la
// instalación se considera FALLIDA y no se activa nada: ver el comentario de
// `install`.
const CRITICOS = ['/', '/index.html', '/lang/ro.json'];

const canCache = (request) => request.method === 'GET' && new URL(request.url).origin === self.location.origin;

// Sólo las Biblias por versión van a la caché duradera. `daily-verses.json` y
// `curated-topics.json` NO: son URLs estables cuyo contenido cambia en cada
// release (los regeneran `scripts/build-daily-verses.mjs` y
// `scripts/build-curated-topics.mjs`) y `cacheFirst` no revalida nunca, así que
// si fueran duraderas se quedarían congeladas para siempre. En la caché
// versionada se vuelven a bajar con cada bump, que es justo lo que hace falta.
const esFicheroDeBiblia = (pathname) => /^\/data\/[^/]+\/bible(\.map)?\.json$/.test(pathname);

const cacheDeEscritura = async (pathname) => caches.open(esFicheroDeBiblia(pathname) ? DATOS_CACHE : CACHE_NAME);

// ── Qué se puede guardar, y qué no ───────────────────────────────────────────
//
// `response.ok` NO basta, y esto costó el fallo más grave de todos. Una página
// de «sitio suspendido», un interstitial del CDN o —lo que es estructural en
// este sitio— el catch-all `/*` → `index.html` del alojamiento devuelven todos
// **200 con HTML**. Guardado bajo `/data/vdc/bible.json`, ese HTML se sirve a
// partir de entonces sin revalidar jamás, porque `/data/` es cache-first: la
// Biblia queda rota incluso cuando vuelve el servicio.
//
// Reproducido en banco de pruebas, y es peor de lo que parece: basta UNA visita
// a `/` con la web suspendida para que el casco precacheado quede sustituido
// por la página de aviso. Después, sin conexión, el icono y cualquier URL que
// no tenga entrada propia sirven «Site suspended» — con la Biblia entera
// intacta en el disco, a un `if` de distancia.
//
// Así que se comprueba que lo que llega se parece a lo que se pidió. No es una
// validación completa ni pretende serlo: corta la clase entera de fallos en la
// que una respuesta con 200 no es el recurso.
const pareceLoPedido = (pathname, response) => {
  const tipo = (response.headers.get('content-type') || '').toLowerCase();
  if (pathname.endsWith('.json') || pathname.endsWith('.webmanifest')) {
    return tipo.includes('json');
  }
  if (pathname.endsWith('.css')) return tipo.includes('css');
  if (pathname.endsWith('.js')) return tipo.includes('javascript') || tipo.includes('ecmascript');
  return true;
};

const putInCache = async (request, response) => {
  if (!response || !response.ok) {
    return;
  }

  // Una navegación NO se cachea nunca.
  //
  // El casco ya lo pone `install` y la vuelta buena es `caches.match('/')`.
  // Cacheándolas, una sola visita con la web suspendida dejaba envenenada esa
  // dirección —y si era `/`, la aplicación entera— también sin conexión. Y en
  // el enlace a un versículo lo que se guardaba era la cáscara de `verse-meta`,
  // cuyo cuerpo entero es un `location.replace(...)`: sin red, esa entrada se
  // encontraba ANTES que el casco y la pantalla se quedaba en blanco.
  if (request.mode === 'navigate') {
    return;
  }

  const { pathname } = new URL(request.url);
  if (!pareceLoPedido(pathname, response)) {
    return;
  }

  const cache = await cacheDeEscritura(pathname);
  await cache.put(request, response.clone());
};

// Descarga el casco y los `/assets/*` que el HTML referencia.
//
// Devuelve `false` si el HTML que contesta el servidor no es la aplicación: con
// la web suspendida lo que llega es una página de aviso con 200, y guardarla
// como `/` es lo que mataba la aplicación entera (ver `putInCache`). Se
// reconoce por el `<div id="app">` y la etiqueta del bundle, que es lo único
// que toda versión de index.html tiene seguro.
const cacheAppBuildAssets = async (cache) => {
  const response = await fetch('/', { cache: 'reload' });

  if (!response.ok) {
    return false;
  }

  const html = await response.text();
  const assetPaths = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);

  if (!html.includes('id="app"') || !assetPaths.length) {
    return false;
  }

  await cache.put('/', new Response(html, { status: 200, headers: response.headers }));

  const resultados = await Promise.allSettled(
    [...new Set(assetPaths)].map(async (assetPath) => {
      const assetResponse = await fetch(assetPath, { cache: 'reload' });

      if (!assetResponse.ok) {
        throw new Error(assetPath);
      }

      await cache.put(assetPath, assetResponse);
    }),
  );

  // Sin el bundle no hay aplicación, así que un fallo aquí es un fallo de la
  // instalación entera y no algo que se absorba en silencio.
  return resultados.every((r) => r.status === 'fulfilled');
};

const cacheFirst = async (request) => {
  const cachedResponse = await caches.match(request);

  if (cachedResponse) {
    return cachedResponse;
  }

  // Sin copia y sin red, el `fetch` rechaza y la promesa de `respondWith` se
  // rechazaba con ella: la pestaña se quedaba en blanco con un error de red
  // opaco, sin un solo mensaje. Se devuelve un 503 identificable para que quien
  // lo pidió pueda decir algo —`fetchBibleJson` en App.svelte distingue ahora
  // «no está descargada» de «versión inválida»—, pero sólo para los datos: un
  // `/assets/*.js` que responda JSON deja al navegador peor que el error de red.
  const { pathname } = new URL(request.url);

  try {
    const response = await fetch(request);

    // Un 200 con HTML donde se pidió una Biblia no es una Biblia. Sin esto, lo
    // que llega a `fetchBibleJson` es un `SyntaxError` al parsear y la pantalla
    // dice «no se pudo cargar» en vez de «no está descargada».
    if (response.ok && !pareceLoPedido(pathname, response)) {
      throw new Error('tipo_inesperado');
    }

    await putInCache(request, response);
    return response;
  } catch (error) {
    if (pathname.startsWith('/data/')) {
      return new Response(JSON.stringify({ error: 'offline', path: pathname }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw error;
  }
};

// Cuánto se espera a la red antes de tirar de la copia guardada (ms). Con las
// cabeceras ya correctas la petición casi siempre acaba en un 304 de unos
// cientos de bytes, así que este tope solo entra en juego con una conexión
// mala — y entonces servir la copia de ayer es exactamente lo que se hacía
// antes, nunca peor.
const TOPE_TRADUCCIONES = 1500;

// Traducciones: la RED manda, con la cache como red de seguridad.
//
// Antes era stale-while-revalidate y eso dejaba un parpadeo garantizado: la
// primera carga después de cada despliegue servía el fichero del día anterior
// y solo refrescaba para la SIGUIENTE. Se reprodujo en producción el 21 sep
// 2026 — `https://robible.com/scroll` recién desplegado salía con el título
// `app.scroll.seo_title` en crudo, y al recargar ya ponía «Biblia la scroll».
// El fichero desplegado tenía la clave: el problema era nuestro, aquí.
//
// El `cache: 'reload'` no es decorativo: obliga a ir a la red saltándose la
// caché HTTP del navegador. `/lang/*` se sirvió una temporada con
// `immutable, max-age=31536000` (ver netlify.toml), y los usuarios que
// pasaron por el sitio antes del arreglo tienen esa entrada guardada hasta
// 2027; solo un fetch que la ignore la desaloja.
// Un 429 o un 5xx NO son una traducción, y aquí había el mismo agujero que en
// `networkFirst`: `fetch` RESUELVE con ellos, así que el 503 del alojamiento
// ganaba la carrera, se le entregaba a la aplicación como si fuera el fichero y
// la interfaz entera salía con las claves en crudo —`app.nav.menu_label`,
// `landing.meta.title`— teniendo las traducciones buenas en la caché.
//
// Se vio en el navegador y NO en los tests: `sw-traducciones.test.js` cubría
// red buena, red caída y red lenta, pero no red que contesta un error. Es la
// cuarta causa de «ver una clave en crudo» y conviene sumarla a las tres de la
// trampa 3.
const esRespuestaDeFallo = (response) => response.status >= 500 || response.status === 429;

// ── El casco de la aplicación, y SÓLO el casco ───────────────────────────────
//
// `/` es el `start_url` del manifiesto: el gesto de tocar el icono. Nunca la
// sirve una función, así que si lo que contesta el servidor con 200 no lleva el
// `<div id="app">`, no es la aplicación — es una página de suspensión, un
// interstitial del CDN o un portal cautivo. Con el casco bueno guardado, servir
// eso es peor que servir lo de ayer.
//
// La comprobación se aplica a toda navegación MENOS a las rutas que genera una
// función: `verse-meta`, `topic-meta`, `sermon-meta` y `sermons-index-meta`
// devuelven HTML legítimo SIN `id="app"` —su cuerpo entero es un
// `location.replace`—, así que una comprobación universal las rompería a las
// cuatro.
//
// Todo lo demás que se sirve como documento lleva el marcador: `index.html` y
// las 5.063 páginas pregeneradas de `scripts/generate-seo.mjs` (comprobado
// sobre el build: `/biblia/vdc/ioan/3.html`, `/biblia/vdc/ioan.html` y
// `/versete/dragoste.html` lo tienen).
//
// Si algún día se añade una ruta de función, hay que sumarla aquí. El fallo de
// olvidarlo es benigno —esa navegación serviría el casco guardado y la
// aplicación pintaría la página en el cliente—, y no afecta a las etiquetas
// Open Graph, porque un rastreador no ejecuta service workers.
const ES_RUTA_DE_FUNCION = (pathname) =>
  /^\/biblia\/[^/]+\/[^/]+\/\d+\/\d+\/?$/.test(pathname) ||
  pathname.startsWith('/verse/') ||
  /^\/tema\/[^/]+\/?$/.test(pathname) ||
  /^\/predica\/[^/]+\/?$/.test(pathname) ||
  pathname === '/predici' ||
  pathname === '/predici/';

const DEBE_SER_LA_APP = (request, pathname) => request.mode === 'navigate' && !ES_RUTA_DE_FUNCION(pathname);

const pareceLaAplicacion = async (response) => {
  const tipo = (response.headers.get('content-type') || '').toLowerCase();
  if (!tipo.includes('html')) return false;

  try {
    return (await response.clone().text()).includes('id="app"');
  } catch {
    return false;
  }
};

const traduccionesDeRed = async (event, request) => {
  const guardada = await caches.match(request);

  const red = fetch(request.url, { cache: 'reload' }).then(async (response) => {
    if (esRespuestaDeFallo(response)) {
      throw new Error(`http_${response.status}`);
    }

    // La guarda de tipo de `putInCache` protege la CACHÉ, no lo que se sirve:
    // con la web suspendida devolviendo 200 + HTML en `/lang/ro.json`, la copia
    // buena se conservaba —bien— pero a la aplicación se le entregaba el HTML
    // igualmente y la interfaz salía con `landing.hero.title` y compañía.
    // Medido en el navegador después de arreglar lo de la caché: el mismo
    // síntoma por otra puerta.
    if (!pareceLoPedido(new URL(request.url).pathname, response)) {
      throw new Error('no_es_una_traduccion');
    }

    await putInCache(request, response);
    return response;
  });

  // Sin copia guardada no hay nada que servir: se espera a la red lo que haga
  // falta. Es la primera visita, antes de que termine la instalación del SW.
  if (!guardada) {
    return (await red.catch(() => null)) || new Response('', { status: 504 });
  }

  // El fetch sigue vivo aunque ganemos por tiempo: así la copia guardada queda
  // al día para la próxima. Sin `waitUntil` el navegador puede matar al SW en
  // cuanto respondemos y dejar la actualización a medias.
  event.waitUntil(red.catch(() => {}));

  const porTiempo = new Promise((resolve) => setTimeout(resolve, TOPE_TRADUCCIONES, null));
  return (await Promise.race([red.catch(() => null), porTiempo])) || guardada;
};

// Cuánto se espera a la red en una navegación antes de servir la copia
// guardada. El modo avión no necesita tope —ahí `fetch` rechaza en
// milisegundos— pero una red que ACEPTA la conexión y no contesta sí: el wifi
// de una iglesia con portal cautivo, o los datos agotados donde la operadora se
// traga los paquetes. Medido sin tope: seguía esperando a los 30 segundos, con
// la aplicación entera en el disco, y acababa en la página de error del
// navegador.
const TOPE_NAVEGACION = 2500;

// La copia con la que responder cuando la red falla o tarda demasiado.
//
// `caches.match('/')` sólo vale para una NAVEGACIÓN: resolver con el HTML de la
// aplicación una petición de `/sw.js` o de `/browserconfig.xml` es disfrazar el
// fallo de éxito, y eso ya hacía que el diálogo «Acerca de» enseñara el
// marcador en vez de la versión del caché — justo el dato que se mira para
// diagnosticar un problema sin conexión.
const copiaDeRespaldo = async (request) => {
  const guardada = await caches.match(request);
  if (guardada) return guardada;
  if (request.mode === 'navigate') return caches.match('/');
  return undefined;
};

const networkFirst = async (event, request) => {
  const red = (async () => {
    const response = await fetch(request);

    // Un 429 o un 5xx NO lanzan: `fetch` resuelve con ellos, así que el `catch`
    // de abajo no llegaba a entrar y la respuesta de error se le entregaba al
    // usuario tal cual.
    //
    // Esto no es teórico: el 21 dic 2026, con la cuota de funciones de Netlify
    // agotada, TODO robible.com devolvía `503 {"error":"usage_exceeded"}` —la
    // portada, el bundle con hash, el manifiesto y hasta /sw.js— y quien tenía
    // la PWA instalada con la Biblia descargada tampoco podía abrirla: recibía
    // el 503 en vez de su copia. Agotar la cuota de funciones no deshabilita
    // las funciones, suspende el sitio entero.
    //
    // Sólo 5xx y 429. Un 404 NO entra aquí a propósito: con la vuelta a la
    // caché, un subrecurso que de verdad no existe pasaría a responder algo con
    // 200 en lugar de un 404 honesto.
    if (esRespuestaDeFallo(response)) {
      throw new Error(`http_${response.status}`);
    }

    const { pathname } = new URL(request.url);

    // Una navegación que devuelve 200 y no es la aplicación vale menos que la
    // copia guardada. Ver `pareceLaAplicacion` y `ES_RUTA_DE_FUNCION`.
    if (DEBE_SER_LA_APP(request, pathname) && !(await pareceLaAplicacion(response))) {
      throw new Error('no_es_la_aplicacion');
    }

    // Y un 200 cuyo tipo no es el que promete la ruta tampoco: `/global.css`
    // devolviendo HTML deja la página sin estilos teniendo la hoja guardada.
    if (!pareceLoPedido(pathname, response)) {
      throw new Error('tipo_inesperado');
    }

    await putInCache(request, response);
    return response;
  })();

  // Si hay copia EXACTA de esto, se corre la red contra el reloj. Cubre la
  // navegación y también `/global.css` e `/icon.css`, que bloquean el render y
  // caen por aquí: con la red colgada, la pantalla se quedaba en blanco
  // teniendo las dos hojas guardadas.
  //
  // No se mueven a `cacheFirst`, que sería lo cómodo: son URLs estables cuyo
  // contenido cambia en cada release y `cacheFirst` no revalida nunca — es la
  // trampa 3 con otra ruta. Red primero con tope es lo correcto, y es el mismo
  // patrón que `/lang/*` ya usaba.
  const exacta = await caches.match(request);

  if (exacta) {
    // El fetch sigue vivo aunque ganemos por tiempo, para que la copia quede al
    // día para la próxima. Sin `waitUntil` el navegador puede matar al service
    // worker en cuanto respondemos y dejar la actualización a medias.
    event.waitUntil(red.catch(() => {}));

    const porTiempo = new Promise((resolve) => setTimeout(resolve, TOPE_NAVEGACION, null));
    return (await Promise.race([red.catch(() => null), porTiempo])) || exacta;
  }

  try {
    return await red;
  } catch (error) {
    const guardada = await copiaDeRespaldo(request);
    if (guardada) return guardada;
    throw error;
  }
};

// Baja un recurso y lo guarda, comprobando que es lo que se pidió.
const precachear = async (cache, asset) => {
  const response = await fetch(asset, { cache: 'reload' });

  if (!response.ok) {
    throw new Error(`${asset}: ${response.status}`);
  }

  const { pathname } = new URL(asset, self.location.origin);
  if (!pareceLoPedido(pathname, response)) {
    throw new Error(`${asset}: tipo inesperado`);
  }

  await cache.put(asset, response);
};

// Las Biblias, además, se validan por CONTENIDO antes de darlas por buenas.
//
// La cabecera no basta: el catch-all del alojamiento puede devolver HTML con
// `content-type: application/json` si alguien lo configura mal, y una Biblia a
// medias es indistinguible de una entera mirando sólo el estado. Son 4 MB de
// `JSON.parse` una vez por instalación, en el hilo del service worker y no en
// el de la interfaz, y a cambio cierra el agujero por el que se colaba una
// copia inservible que después se servía para siempre.
const precachearBiblia = async (cache, asset) => {
  const response = await fetch(asset, { cache: 'reload' });

  if (!response.ok) {
    throw new Error(`${asset}: ${response.status}`);
  }

  // El `catch` del parseo no es decorativo: con la web suspendida lo que llega
  // es HTML, y un `SyntaxError: Unexpected token '<'` saliendo de aquí no le
  // dice a nadie qué ha pasado. Lo cazó el propio test de esta tanda.
  let datos;
  try {
    datos = await response.clone().json();
  } catch {
    throw new Error(`${asset}: contenido inesperado (no es JSON)`);
  }

  const valida = asset.endsWith('bible.map.json')
    ? datos && typeof datos === 'object' && Object.keys(datos).length >= 66
    : Array.isArray(datos) && datos.length >= 66;

  if (!valida) {
    throw new Error(`${asset}: contenido inesperado`);
  }

  await cache.put(asset, response);
};

// ── Instalación ──────────────────────────────────────────────────────────────
//
// Lo CRÍTICO va con `Promise.all` y lo demás con `allSettled`, y la diferencia
// es justo el fallo que el propietario pidió revisar. Con todo en `allSettled`,
// una instalación a medias —cobertura intermitente en el autobús, el disco
// lleno, el alojamiento devolviendo 5xx— resolvía igualmente, el service worker
// pasaba a `installed` y el `activate` borraba la caché anterior. Y no hace
// falta que el usuario acepte nada: un SW en espera se activa solo cuando no
// queda ningún cliente, o sea JUSTO AL CERRAR la aplicación del todo, que es lo
// que uno hace antes de ir a la iglesia.
//
// Lanzando desde el `waitUntil`, la instalación FRACASA y el service worker
// anterior sigue mandando con su caché intacta. Es exactamente lo que se quiere:
// más vale quedarse en la versión de ayer con Biblia que en la de hoy sin ella.
// ── Rescate de las Biblias que ya estaban descargadas ────────────────────────
//
// Hasta la v44 los datos vivían dentro de la caché versionada, así que este
// cambio, sin más, habría hecho exactamente el daño que viene a evitar: el
// `activate` habría borrado la caché vieja con las Biblias dentro y DATOS_CACHE
// habría empezado vacía, obligando a todo el mundo a bajarlas otra vez — y a
// quien tuviera descargada la china o alguna española, a perderla.
//
// Así que antes de nada se copian. Es una copia en disco, sin red, de una vez, y
// recoge las SIETE versiones, no sólo las dos que se precachean. Hace convivir
// las dos cachés un rato (pico de unos 20 MB), que es el precio de no dejar a
// nadie sin Biblia; el `activate` libera la vieja justo después.
const rescatarBibliasDeCachesViejas = async (datos) => {
  const claves = await caches.keys();

  for (const clave of claves) {
    if (clave === DATOS_CACHE || !ES_CACHE_VERSIONADA(clave)) continue;

    const vieja = await caches.open(clave);
    for (const peticion of await vieja.keys()) {
      const { pathname } = new URL(peticion.url);
      if (!esFicheroDeBiblia(pathname)) continue;
      if (await datos.match(peticion)) continue;

      const guardada = await vieja.match(peticion);
      if (guardada) await datos.put(peticion, guardada);
    }
  }
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const datos = await caches.open(DATOS_CACHE);

      await rescatarBibliasDeCachesViejas(datos).catch(() => {});

      // Las Biblias primero y sólo si faltan: una Biblia ya descargada no se
      // vuelve a bajar en cada despliegue (eran 8,5 MB de la tarifa del usuario
      // por release, sin preguntar y sin reanudación).
      await Promise.all(
        DATOS_ASSETS.map(async (asset) => {
          if (await datos.match(asset)) return;
          await precachearBiblia(datos, asset);
        }),
      );

      const criticos = await cacheAppBuildAssets(cache);
      if (!criticos) {
        throw new Error('el alojamiento no devolvió la aplicación');
      }

      await Promise.all(CRITICOS.filter((a) => a !== '/').map((asset) => precachear(cache, asset)));

      await Promise.allSettled(
        CORE_ASSETS.filter((asset) => !CRITICOS.includes(asset)).map((asset) => precachear(cache, asset)),
      );
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});

// ── Limpieza: lista blanca, no «todo lo que no sea yo» ───────────────────────
//
// El filtro era `key !== CACHE_NAME` a secas, y en este proyecto hay tres
// cachés más que no son de este fichero:
//
//   - DATOS_CACHE, con las Biblias. Borrarla es el fallo entero que arregla
//     este cambio.
//   - `robible-proiectie`, con la imagen que la iglesia pone en la pantalla
//     entre pasajes. La subió una persona y NO SE PUEDE REGENERAR: cada
//     despliegue la borraba y, en el culto siguiente, el operador pulsaba
//     «pantalla en blanco» y el proyector se quedaba negro, con la interfaz
//     diciéndole que la imagen seguía ahí.
//   - `robible-push-prefs`, que sí se recompone en cada arranque, pero mientras
//     tanto la primera notificación del día anuncia el versículo de otra
//     versión.
//
// Ahora sólo caducan las cachés con forma `robible-v<n>` que no sean la actual.
// Cualquier caché futura con nombre propio queda protegida por construcción.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => ES_CACHE_VERSIONADA(key) && key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// ── Aviso diario del versículo ───────────────────────────────────────────────
//
// El push llega **vacío**, a propósito: el servidor sólo dice «despierta». El
// versículo del día es determinista a partir de la fecha, y la lista está en
// /data/daily-verses.json, que se precachea arriba. Así que el texto se arma
// aquí, sin red y sin que por el cable viaje nada del usuario.
//
// Ojo: esto duplica la aritmética de daily-verse.service.js. No se puede
// importar —un service worker clásico no comparte módulos con el bundle— así
// que si allí cambia la forma de elegir el versículo, hay que cambiarla aquí
// también o la notificación anunciará uno distinto del que abre la aplicación.
const numeroDeDia = (fecha) => Math.floor(Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()) / 86400000);

const leerDeCache = async (url) => {
  const respuesta = await caches.match(url);
  if (!respuesta) return null;
  try {
    return await respuesta.json();
  } catch {
    return null;
  }
};

// Preferencias que la aplicación deja escritas en la caché para este manejador.
//
// No se pueden leer de localStorage —un service worker no lo tiene— ni
// preguntárselas a una pestaña abierta, porque el caso normal de un push es
// justo que no haya ninguna: la aplicación está cerrada. Así que el cliente las
// escribe aquí al suscribirse y en cada arranque (ver push.service.js).
const PREFS_URL = '/__robible/push-prefs';

const preferencias = async () => {
  const p = await leerDeCache(PREFS_URL);
  return { version: p?.version || 'vdc', locale: p?.locale || 'ro' };
};

const versiculoDeHoy = async () => {
  const datos = await leerDeCache('/data/daily-verses.json');
  const lista = Array.isArray(datos?.verses) ? datos.verses : [];
  if (!lista.length) return null;

  const n = numeroDeDia(new Date());
  return lista[((n % lista.length) + lista.length) % lista.length];
};

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const { version, locale } = await preferencias();

      // Los textos no pueden salir de $_(): aquí no hay biblioteca de
      // traducción. Se leen del mismo /lang/*.json que usa la aplicación, que
      // también está precacheado.
      const lang = await leerDeCache(`/lang/${locale}.json`);
      const textos = lang?.app?.daily_verse || {};
      const titulo = textos.notification_title || textos.eyebrow || 'RoBible';

      const verso = await versiculoDeHoy();

      // Sólo la referencia, no el texto: sacarlo obligaría a abrir bible.json,
      // que son varios megabytes, y el manejador de un push tiene un presupuesto
      // de tiempo corto. El nombre del libro sale del mapa, que pesa unos pocos
      // kilobytes.
      let cuerpo = textos.notification_body || '';
      if (verso) {
        const mapa = await leerDeCache(`/data/${version}/bible.map.json`);
        const libro = mapa?.[verso.book];
        if (libro) cuerpo = `${libro} ${verso.chapter}:${verso.verse}`;
      }

      await self.registration.showNotification(titulo, {
        body: cuerpo,
        icon: '/android-chrome-192x192.png',
        badge: '/favicon-32x32.png',
        lang: locale,
        // Una etiqueta fija hace que el aviso de hoy sustituya al de ayer en vez
        // de apilarse: quien no abre la aplicación en una semana no debe
        // encontrarse siete notificaciones.
        tag: 'robible-daily-verse',
        data: { url: '/profil' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = event.notification.data?.url || '/';

  event.waitUntil(
    (async () => {
      const clientes = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // Si la aplicación ya está abierta se reutiliza esa pestaña en lugar de
      // abrir otra: en el móvil, dos instancias de una PWA desconciertan.
      for (const cliente of clientes) {
        if ('focus' in cliente) {
          await cliente.focus();
          if ('navigate' in cliente) await cliente.navigate(destino);
          return;
        }
      }
      await self.clients.openWindow(destino);
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (!canCache(request)) {
    return;
  }

  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(event, request));
    return;
  }

  if (url.pathname.startsWith('/lang/')) {
    // Traducciones: con red, siempre las del día; sin red, las guardadas
    event.respondWith(traduccionesDeRed(event, request));
    return;
  }

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/data/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.webmanifest')
  ) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(networkFirst(event, request));
});
