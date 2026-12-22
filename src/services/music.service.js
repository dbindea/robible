/**
 * Music service — música ambiental de fondo para la lectura.
 *
 * Tres ambientes, cada uno con dos formas de sonar:
 *
 *   1. **Pista de audio**, si el fichero existe en `/assets/audio/`. Se reproduce
 *      con Web Audio (`AudioBufferSourceNode.loop = true`), que empalma el final
 *      con el principio a nivel de muestra; con un `<audio loop>` normal se oiría
 *      un hueco en cada vuelta.
 *   2. **Síntesis procedural**, si no hay fichero o falla al cargar.
 *
 * El fichero es OPCIONAL a propósito. Los tres ambientes suenan hoy sin ningún
 * MP3 en el repositorio: cero problemas de licencia, cero bytes añadidos a la
 * instalación y funcionan sin conexión desde el primer día. Cuando haya pistas
 * con licencia clara, basta con dejarlas en la ruta que indica cada ambiente y
 * pasan a usarse solas, sin tocar código. Ver `public/assets/audio/CREDITS.md`.
 *
 * Ojo: la síntesis no pretende imitar una grabación. Busca dar a cada ambiente
 * un carácter propio y reconocible, y sobre todo no competir con la lectura.
 */

import { writable } from 'svelte/store';

// ── Qué está sonando AHORA ────────────────────────────────────────────────────
//
// No es lo mismo que `$ttsAmbient`, y confundirlos ya costaba un botón que
// mentía: `ttsAmbient` es la preferencia GUARDADA, y la barra la usaba para
// marcar el ambiente activo. Quien salía de `/scroll` con «rugăciune» elegido
// volvía a entrar, veía el icono de la nota macizo y el botón marcado, **y no
// sonaba nada** — porque esa pantalla no arranca música al montarse.
//
// Es un store y no la función `getCurrentTrack()` que ya existía porque
// `getCurrentTrack` lee una variable de módulo y **Svelte no reacciona a ella**
// (CLAUDE.md, trampa 23): el marcado nunca se repintaría.
export const musicPlaying = writable('none');

