import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BIBLE_VERSIONS } from '../src/config/bible-versions.js';
import { buildBiblePath } from '../src/services/bible-route.service.js';
import { GOLDEN_VERSES, MAXIMO_INDEXABLES, crearIndice, esIndexable } from '../src/config/golden-verses.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
const TODAY = new Date().toISOString().slice(0, 10);

// ── Cuándo cambió de verdad el texto bíblico ────────────────────────────────
//
// Hasta el 19 dic 2026 los 5.444 `lastmod` de libros, capítulos y versículos
// llevaban la fecha del BUILD. O sea que cada despliegue le decía a Google «han
// cambiado las 5.444 páginas» — ocho veces sólo en diciembre— y compraba un
// rastreo completo que nadie necesitaba: el texto de un capítulo bíblico no ha
// cambiado desde que se importó la versión. Eso alimentaba justo el problema
// que agotó la cuota de funciones, porque cada repaso vuelve a pedir las 424
// URLs de versículo, que las sirve `verse-meta`.
//
// Es una constante y no la fecha de modificación del fichero a propósito: el
// `mtime` depende de cuándo se clonó el repositorio, así que daría un valor
// distinto en cada máquina y en cada despliegue — exactamente el problema que
// se viene a quitar.
//
// SÚBELA sólo cuando cambie el texto de verdad: al añadir una versión, al
// corregir una importación o si `build-bible-data.mjs` regenera los JSON.
const BIBLIA_LASTMOD = '2026-09-16';

const SITE_URL = 'https://robible.com';
const DEFAULT_IMAGE = `${SITE_URL}/assets/img/logo.png`;

