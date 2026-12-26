/* ============================================================
 * WEBZONEBW ER STUDIO — AUTHORITATIVE PRICING CONFIGURATION
 * ------------------------------------------------------------
 * Single source of truth for every ER Studio product price,
 * currency, and billing interval. All pages, server routes and
 * client scripts MUST read from this module — no hardcoded
 * prices elsewhere.
 *
 * Two distinct products coexist by design:
 *
 * 1. ER_STUDIO_PREMIUM_LIFETIME  — the pre-existing $5.99 USD
 *    one-time purchase. Existing purchasers' entitlements are
 *    preserved exactly as issued (no expiry, no re-billing).
 *
 * 2. ER_STUDIO_PREMIUM_WEEKLY — the NEW $5.99 USD per week
 *    recurring PayPal subscription. This is a separate PayPal
 *    product/plan; it never replaces or converts a one-time
 *    purchase.
 * ============================================================ */

"use strict";

const ER_STUDIO_PREMIUM_LIFETIME = Object.freeze({
    id: "er-studio-premium",
    label: "ER Studio Premium — Lifetime",
    amount: 5.99,
    amountUsd: 5.99,
    currency: "USD",
    billingType: "one-time",
    billingInterval: null,
    displayPrice: "$5.99",
    displayPriceFull: "$5.99 one-time",
    ctaText: "View $5.99 Offer"
});

const ER_STUDIO_PREMIUM_WEEKLY = Object.freeze({
    id: "er-studio-premium-weekly",
    label: "ER Studio Premium — Weekly Subscription",
    amount: 5.99,
    amountUsd: 5.99,
    currency: "USD",
    billingType: "recurring-subscription",
    billingInterval: "weekly",
    billingPeriodDays: 7,
    displayPrice: "$5.99/week",
    displayPriceFull: "$5.99 per week",
    ctaText: "Subscribe for $5.99 per week"
});

const PRICING = Object.freeze({
    products: Object.freeze({
        [ER_STUDIO_PREMIUM_LIFETIME.id]: ER_STUDIO_PREMIUM_LIFETIME,
        [ER_STUDIO_PREMIUM_WEEKLY.id]: ER_STUDIO_PREMIUM_WEEKLY
    }),
    defaultProductId: ER_STUDIO_PREMIUM_WEEKLY.id,
    currency: "USD"
});

function getProduct(id) {
    return PRICING.products[id] || null;
}

function getWeeklyProduct() {
    return ER_STUDIO_PREMIUM_WEEKLY;
}

function getLifetimeProduct() {
    return ER_STUDIO_PREMIUM_LIFETIME;
}

module.exports = {
    PRICING,
    ER_STUDIO_PREMIUM_LIFETIME,
    ER_STUDIO_PREMIUM_WEEKLY,
    getProduct,
    getWeeklyProduct,
    getLifetimeProduct
};
