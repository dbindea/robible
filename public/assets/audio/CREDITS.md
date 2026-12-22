# Créditos de audio

## Cómo funciona la música en RoBible

Hay **tres ambientes**, definidos en `src/services/music.service.js`. Cada uno
puede sonar de dos formas:

1. **Desde un fichero de esta carpeta**, si existe.
2. **Sintetizado con Web Audio**, si no hay fichero o falla al cargar.

El fichero es **opcional a propósito**: un ambiente sin pista suena igual, sin
pedir bytes ni licencia. Para añadir una basta con dejarla aquí con el nombre
que toca y pasa a usarse sola, sin tocar código.

| Ambiente | Fichero esperado | Estado |
|---|---|---|
| `ebraica` | `ebraica.mp3` | Sintetizado (no hay fichero) |
| `rugaciune` | `rugaciune.mp3` | **Fichero** (ver abajo) |
| `liniste` | `liniste.mp3` | **Fichero** (ver abajo) |

`ebraica` se queda sintetizada a propósito y no es un hueco por llenar: es el
modo **frigio dominante** (1 · b2 · 3 · 4 · 5 · b6 · b7), que no se parece a
nada de lo que suele encontrarse como música ambiental. Una pista diatónica
corriente puesta ahí cumpliría el fichero y rompería la etiqueta, que dice
«ebraică» en los cuatro idiomas.

### Dónde suena

Las dos pantallas comparten ambiente y volumen (`robible:tts:ambient` y
`robible:tts:musicVolume`), así que elegirlo en una lo deja elegido en la otra:

- **MusicBible**, en la pantalla de lectura — `TtsPlayer.svelte`.
- **La Biblia a scroll** (`/scroll`) — el botón de la nota en su botonera.

En las dos, la música **se para al salir**. El servicio es un módulo y sobrevive
a la navegación: sin pararla seguiría sonando sobre el índice temático o el
perfil, sin ningún control a la vista para apagarla.

### Añadir una pista

1. Deja el archivo aquí con el nombre exacto de la tabla.
2. Añade su origen y licencia a este documento.
3. Bumpea `CACHE_NAME` en `public/sw.js` para que los usuarios con la PWA
   instalada reciban el archivo nuevo.

No hace falta tocar nada más: el servicio lo detecta al reproducir. Si el
archivo falta o no se puede decodificar, vuelve a la síntesis sin avisar —
no tener fichero es el estado normal, no un error.

**Requisitos de la pista**: instrumental, sin voz protagonista (compite con la
lectura), y que empalme razonablemente en bucle. Se reproduce con
`AudioBufferSourceNode.loop = true`, que une final y principio a nivel de
muestra, así que un corte brusco en los extremos se oirá en cada vuelta.

**Licencias**: sólo música propia, royalty-free con licencia que permita
realmente el uso, o dominio público. Nada de origen dudoso y nada enlazado
desde webs externas: los archivos viven en el repositorio para que la app
funcione sin conexión.

---

## ⚠️ Origen y licencia de las dos pistas actuales — PENDIENTE

Las dos pistas de abajo las aportó el propietario el **16 dic 2026**, como dos
enlaces de audio de YouTube. **No traen ningún dato de autoría**: la etiqueta
`encoder` dice sólo «Google» y no hay título, artista ni álbum, así que desde el
fichero no hay forma de saber de quién son.

Eso choca de frente con la regla de más arriba —«sólo música propia,
royalty-free con licencia que permita realmente el uso, o dominio público»— y se
deja escrito aquí para que no se olvide. **Falta por anotar el autor, el origen
y la licencia de cada una**; mientras tanto, lo único verificado es lo que se
midió del propio audio.

**Y desde el 22 dic 2026 el alcance es mayor, por decisión expresa del
propietario.** Estas pistas se mezclan en el vídeo que se genera para compartir
(«Creează video» en el diálogo de compartir), así que ya no sólo viajan dentro
de la PWA instalada: salen del dispositivo en un fichero que se publica en un
estado de WhatsApp. Se le advirtió de que eso es redistribuirlas y de que choca
con su propia regla, y respondió que se incluyeran igualmente. Queda anotado
aquí porque es donde se mirará el día que haga falta responder por ello.

Importa más de lo que parece porque estos ficheros **se redistribuyen**: viajan
dentro de la PWA instalada, no se enlazan desde fuera.

---

## `rugaciune.mp3`

