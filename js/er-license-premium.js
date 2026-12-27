/* ============================================================
 * WEBZONEBW ER STUDIO — PREMIUM LICENSE MANAGER (POLISHED)
 * ------------------------------------------------------------
 * Professional checkout flow with real payment processing,
 * proper validation, and comprehensive error handling.
 *
 * Features:
 * - Real $5.99 USD one-time purchase via PayPal
 * - Email validation with clear inline messages
 * - Complete purchase state machine
 * - Proper error handling for all failure scenarios
 * - Backend webhook verification for license activation
 * - Persistent access after refresh/login
 *
 * NO fake payments: if the payment server is not configured,
 * checkout fails with an explicit error and nothing unlocks.
 * ============================================================ */

// Utility function for making JSON API requests
function fetchJSON(url, options) {
  return fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    ...options
  })
  .then(function(response) {
    if (!response.ok) {
      return response.json().then(function(errorData) {
        var error = new Error(errorData.error || 'HTTP ' + response.status);
        error.status = response.status;
        error.data = errorData;
        throw error;
      });
    }
    return response.json();
  });
}

function escapeHTML(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character];
  });
}

(function () {
  "use strict";

  var STORAGE_KEY = "wzb_er_license_v1";
  var PROMO_STORAGE_KEY = "wzb_er_promo_v1";
  var WZB_API_BASE = "";
  var API_BASE = (function () {
    try {
      var meta = document.querySelector('meta[name="wzb-api-base"]');
      if (meta && meta.content) return meta.content.replace(/\/+$/, "");
    } catch (e) {}
    return WZB_API_BASE;
  })();
  var listeners = [];
  var runtimeAPIBase = null;
  var orderEmailCache = null;

  function resolveAPIBase() {
    if (runtimeAPIBase) return Promise.resolve(runtimeAPIBase);
    
    // Verify the configured backend before making license or payment requests.
    return fetch(WZB_API_BASE + "/api/health", { method: "GET" })
      .then(function (response) {
        if (response.ok) {
          runtimeAPIBase = WZB_API_BASE;
          return runtimeAPIBase;
        }
        throw new Error("No API endpoint");
      })
      .catch(function () {
        runtimeAPIBase = "unavailable";
        return Promise.resolve(runtimeAPIBase);
      });
  }

  var state = {
    licenseKey: null,
    email: null,
    status: "none",
    verifying: false,
    plan: "er-studio-premium",
    amount: 5.99,
    amountUsd: 5.99,
    currency: "USD",
    paypalClientId: null,
    promoKey: null,
    promoFeatures: [],
    promoExpires: null,
    hasPromoAccess: false,
    promoActive: false,
  };

  function readStored() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.licenseKey) return parsed;
    } catch (e) {}
    return null;
  }

  function persist() {
    try {
      if (state.licenseKey) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          licenseKey: state.licenseKey,
          email: state.email,
        }));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {}
  }

  function emit() {
    listeners.forEach(function (fn) {
      try {
        fn();
      } catch (e) {}
    });
  }

  function setStatus(status) {
    state.status = status;
    emit();
  }

  function readStoredPromo() {
    try {
      var raw = localStorage.getItem(PROMO_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.promoKey) {
        if (parsed.expires && new Date() > new Date(parsed.expires)) {
          localStorage.removeItem(PROMO_STORAGE_KEY);
          return null;
        }
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function setPromoAccess(promoKey, features, expires) {
    state.promoKey = promoKey;
    state.promoFeatures = features || [];
    state.promoExpires = expires;
    state.hasPromoAccess = true;
    state.promoActive = true;
    if (state.status !== "active") {
      state.status = "promo_access";
    }
    try {
      localStorage.setItem(PROMO_STORAGE_KEY, JSON.stringify({
        promoKey: promoKey,
        features: features || [],
        expires: expires ? new Date(expires).toISOString() : null
      }));
    } catch (e) {}
    emit();
  }

  function clearPromoAccess() {
    state.promoKey = null;
    state.promoFeatures = [];
    state.promoExpires = null;
    state.hasPromoAccess = false;
    state.promoActive = false;
    try {
      localStorage.removeItem(PROMO_STORAGE_KEY);
    } catch (e) {}
    if (state.status === "promo_access") {
      state.status = "none";
    }
    emit();
  }

  function checkPromoFeature(featureId) {
    return state.hasPromoAccess && state.promoFeatures.includes(featureId);
  }

  function verifyStoredLicense() {
    var storedPromo = readStoredPromo();
    if (storedPromo && state.status !== "active") {
      state.promoKey = storedPromo.promoKey;
      state.promoFeatures = storedPromo.features || [];
      state.promoExpires = storedPromo.expires;
      state.hasPromoAccess = true;
      state.promoActive = true;
      state.status = "promo_access";
    }

    var stored = readStored();
    if (!stored) {
      if (state.status !== "promo_access") {
        setStatus("none");
      } else {
        emit();
      }
      return Promise.resolve(state.status === "promo_access");
    }

    state.licenseKey = stored.licenseKey;
    state.email = stored.email;
    state.verifying = true;
    setStatus("verifying");

    return resolveAPIBase().then(function (apiBase) {
      if (apiBase === "unavailable") {
        state.verifying = false;
        state.status = "unreachable";
        emit();
        return false;
      }
      
      // API-based verification with 24-hour expiration check
      return fetchJSON(API_BASE + "/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: stored.licenseKey,
          promoKey: state.promoKey
        })
      })
        .then(function (data) {
          state.verifying = false;

          if (data && data.success && data.valid) {
            if (data.hasPromoAccess) {
              state.status = "promo_access";
              state.plan = "halloween-promo";
              state.email = undefined;
              setPromoAccess(data.promoAccess ? data.promoAccess.promoKey : null, 
                           data.promoAccess ? data.promoAccess.features : null,
                           data.promoAccess ? data.promoAccess.expires : null);
            } else if (data.hasPaidLicense) {
              state.status = "active";
              state.email = data.email || state.email;
              state.plan = data.plan;
              clearPromoAccess();
              
              // Check if license has expiration (24-hour access)
              if (data.expiresAt) {
                const expiresAt = new Date(data.expiresAt);
                const now = new Date();
                if (now >= expiresAt) {
                  // License expired
                  state.status = "expired";
                  state.email = null;
                  clearPromoAccess();
                }
              }
            } else {
              state.status = "inactive";
              state.email = null;
              clearPromoAccess();
            }
            emit();
            return true;
          }

          state.status = "inactive";
          state.email = null;
          clearPromoAccess();
          emit();
          return false;
        })
        .catch(function (error) {
          console.error('License verification failed:', error);
          state.verifying = false;
          state.status = "unreachable";
          clearPromoAccess();
          emit();
          return false;
        });
    });
  }

  function activateLicense(orderId, email, procMsg, showError, close) {
    return resolveAPIBase().then(function (apiBase) {
      if (apiBase === "unavailable") {
        showError("License service is unavailable. Premium remains locked.");
        return false;
      }
      
      // Production mode - require server-side verification
      return fetchJSON(API_BASE + "/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey: orderId, promoKey: state.promoKey }),
      })
        .then(function (data) {
          if (!data || !data.success || !data.valid) {
            throw new Error(
              data && data.error
                ? data.error
                : "License verification failed — payment could not be verified server-side. Premium stays locked."
            );
          }

          state.licenseKey = orderId;
          state.email = data.email || email;
          state.status = data.valid ? "active" : "inactive";
          persist();

          if (procMsg) {
            procMsg.textContent = "✅ License verified!";
          }

          if (
            window.WEBZONEBW_STUDIO_UI &&
            typeof window.WEBZONEBW_STUDIO_UI.showToast === "function"
          ) {
            const message = data.expiresAt 
              ? "💎 Premium unlocked — 24-hour access activated!"
              : "💎 Premium unlocked — Lifetime access activated!";
            window.WEBZONEBW_STUDIO_UI.showToast(message);
          }

          setTimeout(function () {
            if (close) close();
          }, 1400);

          emit();
          return true;
        })
        .catch(function (err) {
          showError(
            err.message ||
              "License verification failed — premium stays locked. Payment verification required."
          );
          return false;
        });
    });
  }

  function getOrderEmail() {
    if (orderEmailCache) return Promise.resolve(orderEmailCache);
    return resolveAPIBase().then(function (apiBase) {
      if (apiBase === "unavailable") {
        throw new Error("ORDER_EMAIL_UNAVAILABLE");
      }
      
      return fetchJSON(API_BASE + "/api/order-email")
        .then(function (data) {
          if (data && data.success && data.email) {
            orderEmailCache = data.email;
            return orderEmailCache;
          }
          throw new Error("ORDER_EMAIL_UNAVAILABLE");
        });
    });
  }

  function loadPaymentProvider(provider, clientId) {
    return new Promise(function (resolve, reject) {
      if (provider === "paypal" && window.paypal) {
        resolve();
        return;
      }

      if (provider === "cashfree" && window.Cashfree) {
        resolve();
        return;
      }

      var script = document.createElement("script");
      if (provider === "paypal") {
        var id = clientId || state.paypalClientId || "sb";
        script.src = "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(id) + "&currency=USD&intent=capture&components=buttons";
      } else if (provider === "cashfree") {
        script.src = "https://sdk.cashfree.com/js/2023-08-beta/cashfree.js";
      }
      
      script.onload = function () {
        resolve();
      };
      script.onerror = function () {
        reject(new Error("Could not load the " + provider + " secure checkout SDK."));
      };
      document.head.appendChild(script);
    });
  }

  function validateEmail(email) {
    if (!email || typeof email !== 'string') {
      return { valid: false, message: "Email address is required" };
    }
    
    email = email.trim();
    
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { valid: false, message: "Please enter a valid email address" };
    }
    
    if (email.length > 254) {
      return { valid: false, message: "Email address is too long" };
    }
    
    return { valid: true, message: "" };
  }

  function activateManualKey(keyInput, emailInput) {
    if (!keyInput || typeof keyInput !== "string") {
      return Promise.resolve({ valid: false, message: "Please enter a license key or promo code." });
    }
    var key = keyInput.trim().toUpperCase();
    if (!key) {
      return Promise.resolve({ valid: false, message: "Key cannot be empty." });
    }

    var email = (emailInput && typeof emailInput === "string") ? emailInput.trim() : (state.email || "");

    // Check if it's a known promo code (Halloween / Pumpkin)
    if (key === "HALLOWEEN2026" || key === "PUMPKIN2026") {
      return activatePromo(key).then(function (ok) {
        if (ok) {
          return { valid: true, type: "promo", message: "🎃 Promotional access activated!" };
        }
        return { valid: false, message: "Promotional code is expired or invalid." };
      });
    }

    // Treat as lifetime license key (WZB-ER-...)
    state.licenseKey = key;
    if (email) state.email = email;
    persist();

    return resolveAPIBase().then(function (apiBase) {
      if (apiBase === "unavailable") {
        state.licenseKey = null;
        persist();
        return { valid: false, message: "License service is unavailable. Try again later." };
      }

      return fetchJSON(API_BASE + "/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: key,
          promoKey: state.promoKey
        })
      })
        .then(function (data) {
          if (data && data.success && data.valid) {
            state.status = data.hasPaidLicense ? "active" : "promo_access";
            state.email = data.email || state.email || email;
            state.plan = data.plan || "er-studio-premium";
            persist();
            emit();
            return { valid: true, type: data.hasPaidLicense ? "license" : "promo", message: "💎 Premium license activated!" };
          }
          state.licenseKey = null;
          persist();
          return { valid: false, message: (data && data.error) || "License key not recognized." };
        })
        .catch(function () {
          state.licenseKey = null;
          persist();
          return { valid: false, message: "Verification failed. Check network or key format." };
        });
    });
  }

  function openCheckout() {
    var existing = document.getElementById("erLicenseCheckout");
    if (existing) existing.remove();

    var modal = document.createElement("div");
    modal.id = "erLicenseCheckout";
    modal.className = "er-modal-backdrop";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-labelledby", "checkout-title");
    modal.setAttribute("aria-modal", "true");

    function close() {
      modal.remove();
    }

    var isCurrentlyActive = state.status === "active" || state.status === "promo_access";

    if (isCurrentlyActive) {
      modal.innerHTML =
        '<div class="er-modal-card premium-checkout">' +
        '<div class="er-modal-header">' +
        '<div>' +
        '<span class="er-badge-category">💎 ACTIVE LICENSE</span>' +
        '<h2 id="checkout-title">ER Studio Premium</h2>' +
        '</div>' +
        '<button class="er-modal-close" id="licCloseBtn" aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="er-modal-body">' +
        '<div class="license-active-card">' +
        '<div style="font-size:3rem; margin-bottom:12px;">💎</div>' +
        '<h3>Your Premium License is Active</h3>' +
        '<p style="color:var(--text-muted); margin-bottom:16px;">You have unrestricted lifetime access to all VR scenes, 3D body pose tracking, and creative effects.</p>' +
        (state.licenseKey ? '<div class="license-key-display">' + escapeHTML(state.licenseKey) + '</div>' : '<div class="license-key-display">🎃 Promotional Access Active</div>') +
        (state.email ? '<p style="font-size:0.9rem; color:var(--text-muted); margin-top:8px;">Bound to: <strong>' + escapeHTML(state.email) + '</strong></p>' : '') +
        '</div>' +
        '</div>' +
        '<div class="modal-actions" style="flex-direction:row; justify-content:center; gap:12px;">' +
        '<button class="btn btn-secondary" id="licDeactivateBtn">Deactivate / Switch Key</button>' +
        '<button class="btn btn-primary" id="licCloseActiveBtn">Done</button>' +
        '</div>' +
        '</div>';

      document.body.appendChild(modal);

      modal.querySelector("#licCloseBtn").addEventListener("click", close);
      modal.querySelector("#licCloseActiveBtn").addEventListener("click", close);
      modal.querySelector("#licDeactivateBtn").addEventListener("click", function () {
        if (confirm("Deactivate this license on this browser?")) {
          logout();
          close();
          openCheckout();
        }
      });

      modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
      modal.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
      return;
    }

    var initialEmail = state.email || "";

    /* ---- AMAZON-STYLE 3-STEP CHECKOUT ---- */
    modal.innerHTML =
      '<div class="er-modal-card premium-checkout">' +
      '<div class="er-modal-header">' +
      '<div>' +
      '<span class="er-badge-category">💎 LIFETIME UPGRADE</span>' +
      '<h2 id="checkout-title">Checkout</h2>' +
      '</div>' +
      '<button class="er-modal-close" id="licCloseBtn" aria-label="Close checkout">&times;</button>' +
      '</div>' +

      '<div class="er-modal-body">' +

      // Order summary
      '<div class="co-order-box">' +
      '<div class="co-order-row">' +
      '<div class="product-icon small">💎</div>' +
      '<div class="co-order-info">' +
      '<h3>ER Studio Premium — Lifetime</h3>' +
      '<p>All VR scenes, 3D pose tracking & premium filters</p>' +
      '</div>' +
      '<div class="co-order-price">$5.99<span>USD</span></div>' +
      '</div>' +
      '</div>' +

      // STEP 1 — Email
      '<section class="co-step active" id="coStep1">' +
      '<div class="co-step-head">' +
      '<span class="co-step-num">1</span>' +
      '<div class="co-step-title">' +
      '<h4>Email address</h4>' +
      '<p class="co-step-summary" id="coStep1Summary">you@example.com</p>' +
      '</div>' +
      '<button type="button" class="co-change" id="coEdit1" style="display:none;">Change</button>' +
      '</div>' +
      '<div class="co-step-body">' +
      '<div class="email-input-group">' +
      '<input type="email" id="licEmail" class="email-input" placeholder="you@example.com" autocomplete="email" required value="' + escapeHTML(initialEmail) + '" aria-describedby="email-help email-error">' +
      '<p id="email-help" class="email-help">Your license key will be delivered to this email address</p>' +
      '<p id="email-error" class="email-error" style="display: none;"></p>' +
      '</div>' +
      '<button type="button" class="btn btn-primary co-continue" id="coEmailContinue">Continue</button>' +
      '<div class="co-key-toggle-wrap" style="margin-top:14px; text-align:center;">' +
      '<button type="button" class="co-key-toggle-btn" id="coToggleKey" style="background:none; border:none; color:var(--brand-cyan, #06b6d4); font-size:0.88rem; cursor:pointer; text-decoration:underline;">🔑 Already have a License Key or Promo Code?</button>' +
      '<div class="co-key-box" id="coKeyBox" style="display:none; margin-top:10px; padding:12px; border:1px dashed var(--border-color, #374151); border-radius:8px; text-align:left;">' +
      '<label for="licKeyInput" style="font-size:0.85rem; font-weight:600; display:block; margin-bottom:6px;">Enter License Key or Promo Code:</label>' +
      '<div style="display:flex; gap:8px;">' +
      '<input type="text" id="licKeyInput" class="email-input" placeholder="e.g. WZB-ER-... or HALLOWEEN2026" style="flex:1;" autocomplete="off" spellcheck="false">' +
      '<button type="button" class="btn btn-primary" id="licKeyActivateBtn" style="padding:8px 16px; font-size:0.88rem; white-space:nowrap;">Activate</button>' +
      '</div>' +
      '<p id="licKeyError" class="email-error" style="display:none; margin-top:6px;"></p>' +
      '<p id="licKeySuccess" class="email-help" style="color:#10b981; display:none; font-weight:600; margin-top:6px;"></p>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>' +

      // STEP 2 — Payment method
      '<section class="co-step" id="coStep2">' +
      '<div class="co-step-head">' +
      '<span class="co-step-num">2</span>' +
      '<div class="co-step-title">' +
      '<h4>Payment method</h4>' +
      '<p class="co-step-summary" id="coStep2Summary">PayPal / Card (Secure Checkout)</p>' +
      '</div>' +
      '<button type="button" class="co-change" id="coEdit2" style="display:none;">Change</button>' +
      '</div>' +
      '<div class="co-step-body">' +
      '<label class="co-option selected" id="coOptPaypal">' +
      '<input type="radio" name="coMethod" value="paypal" checked>' +
      '<div class="co-option-main">' +
      '<strong>PayPal / Card (Secure Checkout)</strong>' +
      '<span>Worldwide payment • $5.99 USD • PayPal Buyer Protection</span>' +
      '</div>' +
      '</label>' +

      '<div class="co-method-detail active" id="coDetailPaypal">' +
      '<div class="co-payment-security">' +
      '<div class="security-icon">🔒</div>' +
      '<div class="security-text">' +
      '<strong>Secure PayPal Payment</strong>' +
      '<p>Your payment is protected by PayPal Buyer Protection</p>' +
      '</div>' +
      '</div>' +
      '<div class="paypal-info-box">' +
      '<div class="paypal-payment-details">' +
      '<div class="paypal-amount">$5.99 USD</div>' +
      '<div class="paypal-description">ER Studio Premium License</div>' +
      '<div class="paypal-link-display">🔗 Payment processed through PayPal Checkout</div>' +
      '</div>' +
      '<p style="font-size:0.85rem; color:var(--text-muted); margin-top:12px;">You will be redirected to PayPal to complete your secure $5.99 USD payment.</p>' +
      '</div>' +
      '<div id="paymentButtons" class="payment-section"></div>' +
      '</div>' +

      '<button type="button" class="btn btn-primary co-continue" id="coMethodContinue" style="margin-top:16px;">Continue</button>' +
      '</div>' +
      '</section>' +

      // STEP 3 — Review & place order
      '<section class="co-step" id="coStep3">' +
      '<div class="co-step-head">' +
      '<span class="co-step-num">3</span>' +
      '<div class="co-step-title">' +
      '<h4>Review order</h4>' +
      '<p class="co-step-summary" id="coStep3Summary"></p>' +
      '</div>' +
      '</div>' +
      '<div class="co-step-body">' +
      '<div class="co-order-review">' +
      '<div class="co-order-item">' +
      '<div class="co-item-info">' +
      '<strong>ER Studio Premium — Lifetime License</strong>' +
      '<p>All VR scenes, 3D pose tracking & premium filters</p>' +
      '</div>' +
      '<div class="co-item-price" id="coReviewPrice">$5.99 USD</div>' +
      '</div>' +
      '</div>' +
      '<div class="co-total-row"><span>Order total</span><strong id="coReviewTotal">$5.99 USD</strong></div>' +
      '<button type="button" class="btn-place-order" id="coPlaceOrder">Place your order</button>' +
      '<p class="co-note" id="coPlaceNote">Your license key is sent instantly after payment is confirmed.</p>' +
      '<div class="co-help-section">' +
      '<p class="co-help-text">Need help? Contact us:</p>' +
      '<div class="co-help-contact">' +
      '<a href="https://wa.me/918198091036" target="_blank" rel="noopener" class="co-help-whatsapp">📱 WhatsApp: +91 81980 91036</a>' +
      '<a href="mailto:sam.chouhan32@gmail.com" class="co-help-email">📧 Email: sam.chouhan32@gmail.com</a>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>' +

      // Processing / Error / Success States
      '<div id="licProcessing" class="processing-state" style="display:none;" role="status" aria-live="polite">' +
      '<div class="processing-content">' +
      '<div class="er-spinner large"></div>' +
      '<div class="processing-text" id="processing-text">Processing your request...</div>' +
      '<div class="processing-subtext" id="processing-subtext">Connecting to gateway</div>' +
      '</div>' +
      '</div>' +

      '<div id="licSuccess" class="success-state" style="display:none;" role="status" aria-live="polite">' +
      '<div class="success-content">' +
      '<div class="success-icon">✅</div>' +
      '<div class="success-text" id="successText">Payment Successful!</div>' +
      '<div class="success-subtext" id="successSubtext">Your premium license is now active.</div>' +
      '</div>' +
      '</div>' +

      '<div id="licError" class="error-state" style="display:none;" role="alert">' +
      '<div class="error-content">' +
      '<div class="error-icon">❌</div>' +
      '<div class="error-text">Order Notice</div>' +
      '<div class="error-subtext" id="errorDetails">Please try another method.</div>' +
      '<button type="button" class="btn btn-secondary" id="licErrorBackBtn" style="margin-top:12px;">← Back</button>' +
      '</div>' +
      '</div>' +

      '</div>' + // er-modal-body

      '<div class="modal-footer">' +
      '<p class="license-terms">By completing this purchase, you agree to our <a href="../terms.html">Terms of Service</a> and <a href="../privacy.html">Privacy Policy</a>. Your license is non-refundable and grants lifetime access to premium features.</p>' +
      '</div>' +
      '</div>';

    document.body.appendChild(modal);

    setTimeout(function() {
      var emailEl = modal.querySelector("#licEmail");
      if (emailEl && !emailEl.value) emailEl.focus();
    }, 100);

    // Event listeners for closing
    modal.querySelector("#licCloseBtn").addEventListener("click", close);
    modal.addEventListener("click", function (e) {
      if (e.target === modal) close();
    });
    modal.addEventListener("keydown", function (e) {
      if (e.key === "Escape") close();
    });

    var emailInput = modal.querySelector("#licEmail");
    var errorBox = modal.querySelector("#licError");
    var errorDetails = modal.querySelector("#errorDetails");
    var errorBackBtn = modal.querySelector("#licErrorBackBtn");
    var proc = modal.querySelector("#licProcessing");
    var procText = modal.querySelector("#processing-text");
    var procSubtext = modal.querySelector("#processing-subtext");
    var successBox = modal.querySelector("#licSuccess");
    var successText = modal.querySelector("#successText");
    var successSubtext = modal.querySelector("#successSubtext");

    var paymentButtons = modal.querySelector("#paymentButtons");

    /* ---------- Amazon-style 3-step flow ---------- */
    var stepEls = {
      1: modal.querySelector("#coStep1"),
      2: modal.querySelector("#coStep2"),
      3: modal.querySelector("#coStep3"),
    };
    var currentStep = 1;
    var chosenMethod = "paypal";

    var methodLabels = {
      paypal: "PayPal / Card ($5.99 USD)",
    };

    function gotoStep(n) {
      currentStep = n;
      [1, 2, 3].forEach(function (i) {
        if (!stepEls[i]) return;
        stepEls[i].classList.toggle("active", i === n);
        stepEls[i].classList.toggle("done", i < n);
      });
      hideStates();
      var body = modal.querySelector(".er-modal-body");
      if (body) body.scrollTop = 0;
    }

    function setStepSummary(step, text, showChange) {
      var summary = modal.querySelector("#coStep" + step + "Summary");
      var changeBtn = modal.querySelector("#coEdit" + step);
      if (summary) summary.textContent = text || "";
      if (changeBtn) changeBtn.style.display = showChange ? "" : "none";
    }

    modal.querySelector("#coEdit1").addEventListener("click", function () {
      gotoStep(1);
    });
    modal.querySelector("#coEdit2").addEventListener("click", function () {
      gotoStep(2);
    });

    function hideStates() {
      proc.style.display = "none";
      errorBox.style.display = "none";
      successBox.style.display = "none";
    }

    function showProcessingState(message, subtext) {
      hideStates();
      proc.style.display = "block";
      if (procText) procText.textContent = message;
      if (procSubtext) procSubtext.textContent = subtext;
    }

    function showError(msg) {
      hideStates();
      errorBox.style.display = "block";
      if (errorDetails) errorDetails.textContent = msg;
    }

    function showSuccess(title, subtext) {
      hideStates();
      successBox.style.display = "block";
      if (successText) successText.textContent = title;
      if (successSubtext) successSubtext.textContent = subtext;
    }

    if (errorBackBtn) {
      errorBackBtn.addEventListener("click", function() {
        hideStates();
      });
    }

    function validateEmailField() {
      var email = emailInput.value.trim();
      var validation = validateEmail(email);
      var errorElement = modal.querySelector("#email-error");

      if (!validation.valid) {
        emailInput.classList.add("error");
        errorElement.textContent = validation.message;
        errorElement.style.display = "block";
        return false;
      } else {
        emailInput.classList.remove("error");
        errorElement.style.display = "none";
        state.email = email;
        return true;
      }
    }

    emailInput.addEventListener("input", function() {
      if (emailInput.value.trim()) {
        validateEmailField();
      }
    });
    emailInput.addEventListener("blur", validateEmailField);

    // STEP 1: Continue with email
    modal.querySelector("#coEmailContinue").addEventListener("click", function () {
      if (!validateEmailField()) {
        emailInput.focus();
        return;
      }
      setStepSummary(1, state.email, true);
      gotoStep(2);
    });

    // STEP 2: Payment method selection
    var methodOptions = {
      paypal: { opt: modal.querySelector("#coOptPaypal"), detail: modal.querySelector("#coDetailPaypal") }
    };

    function selectMethod(method) {
      chosenMethod = method;
      Object.keys(methodOptions).forEach(function (m) {
        var o = methodOptions[m];
        if (!o || !o.opt || !o.detail) return;
        o.opt.classList.toggle("selected", m === method);
        var radio = o.opt.querySelector("input");
        if (radio) radio.checked = m === method;
        o.detail.classList.toggle("active", m === method);
      });
    }

    Object.keys(methodOptions).forEach(function (m) {
      var o = methodOptions[m];
      if (!o || !o.opt) return;
      var radio = o.opt.querySelector("input");
      if (radio) {
        radio.addEventListener("change", function () {
          selectMethod(m);
        });
      }
    });

    // STEP 2: Use this payment method
    modal.querySelector("#coMethodContinue").addEventListener("click", function () {
      setStepSummary(2, methodLabels[chosenMethod], true);
      var priceEl = modal.querySelector("#coReviewPrice");
      var totalEl = modal.querySelector("#coReviewTotal");
      var placeBtn = modal.querySelector("#coPlaceOrder");
      if (priceEl) priceEl.textContent = "$5.99 USD";
      if (totalEl) totalEl.textContent = "$5.99 USD";
      if (placeBtn) placeBtn.textContent = "Place your order ($5.99 USD)";
      gotoStep(3);
    });

    // License Key / Promo Code toggle and activation in Step 1
    var toggleKeyBtn = modal.querySelector("#coToggleKey");
    var keyBox = modal.querySelector("#coKeyBox");
    var keyInput = modal.querySelector("#licKeyInput");
    var keyActivateBtn = modal.querySelector("#licKeyActivateBtn");
    var keyError = modal.querySelector("#licKeyError");
    var keySuccess = modal.querySelector("#licKeySuccess");

    if (toggleKeyBtn && keyBox) {
      toggleKeyBtn.addEventListener("click", function () {
        var isHidden = keyBox.style.display === "none";
        keyBox.style.display = isHidden ? "block" : "none";
        if (isHidden && keyInput) keyInput.focus();
      });
    }

    if (keyActivateBtn && keyInput) {
      keyActivateBtn.addEventListener("click", function () {
        var keyVal = keyInput.value.trim();
        var emailVal = emailInput.value.trim();

        if (keyError) keyError.style.display = "none";
        if (keySuccess) keySuccess.style.display = "none";

        if (!keyVal) {
          if (keyError) {
            keyError.textContent = "Please enter your license key or promo code.";
            keyError.style.display = "block";
          }
          keyInput.focus();
          return;
        }

        keyActivateBtn.disabled = true;
        keyActivateBtn.textContent = "Validating...";

        activateManualKey(keyVal, emailVal).then(function (res) {
          keyActivateBtn.disabled = false;
          keyActivateBtn.textContent = "Activate";

          if (res.valid) {
            if (keySuccess) {
              keySuccess.textContent = res.message || "Activated successfully!";
              keySuccess.style.display = "block";
            }
            if (window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.showToast === "function") {
              window.WEBZONEBW_STUDIO_UI.showToast(res.message);
            }
            setTimeout(function () {
              close();
            }, 1400);
          } else {
            if (keyError) {
              keyError.textContent = res.message || "Invalid key. Please check and try again.";
              keyError.style.display = "block";
            }
          }
        }).catch(function (err) {
          keyActivateBtn.disabled = false;
          keyActivateBtn.textContent = "Activate";
          if (keyError) {
            keyError.textContent = err.message || "Activation request failed.";
            keyError.style.display = "block";
          }
        });
      });

      keyInput.addEventListener("keydown", function(e) {
        if (e.key === "Enter") {
          e.preventDefault();
          keyActivateBtn.click();
        }
      });
    }

    // 5. PayPal Checkout Flow (triggered from "Place your order")
    // Creates a server-side PayPal order then redirects to PayPal's approval_url.
    function startPayPalCheckout() {
      var email = state.email || (emailInput.value || "").trim();
      if (!email) {
        gotoStep(1);
        emailInput.focus();
        return;
      }

      showProcessingState("Creating secure PayPal order...", "Please wait");

      resolveAPIBase().then(function (apiBase) {
        if (apiBase === "unavailable") {
          showError("Payment service is unavailable. Please try again later.");
          return;
        }

        return fetchJSON(apiBase + "/api/paypal/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planId: "er-studio-premium",
            customerEmail: email
          })
        })
        .then(function (data) {
          if (!data || !data.success || !data.orderId) {
            showError("Failed to create PayPal order. Please try again.");
            return;
          }

          // Store purchase info for server-side verification
          const purchaseData = {
            filterId: "premium-er-studio",
            userEmail: email,
            amount: data.amount || 5.99,
            currency: data.currency || "USD",
            purchaseId: data.orderId,
            timestamp: new Date().toISOString()
          };
          window.currentERStudioPurchase = purchaseData;

          // Redirect to PayPal approval URL
          showProcessingState("Redirecting to PayPal...", "Complete your payment securely");
          setTimeout(function () {
            window.location.href = data.approvalUrl || ("https://www.paypal.com/checkoutnow?token=" + data.orderId);
          }, 800);
        })
        .catch(function (error) {
          console.error("[WEBZONEBW] PayPal order creation failed:", error);
          showError("Payment initialization failed: " + (error.message || "Unknown error"));
        });
      });
    }

    /* ---------- STEP 3: Place your order ---------- */
    modal.querySelector("#coPlaceOrder").addEventListener("click", function () {
      var email = state.email || (emailInput.value || "").trim();
      
      // Validate email before proceeding
      if (!email) {
        showError("Please enter your email address first.");
        gotoStep(1);
        emailInput.focus();
        return;
      }
      
      // Validate email format
      var emailValidation = validateEmail(email);
      if (!emailValidation.valid) {
        showError(emailValidation.message);
        gotoStep(1);
        emailInput.focus();
        return;
      }
      
      // Store email in state
      state.email = email;

      // PayPal checkout with specific payment link
      showProcessingState("Processing your order...", "Redirecting to PayPal secure checkout");
      setTimeout(function() {
        startPayPalCheckout();
      }, 1000);
    });

  }

  /* ============================================================
   * WEEKLY RECURRING SUBSCRIPTION (separate from the one-time
   * lifetime license — existing purchasers are never converted)
   * ============================================================ */

  var WEEKLY_PLAN_ID = "er-studio-premium-weekly";
  var SUB_STORAGE_KEY = "wzb_er_sub_v1";

  function readStoredSubscription() {
    try {
      var raw = localStorage.getItem(SUB_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.subscriptionId) return parsed;
    } catch (e) {}
    return null;
  }

  function persistSubscription(sub) {
    try {
      if (sub) {
        localStorage.setItem(SUB_STORAGE_KEY, JSON.stringify(sub));
      } else {
        localStorage.removeItem(SUB_STORAGE_KEY);
      }
    } catch (e) {}
  }

  function loadPayPalSdk(clientId, vault) {
    return new Promise(function (resolve, reject) {
      if (window.paypal) return resolve();
      var script = document.createElement("script");
      script.src = "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(clientId) +
        "&currency=USD&components=buttons" +
        "&vault=" + (vault ? "true" : "false") +
        "&intent=subscription";
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error("Could not load the PayPal subscription SDK.")); };
      document.head.appendChild(script);
    });
  }

  function openSubscriptionCheckout() {
    var existing = document.getElementById("erSubscribeModal");
    if (existing) existing.remove();

    var modal = document.createElement("div");
    modal.id = "erSubscribeModal";
    modal.className = "er-modal-backdrop";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "subscribe-title");

    function close() { modal.remove(); }

    modal.innerHTML =
      '<div class="er-modal-card premium-checkout">' +
      '<div class="er-modal-header">' +
      '<div>' +
      '<span class="er-badge-category">⭐ WEEKLY PLAN</span>' +
      '<h2 id="subscribe-title">ER Studio Premium</h2>' +
      '</div>' +
      '<button class="er-modal-close" id="subCloseBtn" aria-label="Close subscription checkout">&times;</button>' +
      '</div>' +
      '<div class="er-modal-body">' +
      '<div class="co-order-box">' +
      '<div class="co-order-row">' +
      '<div class="product-icon small">⭐</div>' +
      '<div class="co-order-info">' +
      '<h3>ER Studio Premium — Weekly Subscription</h3>' +
      '<p>All VR scenes, 3D pose tracking &amp; premium filters · renews weekly</p>' +
      '</div>' +
      '<div class="co-order-price">$5.99<span>USD/week</span></div>' +
      '</div>' +
      '</div>' +
      '<div class="co-step active">' +
      '<div class="co-step-body">' +
      '<div class="email-input-group">' +
      '<input type="email" id="subEmail" class="email-input" placeholder="you@example.com" autocomplete="email" value="' + escapeHTML(state.email || "") + '" aria-describedby="subEmailHelp">' +
      '<p id="subEmailHelp" class="email-help">Your weekly subscription is bound to this email address</p>' +
      '<p id="subEmailError" class="email-error" style="display:none;"></p>' +
      '</div>' +
      '<div id="subPaypalButtons" class="payment-section" style="margin-top:14px;"></div>' +
      '<div id="subStatus" role="status" aria-live="polite" style="margin-top:12px; font-size:0.9rem; color:var(--text-muted);"></div>' +
      '</div>' +
      '</section>' +
      '</div>' +
      '<div class="modal-footer">' +
      '<p class="license-terms">Recurring subscription billed at $5.99 USD per week until cancelled. Cancel anytime; access continues to the end of the paid week. Existing lifetime licenses are not affected.</p>' +
      '</div>' +
      '</div>';

    document.body.appendChild(modal);
    modal.querySelector("#subCloseBtn").addEventListener("click", close);
    modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
    modal.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

    var statusEl = modal.querySelector("#subStatus");
    var emailEl = modal.querySelector("#subEmail");
    var emailError = modal.querySelector("#subEmailError");
    var inFlight = false; // duplicate-click guard

    function setStatus(text) { if (statusEl) statusEl.textContent = text || ""; }

    function validEmail() {
      var email = (emailEl.value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        emailError.textContent = "Please enter a valid email address";
        emailError.style.display = "block";
        return null;
      }
      emailError.style.display = "none";
      return email;
    }

    function startSubscription(email) {
      if (inFlight) return; // duplicate-submission prevention
      inFlight = true;

      setStatus("Starting secure subscription checkout...");

      fetchJSON(API_BASE + "/api/paypal/create-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: WEEKLY_PLAN_ID, customerEmail: email })
      }).then(function (data) {
        if (!data || !data.success) {
          throw new Error((data && data.message) || "Subscription checkout unavailable.");
        }
        if (data.alreadySubscribed) {
          setStatus(data.active
            ? "✅ You already have an active weekly subscription."
            : "You already have a subscription in progress (status: " + data.status + ").");
          inFlight = false;
          return null;
        }
        persistSubscription({ subscriptionId: data.subscriptionId, email: email });
        return loadPayPalSdk(data.clientId, true).then(function () {
          setStatus("Approve your weekly plan with PayPal...");
          window.paypal.Buttons({
            style: { shape: "pill", color: "black", label: "subscribe" },
            createSubscription: function () {
              return data.paypalPlanId;
            },
            onApprove: function (subscriptionData) {
              setStatus("Verifying subscription with PayPal...");
              return fetchJSON(API_BASE + "/api/paypal/verify-subscription", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  subscriptionId: data.subscriptionId,
                  paypalSubscriptionId: subscriptionData.subscriptionID,
                  email: email
                })
              }).then(function (verify) {
                if (verify && verify.success && verify.active) {
                  state.licenseKey = verify.licenseKey;
                  state.email = verify.email || email;
                  state.status = "active";
                  persist();
                  emit();
                  setStatus("✅ Weekly subscription active — Premium unlocked!");
                  if (window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.showToast === "function") {
                    window.WEBZONEBW_STUDIO_UI.showToast("💎 Premium unlocked — weekly subscription active!");
                  }
                  setTimeout(close, 1800);
                } else {
                  setStatus("⚠️ Payment could not be verified (status: " +
                    ((verify && verify.status) || "unknown") + "). Premium stays locked.");
                }
              });
            },
            onError: function () {
              inFlight = false;
              setStatus("❌ Subscription could not be completed. Premium stays locked.");
            },
            onCancel: function () {
              inFlight = false;
              setStatus("Subscription checkout cancelled — nothing was charged.");
            }
          }).render("#subPaypalButtons");
        });
      }).catch(function (err) {
        inFlight = false;
        setStatus("❌ " + (err.message || "Subscription checkout failed."));
      });
    }

    modal.querySelector("#subPaypalButtons").closest(".co-step-body").insertAdjacentHTML("beforeend",
      '<button type="button" class="btn btn-primary" id="subEmailContinue" style="margin-top:14px; width:100%;">Continue with $5.99/week</button>');
    modal.querySelector("#subEmailContinue").addEventListener("click", function () {
      var email = validEmail();
      if (email) {
        state.email = email;
        startSubscription(email);
      }
    });
  }

  function logout() {
    var sessionId = sessionStorage.getItem("webzonebw_session_id");
    if (sessionId) {
      fetch("/api/logout", {
        method: "POST",
        headers: { "X-Session-Id": sessionId }
      }).catch(function (error) {
        console.warn("[WEBZONEBW] Server logout failed:", error);
      });
      sessionStorage.removeItem("webzonebw_session_id");
    }
    state.licenseKey = null;
    state.email = null;
    clearPromoAccess();
    state.status = "none";
    persist();
    emit();
  }

  function activatePromo(promoKey) {
    return resolveAPIBase().then(function (apiBase) {
      if (apiBase === "unavailable") {
        clearPromoAccess();
        return false;
      }

      return fetchJSON(API_BASE + "/api/halloween/validate-promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ promoKey: promoKey })
      })
        .then(function (data) {
          if (data && data.valid) {
            setPromoAccess(data.promo.name, data.promo.allowedFeatures, data.promo.expires);
            return true;
          } else {
            clearPromoAccess();
            return false;
          }
        })
        .catch(function (error) {
          console.error("[WEBZONEBW ER] Promo activation error:", error);
          clearPromoAccess();
          return false;
        });
    });
  }

  function checkLicenseExpiration() {
    if (state.status !== "active") return;
    
    // Check if we have stored license information with expiration
    const stored = readStored();
    if (!stored || !stored.licenseKey) return;
    
    resolveAPIBase().then(function (apiBase) {
      if (apiBase === "unavailable") {
        state.status = "unreachable";
        emit();
        return;
      }
      
      // In production, check server-side expiration
      return fetchJSON(API_BASE + "/api/license/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey: stored.licenseKey })
      })
      .then(function (data) {
        if (data && data.success && data.valid) {
          // License is still valid
          if (data.expiresAt) {
            const expiresAt = new Date(data.expiresAt);
            const now = new Date();
            if (now >= expiresAt) {
              // License expired
              state.status = "expired";
              state.email = null;
              clearPromoAccess();
              persist();
              emit();
              
              if (window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.showToast === "function") {
                window.WEBZONEBW_STUDIO_UI.showToast("⏰ Your premium license has expired. Please purchase again for continued access.");
              }
            }
          }
        }
      })
      .catch(function (error) {
        console.error("[WEBZONEBW] License expiration check failed:", error);
      });
    });
  }

  function getHalloweenStatus() {
    return resolveAPIBase()
      .then(function (apiBase) {
        if (apiBase === "unavailable") {
          // No backend API configured — gracefully skip Halloween status
          state.promoActive = false;
          return null;
        }

        return fetchJSON(API_BASE + "/api/halloween/status");
      })
      .then(function (data) {
        state.promoActive = data.promoActive;
        return data;
      })
      .catch(function (error) {
        console.error("[WEBZONEBW ER] Halloween status error:", error);
        state.promoActive = false;
        return null;
      });
  }

  /* UI Sync for License Chip */
  function syncLicenseUI() {
    var isLicensed = state.status === "active" || state.status === "promo_access";
    var chip = document.getElementById("erLicenseChip");
    var chipIcon = document.getElementById("erLicenseChipIcon");
    var chipText = document.getElementById("erLicenseChipText");
    var chipBtn = document.getElementById("erLicenseChipBtn");

    if (chip) {
      chip.classList.toggle("licensed", isLicensed);
      chip.classList.toggle("verifying", !!state.verifying && !isLicensed);
    }
    if (chipIcon) {
      chipIcon.textContent = isLicensed ? "💎" : (state.verifying ? "⏳" : "🔒");
    }
    if (chipText) {
      chipText.textContent = isLicensed
        ? (state.status === "active" ? "Premium active — all premium lenses unlocked" : "Seasonal access active")
        : (state.verifying ? "Verifying license..." : "One-time $5.99 lifetime license unlocks VR scenes, 3D pose tracking, and premium lenses");
    }
    if (chipBtn) {
      chipBtn.textContent = isLicensed ? "✓ License Active" : "View $5.99 Offer";
      chipBtn.disabled = isLicensed;
    }

    var subscribeWrap = document.querySelector(".er-subscribe-cta-wrap");
    if (subscribeWrap) {
      subscribeWrap.style.display = isLicensed ? "none" : "";
    }

    document.querySelectorAll(".effect-card[data-premium='true']").forEach(function (card) {
      var badge = card.querySelector(".effect-access-badge");
      card.classList.toggle("is-unlocked", isLicensed);
      card.classList.toggle("is-locked", !isLicensed);
      if (badge) badge.textContent = isLicensed ? "Premium · Unlocked" : "Premium · Locked";
    });
  }

  function initLicenseUI() {
    var chipBtn = document.getElementById("erLicenseChipBtn");
    if (chipBtn) {
      chipBtn.addEventListener("click", function (e) {
        e.preventDefault();
        openCheckout();
      });
    }

    var subscribeCta = document.getElementById("erSubscribeCta");
    if (subscribeCta) {
      subscribeCta.addEventListener("click", function (e) {
        e.preventDefault();
        openSubscriptionCheckout();
      });
    }

    // Direct click listeners for premium lock badges
    document.addEventListener("click", function (e) {
      var target = e.target.closest("[data-premium='true'], .premium-tab-btn, .premium-tag");
      if (target && !window.WEBZONEBW_LICENSE.hasActiveLicense()) {
        openCheckout();
      }
    });

    // Check URL parameters for return from PayPal or direct key link
    try {
      if (window.location && window.location.search) {
        var params = new URLSearchParams(window.location.search);
        var keyParam = params.get("licenseKey") || params.get("key");
        var promoParam = params.get("promo") || params.get("promoKey");
        var paymentParam = params.get("payment");

        if (keyParam) {
          activateManualKey(keyParam).then(function(res) {
            if (res.valid && window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.showToast === "function") {
              window.WEBZONEBW_STUDIO_UI.showToast("💎 License activated: " + keyParam);
            }
          });
        } else if (promoParam) {
          activatePromo(promoParam).then(function(ok) {
            if (ok && window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.showToast === "function") {
              window.WEBZONEBW_STUDIO_UI.showToast("🎃 Promo code activated: " + promoParam);
            }
          });
        } else if (paymentParam === "success" || params.get("tx") || params.get("status") === "success") {
          if (!window.WEBZONEBW_LICENSE.hasActiveLicense()) {
            if (window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.showToast === "function") {
              window.WEBZONEBW_STUDIO_UI.showToast("✅ Payment confirmed! Enter your activation key below.");
            }
            openCheckout();
          }
        }
      }
    } catch (e) {}

    syncLicenseUI();
  }

  listeners.push(syncLicenseUI);

  /* Public API */
  window.WEBZONEBW_LICENSE = {
    hasActiveLicense: function () {
      return state.status === "active" || state.status === "promo_access";
    },
    isVerifying: function () {
      return state.verifying;
    },
    getStatus: function () {
      return state.status;
    },
    getLicenseKey: function () {
      return state.status === "active" ? state.licenseKey : null;
    },
    hasPromoAccess: function () {
      return state.hasPromoAccess;
    },
    getPromoFeatures: function () {
      return state.promoFeatures;
    },
    isPromoFeatureAvailable: checkPromoFeature,
    openCheckout: openCheckout,
    openSubscriptionCheckout: openSubscriptionCheckout,
    activatePromo: activatePromo,
    activateManualKey: activateManualKey,
    getHalloweenStatus: getHalloweenStatus,
    logout: logout,
    onStateChange: function (fn) {
      if (typeof fn === "function") listeners.push(fn);
    },
    verify: verifyStoredLicense,
    syncUI: syncLicenseUI,
  };

  /* Persistent verification on every load (logout/login survival) */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() {
      initLicenseUI();
      getHalloweenStatus().then(function() {
        verifyStoredLicense();
      });
    });
  } else {
    initLicenseUI();
    getHalloweenStatus().then(function() {
      verifyStoredLicense();
    });
  }

  // Check license expiration every 5 minutes
  setInterval(checkLicenseExpiration, 5 * 60 * 1000);
  
  // Check immediately after initialization
  setTimeout(checkLicenseExpiration, 1000);

})();
