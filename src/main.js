import App from './App.svelte';
import { mount } from 'svelte';
import { tokenStore } from './services/apiClient';
import { getActive as getActivePulpit } from './services/sermon-pulpit.service';
import { iniciarResincronizacion } from './services/resync.service';
import { estaInstalada } from './services/pwa-install.service';

// Limpiar el contenido pre-rendered (SEO) antes de montar la SPA
// para que no se vea duplicado (seo-prerender + vista SPA).
const appTarget = document.getElementById('app');
if (appTarget) {
  appTarget.innerHTML = '';
}

// ── Redirect anónimo a /landing ──────────────────────────────────────────
// Si el usuario NO está logueado y entra a la raíz, lo llevamos a la landing.
// (Si está logueado, va directo a la Biblia.)
// Si escribe /landing explícitamente, siempre lo mostramos.
// Si va a una ruta interna (/biblia/...), no redirigimos (deep links).
//
// ── Y nunca cuando viene del enlace de recuperación ──────────────────────
// Quien pincha ese enlace no tiene sesión por definición, así que caía
// justo aquí y acababa en la landing — donde `AuthModal` NO se monta
// (`{#if isLandingRoute}<Landing />{:else}…` en App.svelte): veía la portada,
// ningún formulario y ninguna explicación. El Modo Amvon se salta por lo
// mismo: tampoco es donde hay que aterrizar viniendo de un correo.
if (typeof window !== 'undefined' && window.location.pathname === '/' && !window.__robibleRecuperare) {
  // ── Volver al púlpito tras una interrupción ──────────────────────────────
  //
  // Si el sistema mata la pestaña mientras se predica —una llamada, quedarse
  // sin memoria—, al reabrir la aplicación se entra por la raíz y el predicador
  // se encontraría la pantalla de inicio en mitad del sermón. Aquí se le
  // devuelve a su predicación.
  //
  // Sólo aplica en la raíz: si escribió otra dirección a propósito, manda él.
  // Y `getActive` sólo lo considera si empezó hace menos de seis horas, para
  // que un Modo Amvon olvidado no secuestre el arranque meses después.
  const enElPulpito = getActivePulpit();
  if (enElPulpito) {
    window.history.replaceState(null, '', `/predicile-mele/${encodeURIComponent(enElPulpito)}/amvon`);
  } else {
    const user = tokenStore.getUser();

    // ── Ni instalada ni sin red ────────────────────────────────────────────
    //
    // La portada es para quien llega de fuera y todavía no sabe qué es esto.
    // Quien ya instaló la aplicación no es ese visitante: tocando el icono
    // quiere LEER. Y `start_url` es "/", así que sin esta guarda el gesto
    // exacto que describe el propietario —PWA instalada, móvil en avión,
    // iglesia sin cobertura— aterrizaba en la página comercial, con la sección
    // de predicaciones vacía porque su petición falla, y había que buscar el
    // botón de «empezar a leer» para llegar a la Biblia.
    //
    // Sin red se salta igual aunque no esté instalada: una landing sin conexión
    // no puede hacer nada de lo que ofrece.
    //
    // Ojo: `display_override` del manifiesto incluye `minimal-ui`, donde
    // `(display-mode: standalone)` NO casa, así que `estaInstalada()` da falsos
    // negativos en esa configuración. La guarda cubre el caso normal; quien
    // caiga en el hueco ve la portada, que es lo que veía antes.
    const instalada = estaInstalada();
    const sinRed = navigator.onLine === false;

    if (!user && !instalada && !sinRed) {
      window.history.replaceState(null, '', '/landing');
    }
  }
}

const app = mount(App, {
  target: appTarget,
});

// Releer del servidor al volver a la aplicación. Va DESPUÉS de montar: los
// stores se registran al importarse, y hasta que Svelte no monta el árbol no
// se han importado todos.
iniciarResincronizacion();

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.robibleDeferredInstallPrompt = event;
  window.dispatchEvent(new CustomEvent('robible:pwa-install-available'));
});

window.addEventListener('appinstalled', () => {
  window.robibleDeferredInstallPrompt = null;
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let isRefreshing = false;
  let hadController = Boolean(navigator.serviceWorker.controller);

  const notifyUpdateAvailable = (registration) => {
    window.robibleUpdateRegistration = registration;
    window.dispatchEvent(new CustomEvent('robible:pwa-update-available', { detail: { registration } }));
  };

  const activateInitialWorker = (registration) => {
    if (!navigator.serviceWorker.controller && registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  };

  const handleInstalledWorker = (registration) => {
    if (navigator.serviceWorker.controller) {
      notifyUpdateAvailable(registration);
      return;
    }

    activateInitialWorker(registration);
  };

  const watchInstallingWorker = (registration) => {
    const worker = registration.installing;

    if (!worker) {
      return;
    }

    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') {
        handleInstalledWorker(registration);
      }
    });
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !isRefreshing) {
      isRefreshing = true;
      window.location.reload();
      return;
    }

    hadController = true;
  });

  // ── Pedir que el navegador NO desaloje la copia descargada ────────────────
  //
  // No se pedía en ningún sitio (grep de `navigator.storage` sobre todo el repo:
  // cero). Medido en Chrome, `navigator.storage.persisted()` devolvía `false`,
  // así que los ~9,8 MB de Biblia están en el cubo que el navegador vacía
  // primero cuando falta espacio: «ya la descargué hace unos días» puede dejar
  // de ser cierto sin que nada lo diga, y en la iglesia es indistinguible de un
  // fallo de la aplicación.
  //
  // En una PWA instalada, Chromium lo concede sin ningún diálogo. En Safari de
  // iOS no se concede por esta vía: allí lo que protege la cuota es tener la
  // aplicación añadida a la pantalla de inicio. O sea que esto es una mejora
  // barata, no una garantía — y por eso «Mi cuenta» enseña además si está
  // concedido, para que el dato se pueda mirar en vez de suponerlo.
  if (navigator.storage?.persist) {
    navigator.storage
      .persisted()
      .then((ya) => (ya ? true : navigator.storage.persist()))
      .catch(() => {});
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        if (registration.waiting) {
          handleInstalledWorker(registration);
        }

        registration.addEventListener('updatefound', () => {
          watchInstallingWorker(registration);
        });

        registration.update().catch(() => {});
      })
      .catch((error) => {
        console.error('Service worker registration failed:', error);
      });
  });
}

export default app;
