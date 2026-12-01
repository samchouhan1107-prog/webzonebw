(function () {
  "use strict";

  const installButtons = Array.from(document.querySelectorAll(".er-install-app-btn"));
  const message = document.getElementById("erInstallMessage");
  let installPrompt = null;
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

  setInstallVisible(!isStandalone);

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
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
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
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

      const destination = button.dataset.erNav;
      if (destination === "camera") {
        document.getElementById("cameraViewport")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (destination === "lenses") {
        document.getElementById("effectsCardGrid")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (destination === "gallery") {
        const modal = document.getElementById("snapshotModal");
        const preview = document.getElementById("snapshotImg");
        if (modal && preview?.src) {
          modal.style.display = "flex";
          modal.querySelector(".snapshot-close")?.focus();
        } else {
          showMessage("Capture a snapshot to add it to your gallery.");
        }
      } else if (destination === "premium") {
        window.WEBZONEBW_LICENSE?.openCheckout();
      }
    });
  });
})();