// ── Ambientes ─────────────────────────────────────────────────────────────────
//
// LOS NOMBRES QUE SE VEN EN PANTALLA NO SON ESTAS CLAVES, y desde el 22 dic
// 2026 están deliberadamente CRUZADOS. Las etiquetas viven en
// `app.tts.ambient_<clave>` de los cuatro ficheros de idioma, y son:
//
//     'none'      (silencio, no está aquí)  →  «Liniște» / Silencio
//     'ebraica'                             →  «Ebraică» / Hebreo
//     'rugaciune'                           →  «Pian» / Piano
//     'liniste'                             →  «Muzică» / Música
//
// Sí: la clave `liniste` se enseña como «Muzică» y el silencio se llama
// «Liniște». Leído aquí parece un error y NO LO ES — es lo que pidió el
// propietario. No «arregles» la incoherencia renombrando las claves:
//
//   · `robible:tts:ambient` guarda la clave literal, y `migrateAmbience` manda
//     a `'none'` cualquier valor que no reconozca. Quien tuviera `liniste`
//     guardado se encontraría la música apagada sin explicación.
//   · Peor: crear un `liniste` que signifique SILENCIO sería un valor válido
//     para `migrateAmbience`, así que quien tenía música se quedaría mudo y
//     nada fallaría.
//   · Y los MP3 se llaman como la clave (`/assets/audio/<clave>.mp3`), así que
//     renombrarla da un 404 que `loadTrack` resuelve cayendo a la SÍNTESIS sin
//     avisar: el usuario oiría osciladores en vez de la pista.
//
// `url`          ruta de la pista, si algún día existe. Si no está, se sintetiza.
// `octave`       registro base: más bajo = más envolvente y menos presente.
// `chordSeconds` cuánto dura cada acorde. Largo = ambiente; corto = canción.
// `peak`         volumen de cada voz. El conjunto se regula aparte con setVolume.
// `drone`        nota tenida bajo la progresión, para dar cuerpo.
// `root`         tónica, en semitonos sobre Do. Cada ambiente tiene la suya: con
//                los tres en Do sonaban a lo mismo y cambiar no se notaba.
// `progression`  grados sobre la tónica, con el tipo de acorde.
export const AMBIENCES = [
  {
    key: 'ebraica',
    url: '/assets/audio/ebraica.mp3',
    octave: 3,
    root: 2, // Re
    chordSeconds: 10,
    peak: 0.045,
    drone: true,
    waveform: 'triangle',
    // Frigia dominante, el modo *Ahava Raba* de la liturgia judía:
    // 1 - b2 - 3 - 4 - 5 - b6 - b7. Lo que da ese color tan reconocible es la
    // segunda aumentada entre la b2 y la 3ª mayor, y el movimiento I → bII → I.
    progression: [
      { root: 0, type: 'maj' },
      { root: 1, type: 'maj' },
      { root: 0, type: 'maj' },
      { root: 5, type: 'min' },
    ],
  },
  {
    key: 'rugaciune',
    url: '/assets/audio/rugaciune.mp3',
    root: 9, // La, grave y oscuro
    // Dos octavas por debajo del ambiente neutro: es lo que pide "más grave,
    // más envolvente, menos aguda". Acordes muy largos y casi sin melodía, para
    // que se pueda orar o escuchar la Biblia sin que la música tire de la atención.
    octave: 2,
    chordSeconds: 14,
    peak: 0.05,
    drone: true,
    waveform: 'sine',
    progression: [
      { root: 0, type: 'min7' },
      { root: 0, type: 'sus4' },
      { root: 8, type: 'maj7' },
      { root: 5, type: 'min7' },
    ],
  },
  {
    key: 'liniste',
    url: '/assets/audio/liniste.mp3',
    root: 5, // Fa, más abierto
    // El más discreto de los tres: pads suaves, sin dramatismo, pensado para
    // dejarlo puesto de fondo mientras se lee.
    octave: 4,
    chordSeconds: 8,
    peak: 0.035,
    drone: false,
    waveform: 'sine',
    progression: [
      { root: 0, type: 'maj7' },
      { root: 5, type: 'maj7' },
      { root: 9, type: 'min7' },
      { root: 7, type: 'sus4' },
    ],
  },
];

export const getAmbience = (key) => AMBIENCES.find((a) => a.key === key) || null;

/**
 * Qué ambiente queda al pulsar uno: el mismo que suena lo APAGA.
 *
 * Función aparte porque la regla tiene una sutileza que se olvida al leerla en
 * medio de un manejador: se compara contra lo que está SONANDO, no contra lo
 * elegido. Al entrar en la pantalla de lectura la preferencia guardada puede
 * decir «rugaciune» sin que suene nada —no se arranca música al montar—, y
 * comparando contra ella el primer toque «apagaría» algo que nunca estuvo
 * encendido.
 *
 * El apagado no se puede poner dentro de `play()`: ahí vive la guarda
 * `currentTrack === key && (sourceNode || progressionTimer)` que convierte la
 * segunda llamada en un no-op, y esa guarda lleva las protecciones anti-race
 * de la trampa 12. El interruptor es cosa de quien llama.
 *
 * @param {string} pedido  la clave que se acaba de pulsar
 * @param {string} sonando la que está sonando ahora mismo
 * @returns {string} la clave que hay que poner: 'none' para callar
 */
export const siguienteAmbiente = (pedido, sonando) =>
  (pedido === 'none' || pedido === sonando ? 'none' : pedido);

