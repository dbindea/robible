# Créditos de imagen

Las ilustraciones de la landing y el logotipo son propios. Lo que viene de
fuera se anota aquí, con su licencia y su enlace.

## `fondo/caleafiului-v1.webp` — la Vía Láctea

Es el fondo `milkyway` de `IMAGE_BACKGROUNDS` (`src/services/verse-image.service.js`):
se puede elegir al compartir un versículo como imagen o como vídeo, y en el
Modo Proyección.

| | |
|---|---|
| Título | *Milky Way over the San Francisco Peaks* |
| Autoría | Deborah Lee Soltesz, U.S. Forest Service — Coconino National Forest |
| Año | 2017 |
| Licencia | **CC0 1.0 Universal** (dedicación al dominio público) |
| Origen | https://commons.wikimedia.org/wiki/File:Milky_Way_over_the_San_Francisco_Peaks.jpg |

### Por qué CC0 y no una CC BY

Es la razón por la que no se usó ninguna de las fotos de ESO, que son más
espectaculares. **CC BY obliga a dar el crédito, y los términos de ESO piden
además que no se «oculte ni se separe de la imagen»** — o sea que habría que
escribir «Autor/ESO» encima de cada imagen que alguien comparta, disputándole
el sitio a la marca `robible.com`, que es la única publicidad que lleva la
aplicación (trampa 94). Con CC0 no hay nada obligatorio que escribir.

La atribución de aquí es cortesía, no obligación. Pero **si algún día se
sustituye la foto, hay que mirar esto antes**: una CC BY cambia lo que se puede
poner en la imagen compartida, no sólo este fichero.

### Qué se le hizo y por qué

El original mide 7360×4912 (21 MB) y mira al oeste sobre Flagstaff, Arizona.

1. **Recorte a 9:16** a altura completa (2763×4912), centrado en el 60 % del
   ancho. No es un encuadre libre: a la derecha del original hay el resplandor
   naranja de las luces de Flagstaff y abajo a la izquierda las de un pueblo, y
   los dos quedan fuera. El 60 % es donde la banda sube en diagonal.
2. **Escala a 1080×1920**, que es el lienzo de un estado de WhatsApp.
3. **WebP calidad 45** → 326 KB. Se probaron 45, 55 y 62: comparados al 100 %
   son indistinguibles, porque lo que domina la imagen es grano de estrellas y
   ahí el compresor no tiene nada que suavizar. A 1240×2204 eran 565 KB sin
   verse mejor en ninguna pantalla donde se vaya a usar.

Para rehacerlo, el recorte es `extract({ left: 3035, top: 0, width: 2763, height: 4912 })`
sobre el original.

### Lo que cuesta y cuándo se paga

**326 KB, y sólo al elegir ese fondo.** No está en `CORE_ASSETS` de
`public/sw.js` a propósito: ahí dentro se descargaría en cada instalación del
service worker, para todo el mundo, lo use o no. Las tres imágenes de la
landing sí están, porque las ve cualquiera que entre.

El nombre lleva `-v1` porque `/assets/*` se sirve con `Cache-Control: immutable`
durante un año, y eso sólo es correcto si la URL cambia de nombre al cambiar el
contenido (trampa 3). **Si se sustituye la foto, el fichero nuevo es `-v2`**, no
el mismo nombre con otros bytes — eso dejaría a quien ya la tuviera con la
vieja durante un año, sin ningún síntoma que lo delate.
