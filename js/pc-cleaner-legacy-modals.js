/* ============================================================
   WEBZONEBW PC CLEANER — LEGACY MODALS CONTROLLER
   Standalone controller for the confirm, progress, and result
   modal dialogs used by the PC Cleaner page.

   Safe behaviors:
   • Confirm Cancel        → Close confirmation
   • Confirm Proceed       → Disabled until a real operation callback is connected
   • Progress Cancel       → Close only when no operation is running;
                             otherwise require a real cancellation handler
   • Result Close          → Close result
   • Header × buttons      → Close their respective dialogs
   • Escape                → Close eligible dialog
   • Backdrop click        → Close eligible dialog
   • Accessibility         → Keep aria-hidden synchronized
   ============================================================ */

"use strict";

(function (global) {
    // ------------------------------------------------------------------
    // DOM element references
    // ------------------------------------------------------------------
    var els = {
        confirmOverlay:  document.getElementById('pcConfirmOverlay'),
        confirmTitle:    document.getElementById('pcConfirmTitle'),
        confirmMessage:  document.getElementById('pcConfirmMessage'),
        confirmDetails:  document.getElementById('pcConfirmDetails'),
        confirmCancel:   document.getElementById('pcConfirmCancel'),
        confirmProceed:  document.getElementById('pcConfirmProceed'),
        progressOverlay: document.getElementById('pcProgressOverlay'),
        progressTitle:   document.getElementById('pcProgressTitle'),
        progressMessage: document.getElementById('pcProgressMessage'),
        progressBar:     document.getElementById('pcProgressBar'),
        progressPct:     document.getElementById('pcProgressPct'),
        progressLog:     document.getElementById('pcProgressLog'),
        progressCancel:  document.getElementById('pcProgressCancel'),
        resultOverlay:   document.getElementById('pcResultOverlay'),
        resultTitle:     document.getElementById('pcResultTitle'),
        resultBody:      document.getElementById('pcResultBody'),
        resultClose:     document.getElementById('pcResultClose'),
        platformAlert:   document.getElementById('pcPlatformAlert'),
        alertMessage:    document.getElementById('pcAlertMessage')
    };

    // ------------------------------------------------------------------
    // Internal state
    // ------------------------------------------------------------------
    var confirmCallback = null;   // real operation callback for Confirm Proceed
    var operationRunning = false; // whether a PC Cleaner operation is in flight
    var cancelHandler = null;     // real cancellation handler for Progress Cancel

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------
    function setVisible(overlay, visible) {
        if (!overlay) return;
        if (visible) {
            overlay.setAttribute('aria-hidden', 'false');
            setTimeout(function () { overlay.classList.add('visible'); }, 10);
        } else {
            overlay.classList.remove('visible');
            setTimeout(function () { overlay.setAttribute('aria-hidden', 'true'); }, 300);
        }
    }

    function closeDialog(overlay) {
        setVisible(overlay, false);
    }

    function isOpen(overlay) {
        return !!(overlay && overlay.getAttribute('aria-hidden') === 'false');
    }

    function getHeaderClose(overlay) {
        return overlay ? overlay.querySelector('.pc-modal-close') : null;
    }

    // ------------------------------------------------------------------
    // Confirm modal
    // ------------------------------------------------------------------
    function setupConfirm() {
        if (!els.confirmCancel || !els.confirmProceed || !els.confirmOverlay) return;

        // Confirm Cancel → Close confirmation
        els.confirmCancel.addEventListener('click', function () {
            closeDialog(els.confirmOverlay);
            confirmCallback = null;
            if (els.confirmProceed) els.confirmProceed.disabled = true;
        });

        // Confirm Proceed → Disabled until a real callback is connected
        els.confirmProceed.addEventListener('click', function () {
            if (els.confirmProceed.disabled) return;
            closeDialog(els.confirmOverlay);
            var cb = confirmCallback;
            confirmCallback = null;
            if (els.confirmProceed) els.confirmProceed.disabled = true;
            try { if (cb) cb(); } catch (err) { console.error('[PC Cleaner Modals] Confirm proceed error:', err); }
        });

        // Header × → Close confirmation
        var confirmClose = getHeaderClose(els.confirmOverlay);
        if (confirmClose) {
            confirmClose.addEventListener('click', function () {
                closeDialog(els.confirmOverlay);
                confirmCallback = null;
                if (els.confirmProceed) els.confirmProceed.disabled = true;
            });
        }

        // Backdrop click → Close confirmation
        els.confirmOverlay.addEventListener('click', function (e) {
            if (e.target === els.confirmOverlay) {
                closeDialog(els.confirmOverlay);
                confirmCallback = null;
                if (els.confirmProceed) els.confirmProceed.disabled = true;
            }
        });
    }

    function showConfirm(title, message, callback) {
        if (!els.confirmOverlay) return;
        if (els.confirmTitle) els.confirmTitle.textContent = title || 'Confirm Action';
        if (els.confirmMessage) els.confirmMessage.textContent = message || 'Are you sure you want to proceed?';
        if (els.confirmDetails) els.confirmDetails.style.display = 'none';

        // Proceed remains disabled unless a real callback is connected
        confirmCallback = callback || null;
        if (els.confirmProceed) els.confirmProceed.disabled = !confirmCallback;

        setVisible(els.confirmOverlay, true);
    }

    function hideConfirm() {
        if (!els.confirmOverlay) return;
        closeDialog(els.confirmOverlay);
        confirmCallback = null;
        if (els.confirmProceed) els.confirmProceed.disabled = true;
    }

    // ------------------------------------------------------------------
    // Progress modal
    // ------------------------------------------------------------------
    function setupProgress() {
        if (!els.progressCancel || !els.progressOverlay) return;

        // Progress Cancel → Close only when no operation is running;
        // otherwise require a real cancellation handler
        els.progressCancel.addEventListener('click', function () {
            if (operationRunning) {
                if (typeof cancelHandler === 'function') {
                    try { cancelHandler(); } catch (e) { /* best-effort cancellation */ }
                }
                closeDialog(els.progressOverlay);
            } else {
                closeDialog(els.progressOverlay);
            }
        });

        // Header × → Close progress only when no operation running
        var progressClose = getHeaderClose(els.progressOverlay);
        if (progressClose) {
            progressClose.addEventListener('click', function () {
                if (!operationRunning) closeDialog(els.progressOverlay);
            });
        }

        // Backdrop click → Close progress only when no operation running
        els.progressOverlay.addEventListener('click', function (e) {
            if (e.target === els.progressOverlay && !operationRunning) {
                closeDialog(els.progressOverlay);
            }
        });
    }

    function showProgress(show, title, message, pct) {
        if (!els.progressOverlay) return;
        if (show) {
            if (els.progressTitle) els.progressTitle.textContent = title || 'Operation in Progress';
            if (els.progressMessage) els.progressMessage.textContent = message || '';
            if (els.progressBar) els.progressBar.style.width = (pct || 0) + '%';
            if (els.progressPct) els.progressPct.textContent = (pct || 0) + '%';
            setVisible(els.progressOverlay, true);
        } else {
            closeDialog(els.progressOverlay);
        }
    }

    function setProgress(pct, message, log) {
        if (els.progressBar) els.progressBar.style.width = (pct || 0) + '%';
        if (els.progressPct) els.progressPct.textContent = (pct || 0) + '%';
        if (message && els.progressMessage) els.progressMessage.textContent = message;
        if (log && els.progressLog) {
            els.progressLog.textContent += (els.progressLog.textContent ? '\n' : '') + log;
        }
    }

    // ------------------------------------------------------------------
    // Result modal
    // ------------------------------------------------------------------
    function setupResult() {
        if (!els.resultClose || !els.resultOverlay) return;

        // Result Close → Close result
        els.resultClose.addEventListener('click', function () {
            closeDialog(els.resultOverlay);
        });

        // Header × → Close result
        var resultClose = getHeaderClose(els.resultOverlay);
        if (resultClose) {
            resultClose.addEventListener('click', function () {
                closeDialog(els.resultOverlay);
            });
        }

        // Backdrop click → Close result
        els.resultOverlay.addEventListener('click', function (e) {
            if (e.target === els.resultOverlay) {
                closeDialog(els.resultOverlay);
            }
        });
    }

    function showResult(title, bodyHtml) {
        if (!els.resultOverlay) return;
        if (els.resultTitle) els.resultTitle.textContent = title || 'Result';
        if (els.resultBody) els.resultBody.innerHTML = bodyHtml || '';
        setVisible(els.resultOverlay, true);
    }

    // ------------------------------------------------------------------
    // Alert banner (platform status)
    // ------------------------------------------------------------------
    function showAlert(message, type) {
        if (!els.platformAlert || !els.alertMessage) return;
        els.platformAlert.className = 'pc-alert pc-alert-' + (type || 'info');
        els.alertMessage.textContent = message || '';
        els.platformAlert.style.display = 'flex';
        setTimeout(function () { els.platformAlert.style.display = 'none'; }, 8000);
    }

    function showError(message) {
        showAlert(message, 'error');
    }

    // ------------------------------------------------------------------
    // Escape → Close eligible dialog
    // ------------------------------------------------------------------
    function setupEscape() {
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;

            if (isOpen(els.confirmOverlay)) {
                closeDialog(els.confirmOverlay);
                confirmCallback = null;
                if (els.confirmProceed) els.confirmProceed.disabled = true;
                return;
            }

            if (isOpen(els.progressOverlay)) {
                if (!operationRunning) closeDialog(els.progressOverlay);
                return;
            }

            if (isOpen(els.resultOverlay)) {
                closeDialog(els.resultOverlay);
                return;
            }
        });
    }

    // ------------------------------------------------------------------
    // Public API
    // ------------------------------------------------------------------
    global.PCModals = {
        setupModals: function () {
            setupConfirm();
            setupProgress();
            setupResult();
            setupEscape();
        },
        showConfirm: showConfirm,
        hideConfirm: hideConfirm,
        showProgress: showProgress,
        setProgress: setProgress,
        showResult: showResult,
        showError: showError,
        showAlert: showAlert,
        // Operation-state setters (called by pc-cleaner.js)
        setOperationRunning: function (running) {
            operationRunning = !!running;
        },
        setCancelHandler: function (handler) {
            cancelHandler = typeof handler === 'function' ? handler : null;
        }
    };
})(window);