const TOPICS = [
  {
    version: 'rvl',
    path: '/versiculos/amor',
    title: 'Versiculos sobre amor | Biblia Online',
    description: 'Lee versiculos sobre amor en la Biblia online y comparte referencias biblicas para estudiar y meditar.',
    references: [
      [42, 3, 16],
      [45, 13, 4],
      [45, 13, 13],
      [61, 4, 8],
      [61, 4, 18],
      [44, 5, 8],
      [42, 13, 34],
      [42, 15, 13],
      [47, 5, 22],
      [50, 3, 14],
    ],
  },
  {
    version: 'rvl',
    path: '/versiculos/esperanza',
    title: 'Versiculos sobre esperanza | Biblia Online',
    description: 'Encuentra versiculos biblicos sobre esperanza para leer, estudiar y compartir.',
    references: [
      [23, 29, 11],
      [44, 15, 13],
      [44, 5, 5],
      [57, 11, 1],
      [18, 42, 11],
      [22, 40, 31],
      [24, 3, 24],
      [59, 1, 3],
    ],
  },
  {
    version: 'rvl',
    path: '/versiculos/fe',
    title: 'Versiculos sobre fe | Biblia Online',
    description: 'Versiculos sobre fe en la Biblia, con referencias listas para lectura y estudio.',
    references: [
      [57, 11, 1],
      [44, 10, 17],
      [48, 2, 8],
      [40, 11, 24],
      [39, 17, 20],
      [46, 5, 7],
      [58, 2, 17],
      [47, 2, 20],
    ],
  },
  {
    version: 'rvl',
    path: '/versiculos/matrimonio',
    title: 'Versiculos sobre matrimonio | Biblia Online',
    description: 'Lee versiculos biblicos sobre matrimonio, amor y familia en la Biblia online.',
    references: [
      [0, 2, 24],
      [39, 19, 6],
      [48, 5, 25],
      [48, 5, 33],
      [45, 13, 4],
      [50, 3, 14],
      [19, 18, 22],
      [57, 13, 4],
    ],
  },
  // Aquí había cuatro entradas más, en rumano, bajo /versete/: dragoste,
  // speranta, credinta y casatorie. Se han mudado a
  // scripts/build-curated-topics.mjs **con la misma URL y los mismos
  // versículos**, porque eran la versión primitiva de las colecciones curadas:
  // título y descripción escritos aquí dentro, un solo idioma y sin la
  // aplicación detrás. Ahora las genera el bloque de colecciones de más abajo.
  //
  // Las cuatro en español se quedan: /versiculos/ es otro prefijo y la ruta
  // /versete/<slug> de la aplicación no lo atiende.
];

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalize(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function absoluteUrl(pathname = '/') {
  return new URL(pathname, SITE_URL).toString();
}

function replaceTag(html, matcher, replacement) {
  if (matcher.test(html)) {
    return html.replace(matcher, replacement);
  }

  return html.replace('</head>', `  ${replacement}\n  </head>`);
}

function setTitle(html, title) {
  return replaceTag(html, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
}

function setMetaName(html, name, content) {
  const tag = `<meta name="${escapeHtml(name)}" content="${escapeHtml(content)}" />`;
  return replaceTag(html, new RegExp(`<meta\\b(?=[^>]*\\bname=["']${name}["'])[^>]*>`, 'i'), tag);
}

function setMetaProperty(html, property, content) {
  const tag = `<meta property="${escapeHtml(property)}" content="${escapeHtml(content)}" />`;
  return replaceTag(html, new RegExp(`<meta\\b(?=[^>]*\\bproperty=["']${property}["'])[^>]*>`, 'i'), tag);
}

function setCanonical(html, canonicalUrl) {
  const tag = `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`;
  return replaceTag(html, /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i, tag);
}

function setAlternates(html, alternates = []) {
  const links = alternates
    .map(
      (alternate) =>
        `<link rel="alternate" hreflang="${escapeHtml(alternate.hreflang)}" href="${escapeHtml(alternate.href)}" />`,
    )
    .join('\n    ');

  const withoutAlternates = html.replace(/\s*<link\b(?=[^>]*\brel=["']alternate["'])[^>]*>\s*/gi, '\n');
  return withoutAlternates.replace(/(<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>)/i, `$1\n    ${links}`);
}

function setSchema(html, schema) {
  const script = `<script type="application/ld+json" id="schema-org">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`;
  return replaceTag(
    html,
    /<script\b(?=[^>]*\bid=["']schema-org["'])(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/i,
    script,
  );
}

function setHtmlLang(html, lang) {
  return html.replace(/<html\b[^>]*>/i, `<html lang="${escapeHtml(lang)}">`);
}

function setAppContent(html, content) {
  return html.replace('<div id="app"></div>', `<div id="app">${content}</div>`);
}

function injectSeo(html, seo) {
  const canonicalUrl = absoluteUrl(seo.canonicalPath);
  const image = seo.image || DEFAULT_IMAGE;
  const imageWidth = seo.imageWidth || (image === DEFAULT_IMAGE ? '512' : '1200');
  const imageHeight = seo.imageHeight || (image === DEFAULT_IMAGE ? '512' : '630');

  let nextHtml = setHtmlLang(html, seo.locale);
  nextHtml = setTitle(nextHtml, seo.title);
  nextHtml = setMetaName(nextHtml, 'description', seo.description);
  nextHtml = setMetaName(nextHtml, 'robots', seo.robots || 'index, follow, max-image-preview:large');
  nextHtml = setCanonical(nextHtml, canonicalUrl);
  nextHtml = setAlternates(nextHtml, seo.alternates || []);
  nextHtml = setMetaProperty(nextHtml, 'og:locale', seo.ogLocale);
  nextHtml = setMetaProperty(nextHtml, 'og:type', seo.type || 'website');
  nextHtml = setMetaProperty(nextHtml, 'og:site_name', 'RoBible');
  nextHtml = setMetaProperty(nextHtml, 'og:title', seo.title);
  nextHtml = setMetaProperty(nextHtml, 'og:description', seo.description);
  nextHtml = setMetaProperty(nextHtml, 'og:url', canonicalUrl);
  nextHtml = setMetaProperty(nextHtml, 'og:image', image);
  nextHtml = setMetaProperty(nextHtml, 'og:image:width', imageWidth);
  nextHtml = setMetaProperty(nextHtml, 'og:image:height', imageHeight);
  nextHtml = setMetaProperty(nextHtml, 'og:image:alt', seo.imageAlt || seo.title);
  nextHtml = setMetaName(nextHtml, 'twitter:card', seo.twitterCard || 'summary');
  nextHtml = setMetaName(nextHtml, 'twitter:title', seo.title);
  nextHtml = setMetaName(nextHtml, 'twitter:description', seo.description);
  nextHtml = setMetaName(nextHtml, 'twitter:image', image);
  nextHtml = setSchema(nextHtml, seo.schema);
  if (seo.staticOnly) {
    nextHtml = nextHtml.replace(/\s*<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=["']\/assets\/[^"']+["'])[^>]*><\/script>/i, '');
  }
  return setAppContent(nextHtml, seo.content);
}

async function writeRoute(pathname, html) {
  const filePath = path.join(DIST_DIR, `${pathname.replace(/^\/+/, '')}.html`);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, html);
}

function getWebsiteSchema(versionData) {
  return [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'RoBible',
      url: `${SITE_URL}/`,
      inLanguage: versionData.config.locale,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_URL}/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'RoBible',
      url: `${SITE_URL}/`,
      logo: DEFAULT_IMAGE,
    },
    {
      '@type': 'Book',
      '@id': `${SITE_URL}/#bible-${versionData.config.value}`,
      name: versionData.config.bibleName,
      alternateName: versionData.config.shortName,
      inLanguage: versionData.config.locale,
      isAccessibleForFree: true,
      url: `${SITE_URL}/`,
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ];
}

function getAlternates(versionDataList, { book, chapter, verse }) {
  if (book === null || book === undefined) {
    return [];
  }

  const alternates = versionDataList.map((versionData) => ({
    hreflang: versionData.config.hreflang,
    href: absoluteUrl(
      buildBiblePath({
        version: versionData.config.value,
        map: versionData.map,
        book,
        chapter,
        verse,
      }),
    ),
  }));

  return [...alternates, { hreflang: 'x-default', href: alternates[0]?.href || `${SITE_URL}/` }];
}

function getBookContent(versionData, book) {
  const bookName = versionData.map[book];
  const chapters = versionData.bible[book] || [];
  const chapterLinks = chapters
    .map(
      (_chapter, index) =>
        `<li><a href="${buildBiblePath({ version: versionData.config.value, map: versionData.map, book, chapter: index + 1 })}">${escapeHtml(
          `${versionData.config.chapterLabel} ${index + 1}`,
        )}</a></li>`,
    )
    .join('');

  return `<article class="seo-prerender">
    <nav><a href="/">RoBible</a> / <span>${escapeHtml(versionData.config.bibleName)}</span></nav>
    <h1>${escapeHtml(bookName)} - ${escapeHtml(versionData.config.bibleName)}</h1>
    <p>${escapeHtml(versionData.config.seo.bookDescription(bookName, versionData.config.bibleName))}</p>
    <ol>${chapterLinks}</ol>
  </article>`;
}

// ── Qué versículos llevan enlace propio en la página de capítulo ────────────
//
// Esto es lo que agotó la cuota de funciones de Netlify en diciembre de 2026.
// Cada una de las 4.756 páginas de capítulo emitía un `<a href>` por versículo,
// o sea **124.400 URLs de función anunciadas** a cualquiera que recorra el
// sitio. Y la ruta `/biblia/<v>/<libro>/<cap>/<versículo>` la sirve
// `verse-meta`: un solo recorrido completo son 124.400 invocaciones, el 99,5 %
// del tope mensual del plan.
//
// El `Disallow: /biblia/*/*/*/*` del robots.txt no basta porque hay quien lo
// ignora: medido el 19 dic 2026 contra producción, AhrefsBot, SemrushBot,
// DataForSeoBot y hasta `python-requests` recibían 200 en esas URLs.
//
// Así que el enlace se emite SÓLO para los versículos que de verdad se indexan,
// que son los mismos que reciben su línea `Allow:` en el robots.txt y su
// entrada en `verses.xml` — 106 referencias × 4 versiones = 424 anclas. Los
// otros 123.982 conservan su `id="v<n>"`, que es el ancla del scroll y lo único
// que la aplicación necesita, y su número deja de ser un enlace.
//
// El índice sale de `GOLDEN_VERSES`, la MISMA fuente que las líneas `Allow:`
// más abajo: si se usara `combinarIndexables` entraríamos a enlazar también los
// versículos del día, que hoy siguen bajo el `Disallow` general —y un enlace a
// una URL prohibida es exactamente la trampa que esto viene a cerrar.
const INDICE_ENLAZABLES = crearIndice(GOLDEN_VERSES);

function getChapterContent(versionData, book, chapter) {
  const bookName = versionData.map[book];
  const verses = versionData.bible[book]?.[chapter - 1] || [];
  const verseLinks = verses
    .map((text, index) => {
      const verse = index + 1;
      const numero = esIndexable(INDICE_ENLAZABLES, book, chapter, verse)
        ? `<a href="${buildBiblePath({
            version: versionData.config.value,
            map: versionData.map,
            book,
            chapter,
            verse,
          })}">${verse}</a>`
        : `${verse}`;
      return `<p id="v${verse}">${numero}. ${escapeHtml(text)}</p>`;
    })
    .join('');

  return `<article class="seo-prerender">
    <nav>
      <a href="/">RoBible</a> /
      <a href="${buildBiblePath({ version: versionData.config.value, map: versionData.map, book })}">${escapeHtml(bookName)}</a>
    </nav>
    <h1>${escapeHtml(`${bookName} ${chapter}`)}</h1>
    <p>${escapeHtml(versionData.config.seo.chapterDescription(bookName, chapter, versionData.config.bibleName))}</p>
    ${verseLinks}
  </article>`;
}

function getBreadcrumbSchema(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.href,
    })),
  };
}

