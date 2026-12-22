/**
 * Graba la tarjeta de un versículo —o de un texto propio— como vídeo corto.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * PARA QUÉ
 *
 * Un estado de WhatsApp dura unos diez segundos, y los cuatro fondos animados
 * de la aplicación se mueven: en la imagen fija eso se pierde. El vídeo lleva
 * al lienzo la MISMA animación que la proyección hace con `@keyframes`, a una
 * velocidad que se note en diez segundos.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * EL CONTENEDOR MANDA, Y NO ES EL QUE SALE POR DEFECTO
 *
 * WhatsApp exige MP4 con H.264. Un `.webm` se envía y NO SE REPRODUCE, que es
 * la peor forma de fallar: el usuario cree que ha publicado algo. Y `webm` es
 * justo lo que `MediaRecorder` elige si no se le dice nada.
 *
 * Por eso se pide MP4 explícitamente y en orden, y si no hay ninguno se avisa
 * en vez de entregar un fichero que no se va a ver. Medido en Chrome 159:
 * `video/mp4;codecs=avc1.42E01E,mp4a.40.2` está soportado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * LA GRABACIÓN VA EN TIEMPO REAL, Y ESO CAMBIA EL BOTÓN
 *
 * `MediaRecorder` graba lo que el lienzo enseña, según pasa: diez segundos de
 * vídeo cuestan diez segundos de reloj. La imagen se pregenera en cada cambio
 * de la vista previa justamente para que `navigator.share` salga del gesto del
 * usuario (CLAUDE.md, trampa 19); **con el vídeo eso no se puede**, porque
 * cada cambio de fondo costaría otros diez segundos.
 *
 * De ahí que sean DOS pulsaciones: una para generar, con su progreso, y otra
 * para compartir, que encuentra el fichero ya hecho. Una sola pulsación que
 * genere y comparta pierde la activación del gesto y degrada a descarga.
 */

/** Duración del clip. Un estado de WhatsApp dura unos diez segundos. */
export const SEGUNDOS = 10;

/** Fotogramas por segundo. 25 es suficiente para un fondo que se mueve despacio. */
export const FPS = 25;

/**
 * Los contenedores, en orden de preferencia.
 *
 * Los MP4 primero y el webm al final como último recurso — no porque sirva,
 * sino para poder decirle al usuario que el fichero no le va a funcionar en
 * WhatsApp en lugar de no darle nada.
 */
