/**
 * Shared checkout logic — the SINGLE source of truth for prices and shipping.
 *
 * Imported by:
 *  - the client (src/OrderPage.tsx) to render products and the live cart total,
 *  - the Cloudflare Pages Function (functions/api/create-checkout-session.ts), and
 *  - the local Express route (server.ts).
 *
 * The two server endpoints NEVER trust prices sent by the browser — they re-run
 * computeCart() against products.json here and build the Stripe session from the
 * result. This module intentionally has no Stripe / server dependency so the
 * client can import it too.
 */
import catalog from '../products.json';

export type Tier = 'value' | 'premium';

export interface OrderProduct {
  sku: string;
  name: string;
  description: string;
  packSize: string;
  /** USD dollars per pack (placeholder pricing). */
  pricePerPack: number;
  tier: Tier;
  active: boolean;
}

/** Whether the loaded catalog is still placeholder/sample data. */
export const IS_PLACEHOLDER_CATALOG: boolean = catalog.placeholder === true;

/** Active products only, in catalog order. */
export const PRODUCTS: OrderProduct[] = (catalog.products as OrderProduct[]).filter(
  (p) => p.active,
);

/** Free shipping at or above this subtotal; otherwise a flat rate applies. */
export const FREE_SHIPPING_THRESHOLD_CENTS = 15000; // $150.00
export const FLAT_SHIPPING_CENTS = 800; // $8.00

/** Guard against absurd quantities in a single line. */
export const MAX_QUANTITY_PER_LINE = 999;

export interface CartInput {
  sku: string;
  quantity: number;
}

export interface ValidatedLine {
  sku: string;
  name: string;
  unitAmountCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface CartComputation {
  lines: ValidatedLine[];
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  /** Set when the cart is invalid; server endpoints return 400 in that case. */
  error?: string;
}

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function computeShippingCents(subtotalCents: number): number {
  return subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;
}

/** How much more is needed to reach free shipping (0 once qualified). */
export function amountToFreeShippingCents(subtotalCents: number): number {
  return Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents);
}

/**
 * Validate a cart against the catalog and compute totals.
 * Pure and runtime-agnostic — safe on Node, Workers, and the browser.
 */
export function computeCart(items: CartInput[]): CartComputation {
  const empty: CartComputation = {
    lines: [],
    subtotalCents: 0,
    shippingCents: 0,
    totalCents: 0,
  };

  if (!Array.isArray(items) || items.length === 0) {
    return { ...empty, error: 'Your cart is empty.' };
  }

  const lines: ValidatedLine[] = [];
  let subtotalCents = 0;

  for (const item of items) {
    const sku = item?.sku;
    const quantity = Math.floor(Number(item?.quantity));

    if (!sku || typeof sku !== 'string') {
      return { ...empty, error: 'Cart contains an item with no SKU.' };
    }
    if (!Number.isFinite(quantity) || quantity < 1) {
      return { ...empty, error: `Invalid quantity for ${sku}.` };
    }
    if (quantity > MAX_QUANTITY_PER_LINE) {
      return {
        ...empty,
        error: `Quantity for ${sku} exceeds the ${MAX_QUANTITY_PER_LINE}-pack per-line limit.`,
      };
    }

    const product = PRODUCTS.find((p) => p.sku === sku);
    if (!product) {
      return { ...empty, error: `Unknown or unavailable SKU: ${sku}.` };
    }

    const unitAmountCents = toCents(product.pricePerPack);
    const lineTotalCents = unitAmountCents * quantity;
    subtotalCents += lineTotalCents;

    lines.push({
      sku: product.sku,
      name: product.name,
      unitAmountCents,
      quantity,
      lineTotalCents,
    });
  }

  const shippingCents = computeShippingCents(subtotalCents);
  return {
    lines,
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
  };
}

/** Format a cent amount as a USD string, e.g. 4200 -> "$42.00". */
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