function getSitemapUrlXml(item) {
  const alternates = (item.alternates || [])
    .map(
      (alt) => `    <xhtml:link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}" />`,
    )
    .join('\n');
  return `  <url>
    <loc>${escapeHtml(item.loc)}</loc>
    <lastmod>${escapeHtml(item.lastmod || TODAY)}</lastmod>
    <changefreq>${escapeHtml(item.changefreq || 'monthly')}</changefreq>
    <priority>${escapeHtml(item.priority || '0.6')}</priority>${alternates ? `\n${alternates}` : ''}
  </url>`;
}

async function writeSitemap(fileName, urls) {
  const hasAlternates = urls.some((item) => item.alternates && item.alternates.length > 0);
  const xmlns = hasAlternates
    ? 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"'
    : 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset ${xmlns}>
${urls.map(getSitemapUrlXml).join('\n')}
</urlset>
`;
  const filePath = path.join(DIST_DIR, fileName);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, xml);
}

async function writeSitemapIndex(entries) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries
  .map(
    (entry) => `  <sitemap>
    <loc>${escapeHtml(absoluteUrl(entry))}</loc>
    <lastmod>${TODAY}</lastmod>
  </sitemap>`,
  )
  .join('\n')}
</sitemapindex>
`;

  // Also write to public/ so it stays in sync
  await writeFile(path.join(DIST_DIR, 'sitemap.xml'), xml);
  const publicPath = path.join(ROOT_DIR, 'public', 'sitemap.xml');
  await writeFile(publicPath, xml);
}