/**
 * Una pista de audio con el ambiente dado, para grabarla en un vídeo.
 *
 * Monta un grafo APARTE y efímero. No se engancha el que está sonando, y no es
 * una preferencia estética:
 *
 *   · es compartido con la pantalla de lectura y con `/scroll`;
 *   · `voiceGain` tiene 1,5 s de fundido de entrada, así que el vídeo
 *     empezaría subiendo de volumen;
 *   · `musicGain` lleva el nivel que dejó el usuario, que puede ser cero;
 *   · y `pause()` llama a `suspend()`, que CONGELA el reloj del contexto
 *     (trampa 12): una grabación colgada de él se quedaría muda sin más.
 *
 * Sólo funciona con los ambientes que tienen fichero. Los sintetizados se
 * quedan fuera a propósito: reproducir una progresión de osciladores durante la
 * grabación obligaría a duplicar aquí todo el motor de síntesis.
 *
 * @returns {Promise<{stream: MediaStream, detener: () => void}|null>}
 */
export const pistaParaVideo = async (clave, { segundos = 10, volumen = 0.5 } = {}) => {
  const ambience = getAmbience(clave);
  if (!ambience || typeof AudioContext === 'undefined') return null;

  const contexto = new AudioContext();
  try {
    const respuesta = await fetch(ambience.url);
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const buffer = await contexto.decodeAudioData(await respuesta.arrayBuffer());

    const destino = contexto.createMediaStreamDestination();
    const ganancia = contexto.createGain();
    ganancia.connect(destino);

    const fuente = contexto.createBufferSource();
    fuente.buffer = buffer;
    fuente.loop = true;
    fuente.connect(ganancia);

    // Entra y sale con un fundido corto. Un vídeo que empieza y acaba a pelo
    // suena a corte, y el de `play()` dura 1,5 s — demasiado para diez.
    const ahora = contexto.currentTime;
    const fundido = 0.6;
    ganancia.gain.setValueAtTime(0, ahora);
    ganancia.gain.linearRampToValueAtTime(volumen, ahora + fundido);
    ganancia.gain.setValueAtTime(volumen, ahora + segundos - fundido);
    ganancia.gain.linearRampToValueAtTime(0, ahora + segundos);

    fuente.start(0);

    return {
      stream: destino.stream,
      detener: () => {
        try { fuente.stop(); } catch { /* ya parada */ }
        contexto.close().catch(() => {});
      },
    };
  } catch {
    // Sin fichero no hay audio, y el vídeo se graba mudo. No es un error:
    // `ebraica` se sintetiza y no tiene MP3 (trampa 12).
    contexto.close().catch(() => {});
    return null;
  }
};

/**
 * Traduce el valor guardado en localStorage al catálogo actual.
 *
 * Antes sólo había dos opciones: 'prayer' (el MP3) y 'none'. El comentario del
 * store hablaba además de 'procedural', que el player nunca llegó a usar. Quien
 * tenga cualquiera de esas dos cae en 'rugaciune', que es lo más parecido a lo
 * que venía escuchando; así nadie se encuentra la música apagada de repente.
 */
export const migrateAmbience = (value) => {
  if (value === 'none') return 'none';
  if (getAmbience(value)) return value;
  if (value === 'prayer' || value === 'procedural') return 'rugaciune';
  return 'none';
};

// Silencio al entrar y al salir, para que no "arranque" de golpe.
const FADE_IN_SEC = 1.5;
const FADE_OUT_SEC = 1.0;

const CHORD_INTERVALS = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  sus4: [0, 5, 7],
};



let audioContext = null;
let masterGain = null;
let musicGain = null;
let _initialized = false;
let desiredVolume = 0.5;

// Buffers por ambiente. Se cachean para que la segunda reproducción arranque al
// instante, y se recuerda cuáles no existen para no volver a pedirlos.
const trackBuffers = new Map();
const trackMissing = new Set();
const trackLoading = new Map();

// ── Una reproducción, un nodo de ganancia ────────────────────────────────────
//
// Todo colgaba antes de `musicGain`, el mismo nodo que regula el volumen del
// usuario. Eso hacía imposible parar bien: `stop()` programaba un desvanecido de
// un segundo sobre ese nodo y el `play()` siguiente lo cancelaba de inmediato
// para hacer su propio fundido de entrada, así que la pista vieja seguía sonando
// —y subiendo de volumen— encima de la nueva. Al cambiar de ambiente se oían las
// dos a la vez, que es justo lo que parece "no ha cambiado nada".
//
// Ahora cada reproducción cuelga de su propio `voiceGain`. Apagar una no toca a
// la otra, el volumen del usuario vive aparte y no hay rampas que se pisen.
let voiceGain = null;
let sourceNode = null;

