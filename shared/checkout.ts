/**
 * Shared checkout logic — the SINGLE source of truth for prices, variants,
 * shipping, and per-item recurring rules.
 *
 * Imported by:
 *  - the client (src/OrderPage.tsx) to render products and the live cart total,
 *  - the Cloudflare Pages Function (functions/api/create-checkout-session.ts), and
 *  - the local Express route (server.ts).
 *
 * The two server endpoints NEVER trust prices, variants, order types, or
 * discounts sent by the browser — they re-run computeCart() against
 * products.json here and build the Stripe session from the result. This module
 * intentionally has no Stripe / server dependency so the client can import it.
 *
 * A cart can MIX one-time and monthly items. When any monthly item is present
 * the whole order goes through Stripe in `subscription` mode; one-time items are
 * billed once on the first invoice, monthly items renew each month.
 */
import catalog from '../products.json';

export type Tier = 'value' | 'premium';
export type OrderType = 'one-time' | 'monthly';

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
  shapes?: string[];
  sizes?: string[];
  grits?: string[];
  active: boolean;
}

/** Whether the loaded catalog is still placeholder/sample data. */
export const IS_PLACEHOLDER_CATALOG: boolean = catalog.placeholder === true;

/**
 * All catalog products, in catalog order — including inactive ones, which the
 * storefront renders as "Out of stock — available Q4 2026". computeCart()
 * refuses to sell inactive products, so both server endpoints stay safe.
 */
export const PRODUCTS: OrderProduct[] = catalog.products as OrderProduct[];

/** Distinct categories, in first-seen order — used for the filter chips. */
export const CATEGORIES: string[] = PRODUCTS.reduce<string[]>((acc, p) => {
  if (!acc.includes(p.category)) acc.push(p.category);
  return acc;
}, []);

/** Free shipping at or above this subtotal for one-time orders. */
export const FREE_SHIPPING_THRESHOLD_CENTS = 15000; // $150.00
export const FLAT_SHIPPING_CENTS = 800; // $8.00

/** Monthly items: standing discount, and any monthly item makes the order ship free. */
export const RECURRING_DISCOUNT_PCT = 10;
export const RECURRING_INTERVAL = 'month' as const;

/** Guard against absurd quantities in a single line. */
export const MAX_QUANTITY_PER_LINE = 999;

export interface CartInput {
  sku: string;
  quantity: number;
  shape?: string;
  size?: string;
  grit?: string;
  orderType: OrderType;
}

export interface ValidatedLine {
  sku: string;
  /** Display name including the chosen variant. */
  name: string;
  shape?: string;
  size?: string;
  grit?: string;
  orderType: OrderType;
  unitAmountCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface CartComputation {
  lines: ValidatedLine[];
  hasMonthly: boolean;
  hasOneTime: boolean;
  /** Stripe Checkout mode required for this cart. */
  mode: 'payment' | 'subscription';
  /** Sum of monthly lines (already discounted). Renews each month. */
  monthlySubtotalCents: number;
  /** Sum of one-time lines (full price). Charged once. */
  oneTimeSubtotalCents: number;
  shippingCents: number;
  /** First payment: one-time items + first month of monthly items + shipping. */
  dueTodayCents: number;
  /** What recurs every month after the first payment (monthly items only). */
  recurringMonthlyCents: number;
  /** Set when the cart is invalid; server endpoints return 400 in that case. */
  error?: string;
}

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/** Per-pack price for a product, after the monthly discount when applicable. */
export function unitAmountCentsFor(product: OrderProduct, orderType: OrderType): number {
  const base = toCents(product.pricePerPack);
  if (orderType !== 'monthly') return base;
  return Math.round((base * (100 - RECURRING_DISCOUNT_PCT)) / 100);
}

/** How much more of one-time spend is needed to reach free shipping. */
export function amountToFreeShippingCents(oneTimeSubtotalCents: number): number {
  return Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - oneTimeSubtotalCents);
}

function variantLabel(shape?: string, size?: string, grit?: string): string {
  return [shape, size, grit].filter(Boolean).join(' / ');
}

/**
 * Validate a cart against the catalog and compute totals.
 * Pure and runtime-agnostic — safe on Node, Workers, and the browser.
 */
export function computeCart(items: CartInput[], stockMap?: Record<string, number>): CartComputation {
  const empty: CartComputation = {
    lines: [],
    hasMonthly: false,
    hasOneTime: false,
    mode: 'payment',
    monthlySubtotalCents: 0,
    oneTimeSubtotalCents: 0,
    shippingCents: 0,
    dueTodayCents: 0,
    recurringMonthlyCents: 0,
  };

  if (!Array.isArray(items) || items.length === 0) {
    return { ...empty, error: 'Your cart is empty.' };
  }

  const lines: ValidatedLine[] = [];
  let monthlySubtotalCents = 0;
  let oneTimeSubtotalCents = 0;

  for (const item of items) {
    const sku = item?.sku;
    const quantity = Math.floor(Number(item?.quantity));
    const orderType: OrderType = item?.orderType === 'monthly' ? 'monthly' : 'one-time';

    if (item?.orderType !== 'monthly' && item?.orderType !== 'one-time') {
      return { ...empty, error: `Missing order type for ${sku ?? 'an item'}.` };
    }
    if (!sku || typeof sku !== 'string') {
      return { ...empty, error: 'Cart contains an item with no SKU.' };
    }
    
    if (stockMap && stockMap[sku] !== undefined) {
      if (quantity > stockMap[sku]) {
        return { ...empty, error: `Insufficient stock for SKU ${sku}. Available: ${stockMap[sku]}.` };
      }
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
    if (!product.active) {
      return { ...empty, error: `${product.name} is not yet available to order.` };
    }

    // Validate variants against the catalog (never trust the client).
    let shape: string | undefined;
    let size: string | undefined;
    let grit: string | undefined;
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
    if (product.grits && product.grits.length > 0) {
      if (!item.grit || !product.grits.includes(item.grit)) {
        return { ...empty, error: `Please select a valid grit for ${product.name}.` };
      }
      grit = item.grit;
    }

    const unitAmountCents = unitAmountCentsFor(product, orderType);
    const lineTotalCents = unitAmountCents * quantity;
    if (orderType === 'monthly') monthlySubtotalCents += lineTotalCents;
    else oneTimeSubtotalCents += lineTotalCents;

    const label = variantLabel(shape, size, grit);
    lines.push({
      sku: product.sku,
      name: label ? `${product.name} (${label})` : product.name,
      shape,
      size,
      grit,
      orderType,
      unitAmountCents,
      quantity,
      lineTotalCents,
    });
  }

  const hasMonthly = monthlySubtotalCents > 0;
  const hasOneTime = oneTimeSubtotalCents > 0;
  // Any monthly item makes the whole order ship free; otherwise apply the
  // one-time threshold.
  const shippingCents = hasMonthly
    ? 0
    : oneTimeSubtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS
      ? 0
      : FLAT_SHIPPING_CENTS;

  return {
    lines,
    hasMonthly,
    hasOneTime,
    mode: hasMonthly ? 'subscription' : 'payment',
    monthlySubtotalCents,
    oneTimeSubtotalCents,
    shippingCents,
    dueTodayCents: oneTimeSubtotalCents + monthlySubtotalCents + shippingCents,
    recurringMonthlyCents: monthlySubtotalCents,
  };
}

/** Format a cent amount as a USD string, e.g. 4200 -> "$42.00". */
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
