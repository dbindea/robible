<script>
  /**
   * Perfil del usuario (`/profil`).
   *
   * Reúne lo que hasta ahora estaba repartido o directamente no se podía
   * alcanzar: el versículo del día aunque ya lo hayas cerrado, por dónde ibas
   * leyendo, lo que llevas guardado y el tipo de cuenta.
   *
   * **Va con `noindex`.** Es una página privada: no hay nada que indexar y
   * anunciarla al buscador sólo produciría resultados vacíos para quien no ha
   * iniciado sesión. El trabajo de posicionamiento vive en `/predici`, `/teme`
   * y la landing, que sí son públicas.
   */
  import { onMount, onDestroy } from 'svelte';
  import { _ } from '../../services/i18n.service';
  import { applySeoMetadata } from '../../services/seo.service';
  import { getBibleVersionConfigOrDefault, selectedBibleVersion } from '../../store/stores';
  import { BIBLE_VERSIONS } from '../../config/bible-versions.js';
  import { alternarVersion, versionesActivas } from '../../store/bibleVersionsStore';
  import { isAuthenticated, currentUser, nombreVisible, apodoSecundario } from '../../store/authStore';
  import { openAuthMenu } from '../../store/authMenuStore';
  import { toastExito, toastError } from '../../store/toastStore';
  import { updateProfile, changePassword } from '../../services/auth.service';
  import { getTodayVerse, isEnabled, setEnabled } from '../../services/daily-verse.service';
  import { getLastRead } from '../../services/reading-progress.service';
  import * as pushService from '../../services/push.service';
  import { buildBiblePath } from '../../services/bible-route.service';
  import { favoritesStore } from '../../store/favoritesStore';
  import { notesStore } from '../../store/notesStore';
  import { topicsStore } from '../../store/topicsStore';
  import { highlightsStore } from '../../store/highlightsStore';
  import { memorizeStore } from '../../store/memorizeStore';
  import { sermonsStore } from '../../store/sermonsStore';
  import Icon from '../../components/Icon.svelte';
  import {
    COMPLETA,
    PARCIAL,
    estadoDeVersiones,
    estadoDelAlmacenamiento,
  } from '../../services/offline-availability.service';

  export let bible = [];
  export let map = {};

  let versetulZilei = null; // { book, chapter, verse }
  let ultimaLectura = null;
  let avisoDiario = true;
  let cambiandoTipo = false;

  // ── Qué Biblias están descargadas en ESTE dispositivo ──────────────────────
  //
  // Es lo que el propietario quería poder mirar antes de salir de casa: la
  // tarjeta enseñaba siete interruptores y ninguno decía si el fichero estaba
  // en el aparato. En la iglesia, sin cobertura, se descubría cuál tenía cuando
  // una de ellas no abría.
  //
  // Se lee UNA vez en `onMount` y al volver la conexión, no en un bloque
  // reactivo: consultar la Cache API en cada repintado sería una petición por
  // tecla, y el dato sólo cambia cuando se descarga algo.
  let descargadas = {};
  let almacenamiento = null;

  const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

  const revisarDescargas = async () => {
    descargadas = await estadoDeVersiones(BIBLE_VERSIONS.filter((v) => v.available).map((v) => v.value));
    almacenamiento = await estadoDelAlmacenamiento();
  };

  // ── Datos personales (opcionales, schema_version 13) ─────────────────────
  // Se leen UNA vez de `$currentUser` en `onMount`, no en un bloque reactivo:
  // si se derivaran del store en caliente, cualquier otro cambio de sesión
  // (p. ej. `cambiarTipo`) pisaría lo que el usuario esté escribiendo aquí.
  let datosPersonales = { fullName: '', birthDate: '', church: '', country: '', confession: '' };
  let guardandoDatos = false;

  // ── Lema personal (schema_version 14) ────────────────────────────────────
  // Sustituye la presentación genérica de la aplicación por la frase o el
  // versículo que el usuario elija. Es suyo y sólo lo ve él: no sale por
  // ninguna respuesta pública.
  const LEMA_MAX = 200;
  let editandoLema = false;
  let textoLema = '';
  let guardandoLema = false;

  // ── Cambiar la contraseña ────────────────────────────────────────────────
  let contrasenas = { actual: '', nueva: '', repetida: '' };
  let cambiandoContrasena = false;

  // ── Cuenta: nombre de usuario y correo (17 nov 2026) ─────────────────────
  //
  // Hasta hoy ninguno de los dos se podía cambiar después del alta. El correo
  // ni eso: el backend aceptaba el cambio desde el schema 8 y no había interfaz
  // ninguna, así que quien se registró sin dirección no tenía forma de añadirla
  // — y sin dirección no hay recuperación automática posible.
  //
  // Se lee UNA vez en `onMount`, como `datosPersonales` y por el mismo motivo.
  let cuenta = { nickname: '', email: '', contrasena: '' };
  let guardandoCuenta = false;

  $: versionConfig = getBibleVersionConfigOrDefault($selectedBibleVersion);

  $: applySeoMetadata({
    title: $_('app.profile.seo_title'),
    description: $_('app.profile.seo_description'),
    canonicalPath: '/profil',
    versionConfig,
    robots: 'noindex, follow',
  });

  // A la pila de toasts (`toastStore.js`): el perfil es una página larga de
  // tarjetas y el aviso se escribía arriba del todo, así que quien cambiaba
  // algo al final no veía nunca la confirmación.
  const mostrar = (texto) => toastExito(texto);
  const mostrarMal = (texto) => toastError(texto);

  // ── Versículo del día ───────────────────────────────────────────────────
  $: textoVersetul =
    versetulZilei && bible?.[versetulZilei.book]
      ? bible[versetulZilei.book][versetulZilei.chapter - 1]?.[versetulZilei.verse - 1] || ''
      : '';
  $: referinta = versetulZilei
    ? `${map[versetulZilei.book] || ''} ${versetulZilei.chapter}:${versetulZilei.verse}`.trim()
    : '';
  $: rutaVersetul = versetulZilei
    ? buildBiblePath({
        version: versionConfig?.value,
        map,
        book: versetulZilei.book,
        chapter: versetulZilei.chapter,
        verse: versetulZilei.verse,
      })
    : '';

  const alternarAviso = () => {
    avisoDiario = !avisoDiario;
    setEnabled(avisoDiario);
    mostrar($_(avisoDiario ? 'app.profile.daily_on' : 'app.profile.daily_off'));
  };

  // ── Versiones de la Biblia ────────────────────────────────────────────────
  //
  // Ya no hace falta un aviso propio para esta tarjeta: el toast se ve esté
  // donde esté el interruptor que se acaba de pulsar, que era justo el motivo
  // por el que éste vivía aparte del general.
  const cambiarVersion = (valor) => {
    const { ok, motivo } = alternarVersion(valor, $selectedBibleVersion);
    // Es una guarda —no se puede apagar la versión que se está leyendo, ni
    // dejarlas todas apagadas—, así que va en rojo: la acción no ha ocurrido.
    if (!ok) toastError($_(motivo === 'activa' ? 'app.profile.versions_reading' : 'app.profile.versions_last'));
  };

  // Se compara contra `$memorizeStore` escrito tal cual y no con un helper:
  // envuelto en una función, el compilador no ve la dependencia y el botón se
  // queda con la etiqueta vieja al pulsarlo (trampa 23).
  $: memorizandoElDelDia =
    !!versetulZilei &&
    $memorizeStore.some(
      (m) => m.book === versetulZilei.book && m.chapter === versetulZilei.chapter && m.verse === versetulZilei.verse,
    );

  const alternarMemorizar = async () => {
    if (!versetulZilei) return;
    const { book, chapter, verse } = versetulZilei;
    // Se anota ANTES de llamar: tras el `await`, el bloque reactivo puede haberse
    // recalculado o no —depende del momento del flush— y leer la variable ahí
    // daría el mensaje contrario la mitad de las veces.
    const estaba = memorizandoElDelDia;
    const res = await memorizeStore.toggle(book, chapter, verse);
    if (!res.ok) {
      mostrarMal($_(res.error));
      return;
    }
    mostrar($_(estaba ? 'app.memorize.removed' : 'app.memorize.added'));
  };

  // ── Continuar leyendo ───────────────────────────────────────────────────
  //
  // OJO con el `+ 1`: es la conversión del índice de capítulo (base 0, como lo
  // guarda la lectura) al número que se enseña y que va en la URL. NO es «el
  // capítulo siguiente» — «continuar» significa volver a donde estabas, no
  // saltarte lo que quizá dejaste a medias.
  $: rutaContinuar =
    ultimaLectura && map[ultimaLectura.book]
      ? buildBiblePath({
          version: ultimaLectura.version || versionConfig?.value,
          map,
          book: ultimaLectura.book,
          chapter: ultimaLectura.chapter + 1,
        })
      : '';
  $: etiquetaContinuar =
    ultimaLectura && map[ultimaLectura.book] ? `${map[ultimaLectura.book]} ${ultimaLectura.chapter + 1}` : '';

  // ── Actividad ───────────────────────────────────────────────────────────
  $: esPredicator = $currentUser?.userType === 'preacher';
  $: actividad = [
    { clave: 'favorites', icono: 'star', n: ($favoritesStore || []).length, href: '/favorites' },
    { clave: 'notes', icono: 'note', n: ($notesStore || []).length, href: '/notes' },
    // `topicsStore` no es una lista: guarda `{ topics, verseRefs }`. Contarlo
    // como array daba `undefined` y la tarjeta salía sin número.
    { clave: 'topics', icono: 'bookmark', n: ($topicsStore?.topics || []).length, href: '/indice' },
    { clave: 'highlights', icono: 'highlight', n: ($highlightsStore || []).length, href: '/favorites' },
    { clave: 'memorize', icono: 'brain', n: ($memorizeStore || []).length, href: '/memorare' },
    ...(esPredicator
      ? [{ clave: 'sermons', icono: 'lectern', n: ($sermonsStore || []).length, href: '/predicile-mele' }]
      : []),
  ];

  // ── Aviso diario por notificación ───────────────────────────────────────
  //
  // El permiso se pide desde el clic y no al entrar: pedirlo de entrada es lo
  // que hace que la gente lo deniegue para siempre, y una vez denegado el
  // navegador ya no deja volver a preguntar desde el código.
  const HORAS = Array.from({ length: 24 }, (_, i) => i);

  let pushSoportado = false;
  let pushActivo = false;
  let pushDenegado = false;
  let pushHora = pushService.HORA_POR_DEFECTO;
  let cambiandoPush = false;

  const alternarPush = async () => {
    cambiandoPush = true;
    try {
      const res = pushActivo
        ? await pushService.desactivar()
        : await pushService.activar({
            horaLocal: pushHora,
            version: versionConfig?.value,
            locale: versionConfig?.locale,
          });

      if (!res.ok) {
        mostrarMal($_(res.error));
        // El permiso puede haber pasado a «denegado» en esta misma llamada.
        pushDenegado = pushService.permiso() === 'denied';
      } else {
        pushActivo = await pushService.estaActivo();
        mostrar($_(pushActivo ? 'app.push.enabled_msg' : 'app.push.disabled_msg'));
      }
    } finally {
      cambiandoPush = false;
    }
  };

  const cambiarHora = async () => {
    // `fijarHora` y no `refrescar`: el segundo pregunta al servidor y adopta lo
    // que diga, que es justo lo contrario de lo que hace falta aquí. Con
    // `refrescar` la hora recién elegida se pisaba con la de un segundo antes.
    // Guarda en local aunque no haya avisos activos, para cuando se enciendan.
    const { ok } = await pushService.fijarHora(pushHora);
    if (pushActivo && ok) mostrar($_('app.push.hour_saved'));
  };

  // ── Tipo de cuenta ──────────────────────────────────────────────────────
  //
  // Cambiarlo no toca ningún otro dato: una cuenta que vuelve a `user` conserva
  // sus predicaciones y las recupera al volver a `preacher`. Por eso se puede
  // ir y venir sin avisos dramáticos.
  const cambiarTipo = async (tipo) => {
    if (cambiandoTipo || $currentUser?.userType === tipo) return;
    cambiandoTipo = true;
    try {
      // `updateProfile` ya guarda el usuario nuevo en el token store; aquí sólo
      // se refleja en `currentUser`, del que cuelga el menú lateral: el item de
      // predicaciones aparece o desaparece sin recargar.
      const res = await updateProfile({ userType: tipo });
      if (res.ok) {
        currentUser.set(res.user);
        mostrar($_('app.profile.type_changed'));
      } else {
        mostrarMal($_(res.error || 'app.profile.type_failed'));
      }
    } catch {
      mostrarMal($_('app.profile.type_failed'));
    } finally {
      cambiandoTipo = false;
    }
  };

  // ── Lema personal ───────────────────────────────────────────────────────
  //
  // El editor se abre y se cierra con botones explícitos, y NO se guarda al
  // perder el foco. Es a propósito: al cerrar un editor en línea, el navegador
  // dispara el `blur` del campo mientras Svelte lo saca del DOM, así que
  // guardar ahí convierte «cancelar» en «guardar» (trampa 60).
  const abrirLema = () => {
    textoLema = $currentUser?.motto || '';
    editandoLema = true;
  };

  const cancelarLema = () => {
    editandoLema = false;
    textoLema = '';
  };

  const guardarLema = async () => {
    if (guardandoLema) return;
    guardandoLema = true;
    try {
      // Cadena vacía es «quítamelo»: vuelve a salir la presentación por defecto.
      const res = await updateProfile({ motto: textoLema.trim() });
      if (res.ok) {
        currentUser.set(res.user);
        editandoLema = false;
        mostrar($_('app.profile.motto.saved'));
      } else {
        mostrarMal($_(res.error || 'app.profile.motto.failed'));
      }
    } catch {
      mostrarMal($_('app.profile.motto.failed'));
    } finally {
      guardandoLema = false;
    }
  };

  // ── Contraseña ──────────────────────────────────────────────────────────
  //
  // Se pide la actual: sin eso, quien encuentre una sesión abierta —un móvil
  // desbloqueado, el ordenador de la iglesia— se queda con la cuenta.
  // La comprobación de que las dos nuevas coinciden es del cliente; el servidor
  // sólo recibe una.
  $: contrasenaListaParaGuardar =
    !!contrasenas.actual && contrasenas.nueva.length >= 6 && contrasenas.nueva === contrasenas.repetida;

  const guardarContrasena = async () => {
    if (cambiandoContrasena) return;
    if (contrasenas.nueva !== contrasenas.repetida) {
      mostrarMal($_('app.profile.password.mismatch'));
      return;
    }
    cambiandoContrasena = true;
    try {
      const res = await changePassword(contrasenas.actual, contrasenas.nueva);
      if (res.ok) {
        // Se vacían los tres campos: dejarlos escritos en pantalla después de
        // cambiarla es justo lo que no interesa en un dispositivo compartido.
        contrasenas = { actual: '', nueva: '', repetida: '' };
        mostrar($_('app.profile.password.changed'));
      } else {
        mostrarMal($_(res.error || 'app.profile.password.failed'));
      }
    } catch {
      mostrarMal($_('app.profile.password.failed'));
    } finally {
      cambiandoContrasena = false;
    }
  };

  // ── Cuenta ──────────────────────────────────────────────────────────────
  //
  // Las dos comparaciones van contra las variables directamente —no a través de
  // un helper— para que el compilador vea la dependencia y los avisos se
  // repinten al escribir (trampa 23).
  $: apodoCambia = cuenta.nickname.trim().toLowerCase() !== ($currentUser?.nickname || '');
  $: correoCambia = cuenta.email.trim().toLowerCase() !== ($currentUser?.email || '');
  // Cambiar el correo exige la contraseña actual (lo valida también el worker):
  // es el canal con el que se recupera la cuenta, así que no puede cambiarlo
  // quien sólo se ha encontrado una sesión abierta. El apodo no la pide.
  $: cuentaListaParaGuardar = (apodoCambia || correoCambia) && (!correoCambia || !!cuenta.contrasena);

  const guardarCuenta = async () => {
    if (guardandoCuenta) return;
    const cambios = {};
    if (apodoCambia) cambios.nickname = cuenta.nickname.trim();
    if (correoCambia) {
      // Cadena vacía sigue significando «quítamelo».
      cambios.email = cuenta.email.trim();
      cambios.currentPassword = cuenta.contrasena;
    }
    if (!Object.keys(cambios).length) return;

    guardandoCuenta = true;
    try {
      const res = await updateProfile(cambios);
      if (res.ok) {
        currentUser.set(res.user);
        // Se releen del usuario devuelto y no de lo escrito: el apodo vuelve
        // normalizado en minúsculas, y enseñar otra cosa haría creer que se
        // guardó con mayúsculas.
        cuenta = { nickname: res.user.nickname || '', email: res.user.email || '', contrasena: '' };
        mostrar($_('app.profile.account.saved'));
      } else {
        mostrarMal($_(res.error || 'app.profile.account.failed'));
      }
    } catch {
      mostrarMal($_('app.profile.account.failed'));
    } finally {
      guardandoCuenta = false;
    }
  };

  const guardarDatosPersonales = async () => {
    if (guardandoDatos) return;
    guardandoDatos = true;
    try {
      const res = await updateProfile({ ...datosPersonales });
      if (res.ok) {
        currentUser.set(res.user);
        mostrar($_('app.profile.personal.saved'));
      } else {
        mostrarMal($_(res.error || 'app.profile.personal.failed'));
      }
    } catch {
      mostrarMal($_('app.profile.personal.failed'));
    } finally {
      guardandoDatos = false;
    }
  };

  const irA = (href) => {
    if (!href) return;
    window.history.pushState(null, '', href);
    // La errata `robibile` es la del resto del proyecto (CLAUDE.md, trampa 1).
    window.dispatchEvent(new CustomEvent('robibile:navigate'));
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  onMount(async () => {
    avisoDiario = isEnabled();
    ultimaLectura = getLastRead();
    versetulZilei = await getTodayVerse();

    // No se espera a esto: que la tarjeta tarde un instante en marcar cuáles
    // están descargadas no puede retrasar el resto del perfil.
    revisarDescargas();
    window.addEventListener('online', revisarDescargas);
    cuenta = {
      nickname: $currentUser?.nickname || '',
      email: $currentUser?.email || '',
      contrasena: '',
    };
    datosPersonales = {
      fullName: $currentUser?.fullName || '',
      birthDate: $currentUser?.birthDate || '',
      church: $currentUser?.church || '',
      country: $currentUser?.country || '',
      confession: $currentUser?.confession || '',
    };

    // El soporte se comprueba una sola vez y no en un bloque reactivo: no
    // depende de nada que cambie y preguntarlo en cada repintado no aporta nada.
    pushSoportado = pushService.soportado();
    if (pushSoportado) {
      pushDenegado = pushService.permiso() === 'denied';
      pushHora = pushService.horaElegida();
      pushActivo = await pushService.estaActivo();
      // Reenvía la hora en UTC y el idioma. Es lo que hace que el cambio de
      // horario de verano se corrija solo, sin tocar la base de datos.
      //
      // Y devuelve la hora que ha quedado en vigor: si se cambió desde otro
      // dispositivo, este la adopta ahí. Sin recoger lo que devuelve, el
      // selector seguiría enseñando la vieja hasta recargar la página —y el
      // usuario, viéndola, creería que no se ha guardado.
      pushService
        .refrescar({ version: versionConfig?.value, locale: versionConfig?.locale })
        .then((hora) => {
          if (Number.isInteger(hora)) pushHora = hora;
        });
    }
  });

  // El `onMount` de arriba es `async`, así que lo que devuelva NO cuenta como
  // limpieza: Svelte sólo trata el retorno como destructor cuando el callback es
  // síncrono. Sin este `onDestroy`, cada visita al perfil dejaba un listener de
  // `online` más colgado del `window`.
  onDestroy(() => {
    if (typeof window !== 'undefined') window.removeEventListener('online', revisarDescargas);
  });
</script>

<section class="perfil">
  {#if !$isAuthenticated}
    <div class="perfil__vacio">
      <p class="perfil__vacio-icono" aria-hidden="true">👤</p>
      <p>{$_('app.profile.login_required')}</p>
      <button type="button" class="perfil__cta" on:click={openAuthMenu}>
        {$_('app.topics.login_prompt_action')}
      </button>
    </div>
  {:else}
    <!-- ── Cabecera ──────────────────────────────────────────────────── -->
    <header class="portada">
      <div class="portada__texto">
        <p class="portada__eyebrow">{$_('app.profile.eyebrow')}</p>
        <h1 class="portada__titulo">{nombreVisible($currentUser)}</h1>
        <!-- El apodo sólo aparece si arriba hay un nombre: cuando no lo hay, el
             título YA es el apodo y repetirlo debajo sobra. -->
        {#if apodoSecundario($currentUser)}
          <p class="portada__apodo">@{apodoSecundario($currentUser)}</p>
        {/if}

        <!-- Lema personal. Si el usuario no ha puesto ninguno sale la
             presentación de siempre, que sigue explicando qué hay en esta
             pantalla a quien entra por primera vez. -->
        {#if editandoLema}
          <div class="lema-editor">
            <textarea
              class="lema-editor__campo"
              bind:value={textoLema}
              maxlength={LEMA_MAX}
              rows="3"
              spellcheck="false"
              placeholder={$_('app.profile.motto.placeholder')}
              disabled={guardandoLema}
              on:keydown={(e) => {
                if (e.key === 'Escape') cancelarLema();
              }}
            ></textarea>
            <div class="lema-editor__pie">
              <span class="lema-editor__contador">{textoLema.length}/{LEMA_MAX}</span>
              <div class="lema-editor__acciones">
                <button type="button" class="boton" on:click={cancelarLema} disabled={guardandoLema}>
                  {$_('app.topics.cancel')}
                </button>
                <button type="button" class="boton boton--primario" on:click={guardarLema} disabled={guardandoLema}>
                  {$_(guardandoLema ? 'app.profile.personal.saving' : 'app.profile.motto.save')}
                </button>
              </div>
            </div>
          </div>
        {:else if $currentUser?.motto}
          <blockquote class="portada__lema">{$currentUser.motto}</blockquote>
          <button type="button" class="portada__editar-lema" on:click={abrirLema}>
            <Icon name="pencil" size="0.85rem" />
            {$_('app.profile.motto.edit')}
          </button>
        {:else}
          <p class="portada__lead">
            {esPredicator ? $_('app.profile.lead_preacher') : $_('app.profile.lead_user')}
          </p>
          <button type="button" class="portada__editar-lema" on:click={abrirLema}>
            <Icon name="pencil" size="0.85rem" />
            {$_('app.profile.motto.add')}
          </button>
        {/if}
        <p class="portada__insignia" class:portada__insignia--predicator={esPredicator}>
          <Icon name={esPredicator ? 'lectern' : 'user'} size="0.9rem" />
          {$_(esPredicator ? 'auth.user_type_preacher' : 'auth.user_type_user')}
        </p>
      </div>
    </header>

    <div class="perfil__rejilla">
      <!-- ── Versículo del día ──────────────────────────────────────── -->
      <article class="tarjeta tarjeta--versetul">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="sun" /></span>
          {$_('app.profile.daily_title')}
        </h2>

        {#if textoVersetul}
          <blockquote class="versetul__texto">{textoVersetul}</blockquote>
          <p class="versetul__ref">{referinta}</p>
          <div class="tarjeta__acciones">
            <a class="boton boton--primario" href={rutaVersetul} on:click|preventDefault={() => irA(rutaVersetul)}>
              {$_('app.profile.daily_open')}
            </a>
            <button type="button" class="boton" on:click={alternarMemorizar}>
              <Icon name="brain" />
              {$_(memorizandoElDelDia ? 'app.memorize.remove_short' : 'app.memorize.add')}
            </button>
            <button type="button" class="boton" on:click={alternarAviso}>
              {$_(avisoDiario ? 'app.profile.daily_disable' : 'app.profile.daily_enable')}
            </button>
          </div>
          <!-- El motivo de que esta tarjeta exista: el diálogo automático sólo
               sale una vez al día y, si lo cierras o lo desactivas, el
               versículo quedaba fuera de tu alcance. -->
          <p class="tarjeta__pista">{$_('app.profile.daily_hint')}</p>
        {:else}
          <p class="tarjeta__vacio">{$_('app.loading')}</p>
        {/if}
      </article>

      <!-- ── Continuar leyendo ──────────────────────────────────────── -->
      <article class="tarjeta">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="book-open" /></span>
          {$_('app.profile.continue_title')}
        </h2>

        {#if etiquetaContinuar}
          <p class="continuar__donde">{etiquetaContinuar}</p>
          <div class="tarjeta__acciones">
            <a class="boton boton--primario" href={rutaContinuar} on:click|preventDefault={() => irA(rutaContinuar)}>
              {$_('app.profile.continue_action')}
            </a>
          </div>
        {:else}
          <p class="tarjeta__vacio">{$_('app.profile.continue_empty')}</p>
          <div class="tarjeta__acciones">
            <a class="boton" href="/biblia" on:click|preventDefault={() => irA('/biblia')}>
              {$_('app.profile.continue_start')}
            </a>
          </div>
        {/if}
      </article>

      <!-- ── Aviso diario por notificación ──────────────────────────── -->
      <!-- Sólo se pinta donde el navegador lo soporta. Un interruptor que no
           puede hacer nada —en Safari sin instalar, por ejemplo— es peor que no
           tenerlo: parece un fallo de la aplicación. -->
      {#if pushSoportado}
        <article class="tarjeta">
          <h2 class="tarjeta__titulo">
            <span class="tarjeta__icono" aria-hidden="true"><Icon name="sun" /></span>
            {$_('app.push.title')}
          </h2>

          {#if pushDenegado}
            <p class="tarjeta__vacio">{$_('app.push.blocked')}</p>
          {:else}
            <p class="tarjeta__pista">{$_('app.push.lead')}</p>

            <label class="hora">
              <span>{$_('app.push.at_hour')}</span>
              <select bind:value={pushHora} on:change={cambiarHora} disabled={cambiandoPush}>
                {#each HORAS as h (h)}
                  <option value={h}>{String(h).padStart(2, '0')}:00</option>
                {/each}
              </select>
            </label>

            <div class="tarjeta__acciones">
              <button
                type="button"
                class="boton"
                class:boton--primario={!pushActivo}
                on:click={alternarPush}
                disabled={cambiandoPush}
              >
                {$_(pushActivo ? 'app.push.disable' : 'app.push.enable')}
              </button>
            </div>
          {/if}
        </article>
      {/if}

      <!-- ── Actividad ──────────────────────────────────────────────── -->
      <article class="tarjeta tarjeta--ancha">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="bookmark" /></span>
          {$_('app.profile.activity_title')}
        </h2>
        <ul class="actividad">
          {#each actividad as a (a.clave)}
            <li>
              <a class="actividad__item" href={a.href} on:click|preventDefault={() => irA(a.href)}>
                <span class="actividad__icono" aria-hidden="true"><Icon name={a.icono} /></span>
                <span class="actividad__n">{a.n}</span>
                <span class="actividad__nombre">{$_(`app.profile.activity_${a.clave}`)}</span>
              </a>
            </li>
          {/each}
        </ul>
      </article>

      <!-- ── Versiones de la Biblia ─────────────────────────────────── -->
      <!-- Sin sesión se ven las cuatro de siempre y no hay nada que tocar;
           esta tarjeta es lo que se gana al registrarse. -->
      <article class="tarjeta tarjeta--ancha">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="book" /></span>
          {$_('app.profile.versions_title')}
        </h2>
        <p class="tarjeta__pista">{$_('app.profile.versions_hint')}</p>

        <ul class="versiones">
          {#each BIBLE_VERSIONS.filter((v) => v.available) as v (v.value)}
            {@const activa = $versionesActivas.includes(v.value)}
            {@const leyendo = v.value === $selectedBibleVersion}
            <li>
              <!-- Interruptor y no casilla: es un ajuste que surte efecto en el
                   acto, no un formulario que haya que enviar. -->
              <button
                type="button"
                class="version"
                class:version--activa={activa}
                role="switch"
                aria-checked={activa}
                disabled={leyendo && activa}
                title={leyendo && activa ? $_('app.profile.versions_reading') : ''}
                on:click={() => cambiarVersion(v.value)}
              >
                <span class="version__code">{v.code}</span>
                <span class="version__texto">
                  <span class="version__nombre">{v.bibleName}</span>
                  <span class="version__idioma">{v.label}</span>
                  <!--
                    La marca es POSITIVA y nada más: se enseña cuando consta que
                    está descargada, y no se enseña nada cuando no se sabe. Al
                    revés mentiría en la primera visita, antes de que el service
                    worker se instale, donde `caches` todavía no dice nada — y
                    también en contexto no seguro, donde no existe.
                  -->
                  {#if descargadas[v.value] === COMPLETA}
                    <span class="version__offline">
                      <Icon name="check" />
                      {$_('app.profile.versions_offline')}
                    </span>
                  {:else if descargadas[v.value] === PARCIAL}
                    <span class="version__offline version__offline--parcial">
                      {$_('app.profile.versions_offline_partial')}
                    </span>
                  {/if}
                </span>
                <span class="version__interruptor" aria-hidden="true"></span>
              </button>
            </li>
          {/each}
        </ul>

        <!--
          Cuánto ocupa y si está protegida. Es la diferencia entre «creo que la
          tengo» y un dato: `persistido` en false significa que el navegador
          puede vaciarla cuando falte espacio, y en la iglesia eso es
          indistinguible de un fallo de la aplicación.
        -->
        {#if almacenamiento}
          <p class="versiones__espacio">
            {$_('app.profile.versions_storage')}: {mb(almacenamiento.usados)}
            {#if almacenamiento.persistido}
              · {$_('app.profile.versions_storage_protected')}
            {/if}
          </p>
        {/if}
      </article>

      <!-- ── Tipo de cuenta ─────────────────────────────────────────── -->
      <article class="tarjeta tarjeta--ancha">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="users" /></span>
          {$_('app.profile.type_title')}
        </h2>
        <p class="tarjeta__pista">{$_('app.profile.type_hint')}</p>

        <div class="tipos">
          {#each [['user', 'user'], ['preacher', 'lectern']] as [tipo, icono] (tipo)}
            <button
              type="button"
              class="tipo"
              class:tipo--activo={$currentUser?.userType === tipo}
              aria-pressed={$currentUser?.userType === tipo}
              disabled={cambiandoTipo}
              on:click={() => cambiarTipo(tipo)}
            >
              <span class="tipo__icono" aria-hidden="true"><Icon name={icono} /></span>
              <span class="tipo__nombre">{$_(`auth.user_type_${tipo}`)}</span>
              <span class="tipo__pista">{$_(`auth.user_type_${tipo}_hint`)}</span>
            </button>
          {/each}
        </div>
      </article>

      <!-- ── Cuenta: nombre de usuario y correo ───────────────────────── -->
      <article class="tarjeta tarjeta--ancha">
        <h2 class="tarjeta__titulo">
          <!-- `sign-in` y no un arroba: no hay arroba en el juego de iconos, y
               esta tarjeta es justo con qué se entra en la cuenta. -->
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="sign-in" /></span>
          {$_('app.profile.account.title')}
        </h2>
        <p class="tarjeta__pista">{$_('app.profile.account.hint')}</p>

        <div class="datos-personales">
          <label class="campo-perfil">
            <span>{$_('app.profile.account.nickname')}</span>
            <input
              type="text"
              maxlength="24"
              autocapitalize="off"
              spellcheck="false"
              bind:value={cuenta.nickname}
              disabled={guardandoCuenta}
            />
            <small class="campo-perfil__pista">{$_('app.profile.account.nickname_hint')}</small>
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.account.email')}</span>
            <input
              type="email"
              maxlength="254"
              autocomplete="email"
              bind:value={cuenta.email}
              disabled={guardandoCuenta}
            />
            <small class="campo-perfil__pista">{$_('app.profile.account.email_hint')}</small>
          </label>
          <!-- La contraseña actual sólo aparece cuando el correo cambia de
               verdad: guardar un apodo nuevo no tiene por qué pedir nada. -->
          {#if correoCambia}
            <label class="campo-perfil">
              <span>{$_('app.profile.account.email_password')}</span>
              <input
                type="password"
                autocomplete="current-password"
                bind:value={cuenta.contrasena}
                disabled={guardandoCuenta}
              />
              <small class="campo-perfil__pista">{$_('app.profile.account.email_password_hint')}</small>
            </label>
          {/if}
        </div>

        <div class="tarjeta__acciones">
          <button
            type="button"
            class="boton boton--primario"
            on:click={guardarCuenta}
            disabled={guardandoCuenta || !cuentaListaParaGuardar}
          >
            {$_(guardandoCuenta ? 'app.profile.account.saving' : 'app.profile.account.save')}
          </button>
        </div>
      </article>

      <!-- ── Datos personales (opcionales) ────────────────────────────── -->
      <article class="tarjeta tarjeta--ancha">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="user" /></span>
          {$_('app.profile.personal.title')}
        </h2>
        <p class="tarjeta__pista">{$_('app.profile.personal.hint')}</p>

        <div class="datos-personales">
          <label class="campo-perfil">
            <span>{$_('app.profile.personal.full_name')}</span>
            <input type="text" maxlength="120" bind:value={datosPersonales.fullName} disabled={guardandoDatos} />
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.personal.birth_date')}</span>
            <input type="date" bind:value={datosPersonales.birthDate} disabled={guardandoDatos} />
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.personal.church')}</span>
            <input type="text" maxlength="120" bind:value={datosPersonales.church} disabled={guardandoDatos} />
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.personal.country')}</span>
            <input type="text" maxlength="60" bind:value={datosPersonales.country} disabled={guardandoDatos} />
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.personal.confession')}</span>
            <input type="text" maxlength="60" bind:value={datosPersonales.confession} disabled={guardandoDatos} />
          </label>
        </div>

        <div class="tarjeta__acciones">
          <button
            type="button"
            class="boton boton--primario"
            on:click={guardarDatosPersonales}
            disabled={guardandoDatos}
          >
            {$_(guardandoDatos ? 'app.profile.personal.saving' : 'app.profile.personal.save')}
          </button>
        </div>
      </article>

      <!-- ── Contraseña ──────────────────────────────────────────────── -->
      <!-- `autocomplete` es lo que hace que el gestor de contraseñas del
           navegador ofrezca la guardada y actualice la nueva al enviarla. Sin
           `current-password`/`new-password` rellena las tres casillas con lo
           mismo y el cambio falla sin que el usuario entienda por qué. -->
      <article class="tarjeta tarjeta--ancha">
        <h2 class="tarjeta__titulo">
          <span class="tarjeta__icono" aria-hidden="true"><Icon name="lock" /></span>
          {$_('app.profile.password.title')}
        </h2>
        <p class="tarjeta__pista">{$_('app.profile.password.hint')}</p>

        <form class="datos-personales" on:submit|preventDefault={guardarContrasena}>
          <label class="campo-perfil">
            <span>{$_('app.profile.password.current')}</span>
            <input
              type="password"
              autocomplete="current-password"
              bind:value={contrasenas.actual}
              disabled={cambiandoContrasena}
            />
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.password.new')}</span>
            <input
              type="password"
              autocomplete="new-password"
              minlength="6"
              maxlength="128"
              bind:value={contrasenas.nueva}
              disabled={cambiandoContrasena}
            />
          </label>
          <label class="campo-perfil">
            <span>{$_('app.profile.password.repeat')}</span>
            <input
              type="password"
              autocomplete="new-password"
              minlength="6"
              maxlength="128"
              bind:value={contrasenas.repetida}
              disabled={cambiandoContrasena}
            />
          </label>
        </form>

        <!-- Los dos avisos se comparan contra las variables directamente y no
             a través de un helper: envuelto en una función, el compilador no ve
             la dependencia y el mensaje se queda pegado (trampa 23). -->
        {#if contrasenas.nueva && contrasenas.nueva.length < 6}
          <p class="contrasena__aviso">{$_('app.profile.password.too_short')}</p>
        {:else if contrasenas.repetida && contrasenas.nueva !== contrasenas.repetida}
          <p class="contrasena__aviso">{$_('app.profile.password.mismatch')}</p>
        {/if}

        <div class="tarjeta__acciones">
          <button
            type="button"
            class="boton boton--primario"
            on:click={guardarContrasena}
            disabled={cambiandoContrasena || !contrasenaListaParaGuardar}
          >
            {$_(cambiandoContrasena ? 'app.profile.password.saving' : 'app.profile.password.save')}
          </button>
        </div>
      </article>
    </div>
  {/if}
</section>

<style lang="scss">
  .perfil {
    width: 100%;
    max-width: 62rem;
    margin: 0 auto;
    padding: 0 0 4rem;
  }

  .perfil__vacio {
    padding: 4rem 1rem;
    text-align: center;
    color: var(--color-ink-soft);
  }

  .perfil__vacio-icono {
    margin: 0 0 0.5rem;
    font-size: 2.5rem;
  }

  .hora {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    margin: 0.75rem 0 0;
    color: var(--color-ink-soft);
    font-size: var(--font-size-small);
    font-weight: 600;

    select {
      min-height: 2.4rem;
      padding: 0.4rem 0.7rem;
      border: 1px solid var(--color-line);
      border-radius: var(--radius-md);
      background: var(--color-field);
      color: var(--color-ink);
      font: inherit;
      cursor: pointer;

      &:disabled {
        opacity: 0.5;
        cursor: default;
      }
    }
  }

  // OJO: `.perfil__cta` comparte estilos con `.boton`. No metas una regla nueva
  // entre las dos líneas del selector — se lleva el grupo y deja al CTA sin
  // estilo de botón. Ya ha pasado.
  .perfil__cta,
  .boton {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    // El tamaño del icono se fija aquí, en el contenedor: una regla `.boton svg`
    // no le alcanza, porque el scoping de Svelte le pone al `<svg>` la clase de
    // Icon.svelte (trampa 28).
    gap: 0.4rem;
    --icon-size: 1rem;
    min-height: 2.4rem;
    padding: 0.55rem 1.15rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    color: var(--color-ink);
    font: inherit;
    font-size: var(--font-size-small);
    font-weight: 700;
    text-decoration: none;
    cursor: pointer;
    transition: var(--transition);

    &:hover {
      border-color: var(--color-accent);
      color: var(--color-accent-ink);
      text-decoration: none;
    }
  }

  .boton--primario {
    border-color: var(--color-accent);
    // Relleno de acento porque lleva texto encima; `--color-accent` solo da 3:1.
    background: var(--color-accent-solid);
    color: var(--color-on-primary);

    &:hover {
      background: var(--color-accent-solid-hover);
      color: var(--color-on-primary);
    }
  }

  // ── Cabecera ──────────────────────────────────────────────────────────────
  // Misma portada que /predici y /teme: el sitio tiene que reconocerse.
  .portada {
    margin-bottom: clamp(1.25rem, 4vw, 2rem);
    padding: clamp(1.5rem, 5vw, 2.5rem);
    border: 1px solid var(--color-line);
    border-radius: 0.5rem;
    background: var(--color-surface);
    box-shadow: var(--box-shadow-lg);
    animation: portada-entra var(--motion-slow, 260ms) var(--ease-out) both;
  }

  @keyframes portada-entra {
    from {
      opacity: 0;
      transform: translateY(0.75rem);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .portada {
      animation: none;
    }
  }

  .portada__eyebrow {
    margin: 0 0 0.3rem;
    color: var(--color-accent-ink);
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-eyebrow);
  }

  .portada__apodo {
    margin: -0.25rem 0 0.6rem;
    color: var(--color-ink-soft);
    font-size: 0.92rem;
    font-weight: 600;
  }

  .portada__titulo {
    margin: 0 0 0.5rem;
    color: var(--color-ink-strong);
    font-size: clamp(1.9rem, 5vw, 2.6rem);
    line-height: 1.1;
    letter-spacing: -0.01em;
  }

  .portada__lead {
    margin: 0 0 0.9rem;
    color: var(--color-ink-soft);
    font-size: var(--font-size-lead);
    line-height: var(--line-height-body);
  }

  // ── Lema personal ─────────────────────────────────────────────────────────
  // Ocupa el sitio de `.portada__lead`, así que hereda su hueco vertical. Va en
  // cursiva y con filete de acento a la izquierda para que se lea como una cita
  // y no como una frase de la aplicación.
  .portada__lema {
    margin: 0 0 0.6rem;
    padding: 0.15rem 0 0.15rem 0.85rem;
    border-left: 3px solid var(--color-accent);
    color: var(--color-ink-strong);
    font-size: var(--font-size-lead);
    font-style: italic;
    line-height: var(--line-height-body);
    white-space: pre-wrap;
  }

  .portada__editar-lema {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    // 24px de alto mínimo: es la norma de objetivo táctil (WCAG 2.5.8) que ya
    // se aplicó al pie y a las migas de pan.
    min-height: 1.5rem;
    margin: 0 0 0.9rem;
    padding: 0.15rem 0;
    border: 0;
    background: none;
    color: var(--color-accent-ink);
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    --icon-size: 0.85rem;

    &:hover {
      text-decoration: underline;
      text-underline-offset: 0.18em;
    }
  }

  .lema-editor {
    display: grid;
    gap: 0.5rem;
    margin: 0 0 0.9rem;
  }

  .lema-editor__campo {
    width: 100%;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-sm);
    background: var(--color-field);
    color: var(--color-ink);
    font: inherit;
    font-size: var(--font-size-small);
    line-height: var(--line-height-body);
    resize: vertical;

    &:disabled {
      opacity: 0.6;
    }
  }

  .lema-editor__pie {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .lema-editor__contador {
    color: var(--color-ink-soft);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }

  .lema-editor__acciones {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .portada__insignia {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    padding: 0.25rem 0.75rem;
    border-radius: var(--radius-pill);
    background: var(--wash-subtle);
    color: var(--color-ink-soft);
    font-size: 0.78rem;
    font-weight: 700;
    --icon-size: 0.9rem;
  }

  .portada__insignia--predicator {
    background: var(--color-accent-solid);
    color: var(--color-on-primary);
  }


  // ── Rejilla de tarjetas ───────────────────────────────────────────────────
  .perfil__rejilla {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
    gap: 1rem;
  }

  /* Ocupan la fila entera: la actividad y el tipo de cuenta son listas anchas
     y en media columna quedan apretadas. */
  .tarjeta--ancha {
    grid-column: 1 / -1;
  }

  .tarjeta {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: clamp(1.1rem, 3vw, 1.5rem);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .tarjeta--versetul {
    border-color: var(--color-line-accent);
    background: var(--wash-accent);
  }

  .tarjeta__titulo {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    color: var(--color-ink-strong);
    font-size: 1.05rem;
    line-height: 1.2;
  }

  .tarjeta__icono {
    display: inline-flex;
    color: var(--color-accent);
    --icon-size: 1.1rem;
  }

  .tarjeta__pista {
    margin: 0;
    color: var(--color-ink-soft);
    font-size: 0.82rem;
    line-height: 1.45;
  }


  // ── Versiones de la Biblia ────────────────────────────────────────────────
  .versiones {
    display: grid;
    gap: 0.4rem;
    margin: 0.9rem 0 0;
    padding: 0;
    list-style: none;
  }

  .version {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    transition: var(--transition);

    &:hover:not(:disabled) {
      border-color: var(--color-accent);
    }

    // La que se está leyendo no se puede apagar: apagada y sin marco, en vez
    // de escondida, para que se entienda por qué no responde.
    &:disabled {
      cursor: default;
      opacity: 0.75;
    }
  }

  .version--activa {
    border-color: var(--color-line-accent);
    background: var(--wash-accent);
  }

  .version__code {
    flex: 0 0 auto;
    min-width: 2.4rem;
    padding: 0.15rem 0.4rem;
    border-radius: var(--radius-sm);
    background: var(--color-accent-solid);
    color: var(--color-on-primary);
    font-size: 0.7rem;
    font-weight: 700;
    text-align: center;
    letter-spacing: 0.04em;
  }

  .version__texto {
    display: grid;
    gap: 0.1rem;
    flex: 1 1 auto;
    min-width: 0;
  }

  .version__nombre {
    font-size: var(--font-size-small);
    font-weight: 600;
  }

  .version__idioma {
    color: var(--color-ink-soft);
    font-size: 0.75rem;
  }

  // «Disponible sin conexión». Verde porque es el color de lo que está en
  // marcha (trampa 16) y porque aquí significa exactamente eso: el fichero ya
  // está en el aparato. El tamaño del icono se fija con `--icon-size` en el
  // contenedor, nunca con una regla sobre el `svg`, que el scoping de Svelte no
  // alcanza (trampa 28).
  .version__offline {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    margin-top: 0.15rem;
    color: var(--color-success);
    font-size: 0.7rem;
    font-weight: 600;
    --icon-size: 0.85rem;
  }

  // Media descarga no es una descarga: falta el mapa de libros o falta el
  // texto, y abrirla acabaría en la pantalla de error. Se avisa con la tinta
  // normal y sin icono, para que no se confunda con la marca de arriba.
  .version__offline--parcial {
    color: var(--color-ink-soft);
    font-weight: 500;
  }

  .versiones__espacio {
    margin: 0.75rem 0 0;
    color: var(--color-ink-soft);
    font-size: 0.75rem;
  }

  // El interruptor. Dibujado a mano y no un <input type=checkbox>: el botón ya
  // lleva `role="switch"` y `aria-checked`, que es lo que lee un lector de
  // pantalla, y así el área pulsable es la fila entera.
  .version__interruptor {
    position: relative;
    flex: 0 0 auto;
    width: 2.2rem;
    height: 1.25rem;
    border-radius: var(--radius-pill);
    background: var(--color-line-strong);
    transition: background var(--motion-base) var(--ease-out);

    &::after {
      content: '';
      position: absolute;
      top: 0.15rem;
      left: 0.15rem;
      width: 0.95rem;
      height: 0.95rem;
      border-radius: 50%;
      background: var(--color-surface);
      transition: transform var(--motion-base) var(--ease-out);
    }
  }

  .version--activa .version__interruptor {
    background: var(--color-accent-solid);

    &::after {
      transform: translateX(0.95rem);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .version__interruptor,
    .version__interruptor::after {
      transition: none;
    }
  }

  .tarjeta__vacio {
    margin: 0;
    color: var(--color-ink-soft);
    font-size: var(--font-size-small);
  }

  .tarjeta__acciones {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: auto;
  }

  .versetul__texto {
    margin: 0;
    padding: 0;
    border: 0;
    color: var(--color-ink-strong);
    font-size: 1.05rem;
    font-style: italic;
    line-height: 1.55;
  }

  .versetul__ref {
    margin: 0;
    color: var(--color-accent-ink);
    font-size: 0.85rem;
    font-weight: 700;
  }

  .continuar__donde {
    margin: 0;
    color: var(--color-ink-strong);
    font-size: 1.35rem;
    font-weight: 700;
    line-height: 1.2;
  }

  // ── Actividad ─────────────────────────────────────────────────────────────
  .actividad {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .actividad__item {
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-areas: 'icono numero' 'icono nombre';
    align-items: center;
    gap: 0 0.6rem;
    height: 100%;
    padding: 0.7rem 0.85rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-sm);
    background: var(--color-surface-raised);
    color: inherit;
    text-decoration: none;
    transition: var(--transition);

    &:hover {
      border-color: var(--color-accent);
      text-decoration: none;
    }
  }

  .actividad__icono {
    grid-area: icono;
    display: inline-flex;
    color: var(--color-accent);
    --icon-size: 1.2rem;
  }

  .actividad__n {
    grid-area: numero;
    color: var(--color-ink-strong);
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.1;
  }

  .actividad__nombre {
    grid-area: nombre;
    color: var(--color-ink-soft);
    font-size: 0.76rem;
    font-weight: 600;
  }

  // ── Tipo de cuenta ────────────────────────────────────────────────────────
  .tipos {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: 0.7rem;
  }

  .tipo {
    display: grid;
    grid-template-columns: auto 1fr;
    grid-template-areas: 'icono nombre' 'icono pista';
    gap: 0 0.7rem;
    padding: 0.85rem 1rem;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface-raised);
    color: var(--color-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: var(--transition);

    &:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    &:hover:not(:disabled):not(.tipo--activo) {
      border-color: var(--color-accent);
    }
  }

  .tipo--activo {
    border-color: var(--color-accent);
    background: var(--wash-accent);
    cursor: default;
  }

  .tipo__icono {
    grid-area: icono;
    display: inline-flex;
    align-self: center;
    color: var(--color-accent);
    --icon-size: 1.4rem;
  }

  .tipo__nombre {
    grid-area: nombre;
    color: var(--color-ink-strong);
    font-weight: 700;
  }

  .tipo__pista {
    grid-area: pista;
    color: var(--color-ink-soft);
    font-size: 0.8rem;
    line-height: 1.35;
  }

  // ── Datos personales ──────────────────────────────────────────────────────
  .datos-personales {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.7rem;
  }

  // ── Contraseña ────────────────────────────────────────────────────────────
  // Ámbar y no rojo: no es un error de la aplicación, es que todavía falta algo
  // por escribir. El rojo está reservado para lo destructivo.
  .contrasena__aviso {
    margin: 0;
    color: var(--color-marked-favorite);
    font-size: var(--font-size-small);
    font-weight: 600;
  }

  .campo-perfil {
    display: grid;
    gap: 0.35rem;
    font-size: var(--font-size-small);

    span {
      font-weight: 600;
      color: var(--color-ink);
    }

    input {
      min-height: 2.4rem;
      padding: 0.45rem 0.7rem;
      border: 1px solid var(--color-line);
      border-radius: var(--radius-sm);
      background: var(--color-field);
      color: var(--color-ink);
      font: inherit;

      &:disabled {
        opacity: 0.6;
      }
    }
  }

  /* Una línea bajo el campo, para lo que no cabe en la etiqueta: que el apodo
     es lo que firma las predicaciones, o para qué sirve el correo. */
  .campo-perfil__pista {
    font-size: var(--font-size-tiny);
    line-height: 1.4;
    color: var(--color-ink-soft);
  }
</style>
