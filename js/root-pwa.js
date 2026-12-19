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
    // Only show install button on home page
    if (installButton && !isStandalone() && isHomePage) {
      installButton.hidden = false;
    }
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    if (installButton) installButton.hidden = true;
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
