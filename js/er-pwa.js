(function () {
  "use strict";

  const installButtons = Array.from(document.querySelectorAll(
    ".er-install-app-btn, .er-pwa-install-btn",
  ));
  const installBanner = document.getElementById("erPwaInstallBanner");
  const message = document.getElementById("erInstallMessage");
  const offlineStatus = document.getElementById("erOfflineStatus");
  let installPrompt = null;
  let connectionMessageTimer = 0;
  let swRegistration = null;
  let reloadAfterServiceWorkerUpdate = false;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = !!(
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    navigator.standalone === true
  );

  function setInstallVisible(visible, showBanner = false, allowStandalone = false) {
    const shouldShow = visible && (!isStandalone || allowStandalone);
    installButtons.forEach((button) => {
      button.hidden = !shouldShow;
    });
    if (installBanner) {
      installBanner.classList.toggle(
        "er-pwa-install--show",
        shouldShow && showBanner,
      );
    }
  }

  function setInstallCopy(mode) {
    if (!installBanner) return;
    const description = installBanner.querySelector(".er-pwa-text span");
    const button = installBanner.querySelector(".er-pwa-install-btn");
    if (mode === "update") {
      if (description) description.textContent = "A new version of ER Studio is ready.";
      if (button) {
        button.textContent = "Update App";
        button.setAttribute("aria-label", "Update ER Studio");
      }
      return;
    }
    if (isIOS) {
      if (description) description.textContent = "In Safari, tap Share, then choose Add to Home Screen.";
      if (button) {
        button.textContent = "How to Install";
        button.setAttribute("aria-label", "Show ER Studio installation instructions");
      }
    } else {
      if (description) description.textContent = "Add ER Studio to your home screen for quick access.";
      if (button) {
        button.textContent = "Install App";
        button.setAttribute("aria-label", "Install ER Studio app");
      }
    }
  }

  setInstallCopy("install");
  setInstallVisible(!isStandalone, isIOS);

  function showMessage(text) {
    if (!message) return;
    message.textContent = text;
    message.hidden = false;
  }

  function hideMessage() {
    if (!message) return;
    message.hidden = true;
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

  function showUpdateAvailable() {
    const btn = document.getElementById("erPwaInstallBtn") || document.getElementById("installAppBtn");
    setInstallCopy("update");
    setInstallVisible(true, true, true);
    if (btn) {
      btn.textContent = "Update App";
      btn.title = "ER Studio update available";
    }
    showMessage("ER Studio update available — tap Install to refresh to the latest version.");
  }

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!reloadAfterServiceWorkerUpdate) return;
      reloadAfterServiceWorkerUpdate = false;
      window.location.reload();
    });

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
        .then((registration) => {
          swRegistration = registration;
          // Track new service worker waiting to activate (update available)
          if (registration.waiting) {
            showUpdateAvailable();
          }
          registration.addEventListener("updatefound", () => {
            const installingWorker = registration.installing;
            if (!installingWorker) return;
            installingWorker.addEventListener("statechange", () => {
              if (installingWorker.state === "installed" && !navigator.serviceWorker.controller) {
                // First install, no update needed
                return;
              }
              if (installingWorker.state === "installed") {
                showUpdateAvailable();
              }
            });
          });
        })
        .catch((error) => console.warn("[WEBZONEBW ER] App install support unavailable:", error));
    }, { once: true });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    setInstallCopy("install");
    setInstallVisible(true, true);
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    setInstallVisible(false);
    hideMessage();
    showMessage("ER Studio was added to your apps.");
  });

  installButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      /* If an update is already waiting, activate it directly. */
      if (swRegistration && swRegistration.waiting) {
        reloadAfterServiceWorkerUpdate = true;
        swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
        showMessage("ER Studio is updating. Reloading now…");
        return;
      }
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
