(function () {
  "use strict";

  // Don't run on ER studio pages - they have their own PWA
  if (window.location.pathname.includes("/er/")) {
    return;
  }

  const installButton = document.getElementById("installWebZoneAppBtn");
  const status = document.getElementById("pwaStatus");
  let installPrompt = null;
  let onlineMessageTimer = 0;
  let swRegistration = null;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let reloadAfterServiceWorkerUpdate = false;

  // Only show install button on home page
  const isHomePage = window.location.pathname === "/" || window.location.pathname.endsWith("/index.html") || window.location.pathname === "/index.html";

  function showStatus(message) {
    if (!status) return;
    status.textContent = message;
    status.hidden = false;
  }

  function hideStatus() {
    if (!status) return;
    status.hidden = true;
  }

  function showUpdateAvailable() {
    if (installButton) {
      installButton.textContent = "Update App";
      installButton.title = "WEBZONEBW update available";
      installButton.hidden = false;
    }
    const bannerTitle = document.querySelector("#webzonebw-install-banner .webzonebw-banner-text strong");
    const bannerButton = document.getElementById("webzonebw-banner-install-btn");
    if (bannerTitle) bannerTitle.textContent = "Update WEBZONEBW";
    if (bannerButton) {
      bannerButton.textContent = "Update App";
      bannerButton.setAttribute("aria-label", "Update WEBZONEBW app");
    }
    showStatus("WEBZONEBW update available — tap Update App to apply the latest version.");
  }

  // Create install banner if it doesn't exist
  function createInstallBanner() {
    if (document.getElementById('webzonebw-install-banner')) return;

    const banner = document.createElement('div');
    banner.id = 'webzonebw-install-banner';
    banner.className = 'webzonebw-install-banner';
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'polite');

    banner.innerHTML = `
      <div class="webzonebw-banner-content">
        <div class="webzonebw-banner-text">
          <strong>Install WEBZONEBW</strong>
        </div>
        <div class="webzonebw-banner-actions">
          <button type="button" class="webzonebw-install-btn" id="webzonebw-banner-install-btn" aria-label="Install WEBZONEBW app">
            <span aria-hidden="true">⬇️</span> Install
          </button>
          <button type="button" class="webzonebw-dismiss-btn" id="webzonebw-banner-dismiss-btn" aria-label="Dismiss install banner">
            ✕
          </button>
        </div>
      </div>
    `;

    // Insert banner at the top of the body
    document.body.insertBefore(banner, document.body.firstChild);

    // Add event listeners
    const installBtn = document.getElementById('webzonebw-banner-install-btn');
    const dismissBtn = document.getElementById('webzonebw-banner-dismiss-btn');

    if (installBtn) {
      installBtn.addEventListener('click', handleInstallClick);
    }

    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        banner.style.display = 'none';
        localStorage.setItem('webzonebw-install-dismissed', 'true');
      });
    }

    return banner;
  }

  async function handleInstallClick() {
    /* If an update is already waiting, activate it directly. */
    if (swRegistration && swRegistration.waiting) {
      reloadAfterServiceWorkerUpdate = true;
      swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
      showStatus("WEBZONEBW is updating. Reloading to apply the update…");
      return;
    }
    if (!installPrompt) {
      showInstructions();
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'dismissed') {
        showStatus('Install was dismissed. You can install WEBZONEBW later from your browser menu.');
      }
    } catch (error) {
      console.warn('[WEBZONEBW] Install prompt failed:', error);
      showStatus('Install is unavailable right now. Try your browser\'s Install app menu.');
    } finally {
      installPrompt = null;
    }
  }

  function showInstructions() {
    const instructions = isIOS
      ? 'In Safari, use Share, then choose Add to Home Screen.'
      : 'Use your browser\'s menu and choose Install app or Add to Home screen.';
    showStatus(instructions);
  }

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone === true;
  }

  function updateConnectionStatus(returnedOnline) {
    if (!status) return;
    window.clearTimeout(onlineMessageTimer);
    if (!navigator.onLine) {
      showStatus("You're offline. Cached site pages remain available; network-dependent features may be unavailable.");
    } else if (returnedOnline) {
      showStatus("Back online.");
      onlineMessageTimer = window.setTimeout(() => {
        status.hidden = true;
      }, 3500);
    } else {
      hideStatus();
    }
  }

  // Initialize install banner and button
  let bannerShown = false;

  function showInstallBanner() {
    if (isStandalone() || !isHomePage) return;
    if (localStorage.getItem('webzonebw-install-dismissed') === 'true') return;

    const banner = createInstallBanner();
    if (swRegistration && swRegistration.waiting) {
      showUpdateAvailable();
    }
    if (banner && !bannerShown) {
      banner.style.display = 'flex';
      bannerShown = true;

      // Auto-hide after 30 seconds
      setTimeout(() => {
        if (banner && banner.style.display !== 'none') {
          banner.style.display = 'none';
        }
      }, 30000);
    }
  }

  // Show install banner on home page
  if (isHomePage) {
    setTimeout(showInstallBanner, 2000); // Show after 2 seconds
  }

  // Only show install button on home page and if not already installed
  if (installButton) {
    installButton.hidden = isStandalone() || !isHomePage;
  }

  updateConnectionStatus(false);
  window.addEventListener("offline", () => updateConnectionStatus(false));
  window.addEventListener("online", () => updateConnectionStatus(true));

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!reloadAfterServiceWorkerUpdate) return;
      reloadAfterServiceWorkerUpdate = false;
      window.location.reload();
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
        .then((registration) => {
          swRegistration = registration;
          if (registration.waiting) {
            showUpdateAvailable();
          }
          registration.addEventListener("updatefound", () => {
            const installingWorker = registration.installing;
            if (!installingWorker) return;
            installingWorker.addEventListener("statechange", () => {
              if (installingWorker.state === "installed" && !navigator.serviceWorker.controller) {
                return;
              }
              if (installingWorker.state === "installed") {
                showUpdateAvailable();
              }
            });
          });
        })
        .catch((error) => {
          console.warn("[WEBZONEBW] PWA service worker registration failed:", error);
          showStatus("Offline support could not be enabled in this browser.");
        });
    }, { once: true });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;

    // Show install banner when prompt is available
    if (isHomePage && !isStandalone()) {
      showInstallBanner();
    }

    // Show install button on home page
    if (installButton && !isStandalone() && isHomePage) {
      installButton.hidden = false;
    }
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    if (installButton) installButton.hidden = true;

    // Hide install banner
    const banner = document.getElementById('webzonebw-install-banner');
    if (banner) {
      banner.style.display = 'none';
    }

    showStatus("WEBZONEBW was installed.");
  });

  if (installButton) {
    installButton.addEventListener("click", async () => {
      await handleInstallClick();
    });
  }
})();
