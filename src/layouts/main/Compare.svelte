<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import Icon from '../../components/Icon.svelte';
  import ChapterPicker from '../../components/ChapterPicker.svelte';
  import { _ } from '../../services/i18n.service';
  import { toastExito } from '../../store/toastStore';
  import {
    selectedBibleVersion,
    compareWithVersion,
    getBibleVersionConfigOrDefault,
    initCompareVersion,
  } from '../../store/stores';
  import { getBookIdFromSlug, getBookSlug } from '../../services/bible-route.service';
  import { indiceAlineado } from '../../services/versification.service';
  import { versionesDisponibles } from '../../store/bibleVersionsStore';
  import BookDrawer from './BookDrawer.svelte';

  export let bible = [];
  export let map = {};
  export let compareBible = [];
  export let compareMap = {};

  let selectedBook = null;
  let selectedChapter = 0;
  let isBookDrawerOpen = false;
  let hasScrolled = false;
  let scrollTimer;
  let isVersionMenuOpen = false;
  let versionMenuElement;

  // Versiones disponibles para elegir como "compareWith" (excluye la primaria y las no disponibles)
  // Las que el usuario tenga activadas en «Mi cuenta», no el catálogo entero.
  $: availableVersions = $versionesDisponibles;
  $: otherVersionOptions = availableVersions.filter((v) => v.value !== $selectedBibleVersion);

  // Labels for the two columns
  $: primaryConfig = getBibleVersionConfigOrDefault($selectedBibleVersion);
  $: otherVersion = $compareWithVersion || ($selectedBibleVersion === 'vdc' ? 'rvl' : 'vdc');
  $: otherConfig = getBibleVersionConfigOrDefault(otherVersion);
  $: primaryBibleName = primaryConfig?.bibleName || 'Biblia';
  $: otherBibleName = otherConfig?.bibleName || 'Biblia';

  $: chapterArray =
    selectedBook !== null && selectedBook !== undefined
      ? Array.from(Array(bible[selectedBook]?.length || 0).keys())
      : [];

  $: canGoPrev = selectedBook !== null && selectedChapter > 0;
  $: canGoNext = selectedBook !== null && selectedChapter < chapterArray.length - 1;

  $: verses1 = selectedBook !== null && selectedBook !== undefined ? bible[selectedBook]?.[selectedChapter] || [] : [];

  /**
   * La columna derecha, ya ALINEADA con la izquierda.
   *
   * Las dos columnas se pintan por posición (`verses1[i]` contra `verses2[i]`),
   * y eso es correcto en 1.185 de los 1.189 capítulos. En los otros cuatro las
   * ediciones numeran distinto —Números 13, 1 Samuel 24, Jonás 2 y 1 Crónicas
   * 22— y enfrentaban el versículo de al lado, que es el peor fallo posible en
   * una pantalla que existe justamente para comparar.
   *
   * Se corrige aquí, al construir el array, y no en la plantilla: así el
   * marcado sigue siendo `verses2[i]` y no hay dos sitios que puedan discrepar.
   * Un hueco significa que esa edición no tiene ese versículo en ese capítulo.
   */
  $: verses2 = (() => {
    if (selectedBook === null || selectedBook === undefined) return [];
    const crudo = compareBible?.[selectedBook]?.[selectedChapter] || [];
    const capitulo = selectedChapter + 1;
    const largo = Math.max(verses1.length, crudo.length);
    return Array.from({ length: largo }, (_, i) => {
      const j = indiceAlineado(i, $selectedBibleVersion, otherVersion, selectedBook, capitulo);
      return j >= 0 && j < crudo.length ? crudo[j] : undefined;
    });
  })();

  $: maxVerses = Math.max(verses1.length, verses2.length);
  $: selectedBookName = selectedBook !== null ? map[selectedBook] : null;
  $: compareBookName = selectedBook !== null ? compareMap[selectedBook] || selectedBookName : null;
  $: selectedChapterLabel = selectedBook !== null && selectedChapter !== null ? Number(selectedChapter) + 1 : null;

  $: copyVerseLabel = $_('app.compare.copy_verse');


  const copyVerse = async (text, reference) => {
    try {
      const textToCopy = `*${reference}* ${text}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        ta.style.cssText = 'position:fixed;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toastExito($_('app.compare.copied'));
    } catch {
      // silent fail
    }
  };

  const selectBook = (bookId) => {
    selectedBook = bookId;
    selectedChapter = 0;
    isBookDrawerOpen = false;
    updateUrl();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectChapter = (chapter) => {
    selectedChapter = chapter;
    updateUrl();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goNextChapter = () => {
    if (canGoNext) {
      selectedChapter = selectedChapter + 1;
      updateUrl();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const goPrevChapter = () => {
    if (canGoPrev) {
      selectedChapter = selectedChapter - 1;
      updateUrl();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Salir del modo comparación y volver a la vista normal
  const exitCompareMode = () => {
    if (typeof window === 'undefined') return;
    const bookSlug = selectedBook !== null ? getBookSlug(map, selectedBook) : null;
    const chapter = selectedChapterLabel;
    let path = '/';
    if (bookSlug && chapter) {
      // Volver a la ruta normal del libro/capítulo
      const pathParts = ['/biblia', $selectedBibleVersion, bookSlug, String(chapter)].filter(Boolean);
      path = pathParts.join('/');
    }
    window.history.pushState(null, '', path);
    window.dispatchEvent(new CustomEvent('robibile:navigate'));
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  // Cambiar la versión con la que se compara
  const selectOtherVersion = (value) => {
    if (value && value !== $selectedBibleVersion) {
      compareWithVersion.set(value);
    }
    isVersionMenuOpen = false;
  };

  const toggleVersionMenu = () => {
    isVersionMenuOpen = !isVersionMenuOpen;
  };

  const handleVersionMenuClickOutside = (event) => {
    if (!versionMenuElement?.contains(event.target)) {
      isVersionMenuOpen = false;
    }
  };

  const updateUrl = () => {
    if (selectedBook === null) return;
    const bookSlug = getBookSlug(map, selectedBook);
    const path = `/compara/${encodeURIComponent(bookSlug)}/${selectedChapterLabel}`;
    if (window.location.pathname !== path) {
      window.history.replaceState(null, '', path);
    }
  };

  const parseComparePath = () => {
    if (typeof window === 'undefined') return;
    const pathname = window.location.pathname;
    const match = pathname.match(/^\/(?:compara|comparar)\/([^/]+)(?:\/(\d+))?\/?$/);
    if (!match) return;

    const bookSlug = decodeURIComponent(match[1]);
    const chapterStr = match[2];
    const bookId = getBookIdFromSlug(map, bookSlug);

    if (bookId !== null && bookId !== undefined) {
      selectedBook = bookId;
      selectedChapter = chapterStr ? Math.max(0, parseInt(chapterStr, 10) - 1) : 0;
    }
  };

  // Sync scroll state
  let isSyncingScroll = false;
  let paneTopElement;
  let paneBottomElement;

  // Sync scroll between top and bottom panes (mobile split mode)
  const syncScroll = (sourceEl, targetEl) => {
    if (isSyncingScroll || !sourceEl || !targetEl) return;
    const maxSource = sourceEl.scrollHeight - sourceEl.clientHeight;
    const maxTarget = targetEl.scrollHeight - targetEl.clientHeight;
    if (maxSource <= 0 || maxTarget <= 0) return;
    const ratio = sourceEl.scrollTop / maxSource;
    isSyncingScroll = true;
    targetEl.scrollTop = ratio * maxTarget;
    requestAnimationFrame(() => {
      isSyncingScroll = false;
    });
  };

  const onPaneTopScroll = () => {
    if (isSyncingScroll) return;
    syncScroll(paneTopElement, paneBottomElement);
  };

  const onPaneBottomScroll = () => {
    if (isSyncingScroll) return;
    syncScroll(paneBottomElement, paneTopElement);
  };

  // Swipe gesture state
  let touchStartX = 0;
  let touchCurrentX = 0;
  let touchStartTime = 0;
  let isSwiping = false;
  let swipeDirection = '';

  const onTouchStart = (e) => {
    touchStartX = e.touches[0].clientX;
    touchCurrentX = touchStartX;
    touchStartTime = Date.now();
    isSwiping = false;
    swipeDirection = '';
  };

  const onTouchMove = (e) => {
    if (!touchStartTime) return;
    touchCurrentX = e.touches[0].clientX;
    const dx = touchCurrentX - touchStartX;
    const dy = e.touches[0].clientY - e.touches[0].clientY;

    if (!isSwiping && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      isSwiping = true;
      e.preventDefault();
    }

    if (isSwiping) {
      e.preventDefault();
      swipeDirection = dx < 0 ? 'left' : 'right';
    }
  };

  const onTouchEnd = () => {
    if (!touchStartTime || !isSwiping) {
      resetSwipeState();
      return;
    }

    const dx = touchCurrentX - touchStartX;
    const dt = Date.now() - touchStartTime;
    const velocity = Math.abs(dx) / dt;
    const distance = Math.abs(dx);

    if (distance > 50 || velocity > 0.3) {
      if (dx < 0 && canGoNext) goNextChapter();
      else if (dx > 0 && canGoPrev) goPrevChapter();
    }

    resetSwipeState();
  };

  const resetSwipeState = () => {
    touchStartX = 0;
    touchCurrentX = 0;
    touchStartTime = 0;
    isSwiping = false;
    swipeDirection = '';
  };

  const handleScroll = () => {
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      hasScrolled = window.scrollY > 120;
    }, 100);
  };

  // ── El versículo del que se venía ───────────────────────────────────────
  //
  // Se llega aquí desde el botón «comparar con…» de un versículo concreto, y
  // `Result.svelte` deja escrito cuál era. Faltaba la otra mitad: esa clave se
  // escribía desde el primer día y **no la leía nadie**, así que comparar
  // Ioan 3:16 te dejaba al principio de Ioan 3 y a buscarlo entre treinta y
  // seis. Aquí se recoge, se resalta y se borra.
  //
  // Es `sessionStorage` y se borra al leerla porque describe UN salto: si
  // mañana se entra a comparar por la barra, lo de hoy no significa nada.
  const CLAVE_DESTINO = 'robible:pendingCompareVerse';
  let versiculoDestacado = null;
  let destacadoTimer;

  const recogerVersiculoDeOrigen = async () => {
    if (typeof sessionStorage === 'undefined') return;
    let destino = null;
    try {
      const crudo = sessionStorage.getItem(CLAVE_DESTINO);
      if (!crudo) return;
      sessionStorage.removeItem(CLAVE_DESTINO);
      destino = JSON.parse(crudo);
    } catch {
      return;
    }
    // Sólo vale si es de lo que se está enseñando: el capítulo puede haber
    // cambiado por la ruta antes de llegar hasta aquí.
    if (!destino || destino.book !== selectedBook || destino.chapter !== selectedChapter + 1) return;
    if (!Number.isInteger(destino.index) || destino.index < 1) return;

    versiculoDestacado = destino.index;
    // Dos fotogramas: el primero pinta las filas, el segundo ya puede medirlas.
    await tick();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    irAlVersiculoDestacado();

    // El resaltado se apaga solo, como el de la lectura: sirve para encontrarlo,
    // no para quedarse encendido mientras se compara.
    destacadoTimer = window.setTimeout(() => { versiculoDestacado = null; }, 4000);
  };

  /**
   * Lo pinta la vista de escritorio y las dos mitades del móvil, así que se
   * desplaza la que de verdad esté visible. En el móvil el scroll va DENTRO del
   * panel (`.compare-pane`), no en la ventana.
   */
  const irAlVersiculoDestacado = () => {
    const fila = document.getElementById(`compare-fila-${versiculoDestacado}`);
    if (fila?.offsetParent) {
      fila.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const arriba = document.getElementById(`compare-arriba-${versiculoDestacado}`);
    const panel = paneTopElement;
    if (arriba && panel) {
      // `scrollTop` a mano y no `scrollIntoView`: éste arrastra también a los
      // antepasados y movía la página entera. Misma lección que el selector de
      // capítulos y la columna de contexto de la proyección.
      panel.scrollTop = Math.max(0, arriba.offsetTop - panel.clientHeight / 2 + arriba.offsetHeight / 2);
    }
  };

  onMount(async () => {
    await tick();
    parseComparePath();
    // Lazy load: solo descarga la segunda Biblia cuando usuario entra en modo comparación
    initCompareVersion();
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('click', handleVersionMenuClickOutside);
    recogerVersiculoDeOrigen();
  });

  onDestroy(() => {
    window.clearTimeout(scrollTimer);
    window.clearTimeout(destacadoTimer);
    window.removeEventListener('scroll', handleScroll);
    document.removeEventListener('click', handleVersionMenuClickOutside);
  });
</script>

<!-- Header Bar -->
<div class="compare-header">
  <div class="compare-header__inner">
    <!-- ROW 1: Book selector + Exit -->
    <div class="compare-header__row compare-header__row--top">
      <!-- El icono dice QUÉ se elige y el chevron dice que ESTO SE ABRE. Sin
           ellos tenía forma de campo relleno y nada que lo distinguiera de una
           etiqueta con un dato: el selector de versión de al lado sí traía su
           chevron, así que dos controles hermanos se anunciaban distinto. -->
      <button
        type="button"
        class="compare-book-btn"
        aria-haspopup="dialog"
        aria-expanded={isBookDrawerOpen}
        on:click={() => (isBookDrawerOpen = true)}
      >
        <span class="compare-book-btn__icono" aria-hidden="true">
          <Icon name="book" />
        </span>
        <span class="compare-book-btn__texto">
          <span class="compare-book-btn__label">{$_('app.compare.select_book')}</span>
          {#if selectedBookName}
            <strong class="compare-book-btn__book">{selectedBookName}</strong>
          {:else}
            <strong class="compare-book-btn__book compare-book-btn__book--placeholder">
              {$_('app.compare.select_book')}
            </strong>
          {/if}
        </span>
        <span class="compare-book-btn__chevron" aria-hidden="true"></span>
      </button>

      <!-- Botón Salir del modo comparación -->
      <button
        type="button"
        class="compare-exit-btn"
        on:click={exitCompareMode}
        title={$_('app.compare.exit_compare')}
        aria-label={$_('app.compare.exit_compare')}
      >
        <Icon name="close" />
        <span>{$_('app.compare.exit_compare')}</span>
      </button>
    </div>

    <!-- ROW 2: Chapter navigation (prev/next + chapter buttons) -->
    {#if selectedBook !== null && chapterArray.length}
      <div class="compare-header__row compare-header__row--chapters">
        {#if canGoPrev}
          <button
            type="button"
            class="compare-nav-btn"
            on:click={goPrevChapter}
            title={$_('app.compare.chapter_nav.previous')}
            aria-label={$_('app.compare.chapter_nav.previous')}
          >
            <Icon name="arrow-left" />
          </button>
        {/if}

        <!-- El mismo componente que usa la lectura: los 150 capítulos de los
             Salmos ya no se meten en una ventana de 72 px de alto. -->
        <ChapterPicker
          chapters={chapterArray}
          current={selectedChapter}
          label={$_('app.compare.chapters_label')}
          onSelect={selectChapter}
        />

        {#if canGoNext}
          <button
            type="button"
            class="compare-nav-btn"
            on:click={goNextChapter}
            title={$_('app.compare.chapter_nav.next')}
            aria-label={$_('app.compare.chapter_nav.next')}
          >
            <Icon name="arrow-right" />
          </button>
        {/if}
      </div>
    {/if}

    <!-- ROW 3: Version picker (centered, below) -->
    {#if otherVersionOptions.length > 0}
      <div class="compare-header__row compare-header__row--version">
        <div class="compare-version-picker" bind:this={versionMenuElement}>
          <span class="compare-version-picker__label">{$_('app.compare.choose_version')}</span>
          <button
            type="button"
            class="compare-version-btn"
            on:click|stopPropagation={toggleVersionMenu}
            aria-haspopup="listbox"
            aria-expanded={isVersionMenuOpen}
          >
            <span class="compare-version-btn__icon" aria-hidden="true">
              <Icon name="swap" />
            </span>
            <span class="compare-version-btn__label">{otherBibleName}</span>
            <span class="compare-version-btn__chevron" aria-hidden="true"></span>
          </button>

          {#if isVersionMenuOpen}
            <div class="compare-version-menu" role="listbox">
              {#each otherVersionOptions as opt (opt.value)}
                <button
                  type="button"
                  class="compare-version-option"
                  class:compare-version-option--selected={opt.value === otherVersion}
                  role="option"
                  aria-selected={opt.value === otherVersion}
                  on:click={() => selectOtherVersion(opt.value)}
                >
                  <span>{opt.bibleName}</span>
                  {#if opt.value === otherVersion}
                    <span class="compare-version-option__check" aria-hidden="true"></span>
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>

<BookDrawer
  open={isBookDrawerOpen}
  {map}
  {selectedBook}
  onClose={() => (isBookDrawerOpen = false)}
  onSelect={selectBook}
/>

<!-- Main Compare Content -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="compare-container"
  class:compare-container--swiping={isSwiping}
  class:compare-container--swipe-left={isSwiping && swipeDirection === 'left'}
  class:compare-container--swipe-right={isSwiping && swipeDirection === 'right'}
  on:touchstart={onTouchStart}
  on:touchmove={onTouchMove}
  on:touchend={onTouchEnd}
>
  {#if !selectedBookName}
    <!-- Empty state -->
    <div class="compare-empty">
      <div class="compare-empty__icon" aria-hidden="true">
        <Icon name="swap" />
      </div>
      <h2>{$_('app.compare.title')}</h2>
      <p>{$_('app.compare.subtitle')}</p>
      <p class="compare-empty__hint">{$_('app.compare.no_selection')}</p>
    </div>
  {:else}
    <!-- Column Headers -->
    <div class="compare-columns-header">
      <div class="compare-col-header compare-col-header--left">
        <span class="compare-col-header__name">{primaryBibleName}</span>
        <span class="compare-col-header__ref">{selectedBookName} {selectedChapterLabel}</span>
      </div>
      <div class="compare-col-divider" aria-hidden="true"></div>
      <div class="compare-col-header compare-col-header--right">
        <span class="compare-col-header__name">{otherBibleName}</span>
        <span class="compare-col-header__ref">{compareBookName} {selectedChapterLabel}</span>
      </div>
    </div>

    <!-- Verse Rows -->
    {#if verses1.length === 0 && verses2.length === 0}
      <div class="compare-empty">
        <p>{$_('app.loading')}</p>
      </div>
    {:else}
      <!-- Desktop: side-by-side rows -->
      <div class="compare-body compare-body--desktop">
        {#each { length: maxVerses } as _, i}
          {@const v1 = verses1[i]}
          {@const v2 = verses2[i]}
          <div
            class="compare-row"
            class:compare-row--alt={i % 2 === 1}
            class:compare-row--destacada={versiculoDestacado === i + 1}
            id="compare-fila-{i + 1}"
          >
            <!-- Left column -->
            <div class="compare-verse compare-verse--left">
              {#if v1 !== undefined}
                <span class="compare-verse__num">{i + 1}</span>
                <span class="compare-verse__text">{v1 || ''}</span>
                {#if v1}
                  <button
                    type="button"
                    class="compare-verse__copy"
                    title={copyVerseLabel}
                    aria-label={copyVerseLabel}
                    on:click={() => copyVerse(v1, `${selectedBookName} ${selectedChapterLabel}:${i + 1}`)}
                  >
                    <Icon name="copy" />
                  </button>
                {/if}
              {/if}
            </div>

            <div class="compare-row-divider" aria-hidden="true"></div>

            <!-- Right column -->
            <div class="compare-verse compare-verse--right">
              {#if v2 !== undefined}
                <span class="compare-verse__num">{i + 1}</span>
                <span class="compare-verse__text">{v2 || ''}</span>
                {#if v2}
                  <button
                    type="button"
                    class="compare-verse__copy"
                    title={copyVerseLabel}
                    aria-label={copyVerseLabel}
                    on:click={() => copyVerse(v2, `${compareBookName} ${selectedChapterLabel}:${i + 1}`)}
                  >
                    <Icon name="copy" />
                  </button>
                {/if}
              {/if}
            </div>
          </div>
        {/each}
      </div>

      <!-- Mobile: split horizontal (top + bottom) with synced scroll -->
      <div class="compare-split">
        <div class="compare-pane compare-pane--top" bind:this={paneTopElement} on:scroll={onPaneTopScroll}>
          <div class="compare-pane__header">
            <span class="compare-pane__name">{primaryBibleName}</span>
            <span class="compare-pane__ref">{selectedBookName} {selectedChapterLabel}</span>
          </div>
          <div class="compare-pane__body">
            {#each { length: maxVerses } as _, i}
              {@const v1 = verses1[i]}
              <div
                class="compare-verse compare-verse--full"
                class:compare-verse--destacada={versiculoDestacado === i + 1}
                id="compare-arriba-{i + 1}"
              >
                {#if v1 !== undefined}
                  <span class="compare-verse__num">{i + 1}</span>
                  <span class="compare-verse__text">{v1 || ''}</span>
                  {#if v1}
                    <button
                      type="button"
                      class="compare-verse__copy"
                      title={copyVerseLabel}
                      aria-label={copyVerseLabel}
                      on:click={() => copyVerse(v1, `${selectedBookName} ${selectedChapterLabel}:${i + 1}`)}
                    >
                      <Icon name="copy" />
                    </button>
                  {/if}
                {/if}
              </div>
            {/each}
            <p class="compare-footer-count">{$_('app.compare.verse_count', { count: verses1.length })}</p>
          </div>
        </div>

        <div class="compare-pane compare-pane--bottom" bind:this={paneBottomElement} on:scroll={onPaneBottomScroll}>
          <div class="compare-pane__header">
            <span class="compare-pane__name">{otherBibleName}</span>
            <span class="compare-pane__ref">{compareBookName} {selectedChapterLabel}</span>
          </div>
          <div class="compare-pane__body">
            {#each { length: maxVerses } as _, i}
              {@const v2 = verses2[i]}
              <div
                class="compare-verse compare-verse--full"
                class:compare-verse--destacada={versiculoDestacado === i + 1}
              >
                {#if v2 !== undefined}
                  <span class="compare-verse__num">{i + 1}</span>
                  <span class="compare-verse__text">{v2 || ''}</span>
                  {#if v2}
                    <button
                      type="button"
                      class="compare-verse__copy"
                      title={copyVerseLabel}
                      aria-label={copyVerseLabel}
                      on:click={() => copyVerse(v2, `${compareBookName} ${selectedChapterLabel}:${i + 1}`)}
                    >
                      <Icon name="copy" />
                    </button>
                  {/if}
                {/if}
              </div>
            {/each}
            <p class="compare-footer-count">{$_('app.compare.verse_count', { count: verses2.length })}</p>
          </div>
        </div>
      </div>
    {/if}
  {/if}
</div>

<!-- Swipe indicators -->
{#if isSwiping && selectedBookName}
  <div class="swipe-indicator swipe-indicator--left" aria-hidden="true">
    {#if canGoPrev}
      <span class="swipe-arrow"></span>
    {:else}
      <span class="swipe-blocked">&#8212;</span>
    {/if}
  </div>
  <div class="swipe-indicator swipe-indicator--right" aria-hidden="true">
    {#if canGoNext}
      <span class="swipe-arrow"></span>
    {:else}
      <span class="swipe-blocked">&#8212;</span>
    {/if}
  </div>
{/if}

<!-- Toast -->
<!-- Floating chapter navigation (desktop) -->
{#if selectedBookName && hasScrolled && canGoPrev}
  <button type="button" class="chapter-nav chapter-nav--prev" on:click={goPrevChapter}>
    <span class="chapter-nav__arrow"></span>
    <span class="chapter-nav__label">{$_('app.compare.chapter_nav.previous')}</span>
  </button>
{/if}
{#if selectedBookName && hasScrolled && canGoNext}
  <button type="button" class="chapter-nav chapter-nav--next" on:click={goNextChapter}>
    <span class="chapter-nav__label">{$_('app.compare.chapter_nav.next')}</span>
    <span class="chapter-nav__arrow"></span>
  </button>
{/if}

<style lang="scss">
  // === HEADER ===
  .compare-header {
    background: var(--color-bg-light);
    border-bottom: 2px solid var(--color-blue);
    position: sticky;
    top: 0;
    z-index: 10;
    box-shadow: 0 2px 12px var(--shadow-tint);

    &__inner {
      max-width: 96rem;
      margin-inline: auto;
      padding: 0.75rem clamp(1rem, 5vw, 5rem);
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }

    // === ROW LAYOUTS ===
    &__row {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      width: 100%;

      &--top {
        justify-content: space-between;
      }

      &--chapters {
        justify-content: center;
      }

      &--version {
        justify-content: center;
        padding-top: 0.25rem;
        border-top: 1px dashed color-mix(in srgb, var(--color-accent) 18%, transparent);
      }
    }
  }

  // === VERSION PICKER ===
  .compare-version-picker {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;

    &__label {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--color-blue);
      white-space: nowrap;
    }
  }

  .compare-version-btn {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.4rem 0.75rem;
    border: 1px solid color-mix(in srgb, var(--color-accent) 42%, transparent);
    border-radius: 999px;
    background: var(--wash-accent);
    color: var(--color-ink-strong);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: var(--transition);
    max-width: 12rem;

    &__icon {
      display: flex;
      align-items: center;

      // El tamaño va al contenedor: una regla `svg` de aquí no alcanza al
      // <svg> de Icon.svelte, que lleva otra clase de scope.
      --icon-size: 0.95rem;
    }

    &__label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &__chevron {
      width: 0.5rem;
      height: 0.5rem;
      flex: 0 0 auto;
      border-right: 2px solid currentcolor;
      border-bottom: 2px solid currentcolor;
      transform: translateY(-0.1rem) rotate(45deg);
    }

    &:hover,
    &:focus-visible {
      border-color: var(--color-blue);
      background: color-mix(in srgb, var(--color-blue) 18%, var(--color-white));
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 14%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-blue);
      outline-offset: 2px;
    }
  }

  .compare-version-menu {
    position: absolute;
    top: calc(100% + 0.45rem);
    right: 0;
    z-index: 30;
    display: grid;
    gap: 0.25rem;
    width: max(14rem, 100%);
    max-width: calc(100vw - 2rem);
    padding: 0.35rem;
    border: 1px solid var(--color-line-strong);
    border-radius: 0.35rem;
    background: var(--color-surface-raised);
    box-shadow: var(--box-shadow-down);
  }

  .compare-version-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    width: 100%;
    min-height: 2.45rem;
    padding: 0 0.65rem;
    border: 1px solid transparent;
    border-radius: 0.25rem;
    background: transparent;
    color: var(--color-bg-dark);
    font-size: 0.85rem;
    text-align: left;
    cursor: pointer;
    transition: var(--transition);

    &:hover,
    &:focus-visible {
      border-color: color-mix(in srgb, var(--color-accent) 34%, transparent);
      background: color-mix(in srgb, var(--color-blue) 12%, var(--color-white));
    }

    &--selected {
      border-color: var(--color-blue);
      background: var(--color-accent-solid);
      color: var(--color-on-primary);
      font-weight: 700;
    }

    &__check {
      width: 0.7rem;
      height: 0.4rem;
      flex: 0 0 auto;
      border-left: 2px solid currentcolor;
      border-bottom: 2px solid currentcolor;
      transform: translateY(-0.08rem) rotate(-45deg);
    }
  }

  // === EXIT BUTTON ===
  .compare-exit-btn {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--color-blue);
    border-radius: 999px;
    background: var(--color-accent-solid);
    color: var(--color-on-primary);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: var(--transition);
    box-shadow: var(--box-shadow-down);

    --icon-size: 0.95rem;

    &:hover,
    &:focus-visible {
      background: var(--color-blue-hover);
      border-color: var(--color-blue-hover);
      box-shadow:
        0 0 0 3px color-mix(in srgb, var(--color-accent) 35%, transparent),
        var(--box-shadow-down);
    }

    &:focus-visible {
      outline: 2px solid var(--color-white);
      outline-offset: 2px;
    }
  }

  // Este control NO se centra a propósito: es un CAMPO —rótulo arriba, valor
  // debajo—, no un botón de etiqueta, y en móvil crece con `flex: 1`. Centrar
  // su contenido lo haría parecer otra cosa; lo que le faltaba era anunciar
  // que se abre, y eso lo dicen el icono y el chevron.
  .compare-book-btn {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.4rem 0.85rem;
    border: 1px solid color-mix(in srgb, var(--color-accent) 42%, transparent);
    border-radius: 0.3rem;
    background: var(--wash-accent);
    cursor: pointer;
    transition: var(--transition);
    min-width: 12rem;

    &__icono {
      display: inline-flex;
      flex: 0 0 auto;
      color: var(--color-blue);
      --icon-size: 1.15rem;
    }

    // La columna del campo. `min-width: 0` para que el nombre largo de un libro
    // se recorte aquí en vez de ensanchar el botón.
    &__texto {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.1rem;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
    }

    // Mismo dibujo que el del selector de versión: dos controles hermanos se
    // anuncian igual.
    &__chevron {
      width: 0.5rem;
      height: 0.5rem;
      flex: 0 0 auto;
      border-right: 2px solid var(--color-blue);
      border-bottom: 2px solid var(--color-blue);
      transform: translateY(-0.1rem) rotate(45deg);
    }

    &:hover,
    &:focus-visible {
      border-color: var(--color-blue);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 14%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-blue);
      outline-offset: 2px;
    }

    &__label {
      font-size: 0.68rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--color-blue);
    }

    &__label,
    &__book {
      max-width: 100%;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    &__book {
      font-size: 0.95rem;
      font-weight: 700;
      // `--color-ink`, no el alias heredado `--color-bg-dark`: es exactamente
      // el mismo valor (el alias no hace otra cosa que apuntar aquí).
      color: var(--color-ink);
      line-height: 1.25;

      &--placeholder {
        color: var(--color-ink-soft);
        font-weight: 400;
      }
    }
  }

  .compare-nav-btn {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--color-blue);
    border-radius: 999px;
    background: var(--wash-accent);
    color: var(--color-ink-strong);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: var(--transition);
    box-shadow: var(--box-shadow-down);

    &:hover,
    &:focus-visible {
      background: var(--color-accent-solid);
      color: var(--color-on-primary);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 25%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-blue);
      outline-offset: 2px;
    }
  }

  // === CONTAINER ===
  .compare-container {
    max-width: 96rem;
    margin-inline: auto;
    padding: 0 clamp(1rem, 5vw, 5rem) 3rem;
    user-select: text;
    -webkit-user-select: text;
    touch-action: pan-y;

    &--swiping {
      cursor: ew-resize;
    }

    &--swipe-left .compare-body--desktop {
      transform: translateX(-3px);
      opacity: 0.9;
    }

    &--swipe-right .compare-body--desktop {
      transform: translateX(3px);
      opacity: 0.9;
    }
  }

  // === MOBILE SPLIT (hidden on desktop) ===
  .compare-split {
    display: none;
  }

  .compare-pane {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--color-accent) 45%, transparent) transparent;

    &::-webkit-scrollbar {
      width: 6px;
    }

    &::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--color-accent) 45%, transparent);
      border-radius: 3px;
    }

    &__header {
      position: sticky;
      top: 0;
      z-index: 2;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      padding: 0.75rem 1rem 0.5rem;
      background: var(--color-bg-light);
      border-bottom: 1px solid color-mix(in srgb, var(--color-accent) 20%, transparent);
      box-shadow: 0 2px 6px var(--shadow-tint);
    }

    &__name {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: var(--color-blue);
    }

    &__ref {
      font-size: 0.95rem;
      font-weight: 700;
      color: var(--color-bg-dark);
    }

    &__body {
      padding: 0.25rem 0;
    }
  }

  .compare-verse--full {
    padding: 0.7rem 1rem;
  }

  // === EMPTY STATE ===
  .compare-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    min-height: 60vh;
    text-align: center;
    color: var(--color-bg-dark);
    padding: 2rem;

    &__icon {
      width: 4rem;
      height: 4rem;
      color: var(--color-blue);
      opacity: 0.5;

      // El tamaño va al contenedor: una regla `svg` de aquí no alcanza al
      // <svg> de Icon.svelte, que lleva otra clase de scope.
      --icon-size: 100%;
    }

    h2 {
      font-size: clamp(1.5rem, 3vw, 2rem);
      margin: 0;
      color: var(--color-bg-dark);
    }

    p {
      font-size: 1rem;
      margin: 0;
      color: var(--color-ink-soft);
      max-width: 30rem;
    }

    &__hint {
      font-size: 0.9rem;
      opacity: 0.7;
    }
  }

  // === COLUMN HEADERS ===
  .compare-columns-header {
    display: grid;
    grid-template-columns: 1fr 1px 1fr;
    gap: 0;
    padding: 1rem 0 0.75rem;
    margin-bottom: 0.5rem;
    border-bottom: 2px solid var(--color-blue);
  }

  .compare-col-header {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0 0.75rem;

    &--left {
      text-align: left;
    }

    &--right {
      text-align: right;
    }

    &__name {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--color-blue);
    }

    &__ref {
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--color-bg-dark);
    }
  }

  .compare-col-divider {
    background: color-mix(in srgb, var(--color-accent) 30%, transparent);
    margin: 0 0.25rem;
  }

  // === BODY ===
  .compare-body {
    display: flex;
    flex-direction: column;
    transition:
      transform var(--motion-fast) ease,
      opacity var(--motion-fast) ease;
  }

  .compare-row {
    display: grid;
    grid-template-columns: 1fr 1px 1fr;
    gap: 0;
    min-height: 2.8rem;
    align-items: stretch;
    transition: background-color var(--motion-fast) ease;

    &--alt {
      background: color-mix(in srgb, var(--color-blue) 5%, transparent);
    }

    &:hover {
      background: color-mix(in srgb, var(--color-blue) 10%, transparent);
    }

    // El versículo del que se venía. Verde, que es el color del versículo en
    // lectura en toda la aplicación (CLAUDE.md, trampa 16), y con filete a la
    // izquierda para que se encuentre de un vistazo entre treinta y seis filas.
    // Se apaga solo a los cuatro segundos: sirve para localizarlo, no para
    // quedarse encendido mientras se compara.
    &--destacada {
      background: color-mix(in srgb, var(--color-success) 16%, transparent);
      box-shadow: inset 3px 0 0 var(--color-success);
    }
  }

  .compare-row-divider {
    background: color-mix(in srgb, var(--color-accent) 20%, transparent);
    margin: 0 0.25rem;
  }

  // === VERSE ===
  .compare-verse {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.7rem 0.75rem;
    position: relative;
    transition: background-color var(--motion-fast) ease;

    // La misma marca que en la vista de escritorio, para las dos mitades del
    // móvil: se resaltan LAS DOS, que es el sentido de la pantalla —ver ese
    // versículo en las dos versiones a la vez—.
    &--destacada {
      background: color-mix(in srgb, var(--color-success) 16%, transparent);
      box-shadow: inset 3px 0 0 var(--color-success);
    }

    &__num {
      flex: 0 0 auto;
      font-size: 13px;
      font-weight: 700;
      color: var(--color-blue);
      min-width: 1.6rem;
      text-align: right;
      padding-top: 0.05rem;
      line-height: 1.65;
    }

    &__text {
      flex: 1;
      font-size: 1rem;
      line-height: 1.7;
      color: var(--color-bg-dark);
    }

    &__copy {
      flex: 0 0 auto;
      display: grid;
      place-items: center;
      width: 1.6rem;
      height: 1.6rem;
      margin-top: 0.05rem;
      border: 1px solid color-mix(in srgb, var(--color-accent) 22%, transparent);
      border-radius: 0.25rem;
      background: color-mix(in srgb, var(--color-accent) 7%, transparent);
      color: var(--color-link);
      cursor: pointer;
      opacity: 0;
      transition: var(--transition);

      // El tamaño va al contenedor: una regla `svg` de aquí no alcanza al
      // <svg> de Icon.svelte, que lleva otra clase de scope.
      --icon-size: 0.8rem;

      &:hover,
      &:focus-visible {
        border-color: var(--color-blue);
        background: color-mix(in srgb, var(--color-accent) 18%, transparent);
        opacity: 1;
      }

      &:focus-visible {
        outline: 2px solid var(--color-blue);
        outline-offset: 2px;
      }
    }

    &:hover &__copy,
    &:focus-within &__copy {
      opacity: 1;
    }

    &--right {
      flex-direction: row-reverse;

      .compare-verse__num {
        text-align: left;
      }
    }
  }

  .compare-footer-count {
    text-align: center;
    font-size: 0.8rem;
    color: var(--color-ink-soft);
    margin: 1.5rem 0 0;
    font-style: italic;
  }

  // === SWIPE INDICATORS ===
  .swipe-indicator {
    position: fixed;
    top: 50%;
    transform: translateY(-50%);
    z-index: 20;
    display: flex;
    align-items: center;
    padding: 0.6rem 0.4rem;
    background: color-mix(in srgb, var(--color-accent) 18%, transparent);
    border-radius: 0.3rem;
    pointer-events: none;

    &--left {
      left: 0;
      border-left: 3px solid var(--color-blue);
    }

    &--right {
      right: 0;
      border-right: 3px solid var(--color-blue);
    }
  }

  .swipe-arrow {
    display: block;
    width: 0.9rem;
    height: 0.9rem;
    border-right: 2.5px solid var(--color-blue);
    border-bottom: 2.5px solid var(--color-blue);
  }

  .swipe-indicator--left .swipe-arrow {
    transform: rotate(135deg);
  }
  .swipe-indicator--right .swipe-arrow {
    transform: rotate(-45deg);
  }

  .swipe-blocked {
    font-size: 1rem;
    color: color-mix(in srgb, var(--color-accent) 35%, transparent);
  }

  // === FLOATING CHAPTER NAV (desktop) ===
  .chapter-nav {
    position: fixed;
    // A media altura y no abajo: pegados al pie se solapaban con el footer,
    // que es fijo, y el botón quedaba debajo sin poder pulsarse.
    top: 50%;
    transform: translateY(-50%);
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.85rem;
    border: 1px solid var(--color-blue);
    border-radius: 999px;
    background: var(--color-surface-raised);
    color: var(--color-ink-strong);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: var(--transition);
    box-shadow: var(--box-shadow-down);

    &:hover,
    &:focus-visible {
      background: var(--color-accent-solid);
      color: var(--color-on-primary);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 25%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--color-blue);
      outline-offset: 2px;
    }

    &--prev {
      left: 1rem;
    }
    &--next {
      right: 1rem;
    }

    &__arrow {
      display: block;
      width: 0.55rem;
      height: 0.55rem;
      border-right: 2px solid currentColor;
      border-bottom: 2px solid currentColor;
      flex-shrink: 0;
    }

    &--prev &__arrow {
      transform: rotate(135deg);
    }
    &--next &__arrow {
      transform: rotate(-45deg);
    }

    &__label {
      white-space: nowrap;
    }
  }

  // === RESPONSIVE ===
  @media (max-width: 38rem) {
    .compare-container {
      padding: 0;
    }

    .compare-header__inner {
      padding: 0.6rem 0.75rem;
      gap: 0.5rem;
    }

    .compare-header__row {
      &--chapters {
        flex-wrap: nowrap;
      }
    }

    .compare-book-btn {
      min-width: 0;
      flex: 1 1 auto;
      min-width: 0;
    }

    // Exit button más compacto en mobile: solo X
    .compare-exit-btn {
      padding: 0.4rem 0.55rem;
      flex: 0 0 auto;

      span {
        display: none;
      }
    }

    // Nav buttons (prev/next) más compactos
    .compare-nav-btn {
      padding: 0.4rem 0.55rem;
      flex: 0 0 auto;
      font-size: 0.85rem;
    }

    // Hide desktop side-by-side on mobile
    .compare-columns-header,
    .compare-body--desktop {
      display: none;
    }

    // Show mobile split (top/bottom)
    .compare-split {
      display: flex;
      flex-direction: column;
      height: calc(100dvh - 16rem);
      min-height: 30rem;
      gap: 0;
    }

    .compare-pane--top {
      flex: 1 1 50%;
      border-bottom: 2px solid var(--color-blue);
    }

    .compare-pane--bottom {
      flex: 1 1 50%;
    }

    .compare-verse__text {
      font-size: 0.92rem;
    }

    .compare-footer-count {
      margin: 1rem 0 0.5rem;
    }

    .chapter-nav {
      display: none;
    }
  }

  // === DARK MODE ===
  // ── Cristal ───────────────────────────────────────────────────────────
  // El fondo opaco de la regla de arriba es la base y se queda: si el
  // navegador no desenfoca, el texto se lee sobre color sólido en vez de
  // sobre el contenido de la página. La transparencia sólo entra donde hay
  // desenfoque real.
  @supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
    .chapter-nav {
      background: var(--glass-tint);
      -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
      backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
      border-color: var(--glass-line);
    }
  }
</style>
