/**
 * Builds the Stripe Checkout Session parameters from a validated cart.
 * Shared by both server endpoints so the session config (shipping, custom
 * fields, metadata, redirect URLs, one-time vs recurring) lives in exactly one
 * place. Not imported by the client — only the server endpoints touch Stripe.
 */
import type Stripe from 'stripe';
import type { CartComputation } from './checkout';
import { RECURRING_INTERVAL, formatUsd } from './checkout';

/**
 * @param cart    result of computeCart() (already validated server-side)
 * @param origin  request origin, e.g. "https://exportamed.com" — used for the
 *                success/cancel redirect URLs so this is host-agnostic.
 */
export function buildCheckoutSessionParams(
  cart: CartComputation,
  origin: string,
): Stripe.Checkout.SessionCreateParams {
  const recurring = cart.recurring;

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
            ...(line.shape ? { shape: line.shape } : {}),
            ...(line.size ? { size: line.size } : {}),
          },
        },
        // A recurring interval turns each line into a subscription item.
        ...(recurring ? { recurring: { interval: RECURRING_INTERVAL } } : {}),
      },
    }),
  );

  // Stripe metadata values are strings, max 500 chars each. Keep it compact.
  const cartSummary = cart.lines
    .map((l) => `${l.quantity}x ${l.sku}${l.shape ? '/' + l.shape : ''}${l.size ? '/' + l.size : ''}`)
    .join(', ')
    .slice(0, 480);

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: recurring ? 'subscription' : 'payment',
    line_items,
    // US-only shipping address collection (both order types).
    shipping_address_collection: { allowed_countries: ['US'] },
    // Email is collected by Stripe Checkout automatically.
    // Extra required custom field for B2B ordering.
    custom_fields: [
      {
        key: 'clinicpo',
        label: { type: 'custom', custom: 'Clinic name / PO number' },
        type: 'text',
        optional: false,
      },
    ],
    metadata: {
      order_type: recurring ? 'recurring_monthly' : 'one_time',
      discount_pct: String(cart.discountPct),
      cart_summary: cartSummary,
      subtotal_usd: formatUsd(cart.subtotalCents),
      shipping_usd: formatUsd(cart.shippingCents),
      total_usd: formatUsd(cart.totalCents),
    },
    success_url: `${origin}/order/success`,
    cancel_url: `${origin}/order/cancelled`,
  };

  if (recurring) {
    // Recurring orders always ship free, so no shipping line is needed.
    // Mirror the session metadata onto the subscription for dashboard visibility.
    params.subscription_data = {
      metadata: {
        order_type: 'recurring_monthly',
        cart_summary: cartSummary,
      },
    };
  } else {
    // One-time orders: attach the computed flat/free shipping rate.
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
