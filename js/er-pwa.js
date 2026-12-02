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
  const cameraFocusMedia = window.matchMedia("(max-width: 860px)");
  const setCameraFocusMode = (enabled) => {
    document.body.classList.toggle(
      "er-camera-focus-mode",
      enabled && cameraFocusMedia.matches,
    );
  };
  const setLensFocusMode = (enabled) => {
    document.body.classList.toggle(
      "er-lenses-focus-mode",
      enabled && cameraFocusMedia.matches,
    );
  };
  const initialCameraButton = navButtons.find((button) => button.dataset.erNav === "camera");
  const initialLensButton = navButtons.find((button) => button.dataset.erNav === "lenses");

  if (initialCameraButton?.getAttribute("aria-current") === "page") {
    setCameraFocusMode(true);
  }
  if (initialLensButton?.getAttribute("aria-current") === "page") {
    setLensFocusMode(true);
  }

  document.getElementById("exitMobileCameraBtn")?.addEventListener("click", () => {
    setCameraFocusMode(false);
  });
  document.getElementById("cameraStageStartBtn")?.addEventListener("click", () => {
    setCameraFocusMode(true);
  });
  document.getElementById("cameraStageDemoBtn")?.addEventListener("click", () => {
    setCameraFocusMode(true);
  });
  document.getElementById("testModeBtn")?.addEventListener("click", () => {
    setCameraFocusMode(true);
  });
  document.getElementById("capturePhotoBtn")?.addEventListener("click", () => {
    setCameraFocusMode(true);
  });
  document.getElementById("mobileGalleryPreviewBtn")?.addEventListener("click", () => {
    navButtons.find((button) => button.dataset.erNav === "gallery")?.click();
  });
  window.addEventListener("resize", () => {
    const activeDestination = navButtons.find((button) => button.getAttribute("aria-current") === "page")?.dataset.erNav;
    const cameraIsActive = activeDestination === "camera";
    const lensesAreActive = activeDestination === "lenses";
    setCameraFocusMode(cameraIsActive);
    setLensFocusMode(lensesAreActive);
  });

  navButtons.forEach((button) => {
    button.addEventListener("click", () => {
      navButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      navButtons.forEach((item) => item.removeAttribute("aria-current"));
      button.setAttribute("aria-current", "page");

      const destination = button.dataset.erNav;
      setCameraFocusMode(destination === "camera");
      setLensFocusMode(destination === "lenses");
      if (destination === "camera") {
        if (!cameraFocusMedia.matches) {
          const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          document.getElementById("cameraViewport")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
      } else if (destination === "lenses") {
        if (cameraFocusMedia.matches) {
          const effectsPanel = document.getElementById("effectsPanel");
          if (effectsPanel) effectsPanel.scrollTop = 0;
        } else {
          const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          document.getElementById("effectsPanel")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }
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

  const cameraNavigation = navButtons.find((button) => button.dataset.erNav === "camera");
  const returnToCamera = () => {
    if (cameraFocusMedia.matches) cameraNavigation?.click();
  };

  document.getElementById("backToCameraBtn")?.addEventListener("click", returnToCamera);
  document.getElementById("closeEffectsPanelBtn")?.addEventListener("click", returnToCamera);
  document.getElementById("browseFeaturePacksBtn")?.addEventListener("click", (event) => {
    event.preventDefault();
    const featurePacks = document.getElementById("lensDiscoveryHub");
    if (!featurePacks) {
      showMessage("Feature Packs are unavailable right now. Please try again shortly.");
      return;
    }
    setLensFocusMode(false);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    featurePacks.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  });

  document.getElementById("effectsPanel")?.addEventListener("click", (event) => {
    if (!cameraFocusMedia.matches || !(event.target instanceof Element)) return;
    const card = event.target.closest(".effect-card[data-filter]");
    if (!card || (card.dataset.premium === "true" && card.classList.contains("is-locked"))) return;
    window.setTimeout(() => cameraNavigation?.click(), 0);
  });
})();
