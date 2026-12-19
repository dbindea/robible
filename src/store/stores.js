import { writable } from 'svelte/store';
import {
  BIBLE_VERSIONS,
  DEFAULT_BIBLE_VERSION,
  getBibleVersionConfig,
  getBibleVersionConfigOrDefault,
  getAvailableBibleVersions,
  getDefaultCompareWith,
} from '../config/bible-versions.js';
import { parseBiblePath, parseLegacyVersePath } from '../services/bible-route.service.js';
import { PALETTES, SYSTEM_DARK, SYSTEM_LIGHT, getPalette, isValidPalette, migratePalette } from '../config/palettes.js';

export { PALETTES };

export const BIBLE_VERSION_STORAGE_KEY = 'selectedBibleVersion';
export const COMPARE_WITH_STORAGE_KEY = 'robible:compareWith';
export const THEME_STORAGE_KEY = 'robible:theme';
export const IMMERSIVE_STORAGE_KEY = 'robible:immersive';
export { DEFAULT_BIBLE_VERSION, getBibleVersionConfig, getBibleVersionConfigOrDefault, getAvailableBibleVersions, getDefaultCompareWith };
export const bibleVersions = BIBLE_VERSIONS;

export const isValidBibleVersion = (value) => {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(value);
};

const getSavedFilter = () => {
  try {
    return JSON.parse(localStorage.getItem('filter') || '{}');
  } catch {
    return {};
  }
};

const getSavedBibleVersion = () => {
  try {
    const url = new URL(window.location.href);
    const pathVersion = parseBiblePath(url.pathname)?.version || parseLegacyVersePath(url.pathname)?.version;
    const requestedVersion = url.searchParams.get('version') || pathVersion;

    if (isValidBibleVersion(requestedVersion)) {
      return requestedVersion;
    }

    const version = localStorage.getItem(BIBLE_VERSION_STORAGE_KEY);
    return isValidBibleVersion(version) ? version : DEFAULT_BIBLE_VERSION;
  } catch {
    return DEFAULT_BIBLE_VERSION;
  }
};

const isValidThemeMode = (value) => isValidPalette(value);

const getSystemThemeMode = () => {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? SYSTEM_DARK : SYSTEM_LIGHT;
  } catch {
    return SYSTEM_LIGHT;
  }
};

const getSavedThemeMode = () => {
  try {
    // `migratePalette` traduce los antiguos 'light' / 'dark': quien ya tenía
    // RoBible instalado conserva su preferencia en lugar de volver al defecto.
    return migratePalette(localStorage.getItem(THEME_STORAGE_KEY)) || getSystemThemeMode();
  } catch {
    return getSystemThemeMode();
  }
};

const applyThemeMode = (themeMode) => {
  try {
    const paleta = getPalette(themeMode);
    document.documentElement.dataset.theme = paleta.id;
    // `color-scheme` sigue siendo binario aunque haya cinco paletas: es lo que
    // le dice al navegador de qué color pintar las barras de scroll y los
    // controles nativos. Sepia y cald son claras; nocturn, oscura.
    document.documentElement.style.colorScheme = paleta.scheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paleta.themeColor);
  } catch {
    // The theme store can still be used in memory if document is unavailable.
  }
};

export const createDefaultSearchForm = () => ({
  searchText: null,
  searchType: 'smart',
  testament: 'all',
  book: [],
  chapter: [],
});

// Copia normalizada del formulario. Los arrays también se clonan: si se
// reutilizara la referencia, el alias que se describe abajo seguiría abierto
// por `book` y `chapter`.
/**
 * Los tres tipos de búsqueda por texto son ahora uno.
 *
 * «Contiene la expresión» y «contiene las palabras» eran dos radios que el
 * usuario tenía que entender y elegir antes de buscar. Desde el 25 sep 2026 hay
 * un solo modo, `smart`, que empieza por la expresión y amplía a las palabras
 * sueltas sólo si se quedó corto (`UMBRAL_AMPLIACION` en `filter.service.js`).
 *
 * Aquí se traduce cualquier tipo viejo, que es lo que llega de una búsqueda
 * guardada en el servidor o de un `localStorage` de antes del cambio. Sin esto,
 * un formulario restaurado con `every` dejaba los dos radios sin marcar —el
 * valor no es el de ninguno— y el usuario no podía saber en qué modo estaba.
 * `reference` es el único que se conserva, porque sigue siendo un modo aparte.
 */
const normalizarTipo = (tipo) => (tipo === 'reference' ? 'reference' : 'smart');

const createSearchForm = (form = {}) => ({
  searchText: form.searchText || null,
  searchType: normalizarTipo(form.searchType),
  testament: form.testament || 'all',
  book: Array.isArray(form.book) ? [...form.book] : [],
  chapter: Array.isArray(form.chapter) ? [...form.chapter] : [],
});