export const FORMATOS = [
  { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', paraWhatsapp: true },
  { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4', paraWhatsapp: true },
  { mime: 'video/mp4', ext: 'mp4', paraWhatsapp: true },
  { mime: 'video/webm;codecs=vp9', ext: 'webm', paraWhatsapp: false },
  { mime: 'video/webm;codecs=vp8', ext: 'webm', paraWhatsapp: false },
  { mime: 'video/webm', ext: 'webm', paraWhatsapp: false },
];

export const soportaVideo = () =>
  typeof MediaRecorder !== 'undefined'
  && typeof HTMLCanvasElement !== 'undefined'
  && typeof HTMLCanvasElement.prototype.captureStream === 'function';

/**
 * El primer formato que el navegador acepte, o `null` si no acepta ninguno.
 *
 * `isTypeSupported` es la única comprobación que vale: hay navegadores con
 * `MediaRecorder` que no graban vídeo del lienzo, y otros que aceptan el
 * contenedor y no el códec.
 */
export const elegirFormato = () => {
  if (!soportaVideo()) return null;
  return FORMATOS.find((f) => MediaRecorder.isTypeSupported(f.mime)) || null;
};

/**
 * Graba `segundos` de lo que `pintar(t)` dibuje en el lienzo.
 *
 * `pintar` recibe la posición dentro del bucle, de 0 a 1, no el tiempo en
 * segundos: así la misma función sirve para un clip de diez segundos y para
 * uno de cinco, y el bucle cierra por construcción.
 *
 * @param {object} opciones
 * @param {HTMLCanvasElement} opciones.lienzo
 * @param {(t:number)=>void} opciones.pintar
 * @param {number} [opciones.segundos]
 * @param {number} [opciones.fps]
 * @param {(avance:number)=>void} [opciones.onAvance] 0..1, para la barra
 * @param {MediaStream|null} [opciones.audio] pista ya preparada, si la hay
 * @returns {Promise<{blob: Blob, formato: object}>}
 */
export const grabarVideo = async ({
  lienzo,
  pintar,
  segundos = SEGUNDOS,
  fps = FPS,
  onAvance = () => {},
  audio = null,
}) => {
  const formato = elegirFormato();
  if (!formato) throw new Error('sin_soporte');

  // `captureStream(fps)` NO pinta nada: sólo dice cada cuánto mira el lienzo.
  // Quien dibuja es el bucle de abajo.
  const stream = lienzo.captureStream(fps);
  if (audio) for (const pista of audio.getAudioTracks()) stream.addTrack(pista);

  const trozos = [];
  const grabadora = new MediaRecorder(stream, { mimeType: formato.mime, videoBitsPerSecond: 6_000_000 });
  grabadora.ondataavailable = (e) => { if (e.data?.size) trozos.push(e.data); };

  const terminada = new Promise((resolve, reject) => {
    grabadora.onstop = () => resolve(new Blob(trozos, { type: formato.mime }));
    grabadora.onerror = (e) => reject(e.error || new Error('fallo_grabando'));
  });

  // Un fotograma de calentamiento ANTES de arrancar. El fondo `mist` guarda su
  // humo la primera vez que se le pide en movimiento —calcularlo cuesta unos
  // doscientos milisegundos— y sin esto esa espera caería dentro del clip, con
  // un tirón justo al empezar. Se pide en t casi cero, no en cero: el camino de
  // t=0 es el de la imagen fija y no toca la caché del vídeo.
  pintar(0.001);
  grabadora.start();

  // El bucle va contra el reloj de pared y no contra un contador de
  // fotogramas: si el móvil no da para 25 fps, lo que tiene que pasar es que
  // el clip dure diez segundos con menos fotogramas, no que dure quince.
  //
  // Y SE ABORTA SI LA PÁGINA SE ESCONDE. Medido: con la pestaña fuera de
  // primer plano, `requestAnimationFrame` baja a 3 por segundo —no es que
  // pintar sea lento, se midió en 0,2 a 0,6 ms por fotograma—, así que el clip
  // sale con cuatro fotogramas y dura dos segundos en vez de diez. Entregar
  // eso en silencio es peor que no entregar nada: el usuario publica un vídeo
  // roto y se entera por quien lo ve.
  const inicio = performance.now();
  let escondida = false;
  const alEsconderse = () => { if (document.hidden) escondida = true; };
  document.addEventListener('visibilitychange', alEsconderse);

  try {
    await new Promise((resolve, reject) => {
      const paso = () => {
        if (escondida) {
          reject(new Error('pagina_escondida'));
          return;
        }
        const transcurrido = (performance.now() - inicio) / 1000;
        const avance = Math.min(1, transcurrido / segundos);
        // El último fotograma se pinta en t<1 y no en 1: con 1 el bucle
        // repetiría el fotograma de t=0 y se vería un tirón al final.
        pintar(avance >= 1 ? 0.999 : avance);
        onAvance(avance);
        if (avance >= 1) resolve();
        else requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    });
  } catch (e) {
    grabadora.stop();
    for (const pista of stream.getTracks()) pista.stop();
    throw e;
  } finally {
    document.removeEventListener('visibilitychange', alEsconderse);
  }

  grabadora.stop();
  for (const pista of stream.getTracks()) pista.stop();

  return { blob: await terminada, formato };
};

/**
 * Comparte el vídeo con la hoja nativa.
 *
 * Igual que la imagen, pero sin pregenerar: el blob ya viene hecho de
 * `grabarVideo`, así que esta llamada sí sale del gesto del usuario.
 */
export const compartirVideo = async (blob, { nombre = 'robible', formato, texto = 'robible.com' }) => {
  const fichero = typeof File !== 'undefined'
    ? new File([blob], `${nombre}.${formato?.ext || 'mp4'}`, { type: blob.type })
    : null;

  if (fichero && navigator.canShare?.({ files: [fichero] })) {
    try {
      await navigator.share({ files: [fichero], text: texto });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nombre}.${formato?.ext || 'mp4'}`;
  a.click();
  // Sin esto el blob se queda vivo en memoria, y un vídeo de diez segundos no
  // son los pocos kilobytes de un PNG.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
};