function getTopicMatches(versionData, topic) {
  if (Array.isArray(topic.references)) {
    return topic.references
      .map(([book, chapter, verse]) => ({
        book,
        chapter,
        verse,
        text: versionData.bible[book]?.[chapter - 1]?.[verse - 1] || '',
      }))
      .filter((match) => match.text);
  }

  const keywords = topic.keywords || [];
  const normalizedKeywords = keywords.map(normalize);
  const matches = [];

  versionData.bible.forEach((chapters, book) => {
    chapters.forEach((verses, chapterIndex) => {
      verses.forEach((text, verseIndex) => {
        const normalizedText = normalize(text);

        if (normalizedKeywords.some((keyword) => normalizedText.includes(keyword))) {
          matches.push({
            book,
            chapter: chapterIndex + 1,
            verse: verseIndex + 1,
            text,
          });
        }
      });
    });
  });

  return matches.slice(0, 80);
}

function getTopicContent(versionData, topic, matches) {
  const items = matches
    .map((match) => {
      const reference = `${versionData.map[match.book]} ${match.chapter}:${match.verse}`;
      const href = buildBiblePath({
        version: versionData.config.value,
        map: versionData.map,
        book: match.book,
        chapter: match.chapter,
        verse: match.verse,
      });

      return `<li><a href="${href}">${escapeHtml(reference)}</a><p>${escapeHtml(match.text)}</p></li>`;
    })
    .join('');

  return `<article class="seo-prerender">
    <nav><a href="/">RoBible</a> / <span>${escapeHtml(topic.title)}</span></nav>
    <h1>${escapeHtml(topic.title.replace(' | Biblia Online', ''))}</h1>
    <p>${escapeHtml(topic.description)}</p>
    <ol>${items}</ol>
  </article>`;
}

// Contenido prerenderizado de una colección curada (/versete/<slug>).
//
// Se pinta con la Biblia por defecto, no con las cuatro: la URL es una sola y
// la aplicación reescribe el texto con la versión activa nada más arrancar.
// Aquí lo que importa es que el rastreador —y quien llega con JavaScript
// desactivado— vea los versículos escritos, no un div vacío.
function getCuratedContent(tema, versiculos) {
  const items = versiculos
    .map(({ referencia, texto, href }) => `<li><a href="${href}">${escapeHtml(referencia)}</a><p>${escapeHtml(texto)}</p></li>`)
    .join('');

  return `<article class="seo-prerender">
    <nav><a href="/">RoBible</a> / <a href="/teme">Teme</a></nav>
    <h1>${escapeHtml(tema.names.ro)}</h1>
    <p>${escapeHtml(tema.intros.ro)}</p>
    <ol>${items}</ol>
  </article>`;
}

