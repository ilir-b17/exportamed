/**
 * Shared checkout logic — the SINGLE source of truth for prices, variants,
 * shipping, and recurring-order rules.
 *
 * Imported by:
 *  - the client (src/OrderPage.tsx) to render products and the live cart total,
 *  - the Cloudflare Pages Function (functions/api/create-checkout-session.ts), and
 *  - the local Express route (server.ts).
 *
 * The two server endpoints NEVER trust prices, variants, or discounts sent by
 * the browser — they re-run computeCart() against products.json here and build
 * the Stripe session from the result. This module intentionally has no Stripe /
 * server dependency so the client can import it too.
 */
import catalog from '../products.json';

export type Tier = 'value' | 'premium';

export interface OrderProduct {
  sku: string;
  name: string;
  category: string;
  description: string;
  packSize: string;
  /** USD dollars per pack (placeholder pricing). */
  pricePerPack: number;
  tier: Tier;
  image: string;
  /** Selectable shapes, if the product has them (e.g. bur head geometry). */
  shapes?: string[];
  /** Selectable sizes, if the product has them (e.g. ISO diameter / grit). */
  sizes?: string[];
  active: boolean;
}

/** Whether the loaded catalog is still placeholder/sample data. */
export const IS_PLACEHOLDER_CATALOG: boolean = catalog.placeholder === true;

/** Active products only, in catalog order. */
export const PRODUCTS: OrderProduct[] = (catalog.products as OrderProduct[]).filter(
  (p) => p.active,
);

/** Distinct categories, in first-seen order — used for the filter chips. */
export const CATEGORIES: string[] = PRODUCTS.reduce<string[]>((acc, p) => {
  if (!acc.includes(p.category)) acc.push(p.category);
  return acc;
}, []);

/** Free shipping at or above this subtotal for one-time orders. */
export const FREE_SHIPPING_THRESHOLD_CENTS = 15000; // $150.00
export const FLAT_SHIPPING_CENTS = 800; // $8.00

/** Recurring (monthly) orders: standing discount + always-free shipping. */
export const RECURRING_DISCOUNT_PCT = 10;
export const RECURRING_INTERVAL = 'month' as const;

/** Guard against absurd quantities in a single line. */
export const MAX_QUANTITY_PER_LINE = 999;

export interface CartInput {
  sku: string;
  quantity: number;
  shape?: string;
  size?: string;
}

export interface ValidatedLine {
  sku: string;
  /** Display name including the chosen variant, e.g. "Diamond Burs — Round / ISO 012". */
  name: string;
  shape?: string;
  size?: string;
  unitAmountCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface ComputeOptions {
  /** When true, apply the recurring discount and free shipping. */
  recurring?: boolean;
}

export interface CartComputation {
  lines: ValidatedLine[];
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  recurring: boolean;
  discountPct: number;
  /** Set when the cart is invalid; server endpoints return 400 in that case. */
  error?: string;
}

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function computeShippingCents(subtotalCents: number, recurring: boolean): number {
  if (recurring) return 0; // recurring orders always ship free
  return subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;
}

/** How much more is needed to reach free shipping (0 once qualified). */
export function amountToFreeShippingCents(subtotalCents: number): number {
  return Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents);
}

/** Per-pack price for a product, after the recurring discount when applicable. */
export function unitAmountCentsFor(product: OrderProduct, recurring: boolean): number {
  const base = toCents(product.pricePerPack);
  if (!recurring) return base;
  return Math.round((base * (100 - RECURRING_DISCOUNT_PCT)) / 100);
}

function variantLabel(shape?: string, size?: string): string {
  return [shape, size].filter(Boolean).join(' / ');
}

/**
 * Validate a cart against the catalog and compute totals.
 * Pure and runtime-agnostic — safe on Node, Workers, and the browser.
 */
export function computeCart(items: CartInput[], opts: ComputeOptions = {}): CartComputation {
  const recurring = opts.recurring ?? false;
  const discountPct = recurring ? RECURRING_DISCOUNT_PCT : 0;

  const empty: CartComputation = {
    lines: [],
    subtotalCents: 0,
    shippingCents: 0,
    totalCents: 0,
    recurring,
    discountPct,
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

    // Validate variants against the catalog (never trust the client).
    let shape: string | undefined;
    let size: string | undefined;
    if (product.shapes && product.shapes.length > 0) {
      if (!item.shape || !product.shapes.includes(item.shape)) {
        return { ...empty, error: `Please select a valid shape for ${product.name}.` };
      }
      shape = item.shape;
    }
    if (product.sizes && product.sizes.length > 0) {
      if (!item.size || !product.sizes.includes(item.size)) {
        return { ...empty, error: `Please select a valid size for ${product.name}.` };
      }
      size = item.size;
    }

    const unitAmountCents = unitAmountCentsFor(product, recurring);
    const lineTotalCents = unitAmountCents * quantity;
    subtotalCents += lineTotalCents;

    const label = variantLabel(shape, size);
    lines.push({
      sku: product.sku,
      name: label ? `${product.name} — ${label}` : product.name,
      shape,
      size,
      unitAmountCents,
      quantity,
      lineTotalCents,
    });
  }

  const shippingCents = computeShippingCents(subtotalCents, recurring);
  return {
    lines,
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
    recurring,
    discountPct,
  };
}

/** Format a cent amount as a USD string, e.g. 4200 -> "$42.00". */
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