// ── El store nunca guarda el objeto que le entregan, sino una copia ──────────
//
// Sidebar hace `bind:value={searchForm.searchText}` sobre su propio objeto y
// luego lo mete en el store. Result lee `$: searchForm = $filter`, así que a
// partir de ese momento los dos apuntaban al MISMO objeto: teclear en el
// buscador mutaba en silencio el estado de Result, sin pasar por el store y sin
// notificar a nadie.
//
// El síntoma era éste: buscabas por referencia, borrabas con el aspa, escribías
// otra vez y al pulsar la sugerencia la URL cambiaba pero el texto no. Result
// veía un `searchText` que creía vacío, su guarda `if (!searchForm.searchText)`
// daba falso y se negaba a sincronizar el libro y el capítulo desde la URL.
// La primera búsqueda sí funcionaba porque hasta el primer `updateFilter` cada
// componente tenía su propia copia.
//
// Copiando en `set` el alias no puede volver a formarse, ni aquí ni en el
// próximo sitio que escriba en el store.
const _filter = writable(createSearchForm(getSavedFilter()));

// ── Guardar el formulario es cosa del store, no de la búsqueda ───────────────
//
// El `localStorage.setItem('filter', …)` vivía DENTRO de `getFilterResult`, que
// se ejecuta en cada pulsación del teclado: un `JSON.stringify` y una escritura
// síncrona por tecla, en el mismo hilo que pinta. Además convertía en impura una
// función que por lo demás lo era, y obligaba a doblar `localStorage` en los
// tests sólo para poder buscar en una Biblia de juguete.
//
// Aquí se escribe con un respiro de 400 ms: lo guardado sólo sirve para
// restaurar el formulario al recargar (`getSavedFilter`), así que no hace falta
// que esté al día al milisegundo.
let temporizadorGuardado = null;
const guardarFiltro = (form) => {
  if (typeof window === 'undefined') return;
  if (temporizadorGuardado) clearTimeout(temporizadorGuardado);
  temporizadorGuardado = setTimeout(() => {
    try {
      localStorage.setItem('filter', JSON.stringify(form));
    } catch {
      // Sin almacenamiento (modo privado, cuota llena) se pierde la
      // restauración al recargar y nada más: la búsqueda sigue funcionando.
    }
  }, 400);
};

export const filter = {
  subscribe: _filter.subscribe,
  set: (value) => {
    const form = createSearchForm(value);
    guardarFiltro(form);
    _filter.set(form);
  },
  update: (fn) =>
    _filter.update((actual) => {
      const form = createSearchForm(fn(actual));
      guardarFiltro(form);
      return form;
    }),
};

/**
 * El formulario con el que se llega a una referencia concreta.
 *
 * Irse a un versículo es ABANDONAR la búsqueda, y el formulario tiene que
 * quedar apuntando al destino. Lo que pasa si no:
 *
 * - **Con `searchText` puesto**, `Result.svelte` se niega a sincronizar libro y
 *   capítulo desde la dirección —su guarda es `if (!searchForm.searchText)`— y
 *   el clic en la sugerencia *parece no hacer nada*: la URL cambia y la
 *   pantalla se queda con cero versículos y el título de la búsqueda.
 * - **Sin libro**, `syncCurrentBiblePath` reescribe la dirección a `/` y el
 *   clic lleva a la portada.
 *
 * El capítulo va en base 0 en el formulario y en base 1 en la URL, que es el
 * mismo par de índices que usa `Result.svelte` al sincronizarse desde ella.
 *
 * @param {object} form el formulario actual (se conserva el ámbito)
 * @param {{book: number, chapter: number|null}} referencia el destino
 * @param {string} [searchType] con qué modo se queda el buscador
 */
export const createReferenceSearchForm = (form, referencia, searchType) =>
  createSearchForm({
    ...form,
    searchText: null,
    searchType: searchType || form?.searchType,
    book: Number.isInteger(referencia?.book) ? [referencia.book] : [],
    chapter: Number.isInteger(referencia?.chapter) ? [referencia.chapter - 1] : [],
  });

/**
 * El formulario con el que se lanza una búsqueda POR TEXTO.
 *
 * Existe porque `book` hace dos oficios incompatibles: sin texto es **el
 * capítulo que se está leyendo** —`getFilterResult` devuelve justo ese capítulo
 * cuando no hay nada que buscar— y con texto es **el ámbito de la búsqueda**.
 * Mientras nadie buscaba nada daba igual; al escribir una palabra, no.
 *
 * Lo que pasaba, medido contra la VDC el 19 dic 2026: leyendo un capítulo,
 * `Result.svelte` escribe su libro en el store, el panel se queda con esa foto
 * y la vuelve a publicar con cada tecla, así que la búsqueda salía acotada a un
 * libro que el usuario nunca eligió. `pastorul` devolvía 3 de 22, `Dumnezeu`
 * 205 de 3.963 y `Alfa si Omega` CERO de 4. Y no hay síntoma: el aviso de
 * «caută în toată Biblia» sólo salta con cero resultados (trampa 93), así que
 * los 205 pasan por una búsqueda normal y nadie se entera de que faltan 3.758.
 *
 * La regla es por tanto: **el ámbito de una búsqueda por texto sólo existe si
 * el usuario lo eligió a mano** —el cajón de libros, una búsqueda guardada que
 * ya lo traía—. Venir leyendo un libro no es elegirlo. Sin texto no se toca
 * nada: ahí `book` es la lectura y el store manda.
 *
 * Devuelve sólo la lista de libros y no un formulario entero a propósito: así
 * el panel no cambia de paso la forma de su objeto —`searchText: ''` se
 * convertiría en `null` y `searchType` se normalizaría— y esta regla se puede
 * probar sola.
 *
 * @param {object} form el formulario tal cual lo tiene el panel
 * @param {boolean} ambitoElegido si el libro lo puso el usuario a propósito
 * @returns {number[]} los libros a los que se acota la búsqueda
 */
