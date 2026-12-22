/**
 * Qué significa cada gesto en la Biblia a scroll (`/scroll`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUÉ ESTO ES UN MÓDULO Y NO UNAS LÍNEAS DENTRO DEL COMPONENTE
 *
 * La interacción de `/scroll` no tenía NI UN test: la lógica vivía dentro del
 * `.svelte`, que el runner de Node no puede importar. Y es justo la clase de
 * código que se rompe en silencio — un umbral mal puesto no da ningún error,
 * sólo hace que la barra salga sola mientras lees.
 *
 * Aquí no se toca el DOM: entran números y sale una intención.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * LAS TRES CONDICIONES DEL TOQUE, QUE NO SON UNA
 *
 * El toque-interruptor REVIERTE una decisión de diciembre de 2026 cuyo síntoma
 * está medido y escrito en CLAUDE.md (trampa 101): «leyendo, el dedo está en la
 * pantalla todo el rato pasando versículos y un golpe rápido recorre poco
 * aunque lleve mucha velocidad, así que contaba como toque y la barra salía
 * sola cada dos o tres versículos, encima de lo que se estaba leyendo».
 *
 * La regla de entonces era sólo DISTANCIA. Con ella vuelve el fallo. Hacen
 * falta tres a la vez:
 *
 *   1. recorrido corto          — no es un arrastre
 *   2. duración corta           — no es un dedo apoyado
 *   3. el carrete está quieto   — y ésta es la que de verdad lo arregla
 *
 * La tercera no es un refinamiento: el toque con el que se FRENA un scroll
 * inercial es indistinguible de un toque deliberado por distancia y por
 * duración. Sin ella, cada vez que alguien para el carrete con el dedo saldría
 * la barra encima del versículo.
 */

/** Píxeles de lado que convierten un roce en un deslizamiento deliberado. */
export const DESLIZAMIENTO_MINIMO = 60;

/**
 * Cuánto tiene que dominar el eje horizontal. Un scroll hecho con el pulgar
 * siempre se va un poco de lado; con 1,4 esa diagonal no cuenta como lateral.
 */
export const DOMINANCIA = 1.4;

/** Recorrido máximo que sigue siendo un toque y no un arrastre. */
export const TOQUE_MAXIMO_PX = 12;

/** Duración máxima de un toque. Por encima es un dedo apoyado, no un toque. */
export const TOQUE_MAXIMO_MS = 250;

/**
 * Cuánto se considera «el carrete se está moviendo» después del último evento
 * de desplazamiento. Es generoso a propósito: equivocarse hacia este lado
 * cuesta un toque ignorado, y hacia el otro cuesta la barra encima del texto.
 */
export const QUIETO_MS = 260;

/** Alto de la franja de cambio de capítulo, en altos de barra. */
export const FRANJA_EN_BARRAS = 2;

/**
 * La franja en la que un deslizamiento lateral cambia de capítulo: justo
 * ENCIMA de la barra y con dos veces su alto, que es lo que pidió el
 * propietario («un poquito más arriba, como dos veces la dimensión de esta
 * barra»).
 *
 * Se mide del nodo y no se escribe a ojo porque la barra crece con el ancho
 * (`clamp(2.2rem, 10.5vw, 2.75rem)`): en un móvil de 320 px y en uno de 430 no
 * mide lo mismo, y una franja fija caería en sitios distintos.
 *
 * @param {{top:number, height:number}|null} rectBarra
 * @returns {{arriba:number, abajo:number}|null} null si no hay barra que medir
 */
export const franjaDeCapitulo = (rectBarra) => {
  if (!rectBarra?.height) return null;
  const abajo = rectBarra.top;
  return { arriba: abajo - rectBarra.height * FRANJA_EN_BARRAS, abajo };
};

/** ¿Cae este punto dentro de la franja? */
export const enLaFranja = (y, franja) => !!franja && y >= franja.arriba && y <= franja.abajo;

/**
 * Qué pide el gesto que acaba de terminar.
 *
 * @param {object} g
 * @param {number} g.dx            desplazamiento horizontal, px
 * @param {number} g.dy            desplazamiento vertical, px
 * @param {number} g.ms            duración, ms
 * @param {boolean} g.sobreLaBarra el gesto empezó encima de la barra o de un panel
 * @param {boolean} g.enLaFranja   empezó en la franja de cambio de capítulo
 * @param {boolean} g.carreteQuieto el carrete no se estaba desplazando
 * @returns {'ocultar-barra'|'capitulo-siguiente'|'capitulo-anterior'|'alternar-barra'|null}
 */
export const interpretarGesto = ({
  dx = 0,
  dy = 0,
  ms = 0,
  sobreLaBarra = false,
  enLaFranja: franja = false,
  carreteQuieto = true,
} = {}) => {
  const lateral = Math.abs(dx) >= DESLIZAMIENTO_MINIMO && Math.abs(dx) >= Math.abs(dy) * DOMINANCIA;

  // Deslizar SOBRE la barra la esconde, en los dos sentidos. Es el único gesto
  // que hace algo encima de ella además de pulsar sus botones.
  if (sobreLaBarra) return lateral ? 'ocultar-barra' : null;

  // Deslizar de lado en la franja cambia de capítulo. A la izquierda avanza,
  // que es el sentido de pasar página.
  if (lateral && franja) return dx < 0 ? 'capitulo-siguiente' : 'capitulo-anterior';

  // Un toque, con las tres condiciones. Fuera de la franja y fuera de la barra.
  if (lateral) return null;
  const esToque = Math.abs(dx) <= TOQUE_MAXIMO_PX
    && Math.abs(dy) <= TOQUE_MAXIMO_PX
    && ms <= TOQUE_MAXIMO_MS
    && carreteQuieto;

  return esToque ? 'alternar-barra' : null;
};
