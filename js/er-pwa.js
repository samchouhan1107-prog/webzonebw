(function () {
  "use strict";

  const installButtons = Array.from(document.querySelectorAll(".er-install-app-btn"));
  const message = document.getElementById("erInstallMessage");
  const offlineStatus = document.getElementById("erOfflineStatus");
  let installPrompt = null;
  let connectionMessageTimer = 0;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  function setInstallVisible(visible) {
    installButtons.forEach((button) => {
      button.hidden = !visible;
    });
  }

  function showMessage(text) {
    if (!message) return;
    message.textContent = text;
    message.hidden = false;
  }

  function updateConnectionStatus(isReturn = false) {
    if (!offlineStatus) return;
    window.clearTimeout(connectionMessageTimer);
    if (!navigator.onLine) {
      offlineStatus.textContent = "Offline mode: saved snapshots and local camera controls remain available; network-dependent lens resources and Premium verification may be unavailable.";
      offlineStatus.hidden = false;
      return;
    }
    if (isReturn) {
      offlineStatus.textContent = "Back online. Studio services can reconnect.";
      offlineStatus.hidden = false;
      connectionMessageTimer = window.setTimeout(() => {
        offlineStatus.hidden = true;
      }, 4000);
      return;
    }
    offlineStatus.hidden = true;
  }

  setInstallVisible(!isStandalone);
  updateConnectionStatus();
  window.addEventListener("offline", () => updateConnectionStatus());
  window.addEventListener("online", () => updateConnectionStatus(true));

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
        .catch((error) => console.warn("[WEBZONEBW ER] App install support unavailable:", error));
    }, { once: true });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    setInstallVisible(true);
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    setInstallVisible(false);
    showMessage("ER Studio was added to your apps.");
  });

  installButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      if (installPrompt) {
        try {
          await installPrompt.prompt();
          const choice = await installPrompt.userChoice;
          if (choice.outcome === "dismissed") {
            showMessage("Install was dismissed. You can install ER Studio later from your browser menu.");
          }
        } catch (error) {
          console.warn("[WEBZONEBW ER] App install prompt failed:", error);
          showMessage("Install is unavailable right now. Use your browser menu to install ER Studio.");
        } finally {
          installPrompt = null;
        }
        return;
      }

      if (isIOS) {
        showMessage("To install ER Studio, tap Share in Safari, then choose Add to Home Screen.");
        return;
      }

      showMessage("Use your browser menu and choose Install app or Add to Home screen.");
    });
  });

  const navButtons = Array.from(document.querySelectorAll("[data-er-nav]"));
  navButtons.forEach((button) => {
    button.addEventListener("click", () => {
      navButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      navButtons.forEach((item) => item.removeAttribute("aria-current"));
      button.setAttribute("aria-current", "page");

      const destination = button.dataset.erNav;
      if (destination === "camera") {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("cameraViewport")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      } else if (destination === "lenses") {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("effectsCardGrid")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      } else if (destination === "gallery") {
        if (window.WEBZONEBW_GALLERY) {
          window.WEBZONEBW_GALLERY.open(button).catch((error) => {
            console.warn("[WEBZONEBW ER] Gallery could not be opened:", error);
            showMessage("The snapshot gallery is unavailable in this browser.");
          });
        } else {
          showMessage("The snapshot gallery is unavailable in this browser.");
        }
      } else if (destination === "premium") {
        window.WEBZONEBW_LICENSE?.openCheckout();
      }
    });
  });
})();