async function loadVersionData() {
  // Sólo las versiones con datos Y marcadas como indexables.
  //
  // `indexable: false` no es lo mismo que no estar disponible: esas versiones
  // se leen y se comparan igual dentro de la aplicación, pero no generan
  // páginas estáticas ni entran en el sitemap. Cada versión indexada añade
  // ~1.190 páginas de capítulo al rastreo, y el rastreo de Google ya se comió
  // 100 GB de ancho de banda en quince días (CLAUDE.md, trampa 83). Una versión
  // por idioma es la que se posiciona; las demás existen para leerlas.
  const available = BIBLE_VERSIONS.filter((v) => v.available !== false && v.indexable !== false);
  return Promise.all(
    available.map(async (config) => {
      const [map, bible] = await Promise.all([
        readFile(path.join(DATA_DIR, config.value, 'bible.map.json'), 'utf8').then(JSON.parse),
        readFile(path.join(DATA_DIR, config.value, 'bible.json'), 'utf8').then(JSON.parse),
      ]);

      return { config, map, bible };
    }),
  );
}

/**
 * Escribe el `Allow` de cada versículo indexable en `dist/robots.txt` y
 * devuelve sus URLs para el sitemap.
 *
 * Por qué se genera y no se escribe a mano: son ~400 referencias × 4 versiones
 * = ~1.600 líneas. Mantenerlas a mano es garantía de que un día el `Allow`, el
 * sitemap y el `noindex` de la función dejen de coincidir — y cuando eso pasa
 * nadie se entera, porque el síntoma es una página que Google simplemente no
 * visita.
 *
 * El marcador de `public/robots.txt` se sustituye aquí. Si este script no
 * llegara a ejecutarse, el fichero se queda con el marcador como comentario y
 * el sitio sigue funcionando: los versículos quedarían todos cerrados, que es
 * el estado seguro.
 */
async function escribirVersiculosIndexables(versionDataList) {
  // Aquí van SÓLO los de oro, no los 283 del versículo del día.
  //
  // El motivo es el tamaño y es tonto pero real: como Googlebot y Bingbot
  // tienen grupo propio en robots.txt e ignoran el de `*`, cada `Allow` hay que
  // escribirlo TRES veces. Con los diarios incluidos serían ~4.800 líneas y
  // 200 KB de robots.txt; sólo con los de oro son ~1.300 y unos 55 KB.
  //
  // Los diarios no se pierden: `verse-meta` los marca `index, follow` igual
  // (usa la lista combinada), así que el día que se levante el `Disallow`
  // general se indexarán solos, sin tocar nada aquí.
  const referencias = GOLDEN_VERSES;
  if (referencias.length > MAXIMO_INDEXABLES) {
    throw new Error(
      `Hay ${referencias.length} versículos de oro y el tope es ${MAXIMO_INDEXABLES}. `
      + 'Cada uno son doce líneas de Allow en un robots.txt que Google se lee entero: '
      + 'si la lista crece sin freno deja de ser una lista blanca. Ver src/config/golden-verses.js.',
    );
  }

  const lineas = [];
  const urls = [];

  for (const versionData of versionDataList) {
    for (const ref of referencias) {
      // Una referencia puede no existir en una versión concreta (numeración
      // distinta en los Salmos, versículos partidos). Se comprueba contra el
      // texto real en vez de darlo por hecho: un `Allow` a una URL que devuelve
      // 404 no rompe nada, pero un sitemap lleno de 404 sí penaliza.
      const texto = versionData.bible?.[ref.book]?.[ref.chapter - 1]?.[ref.verse - 1];
      if (!texto) continue;

      const ruta = buildBiblePath({
        version: versionData.config.value,
        map: versionData.map,
        book: ref.book,
        chapter: ref.chapter,
        verse: ref.verse,
      });
      if (!ruta) continue;

      lineas.push(`Allow: ${ruta}`);
      urls.push({
        loc: absoluteUrl(ruta),
        // Estas 424 las sirve `verse-meta`: cada repaso que compra un `lastmod`
        // nuevo son 424 invocaciones de función. Y un versículo no cambia.
        lastmod: BIBLIA_LASTMOD,
        changefreq: 'monthly',
        priority: '0.6',
        alternates: getAlternates(versionDataList, { book: ref.book, chapter: ref.chapter, verse: ref.verse }),
      });
    }
  }

  const MARCADOR = '# {{VERSICULOS_INDEXABLES}}';
  const plantilla = await readFile(path.join(ROOT_DIR, 'public', 'robots.txt'), 'utf8');
  // Tres marcadores, uno por grupo (`*`, Googlebot, Bingbot): un bot obedece un
  // solo grupo, así que un `Allow` escrito únicamente en `*` no le llega a
  // Googlebot, que es justo a quien va dirigido.
  const marcadores = plantilla.split(MARCADOR).length - 1;
  if (marcadores !== 3) {
    throw new Error(
      `public/robots.txt tiene ${marcadores} marcadores ${MARCADOR} y deberían ser 3, uno por `
      + 'grupo (*, Googlebot, Bingbot). Un bot con grupo propio ignora el de `*`, así que si le '
      + 'falta su bloque no verá ni uno de los versículos indexables y no habrá forma de notarlo.',
    );
  }

  const bloque = [
    `# ${lineas.length} versículos indexables, generados por scripts/generate-seo.mjs.`,
    '# NO los edites aquí: salen de src/config/golden-verses.js. Cualquier cambio',
    '# a mano se pierde en el siguiente build.',
    ...lineas,
  ].join('\n');

  await writeFile(path.join(DIST_DIR, 'robots.txt'), plantilla.replaceAll(MARCADOR, bloque), 'utf8');
  return urls;
}