- **Aportada por**: el propietario, 16 dic 2026 (origen y licencia pendientes)
- **Formato**: MP3 VBR ~89 kbps, 44,1 kHz, estéreo · 3,07 MB
- **Duración**: 288,750 s (4:48,75), en bucle continuo
- **Nivel**: −26,8 LUFS integrados, pico real −11,8 dBFS
- **Carácter**: fa menor, grave y envolvente — de ahí que sea ésta y no la otra
  la que va en `rugaciune`

Preparación a partir del original (63 min, −15,4 LUFS con picos a 0 dBFS):

1. Tramo de 49,00 s a 337,75 s. Se eligió barriendo inicio y duración a la vez
   y midiendo el parecido entre el final y el principio dentro de la ventana de
   fundido, que es lo que decide si la vuelta se oye.
2. Bucle cerrado con un **fundido cruzado de 12 s de potencia constante**: los
   últimos 12 s se mezclan sobre los 12 primeros. Así el final enlaza con lo que
   venía después y el principio con lo que venía antes, y no hay corte.
3. Bajada de 11,9 dB hasta −26,8 LUFS, el nivel de la casa.

## `liniste.mp3`

- **Aportada por**: el propietario, 16 dic 2026 (origen y licencia pendientes)
- **Formato**: MP3 VBR ~79 kbps, 44,1 kHz, estéreo · 3,03 MB
- **Duración**: 320,000 s (5:20), en bucle continuo
- **Nivel**: −26,8 LUFS integrados, pico real −12,3 dBFS
- **Carácter**: do mayor, más clara y ligera — el más discreto de los tres

Preparación a partir del original (12:22, −19,1 LUFS). El original resultó ser
**la misma pieza de 369,80 s pegada dos veces** (correlación 0,9999), y su frase
musical mide 16,81 s; el corte cae en frontera de frase, que es lo que hace que
el empalme no se note.

1. Tramo de 28,00 s a 356,00 s — 19 frases.
2. Fundido cruzado de 8 s de potencia constante, igual que el anterior.
3. Bajada de 7,8 dB hasta −26,8 LUFS.

### Cómo se comprobó que el bucle no se oye

Dos medidas, que son los dos modos de que se note la vuelta:

- **El clic**: el salto de muestra a muestra en el punto de unión, contra el
  salto medio y el máximo del resto del fichero. 1,6× el medio en `liniste` y
  2,9× en `rugaciune`, los dos muy por debajo del máximo interno.
- **El bache**: el nivel en ventanas de un segundo a lo largo de dos vueltas
  enganchadas. Dentro del fundido se mantiene en ±2 dB, donde la propia música
  varía ±5.

Y el hueco del MP3: el codificador añade silencio al principio y al final, que
en un bucle se oiría en cada vuelta. No pasa — el navegador lee la cabecera LAME
y lo recorta, comprobado decodificando los dos ficheros en Chrome, que devuelve
**288,750000 s y 320,000000 s exactos**.

> Antes, `rugaciune.mp3` era *Contemplation*, de **Joth**
> ([OpenGameArt](https://opengameart.org/content/contemplation-0),
> **CC0 1.0** — dominio público), 160 kbps y ~2 min. Fue la única pista de la
> aplicación desde el 4 sep 2026, primero como `prayer-ambient.mp3`. La sustituyó
> la de arriba el 16 dic 2026, a petición del propietario. Está en el historial
> de git si alguna vez hace falta recuperarla.

---

## Sobre la síntesis

Un ambiente sin fichero se genera con osciladores. No pretende imitar una
grabación: busca dar carácter propio a cada uno y, sobre todo, no competir con
la lectura.

Hoy sólo suena así `ebraica`, pero la síntesis de los otros dos **sigue viva y
no sobra**: es lo que se oye si el fichero no está —primera visita sin red,
descarga a medias, MP3 que no decodifica—, y el servicio cae en ella sin avisar,
porque no tener fichero es el estado normal, no un error.

- **`ebraica`** — escala **frigia dominante**, el modo *Ahava Raba* de la
  liturgia judía: 1 · b2 · 3 · 4 · 5 · b6 · b7. Lo que da ese color reconocible
  es la segunda aumentada entre la b2 y la tercera mayor, y el movimiento
  I → bII → I. Está generado, no copiado de ninguna grabación.
- **`rugaciune`** — dos octavas por debajo del ambiente neutro, con nota tenida
  y acordes muy largos. Grave y envolvente, para orar o escuchar sin distracción.
- **`liniste`** — pads suaves en registro alto, el más discreto de los tres.