// Estado de la síntesis
let activeVoices = [];
let progressionTimer = null;
let progressionIndex = 0;
let droneVoices = [];

let currentTrack = 'none';

const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// ── Contexto de audio ─────────────────────────────────────────────────────────
async function initContext() {
  if (_initialized) return;

  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();

    masterGain = audioContext.createGain();
    masterGain.gain.value = 1.0;
    masterGain.connect(audioContext.destination);

    musicGain = audioContext.createGain();
    // `musicGain` es SÓLO el volumen del usuario y se queda donde él lo deje.
    // Antes arrancaba en 0 porque hacía también de fundido de entrada, y por eso
    // cada `play()` lo reescribía y borraba el nivel elegido con el deslizador.
    // El fundido vive ahora en el nodo de cada reproducción.
    musicGain.gain.value = desiredVolume;
    musicGain.connect(masterGain);

    _initialized = true;
  } catch (err) {
    console.warn('[music] Web Audio API no disponible:', err.message);
  }
}

async function resumeContext() {
  if (audioContext && audioContext.state === 'suspended') {
    await audioContext.resume();
  }
}

// ── Carga de la pista ─────────────────────────────────────────────────────────
/**
 * Intenta descargar y decodificar la pista de un ambiente. Devuelve null si no
 * existe o no se puede decodificar, que es el caso normal mientras no haya
 * ficheros: entonces suena la síntesis.
 *
 * El fallo se recuerda en `trackMissing` para no repetir la petición en cada
 * play; sin eso, cada arranque pagaría un 404.
 */