async function main() {
  const indexHtml = await readFile(path.join(DIST_DIR, 'index.html'), 'utf8');
  const versionDataList = await loadVersionData();
  const bookUrls = [];
  const chapterUrls = [];
  const topicUrls = [];

  for (const versionData of versionDataList) {
    for (const book of versionData.map.all || []) {
      const bookName = versionData.map[book];
      const bookPath = buildBiblePath({ version: versionData.config.value, map: versionData.map, book });
      const bookDescription = versionData.config.seo.bookDescription(bookName, versionData.config.bibleName);
      const bookSchema = {
        '@context': 'https://schema.org',
        '@graph': [
          ...getWebsiteSchema(versionData),
          {
            '@type': 'Book',
            name: `${bookName} - ${versionData.config.bibleName}`,
            isPartOf: { '@id': `${SITE_URL}/#bible-${versionData.config.value}` },
            inLanguage: versionData.config.locale,
            description: bookDescription,
            url: absoluteUrl(bookPath),
          },
          getBreadcrumbSchema([
            { name: 'RoBible', href: `${SITE_URL}/` },
            { name: versionData.config.bibleName, href: `${SITE_URL}/` },
            { name: bookName, href: absoluteUrl(bookPath) },
          ]),
        ],
      };

      await writeRoute(
        bookPath,
        injectSeo(indexHtml, {
          locale: versionData.config.locale,
          ogLocale: versionData.config.ogLocale,
          title: versionData.config.seo.bookTitle(bookName, versionData.config.bibleName),
          description: bookDescription,
          canonicalPath: bookPath,
          type: 'article',
          alternates: getAlternates(versionDataList, { book }),
          schema: bookSchema,
          content: getBookContent(versionData, book),
        }),
      );
      bookUrls.push({ loc: absoluteUrl(bookPath), lastmod: BIBLIA_LASTMOD, priority: '0.8' });

      const chapters = versionData.bible[book] || [];

      for (const [chapterIndex] of chapters.entries()) {
        const chapter = chapterIndex + 1;
        const reference = `${bookName} ${chapter}`;
        const chapterPath = buildBiblePath({ version: versionData.config.value, map: versionData.map, book, chapter });
        const chapterDescription = versionData.config.seo.chapterDescription(
          bookName,
          chapter,
          versionData.config.bibleName,
        );
        const chapterSchema = {
          '@context': 'https://schema.org',
          '@graph': [
            ...getWebsiteSchema(versionData),
            {
              '@type': 'Chapter',
              name: reference,
              isPartOf: { '@id': `${SITE_URL}/#bible-${versionData.config.value}` },
              inLanguage: versionData.config.locale,
              description: chapterDescription,
              url: absoluteUrl(chapterPath),
            },
            getBreadcrumbSchema([
              { name: 'RoBible', href: `${SITE_URL}/` },
              { name: bookName, href: absoluteUrl(bookPath) },
              { name: `${versionData.config.chapterLabel} ${chapter}`, href: absoluteUrl(chapterPath) },
            ]),
          ],
        };

        await writeRoute(
          chapterPath,
          injectSeo(indexHtml, {
            locale: versionData.config.locale,
            ogLocale: versionData.config.ogLocale,
            title: versionData.config.seo.chapterTitle(reference, versionData.config.bibleName),
            description: chapterDescription,
            canonicalPath: chapterPath,
            type: 'article',
            alternates: getAlternates(versionDataList, { book, chapter }),
            schema: chapterSchema,
            content: getChapterContent(versionData, book, chapter),
          }),
        );
        chapterUrls.push({ loc: absoluteUrl(chapterPath), lastmod: BIBLIA_LASTMOD, priority: '0.7', alternates: getAlternates(versionDataList, { book, chapter }) });

        // No se generan páginas estáticas por versículo. Antes había una por
        // versículo y versión (~31.000 archivos cada una): hinchaban el build y
        // el repositorio de despliegue, y sobre todo hacían que Googlebot
        // recorriera decenas de miles de URLs casi idénticas. Encima estaban
        // marcadas `noindex` pero seguían anunciándose en el sitemap, así que
        // el rastreo se gastaba para nada.
        //
        // Los versículos siguen siendo direccionables: la aplicación resuelve
        // /biblia/<version>/<libro>/<cap>/<versiculo>, y para que al compartir
        // el enlace se vea el texto correcto, netlify.toml enruta esa forma a
        // la función verse-meta, que genera las etiquetas al vuelo.
      }
    }
  }

  for (const topic of TOPICS) {
    const versionData = versionDataList.find((item) => item.config.value === topic.version);

    if (!versionData) {
      continue;
    }

    const matches = getTopicMatches(versionData, topic);
    const topicSchema = {
      '@context': 'https://schema.org',
      '@graph': [
        ...getWebsiteSchema(versionData),
        {
          '@type': 'CollectionPage',
          name: topic.title.replace(' | Biblia Online', ''),
          description: topic.description,
          inLanguage: versionData.config.locale,
          url: absoluteUrl(topic.path),
          hasPart: matches.slice(0, 20).map((match) => ({
            '@type': 'CreativeWork',
            name: `${versionData.map[match.book]} ${match.chapter}:${match.verse}`,
            text: match.text,
            url: absoluteUrl(
              buildBiblePath({
                version: versionData.config.value,
                map: versionData.map,
                book: match.book,
                chapter: match.chapter,
                verse: match.verse,
              }),
            ),
          })),
        },
      ],
    };

    await writeRoute(
      topic.path,
      injectSeo(indexHtml, {
        locale: versionData.config.locale,
        ogLocale: versionData.config.ogLocale,
        title: topic.title,
        description: topic.description,
        canonicalPath: topic.path,
        type: 'website',
        schema: topicSchema,
        staticOnly: true,
        content: getTopicContent(versionData, topic, matches),
      }),
    );
    topicUrls.push({ loc: absoluteUrl(topic.path), lastmod: TODAY, priority: '0.7' });
  }

  // Static SPA routes (not generated as HTML files but important for SEO)
  // Landing page: 4 idiomas independientes via ?lang=xx — incluye alternates con hreflang.
  // Los 4 hreflang están hardcodeados (ro/es/en/zh) porque la landing funciona
  // en los 4 idiomas aunque solo ro y es tengan Biblia cargada en este momento.
  const landingAlternates = [
    { hreflang: 'ro', href: absoluteUrl('/landing') },
    { hreflang: 'es', href: absoluteUrl('/landing?lang=es') },
    { hreflang: 'en', href: absoluteUrl('/landing?lang=en') },
    { hreflang: 'zh', href: absoluteUrl('/landing?lang=zh') },
    { hreflang: 'x-default', href: absoluteUrl('/landing') },
  ];
  const staticRoutes = [
    { loc: absoluteUrl('/'), lastmod: TODAY, changefreq: 'weekly', priority: '1.0' },
    { loc: absoluteUrl('/landing'), lastmod: TODAY, changefreq: 'monthly', priority: '0.9', alternates: landingAlternates },
    // Solo rutas que la app resuelve de verdad. Los paths salen de
    // `bible-versions.js` (indexPath / favoritesPath / notesPath) y hoy son los
    // mismos en ro y es. Antes se publicaban además /temas, /favoritos,
    // /favoriti, /notas y /notite: devolvían 200 pintando la vista de lectura,
    // es decir soft-404. Si algún día se traducen los paths por idioma, añadir
    // aquí las variantes que existan.
    { loc: absoluteUrl('/indice'), lastmod: TODAY, changefreq: 'monthly', priority: '0.8' },
    { loc: absoluteUrl('/favorites'), lastmod: TODAY, changefreq: 'weekly', priority: '0.7' },
    { loc: absoluteUrl('/notes'), lastmod: TODAY, changefreq: 'weekly', priority: '0.7' },
    // El índice del blog de predicaciones. Las predicaciones sueltas van en
    // sitemaps/sermons.xml, que sirve una función porque se publican entre
    // despliegues; esta portada, en cambio, existe siempre.
    { loc: absoluteUrl('/predici'), lastmod: TODAY, changefreq: 'weekly', priority: '0.8' },
    // El manual de predicación. Contenido 100% estático —sale de
    // `app.homiletics.*` y `app.sermons.type_*`, ya en el bundle—, así que no
    // necesita una función de Netlify como `/predici`: la SPA la resuelve
    // igual que `/indice` o `/favorites`.
    { loc: absoluteUrl('/ghid-predicare'), lastmod: TODAY, changefreq: 'monthly', priority: '0.7' },
    // Presentación del Modo Proyección. SÍ se indexa, al revés que `/proiectie`,
    // que es la herramienta: la búsqueda que se quiere capturar es «proiecție
    // versete biserică» y va dirigida a quien no sabe que la función existe.
    { loc: absoluteUrl('/proiectie-biserici'), lastmod: TODAY, changefreq: 'monthly', priority: '0.8' },
  ];

  // ── Colecciones curadas (/versete/<slug>) ─────────────────────────────────
  //
  // Se prerenderizan de verdad, al contrario que los temas de los usuarios: son
  // seis páginas, no treinta mil (trampa 6 de CLAUDE.md), y son las únicas del
  // sitio con un texto de presentación escrito a mano. La lista se lee del JSON
  // que genera build-curated-topics.mjs para no repetirla en dos sitios.
  //
  // `/teme` NO se anuncia en el sitemap: sigue con noindex, igual que antes.
  const versionPorDefecto = versionDataList.find((item) => item.config.value === 'vdc') || versionDataList[0];

  try {
    const curadas = JSON.parse(await readFile(path.join(ROOT_DIR, 'public', 'data', 'curated-topics.json'), 'utf8'));

    for (const tema of curadas.topics || []) {
      const ruta = `/versete/${tema.slug}`;
      const versiculos = tema.verses
        .map(({ book, chapter, verse }) => ({
          referencia: `${versionPorDefecto.map[book]} ${chapter}:${verse}`,
          texto: versionPorDefecto.bible[book]?.[chapter - 1]?.[verse - 1] || '',
          href: buildBiblePath({
            version: versionPorDefecto.config.value,
            map: versionPorDefecto.map,
            book,
            chapter,
            verse,
          }),
        }))
        .filter((item) => item.texto);

      const esquema = {
        '@context': 'https://schema.org',
        '@graph': [
          ...getWebsiteSchema(versionPorDefecto),
          {
            '@type': 'CollectionPage',
            name: tema.names.ro,
            description: tema.intros.ro,
            inLanguage: versionPorDefecto.config.locale,
            url: absoluteUrl(ruta),
            hasPart: versiculos.map(({ referencia, texto, href }) => ({
              '@type': 'CreativeWork',
              name: referencia,
              text: texto,
              url: absoluteUrl(href),
            })),
          },
          getBreadcrumbSchema([
            { name: 'RoBible', href: `${SITE_URL}/` },
            { name: tema.names.ro, href: absoluteUrl(ruta) },
          ]),
        ],
      };

      await writeRoute(
        ruta,
        injectSeo(indexHtml, {
          locale: versionPorDefecto.config.locale,
          ogLocale: versionPorDefecto.config.ogLocale,
          title: `${tema.names.ro} | RoBible`,
          description: tema.intros.ro.slice(0, 155),
          canonicalPath: ruta,
          type: 'article',
          schema: esquema,
          content: getCuratedContent(tema, versiculos),
        }),
      );

      staticRoutes.push({ loc: absoluteUrl(ruta), lastmod: TODAY, changefreq: 'monthly', priority: '0.8' });
    }
  } catch (error) {
    // Sin el fichero el build sale igual, sólo que sin las colecciones. Se avisa
    // porque es un fallo silencioso: la página seguiría funcionando en la app.
    console.warn(`Colecciones curadas: no se han generado (${error.message})`);
  }

  // ── Versículos indexables ───────────────────────────────────────────────
  // Las 124.400 URLs de versículo están cerradas en robots.txt; estas pocas
  // son la excepción. Las tres salidas —el `Allow`, el sitemap y el `index,
  // follow` de verse-meta— se calculan de la MISMA lista, así que no pueden
  // decir cosas distintas.
  const verseUrls = await escribirVersiculosIndexables(versionDataList);

  await writeSitemap('sitemaps/static.xml', staticRoutes);
  await writeSitemap('sitemaps/books.xml', bookUrls);
  await writeSitemap('sitemaps/chapters.xml', chapterUrls);
  await writeSitemap('sitemaps/topics.xml', topicUrls);
  await writeSitemap('sitemaps/verses.xml', verseUrls);

  // sitemaps/sermons.xml se referencia en el índice pero NO se escribe aquí: lo
  // sirve una función de Netlify, porque las predicaciones se publican entre
  // despliegues y un sitemap estático las dejaría fuera hasta el siguiente.
  // Ver netlify/functions/sermons-sitemap.mjs y la redirección de netlify.toml.
  await writeSitemapIndex(['/sitemaps/static.xml', '/sitemaps/books.xml', '/sitemaps/chapters.xml', '/sitemaps/topics.xml', '/sitemaps/verses.xml', '/sitemaps/sermons.xml']);

  console.log(
    `Generated SEO pages: ${bookUrls.length} books, ${chapterUrls.length} chapters, ${topicUrls.length} topics, ${verseUrls.length} verse URLs.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
