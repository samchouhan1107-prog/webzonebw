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
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  
  // Only show install button on home page
  const isHomePage = window.location.pathname === "/" || window.location.pathname.endsWith("/index.html") || window.location.pathname === "/index.html";
  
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
          <span class="webzonebw-banner-sub">Add to home screen for quick access</span>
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
  
  function handleInstallClick() {
    if (!installPrompt) {
      showInstructions();
      return;
    }
    
    installPrompt.prompt().then((choice) => {
      if (choice.outcome === 'dismissed') {
        showStatus('Install was dismissed. You can install WEBZONEBW later from your browser menu.');
      }
      installPrompt = null;
    }).catch((error) => {
      console.warn('[WEBZONEBW] Install prompt failed:', error);
      showStatus('Install is unavailable right now. Try your browser\'s Install app menu.');
    });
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

  function showStatus(message) {
    if (!status) return;
    status.textContent = message;
    status.hidden = false;
  }

  function updateConnectionStatus(returnedOnline) {
    if (!status) return;
    window.clearTimeout(onlineMessageTimer);
    if (!navigator.onLine) {
      showStatus("You’re offline. Cached site pages remain available; network-dependent features may be unavailable.");
    } else if (returnedOnline) {
      showStatus("Back online.");
      onlineMessageTimer = window.setTimeout(() => {
        status.hidden = true;
      }, 3500);
    } else {
      status.hidden = true;
    }
  }

  // Initialize install banner and button
  let bannerShown = false;
  
  function showInstallBanner() {
    if (isStandalone() || !isHomePage) return;
    if (localStorage.getItem('webzonebw-install-dismissed') === 'true') return;
    
    const banner = createInstallBanner();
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
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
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
      if (!installPrompt) {
        const instructions = isIOS
          ? "In Safari, use Share, then choose Add to Home Screen."
          : "Use your browser’s menu and choose Install app or Add to Home screen.";
        showStatus(instructions);
        return;
      }

      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === "dismissed") {
          showStatus("Install was dismissed. You can install WEBZONEBW later from your browser menu.");
        }
      } catch (error) {
        console.warn("[WEBZONEBW] Install prompt failed:", error);
        showStatus("Install is unavailable right now. Try your browser’s Install app menu.");
      } finally {
        installPrompt = null;
      }
    });
  }
})();