async function loadTrack(ambience) {
  if (!ambience?.url) return null;
  if (trackBuffers.has(ambience.key)) return trackBuffers.get(ambience.key);
  if (trackMissing.has(ambience.key)) return null;
  if (trackLoading.has(ambience.key)) return trackLoading.get(ambience.key);

  const promesa = (async () => {
    try {
      const response = await fetch(ambience.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();
      const buffer = await audioContext.decodeAudioData(arrayBuffer);
      trackBuffers.set(ambience.key, buffer);
      return buffer;
    } catch {
      // Silencio deliberado: no tener fichero es el estado normal, no un error.
      trackMissing.add(ambience.key);
      return null;
    } finally {
      trackLoading.delete(ambience.key);
    }
  })();

  trackLoading.set(ambience.key, promesa);
  return promesa;
}

/** Precarga sin reproducir, para que al pulsar play ya esté decodificada. */
export async function preload(key) {
  await initContext();
  if (!audioContext) return false;
  return !!(await loadTrack(getAmbience(key)));
}

// ── Síntesis ──────────────────────────────────────────────────────────────────
function playChord(rootMidi, rootOffset, type, when, duration, ambience) {
  if (!audioContext) return;

  const intervals = CHORD_INTERVALS[type] || CHORD_INTERVALS.maj;
  for (const interval of intervals) {
    const freq = midiToFreq(rootMidi + rootOffset + interval);

    const osc = audioContext.createOscillator();
    osc.type = ambience.waveform || 'sine';
    osc.frequency.value = freq;

    const gain = audioContext.createGain();
    const peak = ambience.peak;
    // Ataque y caída largos: lo que evita que se oiga como una canción.
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(peak, when + 1.5);
    gain.gain.setValueAtTime(peak, when + duration - 2);
    gain.gain.linearRampToValueAtTime(0, when + duration);

    osc.connect(gain);
    gain.connect(voiceGain);
    osc.start(when);
    osc.stop(when + duration + 0.1);

    const voz = { osc, gain };
    activeVoices.push(voz);
    // Sin esto la lista crecía sin parar: cada acorde añadía tres o cuatro voces
    // y ninguna se retiraba al acabar sola. En una lectura larga acababa con
    // cientos de osciladores muertos que `stop()` recorría uno a uno.
    osc.addEventListener('ended', () => {
      const i = activeVoices.indexOf(voz);
      if (i >= 0) activeVoices.splice(i, 1);
      try { gain.disconnect(); } catch { /* ya desconectado */ }
    });
  }
}

/**
 * Nota tenida bajo la progresión. Da cuerpo y hace que los cambios de acorde no
 * se perciban como cortes. Se arranca una vez y dura hasta el stop.
 */
function startDrone(rootMidi, ambience) {
  if (!audioContext) return;
  for (const offset of [0, 12]) {
    const osc = audioContext.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = midiToFreq(rootMidi + offset);

    const gain = audioContext.createGain();
    const peak = ambience.peak * (offset === 0 ? 0.9 : 0.35);
    gain.gain.setValueAtTime(0, audioContext.currentTime);
    gain.gain.linearRampToValueAtTime(peak, audioContext.currentTime + 3);

    osc.connect(gain);
    gain.connect(voiceGain);
    osc.start();

    droneVoices.push({ osc, gain });
  }
}

function startProgression(ambience) {
  if (!audioContext) return;
  const rootMidi = 12 * (ambience.octave + 1) + (ambience.root ?? 0);

  if (ambience.drone && !droneVoices.length) startDrone(rootMidi, ambience);

  const playNext = () => {
    if (currentTrack === 'none' || !audioContext) return;
    const chord = ambience.progression[progressionIndex];
    playChord(rootMidi, chord.root, chord.type, audioContext.currentTime + 0.05, ambience.chordSeconds, ambience);
    progressionIndex = (progressionIndex + 1) % ambience.progression.length;
    progressionTimer = setTimeout(playNext, (ambience.chordSeconds - 1.5) * 1000);
  };

  playNext();
}

function clearSynthVoices() {
  for (const voice of [...activeVoices, ...droneVoices]) {
    try { voice.osc.stop(); } catch { /* ya parado */ }
    try { voice.gain.disconnect(); } catch { /* ya desconectado */ }
  }
  activeVoices = [];
  droneVoices = [];
  if (progressionTimer) {
    clearTimeout(progressionTimer);
    progressionTimer = null;
  }
}

// ── API pública ───────────────────────────────────────────────────────────────
/**
 * Arranca la música. `track` es la clave de un ambiente ('ebraica',
 * 'rugaciune', 'liniste') o 'none'.
 *
 * Debe llamarse desde un gesto del usuario (click): los navegadores bloquean
 * el audio automático.
 */
export async function play(track = 'liniste') {
  const key = migrateAmbience(track);
  if (key === 'none') return;

  const ambience = getAmbience(key);
  if (!ambience) return;

  await initContext();
  if (!audioContext) return;
  await resumeContext();

  if (currentTrack === key && (sourceNode || progressionTimer)) return;

  stop();
  currentTrack = key;

  // Se marca AQUÍ y no al final: debajo hay un `await loadTrack()` que la
  // primera vez descarga un MP3 de 3 MB, y marcar sólo al acabar dejaba el
  // botón sin responder unos segundos justo después de pulsarlo. Si otra
  // llamada se adelanta durante esa espera, habrá pasado por `stop()` y habrá
  // puesto la suya, así que el valor que queda es siempre el último pedido.
  musicPlaying.set(key);

  const buffer = await loadTrack(ambience);

  // stop() pudo haberse llamado mientras se descargaba
  if (currentTrack !== key) return;

  // Nodo propio de esta reproducción. Nace en silencio y sube; el anterior se
  // apaga por su cuenta en `stop()`, sin que ninguno pise la rampa del otro.
  voiceGain = audioContext.createGain();
  voiceGain.gain.value = 0;
  voiceGain.connect(musicGain);

  if (buffer) {
    sourceNode = audioContext.createBufferSource();
    sourceNode.buffer = buffer;
    sourceNode.loop = true; // bucle infinito, sin hueco entre vueltas
    sourceNode.connect(voiceGain);
    sourceNode.start(0);
  } else {
    startProgression(ambience);
  }

  // Fundido de entrada sobre el nodo propio. `musicGain` queda para el volumen
  // del usuario y no se toca aquí: antes se reescribía en cada play y borraba
  // el nivel que el usuario acababa de elegir con el deslizador.
  const now = audioContext.currentTime;
  voiceGain.gain.setValueAtTime(0, now);
  voiceGain.gain.linearRampToValueAtTime(1, now + FADE_IN_SEC);
}

/**
 * Congela el audio. `suspend()` para el reloj del contexto, así que al reanudar
 * la pista sigue exactamente donde estaba.
 */
export function pause() {
  if (progressionTimer) {
    clearTimeout(progressionTimer);
    progressionTimer = null;
  }
  if (audioContext && audioContext.state === 'running') {
    audioContext.suspend();
  }
}

export async function resume() {
  if (audioContext && audioContext.state === 'suspended') {
    await audioContext.resume();
  }
  // La síntesis necesita que se reprograme el temporizador; la pista no, porque
  // el AudioBufferSourceNode sigue vivo dentro del contexto suspendido.
  if (currentTrack !== 'none' && !sourceNode && !progressionTimer) {
    const ambience = getAmbience(currentTrack);
    if (ambience) startProgression(ambience);
  }
}

export function stop() {
  // Se sueltan las referencias ANTES de apagar nada: si mientras se desvanece
  // entra un `play()`, ya no puede tocar lo que está muriendo.
  const nodo = sourceNode;
  const salida = voiceGain;
  sourceNode = null;
  voiceGain = null;

  clearSynthVoices();
  currentTrack = 'none';
  progressionIndex = 0;
  musicPlaying.set('none');

  if (!salida) return;

  if (audioContext) {
    const now = audioContext.currentTime;
    salida.gain.cancelScheduledValues(now);
    salida.gain.setValueAtTime(salida.gain.value, now);
    salida.gain.linearRampToValueAtTime(0, now + FADE_OUT_SEC);
  }

  // El desconectado va por temporizador de pared y no por `node.stop(cuando)`.
  // El reloj del contexto se congela al pausar (`suspend()`), así que un stop
  // programado sobre ese reloj **no llega nunca**: la pista se quedaba viva y
  // volvía a sonar en cuanto algo reanudaba el contexto. Con `setTimeout` el
  // apagado ocurre igual, esté el audio corriendo o suspendido.
  setTimeout(() => {
    try { nodo?.stop(); } catch { /* ya parado */ }
    try { nodo?.disconnect(); } catch { /* ya desconectado */ }
    try { salida.disconnect(); } catch { /* ya desconectado */ }
  }, FADE_OUT_SEC * 1000 + 60);
}

export function setVolume(vol) {
  desiredVolume = Math.max(0, Math.min(1, vol));
  if (musicGain && audioContext) {
    // Rampa corta para que el slider no produzca clicks.
    const now = audioContext.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(musicGain.gain.value, now);
    musicGain.gain.linearRampToValueAtTime(desiredVolume, now + 0.1);
  }
}

export function setMasterVolume(vol) {
  if (masterGain) {
    masterGain.gain.value = Math.max(0, Math.min(1, vol));
  }
}

export function getCurrentTrack() {
  return currentTrack || 'none';
}

/** true si ese ambiente está sonando desde un fichero y no sintetizado. */
export function isUsingTrackFile(key) {
  return trackBuffers.has(key);
}

export function isAvailable() {
  return !!(window.AudioContext || window.webkitAudioContext);
}

export const musicService = {
  play,
  pause,
  resume,
  stop,
  preload,
  setVolume,
  setMasterVolume,
  getCurrentTrack,
  isUsingTrackFile,
  isAvailable,
};
