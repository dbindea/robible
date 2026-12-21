/**
 * Qué Biblias están DESCARGADAS en este dispositivo.
 *
 * Es el único dueño de esa pregunta. Antes no había ninguno: la única
 * comprobación del proyecto era `estaGuardada()` dentro de
 * `cross-version-search.service.js`, no estaba exportada, la usaba sólo la pista
 * de «busca en otra versión» y se conformaba con que existiera la clave de
 * `bible.json`. Con eso, ninguna pantalla podía decirle al usuario qué se lleva
 * descargado, que es justo lo que hace falta antes de salir de casa.
 *
 * Tres cosas que parecen detalles y no lo son:
 *
 * 1. **Se miran los DOS ficheros.** `App.svelte` pide `bible.map.json` y
 *    `bible.json` en el mismo `Promise.all`, así que una descarga interrumpida
 *    puede dejar el texto sin el mapa. Mirando sólo uno, la versión se declara
 *    descargada y al abrirla cae en la pantalla de error — que es exactamente el
 *    fallo que esto viene a evitar.
 * 2. **Hay un cuarto estado, `desconocido`.** `caches` no existe en contexto no
 *    seguro ni antes de que el service worker se instale. Devolver `ausente` ahí
 *    haría que en la primera visita TODAS las versiones salieran con aviso.
 *    La marca es positiva y nada más: se enseña «Disponible sin conexión»
 *    cuando consta, y no se enseña nada cuando no se sabe.
 * 3. **No se abre `CACHE_NAME` por su nombre.** `caches.match` sin nombre busca
 *    en todas las cachés, y los datos viven desde la v45 en `robible-datos-v1`,
 *    aparte de la versionada. Nombrar la caché aquí sería duplicar una constante
 *    de `public/sw.js`, que es la única fuente de verdad de esos nombres
 *    (trampa 2).
 */

export const COMPLETA = 'completa';
export const PARCIAL = 'parcial';
export const AUSENTE = 'ausente';
export const DESCONOCIDO = 'desconocido';

const ficherosDe = (version) => [
  `/data/${encodeURIComponent(version)}/bible.map.json`,
  `/data/${encodeURIComponent(version)}/bible.json`,
];

const hayCacheApi = () => typeof caches !== 'undefined' && typeof caches.match === 'function';

/**
 * @param {string} version
 * @returns {Promise<'completa'|'parcial'|'ausente'|'desconocido'>}
 */
export async function estadoDeVersion(version) {
  if (!version) return DESCONOCIDO;
  if (!hayCacheApi()) return DESCONOCIDO;

  try {
    const presentes = await Promise.all(ficherosDe(version).map(async (ruta) => Boolean(await caches.match(ruta))));

    if (presentes.every(Boolean)) return COMPLETA;
    if (presentes.some(Boolean)) return PARCIAL;
    return AUSENTE;
  } catch {
    return DESCONOCIDO;
  }
}

/**
 * El estado de varias versiones de una vez.
 * @param {string[]} versiones
 * @returns {Promise<Record<string, string>>}
 */
export async function estadoDeVersiones(versiones = []) {
  const pares = await Promise.all(versiones.map(async (v) => [v, await estadoDeVersion(v)]));
  return Object.fromEntries(pares);
}

/** ¿Se puede leer esta versión sin conexión? Sólo `completa` cuenta. */
export async function estaDisponibleSinConexion(version) {
  return (await estadoDeVersion(version)) === COMPLETA;
}

/**
 * Las que sí se pueden leer ahora mismo, de entre las que se le pasen.
 *
 * Se usa para ofrecer una salida cuando la elegida no está: el propietario lo
 * pidió con estas palabras — «si falta una traducción, ofrece las disponibles
 * sin cambiarla en silencio».
 */
export async function versionesDisponiblesSinConexion(versiones = []) {
  const estados = await estadoDeVersiones(versiones);
  return versiones.filter((v) => estados[v] === COMPLETA);
}

/**
 * Cuánto ocupa la copia y si el navegador la tiene protegida del desalojo.
 *
 * `persisted` en `false` significa que los ~9,8 MB están en el cubo que el
 * navegador vacía primero cuando falta espacio: «la descargué hace unos días»
 * puede dejar de ser cierto sin que nada lo diga. No se pide aquí —eso lo hace
 * `main.js` al arrancar—, aquí sólo se informa.
 */
export async function estadoDelAlmacenamiento() {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;

  try {
    const { usage, quota } = await navigator.storage.estimate();
    const persistido = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return { usados: usage || 0, cuota: quota || 0, persistido };
  } catch {
    return null;
  }
}