export const ambitoDeBusqueda = (form, ambitoElegido) => {
  const libros = Array.isArray(form?.book) ? form.book : Number.isInteger(form?.book) ? [form.book] : [];
  if (!form?.searchText) return libros;
  return ambitoElegido ? libros : [];
};

export const selectedBibleVersion = writable(getSavedBibleVersion());
export const themeMode = writable(getSavedThemeMode());

// Compare-with version: which secondary Bible to load for compare mode
const isValidCompareWith = (value, primary) => {
  if (typeof value !== 'string' || !isValidBibleVersion(value)) return false;
  // No puede ser igual a la versión primaria
  if (value === primary) return false;
  // Tiene que estar en la lista de versiones disponibles
  return BIBLE_VERSIONS.some((v) => v.value === value && v.available);
};

const getSavedCompareWith = () => {
  try {
    const saved = localStorage.getItem(COMPARE_WITH_STORAGE_KEY);
    const primary = localStorage.getItem(BIBLE_VERSION_STORAGE_KEY) || DEFAULT_BIBLE_VERSION;
    if (isValidCompareWith(saved, primary)) return saved;
  } catch {
    // ignore
  }
  return getDefaultCompareWith(getSavedBibleVersion());
};

// LAZY LOADING: No cargamos la compare Bible hasta que el usuario entre en modo comparación
// Esto evita descargar ~8MB (2 Biblias) en cada visita
export const compareWithVersion = writable(null); // Inicia null, se setea cuando usuario entra en compare

compareWithVersion.subscribe((value) => {
  try {
    if (value) {
      localStorage.setItem(COMPARE_WITH_STORAGE_KEY, value);
    } else {
      localStorage.removeItem(COMPARE_WITH_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
});

// Helper para inicializar compareWith desde localStorage cuando usuario entra en modo comparación
export const initCompareVersion = () => {
  const saved = getSavedCompareWith();
  if (saved) {
    compareWithVersion.set(saved);
  }
};

selectedBibleVersion.subscribe((version) => {
  try {
    if (isValidBibleVersion(version)) {
      localStorage.setItem(BIBLE_VERSION_STORAGE_KEY, version);
    }
  } catch {
    // localStorage can be unavailable; the in-memory store still works.
  }

  // Si la versión primaria cambia y coincide con compareWith, reset compareWith al default
  compareWithVersion.update((cw) => {
    if (cw === version) {
      const fallback = getDefaultCompareWith(version);
      return fallback;
    }
    return cw;
  });
});

themeMode.subscribe((mode) => {
  if (!isValidThemeMode(mode)) {
    return;
  }

  applyThemeMode(mode);
});

try {
  const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  systemTheme.addEventListener('change', (event) => {
    if (!localStorage.getItem(THEME_STORAGE_KEY)) {
      // Sólo mientras el usuario no haya elegido paleta: en cuanto elige, manda
      // él y el sistema deja de opinar.
      themeMode.set(event.matches ? SYSTEM_DARK : SYSTEM_LIGHT);
    }
  });
} catch {
  // System theme detection is optional.
}

/**
 * Fija la paleta activa y la recuerda.
 *
 * Sustituye al antiguo `toggleThemeMode`: con cinco paletas, alternar deja de
 * tener sentido — no hay "la otra". El usuario elige de una lista.
 */
export const setThemeMode = (id) => {
  if (!isValidPalette(id)) return;

  themeMode.set(id);

  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Theme changes still apply for this session if storage is unavailable.
  }
};

export const resetFilter = () => {
  const searchForm = createDefaultSearchForm();

  try {
    localStorage.removeItem('filter');
  } catch {
    // Ignore storage errors; filter state is still reset for this session.
  }

  filter.set(searchForm);
  return searchForm;
};

// Immersive reading mode
const getSavedImmersiveMode = () => {
  try {
    const saved = localStorage.getItem(IMMERSIVE_STORAGE_KEY);
    return saved === 'true';
  } catch {
    return false;
  }
};

export const immersiveMode = writable(getSavedImmersiveMode());

immersiveMode.subscribe((value) => {
  try {
    localStorage.setItem(IMMERSIVE_STORAGE_KEY, String(value));
  } catch {
    // localStorage can be unavailable.
  }
  // Also toggle body class for CSS targeting
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('immersive-mode', value);
  }
});

export const toggleImmersiveMode = () => {
  immersiveMode.update((v) => !v);
};
