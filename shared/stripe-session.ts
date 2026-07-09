/**
 * Builds the Stripe Checkout Session parameters from a validated cart.
 * Shared by both server endpoints so the session config (shipping, custom
 * fields, metadata, redirect URLs) lives in exactly one place. Not imported by
 * the client — only the server endpoints touch Stripe.
 */
import type Stripe from 'stripe';
import type { CartComputation } from './checkout';
import { formatUsd } from './checkout';

/**
 * @param cart    result of computeCart() (already validated server-side)
 * @param origin  request origin, e.g. "https://exportamed.com" — used for the
 *                success/cancel redirect URLs so this is host-agnostic.
 */
export function buildCheckoutSessionParams(
  cart: CartComputation,
  origin: string,
): Stripe.Checkout.SessionCreateParams {
  const line_items: Stripe.Checkout.SessionCreateParams.LineItem[] = cart.lines.map(
    (line) => ({
      quantity: line.quantity,
      price_data: {
        currency: 'usd',
        unit_amount: line.unitAmountCents,
        product_data: {
          name: line.name,
          metadata: { sku: line.sku },
        },
      },
    }),
  );

  const shipping_options: Stripe.Checkout.SessionCreateParams.ShippingOption[] = [
    {
      shipping_rate_data: {
        type: 'fixed_amount',
        display_name: cart.shippingCents === 0 ? 'Free shipping' : 'Standard shipping',
        fixed_amount: { amount: cart.shippingCents, currency: 'usd' },
      },
    },
  ];

  // Stripe metadata values are strings, max 500 chars each. Keep the summary compact.
  const cartSummary = cart.lines
    .map((l) => `${l.quantity}x ${l.sku}`)
    .join(', ')
    .slice(0, 480);

  return {
    mode: 'payment',
    line_items,
    // US-only shipping address collection.
    shipping_address_collection: { allowed_countries: ['US'] },
    shipping_options,
    // Email is collected by Stripe Checkout automatically in payment mode.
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
      cart_summary: cartSummary,
      subtotal_usd: formatUsd(cart.subtotalCents),
      shipping_usd: formatUsd(cart.shippingCents),
      total_usd: formatUsd(cart.totalCents),
    },
    success_url: `${origin}/order/success`,
    cancel_url: `${origin}/order/cancelled`,
  };
}
