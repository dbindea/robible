<script>
  import Navbar from './layouts/header/Navbar.svelte';
  import Footer from './layouts/footer/Footer.svelte';
  import Main from './layouts/main/Main.svelte';
  import Landing from './layouts/landing/Landing.svelte';
  import PwaManager from './layouts/pwa/PwaManager.svelte';
  import Toasts from './components/Toasts.svelte';
  import AppMenu from './layouts/header/AppMenu.svelte';
  import AuthModal from './layouts/auth/AuthModal.svelte';
  import DailyVerseModal from './components/DailyVerseModal.svelte';
  import { abrirRecuperacion, authMenuOpen } from './store/authMenuStore';
  import {
    _,
    currentLocale,
    DEFAULT_LOCALE,
    setupI18n,
    loadLocaleSync,
    localeVersion,
    _pendingLocale,
  } from './services/i18n.service';
  import { applySeoMetadata, applyLandingSeoMetadata } from './services/seo.service';
  import {
    getBibleVersionConfigOrDefault,
    isValidBibleVersion,
    selectedBibleVersion,
    compareWithVersion,
    immersiveMode,
  } from './store/stores';
  import { versionesActivas } from './store/bibleVersionsStore';
  import {
    estaDisponibleSinConexion,
    versionesDisponiblesSinConexion,
  } from './services/offline-availability.service';
  // ── Carga síncrona del locale inicial (antes del primer render) ──
  // El .then() se ejecuta en el mismo tick del browser, antes de que el
  // usuario vea nada. Esto evita el "locale errado → luego corrige" que
  // ocurría con el approach async-only.
  // Para la landing, el ?lang=xx de la URL tiene prioridad (idioma independiente).
  const _urlLang = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('lang') : null;
  const _initialLocale = _urlLang || getBibleVersionConfigOrDefault($selectedBibleVersion)?.locale || DEFAULT_LOCALE;
  loadLocaleSync(_initialLocale);

  let bibleLoadRequestId = 0;
  let isBibleLoading = true;
  let bibleLoadError = '';
  let failedBibleVersion = '';
  // Las versiones que SÍ se pueden leer ahora mismo, para ofrecerlas cuando la
  // elegida no está descargada. Sin esto, la pantalla de error era un callejón
  // sin salida: decía «versión inválida», mandaba a mirar ficheros de
  // `public/data/` y no ofrecía ninguna de las que el usuario sí tenía.
  let versionesParaOfrecer = [];
  let map = {},
    bible = [];

  // Cache de Bible data por versión
  let bibleCache = {};
  let compareMap = {};
  let compareBible = [];

  const buildBibleDataUrl = (version, fileName) => {
    return `/data/${encodeURIComponent(version)}/${fileName}`;
  };

  const fetchBibleJson = async (version, fileName) => {
    const url = buildBibleDataUrl(version, fileName);
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Unable to load ${url}: ${response.status}`);
    }

    return response.json();
  };

  const loadLocaleForBibleVersion = async (version) => {
    const locale = getBibleVersionConfigOrDefault(version)?.locale || DEFAULT_LOCALE;
    try {
      await setupI18n({ withLocale: locale });
    } catch (error) {
      console.error(error);
      await setupI18n({ withLocale: DEFAULT_LOCALE });
    }
  };

  /**
   * La ventana que se manda al proyector (`/proiectie?ecran=1`).
   *
   * Es una constante y no una variable reactiva porque no cambia en toda la
   * vida de la pestaña: o se abrió con el parámetro o no. Ver
   * `projection-channel.service.js` para el porqué de esa ventana.
   */
  const esVentanaProyectada =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ecran') === '1';

  // ── Quien llega desde el correo de recuperación ─────────────────────────
  //
  // El token ya no está en la URL: lo sacó de ahí el script del `<head>` de
  // index.html, antes de que lo viera Google Analytics, y lo dejó en `window`.
  // Aquí se recoge y se abre el modal en la pantalla de contraseña nueva.
  //
  // Va en el cuerpo del script y no en un `onMount`: no toca el DOM y así el
  // modal está abierto en el primer render, sin un parpadeo de la Biblia
  // detrás. Se borra de `window` para que no reviva al navegar por dentro.
  if (typeof window !== 'undefined' && window.__robibleRecuperare) {
    abrirRecuperacion(window.__robibleRecuperare);
    window.__robibleRecuperare = '';
  }

  const loadBibleVersion = async (version) => {
    const requestId = ++bibleLoadRequestId;

    isBibleLoading = true;
    bibleLoadError = '';
    failedBibleVersion = '';
    versionesParaOfrecer = [];
    map = {};
    bible = [];

    if (!isValidBibleVersion(version)) {
      isBibleLoading = false;
      bibleLoadError = 'app.errors.invalid_bible_version';
      failedBibleVersion = version;
      return;
    }

    // Ya la tenemos en memoria: ni red ni parseo.
    //
    // `bibleCache` se escribía y NO SE LEÍA NUNCA (sólo lo hacía
    // `loadCompareVersion`). Ir y volver entre dos versiones repetía la lectura
    // de caché y el `JSON.parse` de 4 MB, y lo peor: un fallo al cargar la nueva
    // se llevaba por delante la que estaba en pantalla, aunque siguiera entera
    // aquí mismo.
    const enMemoria = bibleCache[version];
    if (enMemoria) {
      map = enMemoria.map;
      bible = enMemoria.bible;
      isBibleLoading = false;
      return;
    }

    // Sin conexión y sin esta versión descargada: se dice en el acto en vez de
    // dejar al usuario mirando «Se încarcă...» mientras un fetch espera a una
    // red que no va a contestar. Es lo que convierte el callejón sin salida en
    // una pantalla con una salida (ver `versionesParaOfrecer`).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const disponible = await estaDisponibleSinConexion(version);

      if (requestId !== bibleLoadRequestId) return;

      if (!disponible) {
        versionesParaOfrecer = await versionesDisponiblesSinConexion(
          $versionesActivas.filter((v) => v !== version),
        );
        if (requestId !== bibleLoadRequestId) return;
        isBibleLoading = false;
        bibleLoadError = 'app.errors.bible_not_downloaded';
        failedBibleVersion = version;
        return;
      }
    }

    try {
      // La ventana del proyector NO se descarga la Biblia: recibe el versículo
      // ya resuelto por el canal y no busca nada. Son entre 1 y 4 MB que no se
      // bajan dos veces, pero sobre todo es lo que la deja lista en seguida —y
      // eso decide si entra sola a pantalla completa, porque la activación que
      // hereda del `window.open` caduca en unos segundos. Con la Biblia por
      // medio, en un portátil lento llegaba tarde y había que pulsar F11 a mano
      // delante de la congregación. El mapa de nombres sí, que son dos kilobytes
      // y es lo que la pantalla de carga espera para dar paso.
      const [nextMap, nextBible] = await Promise.all([
        fetchBibleJson(version, 'bible.map.json'),
        esVentanaProyectada ? Promise.resolve([]) : fetchBibleJson(version, 'bible.json'),
      ]);

      if (requestId !== bibleLoadRequestId) {
        return;
      }

      map = nextMap;
      bible = nextBible;

      // Cachear también para uso futuro. La ventana proyectada no cachea nada:
      // guardaría una Biblia vacía y la daría por buena si algún día navegase.
      if (!esVentanaProyectada) {
        bibleCache = { ...bibleCache, [version]: { map: nextMap, bible: nextBible } };
      }
    } catch (error) {
      if (requestId !== bibleLoadRequestId) {
        return;
      }

      console.error(error);

      // Con red, un fallo aquí puede ser muchas cosas; sin la versión
      // descargada es casi siempre que no está. Se ofrecen las que sí, que es
      // lo único accionable desde una pantalla de error.
      //
      // Los dos `await` obligan a volver a comprobar `requestId`: entre medias
      // puede haber arrancado otra carga, y pisarle el error sería justo la
      // carrera que las guardas de este fichero existen para impedir
      // (trampa 8 de CLAUDE.md).
      const descargada = await estaDisponibleSinConexion(version);
      const alternativas = await versionesDisponiblesSinConexion($versionesActivas.filter((v) => v !== version));

      if (requestId !== bibleLoadRequestId) {
        return;
      }

      bibleLoadError = descargada ? 'app.errors.bible_load_failed' : 'app.errors.bible_not_downloaded';
      versionesParaOfrecer = alternativas;
      failedBibleVersion = version;
    } finally {
      if (requestId === bibleLoadRequestId) {
        isBibleLoading = false;
      }
    }
  };

  // Carga la versión de comparación (compareWithVersion) y expone compareMap/compareBible
  const loadCompareVersion = async (version) => {
    // Por lo mismo que la principal: la ventana del proyector recibe los dos
    // textos ya resueltos y no tiene nada que buscar en ninguna de las dos.
    if (!version || version === $selectedBibleVersion || esVentanaProyectada) {
      compareMap = {};
      compareBible = [];
      return;
    }

    try {
      // Reusar cache si ya existe
      if (bibleCache[version]) {
        compareMap = bibleCache[version].map;
        compareBible = bibleCache[version].bible;
        return;
      }

      const [nextMap, nextBible] = await Promise.all([
        fetchBibleJson(version, 'bible.map.json'),
        fetchBibleJson(version, 'bible.json'),
      ]);

      bibleCache = { ...bibleCache, [version]: { map: nextMap, bible: nextBible } };
      compareMap = nextMap;
      compareBible = nextBible;
    } catch (error) {
      // La vista de comparación no tiene UI de error todavía: se registra en
      // consola y las columnas quedan vacías.
      console.error('Failed to load compare version:', error);
    }
  };

  $: isImmersive = $immersiveMode;
  $: isLandingRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/landing' || window.location.pathname === '/landing/');

  // SEO para la landing: aplica metadata + hreflang multi-idioma cuando estamos en /landing.
  $: if (isLandingRoute && typeof window !== 'undefined') {
    const _landingLang = new URLSearchParams(window.location.search).get('lang') || 'ro';
    const _seoT = $_(`landing.meta.title`);
    const _seoD = $_(`landing.meta.description`);
    applyLandingSeoMetadata({
      locale: _landingLang,
      title: typeof _seoT === 'string' && _seoT !== 'landing.meta.title' ? _seoT : undefined,
      description: typeof _seoD === 'string' && _seoD !== 'landing.meta.description' ? _seoD : undefined,
    });
  }

  // Contador de versiones en curso: evita que una versión anterior sobreescriba
  // una más reciente cuando llegan en orden invertido.
  let _localeVersionTag = 0;

  // AppMenu: navega a la ruta destino usando el path-based routing
  const onNavigate = (href) => {
    if (!href) return;
    if (window.location.pathname !== href) {
      window.history.pushState(null, '', href);
    }
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Cargar Biblia primaria cuando cambia.
  // DEPENDENCIA: leer $selectedBibleVersion directamente, nunca a través de una
  // variable derivada intermedia: esa se actualizaba dentro de loadBibleVersion
  // y volvía a disparar el reactive sin que la versión hubiese cambiado, lo que
  // causaba cascadas de loadLocaleSync.
  $: if ($selectedBibleVersion && !isLandingRoute) {
    applySeoMetadata({ versionConfig: getBibleVersionConfigOrDefault($selectedBibleVersion) });
    const tag = ++_localeVersionTag;
    (async () => {
      const versionToLoad = $selectedBibleVersion;
      if (tag !== _localeVersionTag) return;
      await loadLocaleForBibleVersion(versionToLoad);
      if (tag !== _localeVersionTag) return;
      // Leer $currentLocale DESPUÉS de await setupI18n — aquí ya se actualizó.
      const actualLocale = $currentLocale;
      // Guard: si el locale cambió mientras tanto (race), no cargar la Biblia con locale stale.
      if (_pendingLocale !== actualLocale) return;
      loadBibleVersion(versionToLoad);
    })();
  }

  // Cargar versión de comparación cuando cambia
  $: if ($compareWithVersion && $compareWithVersion !== $selectedBibleVersion) {
    loadCompareVersion($compareWithVersion);
  } else if ($compareWithVersion === $selectedBibleVersion) {
    compareMap = {};
    compareBible = [];
  }
</script>

<!--
  El {#key $localeVersion} fuerza re-render de Navbar+Main+Footer+AppMenu cada vez
  que el locale cambia. El counter localeVersion se actualiza SINCRONAMENTE después
  de _.set() en _applyTranslator(), asegurando que el bloque {#key} re-ejecute.
-->
{#if isLandingRoute}
  <Landing />
{:else}
  <main class="main" class:main--immersive={isImmersive}>
    {#key $localeVersion}
      {#if !isImmersive}
        <Navbar />
      {/if}

      {#if bibleLoadError}
        <!--
          El `<h1>` pintaba la clave FIJA `app.errors.invalid_bible_version`,
          así que una Biblia que no estaba descargada se anunciaba como «versión
          inválida» — que es mentira, la versión es correcta— y el párrafo
          mandaba a comprobar ficheros de `public/data/`. Medido palabra por
          palabra en un navegador en modo avión: eso es lo que leía alguien en
          una iglesia sin cobertura, sin nada que pulsar y con la otra Biblia
          descargada a su lado.
        -->
        <section class="load-error" role="alert">
          <h1>{$_(bibleLoadError)}</h1>

          {#if bibleLoadError === 'app.errors.bible_not_downloaded'}
            <p>{$_('app.errors.bible_not_downloaded_hint')}</p>

            {#if versionesParaOfrecer.length}
              <p class="load-error__lead">{$_('app.errors.available_offline')}</p>
              <ul class="load-error__versiones">
                {#each versionesParaOfrecer as version (version)}
                  {@const config = getBibleVersionConfigOrDefault(version)}
                  <li>
                    <button type="button" class="load-error__version" on:click={() => selectedBibleVersion.set(version)}>
                      <span class="load-error__code">{config.code}</span>
                      {config.bibleName}
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}

            <button type="button" class="load-error__reintentar" on:click={() => loadBibleVersion(failedBibleVersion)}>
              {$_('app.errors.retry')}
            </button>
          {:else}
            <p>{$_('app.errors.bible_load_failed_hint')}</p>
            <button type="button" class="load-error__reintentar" on:click={() => loadBibleVersion(failedBibleVersion)}>
              {$_('app.errors.retry')}
            </button>
          {/if}

          <!--
            Las rutas del repositorio sólo en desarrollo: a un usuario no le
            dicen nada y a quien desarrolla le ahorran el viaje.
          -->
          {#if import.meta.env.DEV}
            <p class="load-error__dev">
              {$_('app.errors.bible_file_hint')}
              <code>public/data/{failedBibleVersion}/bible.map.json</code>
              {$_('app.errors.and')}
              <code>public/data/{failedBibleVersion}/bible.json</code>.
            </p>
          {/if}
        </section>
      {:else if isBibleLoading || !Object.keys(map).length}
        <p class="loading" role="status">{$_('app.loading')}</p>
      {:else}
        <Main {map} {bible} {compareMap} {compareBible} />
      {/if}

      {#if !isImmersive}
        <Footer />
      {/if}
      <AppMenu {onNavigate} />
    {/key}
    <PwaManager />
    <!-- Los avisos efímeros, por encima de todo y una sola vez (toastStore.js).
         Fuera del {#key $localeVersion} como PwaManager: dentro se remontaría
         en cada cambio de idioma y los avisos en vuelo desaparecerían. -->
    <Toasts />
    <!--
    Fuera del {#key $localeVersion} a propósito: dentro se remontaría en cada
    cambio de locale y volvería a lanzar su temporizador. Usa $_() en plantilla,
    así que se traduce igual sin necesidad del {#key}.
  -->
    {#if !isBibleLoading && !bibleLoadError && Object.keys(map).length}
      <DailyVerseModal {bible} {map} />
    {/if}
    {#if $authMenuOpen}
      <AuthModal />
    {/if}
  </main>
{/if}

<style>
  .main {
    min-height: 100dvh;
    background-color: var(--color-bg-light);
  }

  .main--immersive {
    padding-top: 0;
  }

  .loading {
    min-height: calc(100dvh - 9rem);
    display: grid;
    place-items: center;
    margin: 0;
    color: var(--color-bg-dark);
    font-weight: 600;
  }

  .load-error {
    min-height: calc(100dvh - 9rem);
    display: grid;
    align-content: center;
    gap: 0.5rem;
    max-width: 52rem;
    margin: 0 auto;
    padding: clamp(1.25rem, 4vw, 2.5rem);
    color: var(--color-bg-dark);
  }

  .load-error h1,
  .load-error p {
    margin: 0;
  }

  .load-error h1 {
    font-size: clamp(1.5rem, 3vw, 2rem);
    line-height: 1.2;
  }

  .load-error code {
    border-radius: 0.2rem;
    background-color: var(--color-white);
    padding: 0.1rem 0.25rem;
  }

  .load-error__lead {
    margin-top: 1rem;
    font-weight: 600;
  }

  .load-error__versiones {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }

  /* Objetivo táctil de 24 px como mínimo (WCAG 2.5.8, trampa 53): esto se pulsa
     en una iglesia, de pie y con prisa. */
  .load-error__version,
  .load-error__reintentar {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    padding: 0.5rem 1rem;
    border: 1px solid var(--color-line);
    border-radius: 0.5rem;
    background-color: var(--color-surface);
    color: var(--color-ink);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    transition: var(--transition);
  }

  .load-error__version:hover,
  .load-error__reintentar:hover {
    background-color: var(--wash-hover);
  }

  .load-error__reintentar {
    margin-top: 1rem;
    /* El acento como FONDO bajo texto va con el token de relleno, no con
       `--color-accent`: ese da 3.30:1 con blanco y AA pide 4.5:1 (trampa 15). */
    border-color: transparent;
    background-color: var(--color-accent-solid);
    color: var(--color-on-primary);
  }

  .load-error__reintentar:hover {
    background-color: var(--color-accent-solid-hover);
  }

  .load-error__code {
    font-size: 0.75rem;
    letter-spacing: 0.08em;
    color: var(--color-accent-ink);
  }

  .load-error__dev {
    margin-top: 1.5rem;
    font-size: 0.875rem;
    opacity: 0.7;
  }
</style>
