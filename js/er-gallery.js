(function () {
  "use strict";

  const DATABASE_NAME = "webzonebw-er-gallery";
  const STORE_NAME = "snapshots";
  const MAX_SNAPSHOTS = 12;
  const MAX_SNAPSHOT_BYTES = 1_200_000;
  const modal = document.getElementById("snapshotModal");
  const preview = document.getElementById("snapshotImg");
  const download = document.getElementById("downloadSnapshotBtn");
  const grid = document.getElementById("erGalleryGrid");
  const mobileGalleryPreview = document.getElementById("mobileGalleryPreviewBtn");
  const mobileGalleryPreviewImage = document.getElementById("mobileGalleryPreviewImage");
  const mobileGalleryPreviewPlaceholder = document.getElementById("mobileGalleryPreviewPlaceholder");
  const emptyState = document.getElementById("erGalleryEmpty");
  const status = document.getElementById("erGalleryStatus");
  const count = document.getElementById("erGalleryCount");
  const clearButton = document.getElementById("clearGalleryBtn");
  const closeButtons = [
    document.getElementById("closeSnapshotModalBtn")
  ].filter(Boolean);
  const thumbnailUrls = new Set();
  let databasePromise;
  let previewUrl = null;
  let mobileThumbnailUrl = null;
  let selectedSnapshotId = null;
  let returnFocusTarget = null;

  if (preview) preview.hidden = true;
  if (download) download.hidden = true;

  function setStatus(message) {
    if (status) status.textContent = message;
  }

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) {
        reject(new Error("This browser does not support local snapshot storage."));
        return;
      }

      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt");
        }
      };
      request.onsuccess = function () {
        const db = request.result;
        db.onversionchange = function () {
          db.close();
          databasePromise = null;
        };
        resolve(db);
      };
      request.onerror = function () {
        databasePromise = null;
        reject(request.error || new Error("Could not open the local snapshot gallery."));
      };
      request.onblocked = function () {
        databasePromise = null;
        reject(new Error("The snapshot gallery is busy in another tab. Close that tab and retry."));
      };
    }).catch(function (error) {
      databasePromise = null;
      throw error;
    });
    return databasePromise;
  }

  function listSnapshots() {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, "readonly");
        const request = transaction.objectStore(STORE_NAME).getAll();
        let items = [];
        request.onsuccess = function () {
          items = request.result || [];
        };
        transaction.oncomplete = function () {
          items.sort(function (a, b) { return b.createdAt - a.createdAt; });
          resolve(items);
        };
        transaction.onerror = function () {
          reject(transaction.error || new Error("Could not read saved snapshots."));
        };
        transaction.onabort = function () {
          reject(transaction.error || new Error("Reading saved snapshots was interrupted."));
        };
      });
    });
  }

  function saveSnapshot(blob, filterId) {
    if (!(blob instanceof Blob) || !blob.size) {
      return Promise.reject(new Error("The snapshot image could not be created."));
    }
    if (blob.size > MAX_SNAPSHOT_BYTES) {
      return Promise.reject(new Error("This snapshot is too large to save. You can still download it."));
    }

    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();
        const record = {
          id: String(Date.now()) + "-" + Math.random().toString(36).slice(2, 9),
          createdAt: Date.now(),
          filterId: String(filterId || "camera"),
          blob: blob
        };

        request.onsuccess = function () {
          const existing = (request.result || []).sort(function (a, b) { return a.createdAt - b.createdAt; });
          while (existing.length >= MAX_SNAPSHOTS) {
            store.delete(existing.shift().id);
          }
          store.put(record);
        };
        transaction.oncomplete = function () {
          resolve(record);
        };
        transaction.onerror = function () {
          reject(transaction.error || new Error("Could not save this snapshot on the device."));
        };
        transaction.onabort = function () {
          reject(transaction.error || new Error("Saving this snapshot was interrupted."));
        };
      });
    });
  }

  function deleteSnapshot(id) {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        transaction.objectStore(STORE_NAME).delete(id);
        transaction.oncomplete = resolve;
        transaction.onerror = function () {
          reject(transaction.error || new Error("Could not delete this snapshot."));
        };
        transaction.onabort = function () {
          reject(transaction.error || new Error("Deleting this snapshot was interrupted."));
        };
      });
    });
  }

  function clearSnapshots() {
    return openDatabase().then(function (db) {
      return new Promise(function (resolve, reject) {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        transaction.objectStore(STORE_NAME).clear();
        transaction.oncomplete = resolve;
        transaction.onerror = function () {
          reject(transaction.error || new Error("Could not clear the snapshot gallery."));
        };
        transaction.onabort = function () {
          reject(transaction.error || new Error("Clearing the gallery was interrupted."));
        };
      });
    });
  }

  function createObjectUrl(blob, urlSet) {
    const url = URL.createObjectURL(blob);
    if (urlSet) urlSet.add(url);
    return url;
  }

  function releaseThumbnailUrls() {
    thumbnailUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    thumbnailUrls.clear();
  }

  function updateMobileGalleryPreview(items) {
    if (!mobileGalleryPreview || !mobileGalleryPreviewImage || !mobileGalleryPreviewPlaceholder) return;
    if (mobileThumbnailUrl) URL.revokeObjectURL(mobileThumbnailUrl);
    mobileThumbnailUrl = null;

    const latest = items[0];
    if (!latest) {
      mobileGalleryPreviewImage.hidden = true;
      mobileGalleryPreviewImage.removeAttribute("src");
      mobileGalleryPreviewPlaceholder.hidden = false;
      mobileGalleryPreview.setAttribute("aria-label", "Open saved snapshots");
      return;
    }

    mobileThumbnailUrl = createObjectUrl(latest.blob);
    mobileGalleryPreviewImage.src = mobileThumbnailUrl;
    mobileGalleryPreviewImage.hidden = false;
    mobileGalleryPreviewPlaceholder.hidden = true;
    mobileGalleryPreview.setAttribute("aria-label", "Open gallery. Latest snapshot uses " + latest.filterId + ".");
  }

  function setPreview(blob, filterId, id) {
    if (!preview || !download) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = createObjectUrl(blob);
    preview.hidden = false;
    download.hidden = false;
    preview.src = previewUrl;
    preview.alt = "Saved ER Studio snapshot using " + String(filterId || "camera") + " effect";
    download.href = previewUrl;
    download.download = "webzone-er-" + String(filterId || "snapshot") + ".jpg";
    selectedSnapshotId = id || null;
  }

  function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    selectedSnapshotId = null;
    if (preview) {
      preview.hidden = true;
      preview.removeAttribute("src");
    }
    if (download) {
      download.hidden = true;
      download.removeAttribute("href");
    }
  }

  function formatDate(timestamp) {
    return new Date(timestamp).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    });
  }

  function makeButton(label, action, id, className) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.dataset.galleryAction = action;
    button.dataset.snapshotId = id;
    button.textContent = label;
    return button;
  }

  function render(items) {
    if (!grid) return;
    releaseThumbnailUrls();
    grid.replaceChildren();
    if (count) count.textContent = String(items.length);
    if (emptyState) emptyState.hidden = items.length > 0;
    if (clearButton) clearButton.disabled = items.length === 0;
    updateMobileGalleryPreview(items);

    items.forEach(function (item) {
      const article = document.createElement("article");
      article.className = "er-gallery-item";

      const imageButton = makeButton("Preview " + item.filterId + " snapshot", "preview", item.id, "er-gallery-image-button");
      const image = document.createElement("img");
      const url = createObjectUrl(item.blob, thumbnailUrls);
      image.src = url;
      image.alt = "";
      image.loading = "lazy";
      imageButton.appendChild(image);

      const title = document.createElement("strong");
      title.textContent = item.filterId;
      const date = document.createElement("time");
      date.dateTime = new Date(item.createdAt).toISOString();
      date.textContent = formatDate(item.createdAt);

      const actions = document.createElement("div");
      actions.className = "er-gallery-item-actions";
      const viewButton = makeButton("View", "preview", item.id, "er-gallery-action");
      viewButton.setAttribute("aria-label", "View " + item.filterId + " snapshot");
      const deleteButton = makeButton("Delete", "delete", item.id, "er-gallery-action er-gallery-delete");
      deleteButton.setAttribute("aria-label", "Delete " + item.filterId + " snapshot");
      actions.append(viewButton, deleteButton);

      article.append(imageButton, title, date, actions);
      grid.appendChild(article);
    });
  }

  function refresh() {
    return listSnapshots().then(function (items) {
      render(items);
      return items;
    }).catch(function (error) {
      console.warn("[WEBZONEBW ER] Snapshot gallery could not be loaded:", error);
      if (emptyState) {
        emptyState.hidden = false;
        emptyState.textContent = "Local snapshot storage is unavailable in this browser.";
      }
      if (clearButton) clearButton.disabled = true;
      setStatus(error.message || "Could not load saved snapshots.");
      return [];
    });
  }

  function setModalOpen(isOpen) {
    if (!modal) return;
    modal.classList.toggle("active", isOpen);
    modal.setAttribute("aria-hidden", isOpen ? "false" : "true");
    if (isOpen) {
      const closeButton = document.getElementById("closeSnapshotModalBtn");
      if (closeButton) closeButton.focus();
    } else if (returnFocusTarget && document.contains(returnFocusTarget)) {
      returnFocusTarget.focus();
    }
  }

  function openGallery(opener) {
    returnFocusTarget = opener || document.activeElement;
    clearPreview();
    setStatus("");
    setModalOpen(true);
    return refresh().then(function (items) {
      if (items.length) setPreview(items[0].blob, items[0].filterId, items[0].id);
      return items;
    });
  }

  function capture(blob, filterId, opener) {
    returnFocusTarget = opener || document.activeElement;
    setModalOpen(true);
    setPreview(blob, filterId);
    setStatus("Saving snapshot on this device…");
    return saveSnapshot(blob, filterId).then(function (item) {
      setPreview(item.blob, item.filterId, item.id);
      setStatus("Snapshot saved on this device.");
      return refresh();
    }).catch(function (error) {
      console.warn("[WEBZONEBW ER] Snapshot could not be saved:", error);
      setStatus(error.message || "Snapshot preview is ready, but local saving failed.");
      throw error;
    });
  }

  if (grid) {
    grid.addEventListener("click", function (event) {
      const button = event.target.closest("[data-gallery-action]");
      if (!button) return;
      const id = button.dataset.snapshotId;
      const action = button.dataset.galleryAction;

      listSnapshots().then(function (items) {
        const item = items.find(function (entry) { return entry.id === id; });
        if (action === "preview" && item) {
          setPreview(item.blob, item.filterId, item.id);
          setStatus("Previewing saved snapshot.");
          return;
        }
        if (action === "delete") {
          return deleteSnapshot(id).then(function () {
            if (selectedSnapshotId === id) {
              clearPreview();
            }
            setStatus("Snapshot deleted from this device.");
            return refresh();
          });
        }
      }).catch(function (error) {
        console.warn("[WEBZONEBW ER] Snapshot action failed:", error);
        setStatus(error.message || "Could not update the snapshot gallery.");
      });
    });
  }

  if (clearButton) {
    clearButton.addEventListener("click", function () {
      if (!window.confirm("Delete all saved snapshots from this device?")) return;
      clearSnapshots().then(function () {
        clearPreview();
        setStatus("Gallery cleared from this device.");
        return refresh();
      }).catch(function (error) {
        console.warn("[WEBZONEBW ER] Snapshot gallery could not be cleared:", error);
        setStatus(error.message || "Could not clear the snapshot gallery.");
      });
    });
  }

  closeButtons.forEach(function (button) {
    button.addEventListener("click", function () { setModalOpen(false); });
  });

  if (modal) {
    modal.addEventListener("click", function (event) {
      if (event.target.matches("[data-action='close-snapshot']")) setModalOpen(false);
    });
    modal.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setModalOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(modal.querySelectorAll("button:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])"))
        .filter(function (element) { return !element.hidden; });
      if (!focusable.length) {
        event.preventDefault();
        modal.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  window.WEBZONEBW_GALLERY = {
    capture: capture,
    open: openGallery,
    refresh: refresh,
    close: function () { setModalOpen(false); },
    setStatus: setStatus
  };
  refresh();
})();
