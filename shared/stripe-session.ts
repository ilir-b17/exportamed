/**
 * Builds the Stripe Checkout Session parameters from a validated cart.
 * Shared by both server endpoints so the session config (shipping, custom
 * fields, metadata, redirect URLs, per-item one-time vs recurring) lives in
 * exactly one place. Not imported by the client — only the endpoints touch Stripe.
 *
 * Mixed carts: when any line is monthly the session runs in `subscription` mode.
 * Monthly lines carry a recurring interval; one-time lines omit it and Stripe
 * bills them once on the first invoice.
 */
import type Stripe from 'stripe';
import type { CartComputation } from './checkout';
import { RECURRING_INTERVAL, formatUsd } from './checkout';

export function buildCheckoutSessionParams(
  cart: CartComputation,
  origin: string,
): Stripe.Checkout.SessionCreateParams {
  const subscriptionMode = cart.mode === 'subscription';

  const line_items: Stripe.Checkout.SessionCreateParams.LineItem[] = cart.lines.map(
    (line) => ({
      quantity: line.quantity,
      price_data: {
        currency: 'usd',
        unit_amount: line.unitAmountCents,
        product_data: {
          name: line.name,
          metadata: {
            sku: line.sku,
            order_type: line.orderType,
            ...(line.shape ? { shape: line.shape } : {}),
            ...(line.size ? { size: line.size } : {}),
            ...(line.grit ? { grit: line.grit } : {}),
          },
        },
        // Only monthly lines are recurring. One-time lines in a subscription
        // session are billed once on the first invoice.
        ...(line.orderType === 'monthly'
          ? { recurring: { interval: RECURRING_INTERVAL } }
          : {}),
      },
    }),
  );

  const orderType =
    cart.hasMonthly && cart.hasOneTime
      ? 'mixed'
      : cart.hasMonthly
        ? 'recurring_monthly'
        : 'one_time';

  // Stripe metadata values are strings, max 500 chars each. Keep it compact.
  const cartSummary = cart.lines
    .map(
      (l) =>
        `${l.quantity}x ${l.sku}${l.shape ? '/' + l.shape : ''}${l.size ? '/' + l.size : ''}${l.grit ? '/' + l.grit : ''}` +
        `(${l.orderType === 'monthly' ? 'mo' : '1x'})`,
    )
    .join(', ')
    .slice(0, 480);

  const metadata: Stripe.MetadataParam = {
    order_type: orderType,
    cart_summary: cartSummary,
    due_today_usd: formatUsd(cart.dueTodayCents),
    recurring_monthly_usd: formatUsd(cart.recurringMonthlyCents),
    one_time_usd: formatUsd(cart.oneTimeSubtotalCents),
    shipping_usd: formatUsd(cart.shippingCents),
  };

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: subscriptionMode ? 'subscription' : 'payment',
    line_items,
    shipping_address_collection: { allowed_countries: ['US'] }, // US-only
    // Email is collected by Stripe Checkout automatically.
    custom_fields: [
      {
        key: 'clinicpo',
        label: { type: 'custom', custom: 'Clinic name / PO number' },
        type: 'text',
        optional: false,
      },
    ],
    metadata,
    success_url: `${origin}/order/success`,
    cancel_url: `${origin}/order/cancelled`,
  };

  if (subscriptionMode) {
    // Machine-readable snapshot of the monthly lines (sku/qty/unit cents).
    // The Stripe webhook reads this off renewal invoices to recreate the
    // order in Zoho Inventory each month. Stripe metadata caps values at
    // 500 chars; compact keys keep 8 lines well under that.
    const monthlyCart = JSON.stringify(
      cart.lines
        .filter((l) => l.orderType === 'monthly')
        .map((l) => ({ s: l.sku, q: l.quantity, u: l.unitAmountCents })),
    );

    // Any monthly item => whole order ships free, so no shipping line is needed.
    params.subscription_data = {
      metadata: {
        order_type: orderType,
        cart_summary: cartSummary,
        ...(monthlyCart.length <= 500 ? { monthly_cart: monthlyCart } : {}),
      },
    };
  } else {
    // All one-time: attach the computed flat/free shipping rate.
    params.shipping_options = [
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: cart.shippingCents === 0 ? 'Free shipping' : 'Standard shipping',
          fixed_amount: { amount: cart.shippingCents, currency: 'usd' },
        },
      },
    ];
  }

  return params;
}
