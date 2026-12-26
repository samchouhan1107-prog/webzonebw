/* ============================================================
 * WEBZONEBW - PAYPAL ROUTES MODULE
 * ------------------------------------------------------------
 * Extracted from server.js: all PayPal order/capture/webhook
 * and license endpoints, wired in via an Express Router.
 *
 * Dependencies (licenseStore, session lookup, PayPal config)
 * are injected by server.js to avoid circular requires.
 * ============================================================ */

"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
    createErrorResponse,
    validateInput,
    SECURITY_CONFIG
} = require("./validate");

const {
    ER_STUDIO_PREMIUM_WEEKLY,
    getProduct
} = require("./config/pricing");

/* ============================================================
 * ROUTER FACTORY
 * ctx = {
 *   licenseStore,        // shared in-memory license store
 *   loadLicenseStore,    // () => void  (reads licenses.json)
 *   saveLicenseStore,    // () => void  (writes licenses.json)
 *   getUserSession,      // (req) => session | null
 *   isHalloweenPromoActive, // () => boolean
 *   HALLOWEEN_PROMO_CONFIG // { promoStart, promoEnd, promoKeys }
 * }
 * ============================================================ */

function createPayPalRouter(ctx) {
    const {
        licenseStore,
        loadLicenseStore,
        saveLicenseStore,
        getUserSession,
        validatePromoKey,
        isHalloweenPromoActive,
        HALLOWEEN_PROMO_CONFIG
    } = ctx;

    /* ---------------- Config ---------------- */

    // --- PayPal API Configuration (PayPal ONLY - no other gateway) ---
    const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID;
    const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET;
    const defaultPayPalMode = process.env.NODE_ENV === "production" ? "live" : "sandbox";
    const PAYPAL_MODE = (process.env.PAYPAL_MODE || defaultPayPalMode).trim().toLowerCase();
    const IS_PAYPAL_LIVE = PAYPAL_MODE === "production" || PAYPAL_MODE === "live";
    const PAYPAL_BASE_URL = IS_PAYPAL_LIVE
        ? "https://api-m.paypal.com"
        : "https://api-m.sandbox.paypal.com";
    const PAYPAL_CURRENCY = process.env.PAYPAL_CURRENCY || "USD";
    const PAYPAL_WEBHOOK_ID = process.env.PAYPAL_WEBHOOK_ID;
    /* PayPal settlement in USD; $5.99 is the standard price. */
    const ER_PREMIUM_AMOUNT_USD = 5.99;

    /* Direct / manual order channel - buyers without PayPal can email us. */
    const ORDER_EMAIL = process.env.ORDER_EMAIL || null;

    // --- ER Studio Premium Plan Configuration (Weekly only) ---
    // Prices come from config/pricing.js (authoritative source).
    const ER_PREMIUM_PLAN = ER_STUDIO_PREMIUM_WEEKLY.id;
    const ER_PREMIUM_AMOUNT = ER_STUDIO_PREMIUM_WEEKLY.amountUsd;
    const ER_WEEKLY_PLAN = ER_STUDIO_PREMIUM_WEEKLY.id;
    const ER_WEEKLY_AMOUNT = ER_STUDIO_PREMIUM_WEEKLY.amountUsd;

    /*
     * PayPal recurring billing plan ID for the weekly subscription.
     * NEVER created per page load / deployment: read from env when the
     * admin has created it once in the PayPal dashboard, otherwise the
     * subscription endpoints return 503 PAYMENT_NOT_CONFIGURED so no
     * duplicate plans are ever created.
     */
    const ER_WEEKLY_PLAN_ID = process.env.PAYPAL_WEEKLY_PLAN_ID || null;

    function normalizeMoney(value) {
        return typeof value === "string" && /^\d+\.\d{2}$/.test(value)
            ? value
            : null;
    }

    function getCapturedPayment(orderData) {
        const capture = orderData &&
            orderData.purchase_units &&
            orderData.purchase_units[0] &&
            orderData.purchase_units[0].payments &&
            orderData.purchase_units[0].payments.captures &&
            orderData.purchase_units[0].payments.captures[0];

        if (!capture) return null;

        return {
            id: capture.id,
            status: capture.status,
            amount: capture.amount && capture.amount.value,
            currency: capture.amount && capture.amount.currency_code
        };
    }

    function generateLicenseKey() {
        const block = () => crypto.randomBytes(2).toString("hex").toUpperCase();
        return `WZB-ER-${block()}-${block()}-${block()}`;
    }

    /* ---------------- Weekly subscription helpers ---------------- */

    function nextWeeklyExpiry(fromIso) {
        return new Date(new Date(fromIso).getTime() +
            ER_STUDIO_PREMIUM_WEEKLY.billingPeriodDays * 24 * 60 * 60 * 1000
        ).toISOString();
    }

    /*
     * Find an existing weekly subscription record for an email.
     * Prevents duplicate billing records / double activation.
     */
    function findWeeklySubscriptionByEmail(email) {
        const normalized = String(email || "").trim().toLowerCase();
        if (!normalized) return null;
        for (const sub of licenseStore.subscriptions.values()) {
            if (String(sub.email || "").trim().toLowerCase() === normalized &&
                sub.plan === ER_WEEKLY_PLAN) {
                return sub;
            }
        }
        return null;
    }

    /*
     * Compute the current weekly entitlement status from the raw
     * subscription record. "active" grants premium; anything else does
     * not. Expiry is derived server-side from lastPaidThrough, so a
     * cancelled subscription naturally lapses at period end.
     */
    function weeklyStatusFor(sub) {
        if (!sub) return { status: "none", active: false };
        const now = new Date();
        const paidThrough = sub.lastPaidThrough ? new Date(sub.lastPaidThrough) : null;
        const expired = paidThrough ? now >= paidThrough : true;
        switch (sub.status) {
            case "ACTIVE":
                return expired
                    ? { status: "expired", active: false }
                    : { status: "active", active: true };
            case "PENDING":
            case "APPROVAL_PENDING":
                return { status: "pending", active: false };
            case "CANCELLED":
            case "SUSPENDED":
                return expired
                    ? { status: "expired", active: false }
                    : { status: "active", active: true }; // grace to period end
            case "SUSPENDED_PAYMENT_FAILED":
            case "FAILED":
                return { status: "failed", active: false };
            default:
                return { status: sub.status || "unknown", active: false };
        }
    }

    function generateSubscriptionId() {
        const block = () => crypto.randomBytes(3).toString("hex").toUpperCase();
        return `WZB-SUB-${block()}-${block()}`;
    }

    function upsertWeeklySubscription(sub) {
        licenseStore.subscriptions.set(sub.subscriptionId, sub);
        saveLicenseStore();
    }

    /*
     * Grant or renew the weekly premium license bound to a
     * subscription. Idempotent: one license key per subscription.
     */
    function issueWeeklyLicense(sub) {
        const expiresAt = sub.lastPaidThrough || nextWeeklyExpiry(new Date().toISOString());
        let licenseKey = sub.licenseKey;
        if (!licenseKey || !licenseStore.licenses.get(licenseKey)) {
            licenseKey = generateLicenseKey();
            licenseStore.licenses.set(licenseKey, {
                licenseKey: licenseKey,
                email: sub.email,
                orderId: sub.subscriptionId,
                plan: ER_WEEKLY_PLAN,
                amount: ER_WEEKLY_AMOUNT,
                status: "ACTIVE",
                issuedAt: new Date().toISOString(),
                lastVerifiedAt: null,
                expiresAt: expiresAt,
                subscriptionId: sub.subscriptionId
            });
            sub.licenseKey = licenseKey;
            upsertWeeklySubscription(sub);
        } else {
            const license = licenseStore.licenses.get(licenseKey);
            license.expiresAt = expiresAt;
            license.lastVerifiedAt = new Date().toISOString();
        }
        saveLicenseStore();
        return licenseKey;
    }

    function requireUserSession(req, res) {
        const session = getUserSession(req);
        if (!session) {
            res.status(401).json({
                success: false,
                error: "UNAUTHORIZED",
                message: "Valid session required."
            });
            return null;
        }
        return session;
    }

    /* ---------------- PayPal helpers ---------------- */

    async function getPayPalToken() {
        if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) return null;
        try {
            const response = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
                method: "POST",
                headers: {
                    "Authorization": "Basic " + Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString("base64"),
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                body: "grant_type=client_credentials"
            });
            if (!response.ok) return null;
            const data = await response.json();
            return data.access_token || null;
        } catch (e) {
            console.error("[WEBZONEBW PAYPAL] Token error:", e.message);
            return null;
        }
    }

    async function paypalRequest(accessToken, method, resourcePath, body) {
        const response = await fetch(`${PAYPAL_BASE_URL}${resourcePath}`, {
            method,
            headers: {
                "Authorization": `Bearer ${accessToken}`,
                "Content-Type": "application/json"
            },
            body: body ? JSON.stringify(body) : undefined
        });
        const data = await response.json().catch(() => ({}));
        return { ok: response.ok, status: response.status, data };
    }

    /*
     * PayPal Webhook Verification - Security critical function
     */
    async function verifyPayPalWebhook(webhookData, headers) {
        if (!PAYPAL_WEBHOOK_ID) {
            console.error("[WEBZONEBW] PayPal webhook ID not configured");
            return false;
        }

        try {
            const verificationResponse = await fetch(`${PAYPAL_BASE_URL}/v1/notifications/verify-webhook-signature`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${await getPayPalToken()}`,
                    "Content-Type": "application/json",
                    "PayPal-Auth-Algo": headers["paypal-auth-algo"],
                    "PayPal-Transmission-Id": headers["paypal-transmission-id"],
                    "PayPal-Cert-Id": headers["paypal-cert-id"],
                    "PayPal-Transmission-Sig": headers["paypal-transmission-sig"],
                    "PayPal-Transmission-Time": headers["paypal-transmission-time"]
                },
                body: JSON.stringify({
                    webhook_id: PAYPAL_WEBHOOK_ID,
                    webhook_event: webhookData
                })
            });

            if (!verificationResponse.ok) {
                console.error("[WEBZONEBW] Webhook verification failed:", verificationResponse.status);
                return false;
            }

            const verificationResult = await verificationResponse.json();
            return verificationResult.verification_status === "SUCCESS";
        } catch (error) {
            console.error("[WEBZONEBW] Webhook verification error:", error);
            return false;
        }
    }

    /*
     * Check if a license is valid and not expired
     */
    function isLicenseValid(license) {
        if (!license || license.status !== "ACTIVE") {
            return false;
        }

        if (license.expiresAt) {
            const now = new Date();
            const expiresAt = new Date(license.expiresAt);
            return now < expiresAt;
        }

        return true;
    }

    function issueLicenseForOrder(storedOrder) {
        if (storedOrder.licenseKey) return storedOrder.licenseKey;

        const licenseKey = generateLicenseKey();

        licenseStore.licenses.set(licenseKey, {
            licenseKey: licenseKey,
            email: storedOrder.email,
            orderId: storedOrder.orderId,
            plan: ER_PREMIUM_PLAN,
            amount: storedOrder.amount,
            status: "ACTIVE",
            issuedAt: new Date().toISOString(),
            lastVerifiedAt: null
        });

        storedOrder.licenseKey = licenseKey;
        console.log(`[WEBZONEBW] License ${licenseKey} issued for ${storedOrder.email} (order ${storedOrder.orderId})`);
        saveLicenseStore();
        return licenseKey;
    }

    /* ============================================================
     * ROUTER
     * ============================================================ */

    const router = express.Router();

    /*
     * Client-facing order creation - matches the er-license-premium.js flow:
     * returns the PayPal order id + the public client id so the PayPal
     * JS SDK Buttons can be rendered. No secrets are exposed here.
     */
    router.post("/api/paypal/create-order", async (req, res) => {
        try {
            const { planId, customerEmail } = req.body || {};

            // Enhanced validation
            if (planId && planId !== ER_PREMIUM_PLAN) {
                return createErrorResponse(res, 400, 'UNKNOWN_PLAN',
                    'Invalid plan ID specified');
            }

            if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
                return createErrorResponse(res, 503, 'PAYMENT_NOT_CONFIGURED',
                    'Payment system is not configured');
            }

            const email = String(customerEmail || "").trim();
            if (!email) {
                return createErrorResponse(res, 400, 'MISSING_CUSTOMER_EMAIL',
                    'Customer email is required');
            }

            try {
                validateInput(email, 'string', {
                    type: 'email',
                    maxLength: SECURITY_CONFIG.validation.maxEmailLength
                });
            } catch (validationError) {
                return createErrorResponse(res, 400, 'INVALID_CUSTOMER_EMAIL',
                    validationError.message);
            }

            const accessToken = await getPayPalToken();
            if (!accessToken) {
                return createErrorResponse(res, 502, 'GATEWAY_AUTH_FAILED',
                    'Payment gateway authentication failed');
            }

            const { ok, status, data } = await paypalRequest(accessToken, "POST", "/v2/checkout/orders", {
                intent: "CAPTURE",
                purchase_units: [{
                    description: "WebZoneBW ER Studio Premium License",
                    custom_id: email,
                    amount: {
                        currency_code: PAYPAL_CURRENCY,
                        value: ER_PREMIUM_AMOUNT_USD.toFixed(2)
                    }
                }]
            });

            if (!ok || !data.id) {
                console.error("[WEBZONEBW] PayPal order creation failed:", status, data);
                return createErrorResponse(res, 502, 'GATEWAY_ORDER_FAILED',
                    'Failed to create PayPal order', { paypalStatus: status, paypalData: data });
            }

            // Extract PayPal approval URL from order links
            var approvalUrl = null;
            if (data.links && Array.isArray(data.links)) {
                var approveLink = data.links.find(function (link) {
                    return link.rel === "approve";
                });
                if (approveLink && approveLink.href) {
                    approvalUrl = approveLink.href;
                }
            }

            licenseStore.orders.set(data.id, {
                orderId: data.id,
                email: email,
                plan: ER_PREMIUM_PLAN,
                amount: ER_PREMIUM_AMOUNT,
                amountUsd: ER_PREMIUM_AMOUNT_USD,
                currency: PAYPAL_CURRENCY,
                status: "CREATED",
                createdAt: new Date().toISOString()
            });
            saveLicenseStore();

            res.json({
                success: true,
                orderId: data.id,
                approvalUrl: approvalUrl,
                clientId: PAYPAL_CLIENT_ID,
                amount: ER_PREMIUM_AMOUNT,
                amountUsd: ER_PREMIUM_AMOUNT_USD,
                currency: PAYPAL_CURRENCY,
                mode: PAYPAL_MODE,
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            createErrorResponse(res, 500, 'PAYMENT_INIT_FAILED',
                'Payment initialization failed', { error: error.message });
        }
    });

    /* Public client id for the PayPal JS SDK (safe to expose) */
    router.get("/api/paypal/client-id", (req, res) => {
        if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
            return res.status(503).json({ success: false, error: "PAYMENT_NOT_CONFIGURED" });
        }
        res.json({
            success: true,
            clientId: PAYPAL_CLIENT_ID,
            mode: PAYPAL_MODE,
            currency: PAYPAL_CURRENCY,
            amount: ER_PREMIUM_AMOUNT_USD
        });
    });

    /* Public contact channel for manual orders (no secrets exposed) */
    router.get("/api/order-email", (req, res) => {
        if (!ORDER_EMAIL) {
            return res.status(503).json({ success: false, error: "ORDER_EMAIL_NOT_CONFIGURED" });
        }
        res.json({ success: true, email: ORDER_EMAIL, plan: ER_PREMIUM_PLAN, amount: ER_PREMIUM_AMOUNT });
    });

    router.post("/api/create-order", async (req, res) => {
        try {
            const { planId, customerEmail } = req.body || {};

            if (planId && planId !== ER_PREMIUM_PLAN) {
                return res.status(400).json({ success: false, error: "UNKNOWN_PLAN" });
            }

            if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
                /*
                 * NO fake payments: without PayPal credentials we refuse
                 * to start checkout and the client keeps premium locked.
                 */
                return res.status(503).json({
                    success: false,
                    error: "PAYMENT_NOT_CONFIGURED"
                });
            }

            const email = String(customerEmail || "").trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                return res.status(400).json({ success: false, error: "INVALID_CUSTOMER_DETAILS" });
            }

            const accessToken = await getPayPalToken();
            if (!accessToken) {
                return res.status(502).json({ success: false, error: "GATEWAY_AUTH_FAILED" });
            }

            const { ok, status, data } = await paypalRequest(accessToken, "POST", "/v2/checkout/orders", {
                intent: "CAPTURE",
                purchase_units: [{
                    description: "WebZoneBW ER Studio Premium License",
                    custom_id: email,
                    amount: {
                        currency_code: PAYPAL_CURRENCY,
                        value: ER_PREMIUM_AMOUNT_USD.toFixed(2)
                    }
                }]
            });

            if (!ok || !data.id) {
                console.error("[WEBZONEBW] PayPal order creation failed:", status, data);
                return res.status(502).json({ success: false, error: "GATEWAY_ORDER_FAILED" });
            }

            licenseStore.orders.set(data.id, {
                orderId: data.id,
                email: email,
                plan: ER_PREMIUM_PLAN,
                amount: ER_PREMIUM_AMOUNT,
                amountUsd: ER_PREMIUM_AMOUNT_USD,
                currency: PAYPAL_CURRENCY,
                status: "CREATED",
                createdAt: new Date().toISOString()
            });
            saveLicenseStore();

            res.json({
                success: true,
                order_id: data.id,
                amount: ER_PREMIUM_AMOUNT,
                amountUsd: ER_PREMIUM_AMOUNT_USD,
                currency: PAYPAL_CURRENCY,
                mode: PAYPAL_MODE
            });
        } catch (error) {
            console.error("[WEBZONEBW] Payment init failed:", error);
            res.status(500).json({ success: false, error: "Payment init failed" });
        }
    });

    /*
     * Enhanced PayPal Webhook Handler: Secure server-side payment verification
     */
    router.post("/api/paypal/webhook", async (req, res) => {
        try {
            const webhookData = req.body;
            const webhookId = PAYPAL_WEBHOOK_ID;

            if (!webhookId) {
                return createErrorResponse(res, 503, 'WEBHOOK_NOT_CONFIGURED',
                    'PayPal webhook is not configured');
            }

            // Verify webhook signature (security critical)
            const isValidWebhook = await verifyPayPalWebhook(webhookData, req.headers);
            if (!isValidWebhook) {
                console.error("[WEBZONEBW] Invalid PayPal webhook signature");
                return createErrorResponse(res, 403, 'INVALID_WEBHOOK_SIGNATURE',
                    'Invalid PayPal webhook signature');
            }

            /* ---------------- Weekly subscription lifecycle ---------------- */
            if (webhookData.event_type === "BILLING.SUBSCRIPTION.ACTIVATED" ||
                webhookData.event_type === "PAYMENT.SALE.COMPLETED") {
                const resource = webhookData.resource || {};
                const paypalSubId = resource.id ||
                    (resource.billing_agreement_id) ||
                    (resource.supplementary_data && resource.supplementary_data.related_ids
                        ? resource.supplementary_data.related_ids.billing_agreement_id
                        : null);

                if (!paypalSubId) {
                    return res.json({ success: true, message: "No subscription reference in event" });
                }

                const sub = Array.from(licenseStore.subscriptions.values()).find((s) =>
                    s.paypalSubscriptionId === String(paypalSubId));
                if (!sub) {
                    console.warn("[WEBZONEBW] Subscription not found for webhook:", paypalSubId);
                    return res.json({ success: true, message: "Unknown subscription — ignored" });
                }

                /* For PAYMENT.SALE.COMPLETED verify the recurring amount. */
                if (webhookData.event_type === "PAYMENT.SALE.COMPLETED") {
                    const saleAmount = resource.amount && resource.amount.value;
                    const saleCurrency = resource.amount && resource.amount.currency_code;
                    if (normalizeMoney(saleAmount) !== ER_WEEKLY_AMOUNT.toFixed(2) ||
                        saleCurrency !== PAYPAL_CURRENCY) {
                        console.error("[WEBZONEBW] Weekly sale amount mismatch:", saleAmount, saleCurrency);
                        sub.status = "FAILED";
                        sub.updatedAt = new Date().toISOString();
                        upsertWeeklySubscription(sub);
                        return createErrorResponse(res, 400, 'AMOUNT_MISMATCH',
                            'Weekly payment amount mismatch');
                    }
                    /* Idempotent renewal: roll lastPaidThrough one week
                     * forward from the existing paid-through date (or now) —
                     * duplicate deliveries never double-extend billing. */
                    const base = sub.lastPaidThrough && new Date(sub.lastPaidThrough) > new Date()
                        ? new Date(sub.lastPaidThrough)
                        : new Date();
                    sub.lastPaidThrough = nextWeeklyExpiry(base.toISOString());
                    sub.status = "ACTIVE";
                    sub.updatedAt = new Date().toISOString();
                    issueWeeklyLicense(sub);
                    upsertWeeklySubscription(sub);
                    console.log(`[WEBZONEBW] Weekly renewal recorded for ${sub.email} through ${sub.lastPaidThrough}`);
                    return res.json({ success: true, message: "Weekly renewal recorded" });
                }

                /* BILLING.SUBSCRIPTION.ACTIVATED */
                sub.status = "ACTIVE";
                sub.updatedAt = new Date().toISOString();
                if (!sub.lastPaidThrough) {
                    sub.lastPaidThrough = nextWeeklyExpiry(new Date().toISOString());
                }
                issueWeeklyLicense(sub);
                upsertWeeklySubscription(sub);
                return res.json({ success: true, message: "Weekly subscription activated" });
            }

            if (webhookData.event_type === "BILLING.SUBSCRIPTION.CANCELLED" ||
                webhookData.event_type === "BILLING.SUBSCRIPTION.SUSPENDED" ||
                webhookData.event_type === "BILLING.SUBSCRIPTION.EXPIRED" ||
                webhookData.event_type === "BILLING.SUBSCRIPTION.PAYMENT.FAILED") {
                const resource = webhookData.resource || {};
                const paypalSubId = resource.id;
                const sub = paypalSubId
                    ? Array.from(licenseStore.subscriptions.values()).find((s) =>
                        s.paypalSubscriptionId === String(paypalSubId))
                    : null;
                if (!sub) {
                    return res.json({ success: true, message: "Unknown subscription — ignored" });
                }

                switch (webhookData.event_type) {
                    case "BILLING.SUBSCRIPTION.CANCELLED":
                        sub.status = "CANCELLED";   // access remains to period end
                        break;
                    case "BILLING.SUBSCRIPTION.SUSPENDED":
                        sub.status = "SUSPENDED";
                        break;
                    case "BILLING.SUBSCRIPTION.EXPIRED":
                        sub.status = "EXPIRED";
                        break;
                    case "BILLING.SUBSCRIPTION.PAYMENT.FAILED":
                        sub.status = "FAILED";
                        break;
                }
                sub.updatedAt = new Date().toISOString();
                upsertWeeklySubscription(sub);
                console.log(`[WEBZONEBW] Weekly subscription ${paypalSubId} -> ${sub.status}`);
                return res.json({ success: true, message: `Subscription ${sub.status}` });
            }

            if (webhookData.event_type === "PAYMENT.CAPTURE.COMPLETED") {
                const capture = webhookData.resource;

                if (!capture || !capture.amount || !capture.status || !capture.id) {
                    return createErrorResponse(res, 400, 'INVALID_WEBHOOK_DATA',
                        'Invalid webhook data structure');
                }

                const paypalOrderId = capture.supplementary_data?.related_ids?.order_id;
                if (!paypalOrderId) {
                    console.error("[WEBZONEBW] PayPal webhook missing related order ID");
                    return createErrorResponse(res, 400, 'MISSING_ORDER_ID',
                        'PayPal webhook is missing the related order ID');
                }

                const storedOrder = licenseStore.orders.get(paypalOrderId);
                if (!storedOrder) {
                    console.error("[WEBZONEBW] Order not found for webhook:", paypalOrderId);
                    return createErrorResponse(res, 404, 'ORDER_NOT_FOUND',
                        `Order not found: ${paypalOrderId}`);
                }

                const capturedAmount = capture.amount?.value;
                const expectedAmount = storedOrder.amountUsd?.toString() || "5.99";
                const capturedCurrency = capture.amount?.currency_code;
                const expectedCurrency = storedOrder.currency || PAYPAL_CURRENCY;

                if (capturedAmount !== expectedAmount || capturedCurrency !== expectedCurrency) {
                    console.error("[WEBZONEBW] Amount or currency mismatch - expected:",
                        expectedAmount, expectedCurrency, "got:", capturedAmount, capturedCurrency);
                    return createErrorResponse(res, 400, 'AMOUNT_MISMATCH',
                        'Payment amount or currency mismatch', {
                        expected: `${expectedAmount} ${expectedCurrency}`,
                        received: `${capturedAmount} ${capturedCurrency || "unknown"}`
                    });
                }

                if (capture.status !== "COMPLETED") {
                    console.error("[WEBZONEBW] Payment not completed - status:", capture.status);
                    return createErrorResponse(res, 400, 'PAYMENT_NOT_COMPLETED',
                        'Payment is not completed', {
                        paymentStatus: capture.status
                    });
                }

                if (storedOrder.licenseKey) {
                    console.log(`[WEBZONEBW] License already exists for order ${paypalOrderId}`);
                    return res.json({
                        success: true,
                        message: "License already issued for this order",
                        licenseKey: storedOrder.licenseKey,
                        timestamp: new Date().toISOString()
                    });
                }

                const licenseKey = generateLicenseKey();

                licenseStore.licenses.set(licenseKey, {
                    licenseKey: licenseKey,
                    email: storedOrder.email,
                    orderId: paypalOrderId,
                    plan: storedOrder.plan,
                    amount: storedOrder.amount,
                    status: "ACTIVE",
                    issuedAt: new Date().toISOString(),
                    lastVerifiedAt: new Date().toISOString(),
                    paymentReference: capture.id,
                    paymentStatus: capture.status,
                    currency: capture.amount?.currency_code
                });

                storedOrder.status = "COMPLETED";
                storedOrder.licenseKey = licenseKey;
                storedOrder.completedAt = new Date().toISOString();
                licenseStore.orders.set(paypalOrderId, storedOrder);

                saveLicenseStore();

                console.log(`[WEBZONEBW] Premium license ${licenseKey} created for ${storedOrder.email}`);

                return res.json({
                    success: true,
                    licenseKey: licenseKey,
                    message: "License created successfully",
                    timestamp: new Date().toISOString()
                });
            }

            return res.json({
                success: true,
                message: "Webhook processed successfully",
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            createErrorResponse(res, 500, 'WEBHOOK_PROCESSING_FAILED',
                'Webhook processing failed', { error: error.message });
        }
    });

    /*
     * Server-side CAPTURE: called by the client after PayPal approval.
     */
    router.post("/api/paypal/capture", async (req, res) => {
        try {
            const { orderId, email } = req.body || {};

            if (!orderId) {
                return createErrorResponse(res, 400, 'ORDER_ID_REQUIRED',
                    'Order ID is required');
            }

            const storedOrder = licenseStore.orders.get(String(orderId)) ||
                Array.from(licenseStore.orders.values()).find((order) =>
                    order.paypalOrderId === String(orderId)
                );
            if (!storedOrder) {
                return res.status(404).json({ success: false, error: "ORDER_NOT_FOUND" });
            }

            if (email && storedOrder.email && String(email).toLowerCase() !== storedOrder.email.toLowerCase()) {
                return res.status(403).json({ success: false, error: "EMAIL_MISMATCH" });
            }

            if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
                return createErrorResponse(res, 503, 'PAYMENT_NOT_CONFIGURED',
                    'Payment system is not configured');
            }

            const accessToken = await getPayPalToken();
            if (!accessToken) {
                return createErrorResponse(res, 502, 'GATEWAY_AUTH_FAILED',
                    'Payment gateway authentication failed');
            }

            const { ok, data } = await paypalRequest(
                accessToken, "POST",
                `/v2/checkout/orders/${encodeURIComponent(String(orderId))}/capture`,
                {}
            );

            const captureStatus = data && data.status;

            if (!ok || captureStatus !== "COMPLETED") {
                console.warn("[WEBZONEBW] PayPal capture not completed:", captureStatus, data && data.message);
                return res.status(402).json({
                    success: false,
                    error: "PAYMENT_NOT_VERIFIED - PayPal has not confirmed this payment. Premium stays locked."
                });
            }

            const capturedPayment = getCapturedPayment(data);
            const expectedAmount = normalizeMoney(String(storedOrder.amountUsd || ""));
            const expectedCurrency = storedOrder.currency || PAYPAL_CURRENCY;

            if (!capturedPayment ||
                capturedPayment.status !== "COMPLETED" ||
                !capturedPayment.id ||
                normalizeMoney(capturedPayment.amount) !== expectedAmount ||
                capturedPayment.currency !== expectedCurrency) {
                console.warn("[WEBZONEBW] PayPal capture verification failed:", {
                    status: capturedPayment && capturedPayment.status,
                    amount: capturedPayment && capturedPayment.amount,
                    currency: capturedPayment && capturedPayment.currency
                });
                return res.status(402).json({
                    success: false,
                    error: "PAYMENT_NOT_VERIFIED - Amount, currency, or capture status did not match the stored purchase."
                });
            }

            if (storedOrder.filterId) {
                storedOrder.status = "CAPTURED";
                storedOrder.paidAt = new Date().toISOString();
                storedOrder.paypalCaptureId = capturedPayment.id;
                saveLicenseStore();

                return res.json({
                    success: true,
                    status: "COMPLETED",
                    purchaseId: storedOrder.purchaseId,
                    paypalOrderId: storedOrder.paypalOrderId,
                    timestamp: new Date().toISOString()
                });
            }

            storedOrder.status = "PAID";
            storedOrder.paidAt = new Date().toISOString();
            const licenseKey = issueLicenseForOrder(storedOrder);

            res.json({
                success: true,
                licenseKey: licenseKey,
                status: "ACTIVE",
                plan: ER_PREMIUM_PLAN,
                email: storedOrder.email
            });
        } catch (error) {
            console.error("[WEBZONEBW] PayPal capture failed:", error);
            res.status(500).json({ success: false, error: "CAPTURE_FAILED" });
        }
    });

    /* ============================================================
     * WEEKLY RECURRING SUBSCRIPTION — ER STUDIO PREMIUM ($5.99/wk)
     * Separate PayPal product/plan from the one-time license.
     * ============================================================ */

    /*
     * Start a weekly subscription: creates a PayPal subscription
     * record locally and returns the plan id so the client can open
     * the PayPal subscription flow. No plan is ever created here —
     * the PayPal plan must exist already (PAYPAL_WEEKLY_PLAN_ID).
     */
    router.post("/api/paypal/create-subscription", async (req, res) => {
        try {
            const { planId, customerEmail } = req.body || {};

            if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET || !ER_WEEKLY_PLAN_ID) {
                return createErrorResponse(res, 503, 'PAYMENT_NOT_CONFIGURED',
                    'Weekly subscription is not configured');
            }

            if (planId && planId !== ER_WEEKLY_PLAN) {
                return createErrorResponse(res, 400, 'UNKNOWN_PLAN',
                    'Invalid plan ID specified');
            }

            const email = String(customerEmail || "").trim();
            try {
                validateInput(email, 'string', {
                    type: 'email',
                    maxLength: SECURITY_CONFIG.validation.maxEmailLength
                });
            } catch (validationError) {
                return createErrorResponse(res, 400, 'INVALID_CUSTOMER_EMAIL',
                    validationError.message);
            }

            /* Duplicate-subscription prevention: reuse the existing
             * record instead of creating a second billing record. */
            let sub = findWeeklySubscriptionByEmail(email);
            if (sub && (sub.status === "ACTIVE" || sub.status === "PENDING" || sub.status === "APPROVAL_PENDING")) {
                const view = weeklyStatusFor(sub);
                return res.json({
                    success: true,
                    alreadySubscribed: true,
                    subscriptionId: sub.subscriptionId,
                    status: view.status,
                    active: view.active,
                    plan: ER_WEEKLY_PLAN,
                    amount: ER_WEEKLY_AMOUNT,
                    currency: PAYPAL_CURRENCY
                });
            }

            const accessToken = await getPayPalToken();
            if (!accessToken) {
                return createErrorResponse(res, 502, 'GATEWAY_AUTH_FAILED',
                    'Payment gateway authentication failed');
            }

            /* Verify the plan exists server-side before exposing it. */
            const planCheck = await paypalRequest(accessToken, "GET",
                `/v1/billing/plans/${encodeURIComponent(ER_WEEKLY_PLAN_ID)}`);
            if (!planCheck.ok || !planCheck.data || planCheck.data.status !== "ACTIVE") {
                console.error("[WEBZONEBW] Weekly PayPal plan missing/inactive:", planCheck.status);
                return createErrorResponse(res, 503, 'PLAN_NOT_AVAILABLE',
                    'Weekly subscription plan is not available');
            }

            const nowIso = new Date().toISOString();
            if (!sub) {
                sub = {
                    subscriptionId: generateSubscriptionId(),
                    email: email,
                    plan: ER_WEEKLY_PLAN,
                    amount: ER_WEEKLY_AMOUNT,
                    currency: PAYPAL_CURRENCY,
                    status: "PENDING",
                    createdAt: nowIso,
                    paypalSubscriptionId: null,
                    lastPaidThrough: null,
                    licenseKey: null
                };
                upsertWeeklySubscription(sub);
            }

            res.json({
                success: true,
                subscriptionId: sub.subscriptionId,
                paypalPlanId: ER_WEEKLY_PLAN_ID,
                clientId: PAYPAL_CLIENT_ID,
                mode: PAYPAL_MODE,
                plan: ER_WEEKLY_PLAN,
                amount: ER_WEEKLY_AMOUNT,
                currency: PAYPAL_CURRENCY,
                billingInterval: ER_STUDIO_PREMIUM_WEEKLY.billingInterval
            });
        } catch (error) {
            createErrorResponse(res, 500, 'PAYMENT_INIT_FAILED',
                'Subscription initialization failed', { error: error.message });
        }
    });

    /*
     * Client reports the PayPal subscription id after buyer approval;
     * the server then verifies the subscription state directly with
     * PayPal before anything unlocks.
     */
    router.post("/api/paypal/verify-subscription", async (req, res) => {
        try {
            const { subscriptionId, paypalSubscriptionId, email } = req.body || {};

            if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
                return createErrorResponse(res, 503, 'PAYMENT_NOT_CONFIGURED',
                    'Payment system is not configured');
            }
            if (!subscriptionId && !paypalSubscriptionId) {
                return createErrorResponse(res, 400, 'SUBSCRIPTION_ID_REQUIRED',
                    'Subscription id is required');
            }

            const sub = subscriptionId
                ? licenseStore.subscriptions.get(String(subscriptionId))
                : Array.from(licenseStore.subscriptions.values()).find((s) =>
                    s.paypalSubscriptionId === String(paypalSubscriptionId));

            if (!sub) {
                return res.status(404).json({ success: false, error: "SUBSCRIPTION_NOT_FOUND" });
            }

            if (email && String(email).toLowerCase() !== String(sub.email).toLowerCase()) {
                return res.status(403).json({ success: false, error: "EMAIL_MISMATCH" });
            }

            if (!sub.paypalSubscriptionId) {
                sub.paypalSubscriptionId = String(paypalSubscriptionId || "");
            }
            if (!sub.paypalSubscriptionId) {
                return createErrorResponse(res, 400, 'PAYPAL_SUBSCRIPTION_ID_REQUIRED',
                    'PayPal subscription id is required');
            }

            const accessToken = await getPayPalToken();
            if (!accessToken) {
                return createErrorResponse(res, 502, 'GATEWAY_AUTH_FAILED',
                    'Payment gateway authentication failed');
            }

            const check = await paypalRequest(accessToken, "GET",
                `/v1/billing/subscriptions/${encodeURIComponent(sub.paypalSubscriptionId)}`);
            if (!check.ok || !check.data) {
                return createErrorResponse(res, 502, 'GATEWAY_VERIFY_FAILED',
                    'Could not verify subscription with PayPal');
            }

            const paypalStatus = check.data.status;
            const billingInfo = check.data.billing_info || {};
            const nextBilling = billingInfo.next_billing_time || null;
            const lastPayment = billingInfo.last_payment || null;

            if (paypalStatus === "ACTIVE" && lastPayment) {
                sub.status = "ACTIVE";
                sub.lastPaidThrough = nextBilling ||
                    nextWeeklyExpiry(new Date(lastPayment.time || new Date().toISOString()));
                sub.paypalStatus = paypalStatus;
                sub.updatedAt = new Date().toISOString();
                const licenseKey = issueWeeklyLicense(sub);
                upsertWeeklySubscription(sub);

                return res.json({
                    success: true,
                    active: true,
                    status: "active",
                    plan: ER_WEEKLY_PLAN,
                    licenseKey: licenseKey,
                    email: sub.email,
                    renewsAt: sub.lastPaidThrough
                });
            }

            if (paypalStatus === "APPROVAL_PENDING") {
                sub.status = "PENDING";
                sub.updatedAt = new Date().toISOString();
                upsertWeeklySubscription(sub);
                return res.json({
                    success: true,
                    active: false,
                    status: "pending",
                    plan: ER_WEEKLY_PLAN,
                    message: "Subscription approval pending with PayPal."
                });
            }

            sub.status = paypalStatus === "CANCELLED" ? "CANCELLED" :
                paypalStatus === "SUSPENDED" ? "SUSPENDED" :
                paypalStatus === "EXPIRED" ? "EXPIRED" : "FAILED";
            sub.updatedAt = new Date().toISOString();
            upsertWeeklySubscription(sub);

            return res.json({
                success: true,
                active: false,
                status: "inactive",
                paypalStatus: paypalStatus,
                plan: ER_WEEKLY_PLAN
            });
        } catch (error) {
            console.error("[WEBZONEBW] Subscription verification failed:", error);
            res.status(500).json({ success: false, error: "SUBSCRIPTION_VERIFY_FAILED" });
        }
    });

    /*
     * Authenticated status endpoint for the client UI: resolves the
     * caller's weekly subscription state (active/pending/cancelled/
     * expired/failed) purely server-side.
     */
    router.get("/api/subscription/status", async (req, res) => {
        try {
            const session = requireUserSession(req, res);
            if (!session) return;

            const email = String(session.userEmail || session.email || "").trim();
            const sub = findWeeklySubscriptionByEmail(email);
            const view = weeklyStatusFor(sub);

            /* Also surface a preserved one-time lifetime license if the
             * caller already owns one — it must never be downgraded. */
            let lifetimeLicense = null;
            for (const license of licenseStore.licenses.values()) {
                if (license.plan === ER_PREMIUM_PLAN &&
                    String(license.email || "").toLowerCase() === email.toLowerCase() &&
                    license.status === "ACTIVE" && isLicenseValid(license)) {
                    lifetimeLicense = true;
                    break;
                }
            }

            res.json({
                success: true,
                plan: sub ? sub.plan : null,
                status: view.status,
                active: view.active || !!lifetimeLicense,
                lifetimeLicense: !!lifetimeLicense,
                subscriptionId: sub ? sub.subscriptionId : null,
                renewsAt: sub && sub.lastPaidThrough ? sub.lastPaidThrough : null,
                amount: sub ? sub.amount : null,
                currency: sub ? sub.currency : PAYPAL_CURRENCY
            });
        } catch (error) {
            console.error("[WEBZONEBW] Subscription status error:", error);
            res.status(500).json({ success: false, error: "SUBSCRIPTION_STATUS_FAILED" });
        }
    });

    /* ------------------------------------------------------------ */

    router.post("/api/license/manual-activate", (req, res) => {
        const session = getUserSession(req);
        if (!session || session.role !== "admin") {
            return res.status(401).json({ success: false, error: "UNAUTHORIZED", message: "Admin authentication required" });
        }

        const { email, orderId } = req.body || {};

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ""))) {
            return res.status(400).json({ success: false, error: "INVALID_EMAIL" });
        }

        const id = String(orderId || `WZB-MANUAL-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`);

        const storedOrder = licenseStore.orders.get(id) || {
            orderId: id,
            email: String(email).trim(),
            plan: ER_PREMIUM_PLAN,
            amount: ER_PREMIUM_AMOUNT,
            status: "PAID",
            manual: true,
            createdAt: new Date().toISOString()
        };

        storedOrder.status = "PAID";
        storedOrder.paidAt = storedOrder.paidAt || new Date().toISOString();
        licenseStore.orders.set(id, storedOrder);

        const licenseKey = issueLicenseForOrder(storedOrder);

        res.json({ success: true, licenseKey: licenseKey, email: storedOrder.email, orderId: id });
    });

    /* ------------------------------------------------------------ */

    router.post("/api/license/activate", (req, res) => {
        try {
            const { orderId, email, promoKey } = req.body || {};

            // First check for promotional access (Halloween promotion takes priority)
            if (promoKey) {
                const promoValidation = validatePromoKey(promoKey);
                if (promoValidation.valid) {
                    return res.json({
                        success: true,
                        licenseKey: null,
                        status: "PROMO_ACCESS",
                        plan: "halloween-promo",
                        email: undefined,
                        hasPromoAccess: true,
                        promoFeatures: promoValidation.promo.allowedFeatures,
                        promoExpires: promoValidation.expires.toISOString()
                    });
                }
            }

            if (!orderId) {
                return res.status(400).json({ success: false, error: "ORDER_ID_REQUIRED" });
            }

            const storedOrder = licenseStore.orders.get(String(orderId));

            if (!storedOrder) {
                return res.status(404).json({ success: false, error: "ORDER_NOT_FOUND" });
            }

            if (email && storedOrder.email && String(email).toLowerCase() !== storedOrder.email.toLowerCase()) {
                return res.status(403).json({ success: false, error: "EMAIL_MISMATCH" });
            }

            /* Fail-closed: unpaid orders NEVER get a license. */
            if (!["PAID", "COMPLETED"].includes(storedOrder.status) || !storedOrder.licenseKey) {
                return res.status(402).json({
                    success: false,
                    error: "PAYMENT_NOT_VERIFIED - PayPal has not confirmed this payment. Premium stays locked."
                });
            }

            const license = licenseStore.licenses.get(storedOrder.licenseKey);

            res.json({
                success: true,
                licenseKey: storedOrder.licenseKey,
                status: license ? license.status : "ACTIVE",
                plan: ER_PREMIUM_PLAN,
                email: storedOrder.email,
                hasPromoAccess: false,
                promoActive: isHalloweenPromoActive()
            });
        } catch (error) {
            console.error("[WEBZONEBW] License activation failed:", error);
            res.status(500).json({ success: false, error: "ACTIVATION_FAILED" });
        }
    });

    /* ------------------------------------------------------------ */

    router.post("/api/license/verify", (req, res) => {
        const { licenseKey, promoKey } = req.body || {};

        let license = null;
        let validLicense = false;

        if (licenseKey) {
            license = licenseStore.licenses.get(String(licenseKey).trim().toUpperCase());
            if (license && license.status === "ACTIVE" && isLicenseValid(license)) {
                validLicense = true;
            }
        }

        let promoAccess = null;
        let validPromo = false;

        if (!validLicense && promoKey) {
            const promoValidation = validatePromoKey(promoKey);
            if (promoValidation.valid) {
                validPromo = true;
                promoAccess = {
                    promoKey: promoKey,
                    features: promoValidation.promo.allowedFeatures,
                    expires: promoValidation.expires.toISOString()
                };
            }
        }

        if (!validLicense && !validPromo) {
            return res.json({
                success: true,
                valid: false,
                status: "NOT_FOUND",
                hasPromoAccess: false,
                promoActive: isHalloweenPromoActive()
            });
        }

        if (validLicense && license) {
            license.lastVerifiedAt = new Date().toISOString();
            saveLicenseStore();
        }

        res.json({
            success: true,
            valid: validLicense || validPromo,
            status: validLicense ? license.status : "PROMO_ACCESS",
            plan: validLicense ? license.plan : "halloween-promo",
            email: validLicense ? license.email : undefined,
            licenseKey: validLicense ? license.licenseKey : undefined,
            expiresAt: validLicense ? license.expiresAt : undefined,
            hasPaidLicense: validLicense,
            hasPromoAccess: validPromo,
            promoAccess: promoAccess,
            promoActive: isHalloweenPromoActive()
        });
    });

    return {
        router,
        helpers: {
            getPayPalToken,
            paypalRequest,
            verifyPayPalWebhook,
            isLicenseValid
        },
        config: {
            PAYPAL_CLIENT_ID,
            PAYPAL_CLIENT_SECRET,
            PAYPAL_MODE,
            PAYPAL_CURRENCY,
            ER_PREMIUM_PLAN,
            ER_PREMIUM_AMOUNT,
            ER_PREMIUM_AMOUNT_USD,
            ER_WEEKLY_PLAN,
            ER_WEEKLY_AMOUNT,
            ER_WEEKLY_PLAN_ID,
            ORDER_EMAIL
        }
    };
}

module.exports = { createPayPalRouter };
