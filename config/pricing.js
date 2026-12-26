/* ============================================================
 * WEBZONEBW ER STUDIO — AUTHORITATIVE PRICING CONFIGURATION
 * ------------------------------------------------------------
 * Single source of truth for every ER Studio product price,
 * currency, and billing interval. All pages, server routes and
 * client scripts MUST read from this module — no hardcoded
 * prices elsewhere.
 *
 * One product exists by design:
 *
 * ER_STUDIO_PREMIUM_WEEKLY — the $5.99 USD per week recurring
 * PayPal subscription.
 *
 * ============================================================ */

"use strict";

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

module.exports = {
    PRICING,
    ER_STUDIO_PREMIUM_WEEKLY,
    getProduct,
    getWeeklyProduct
};
