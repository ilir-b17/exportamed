/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeft,
  Minus,
  Plus,
  Trash2,
  ShoppingCart,
  Search,
  X,
  Info,
  ShieldCheck,
  Loader2,
  Repeat,
  Check,
} from 'lucide-react';
import {
  PRODUCTS,
  CATEGORIES,
  IS_PLACEHOLDER_CATALOG,
  MAX_QUANTITY_PER_LINE,
  RECURRING_DISCOUNT_PCT,
  computeCart,
  amountToFreeShippingCents,
  unitAmountCentsFor,
  toCents,
  formatUsd,
  type OrderProduct,
  type OrderType,
  type CartInput,
} from '../shared/checkout';
import type { Page } from './App';

interface CartLine {
  sku: string;
  shape?: string;
  size?: string;
  grit?: string;
  orderType: OrderType;
  quantity: number;
}

// A line is uniquely identified by product + variant + order type, so the same
// bur can sit in the cart once as monthly and once as one-time.
const lineKey = (l: { sku: string; shape?: string; size?: string; grit?: string; orderType: OrderType }) =>
  `${l.sku}|${l.shape ?? ''}|${l.size ?? ''}|${l.grit ?? ''}|${l.orderType}`;

const TIER_BADGE: Record<string, string> = {
  value: 'bg-slate-100 text-slate-600 border-slate-200',
  premium: 'bg-blue-50 text-blue-900 border-blue-100',
};

// ISO-standard grit band colors (labeling convention, not brand content).
const GRIT_DOT: Record<string, string> = {
  'Extra Fine': 'bg-yellow-400',
  'Fine': 'bg-red-500',
  'Medium': 'bg-blue-600',
  'Coarse': 'bg-green-600',
};

/** Monthly (default, nudged) vs one-time segmented control. */
function OrderTypeToggle({
  value,
  onChange,
  compact = false,
}: {
  value: OrderType;
  onChange: (v: OrderType) => void;
  compact?: boolean;
}) {
  const pad = compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]';
  const opts: { v: OrderType; label: string }[] = [
    { v: 'monthly', label: `Monthly −${RECURRING_DISCOUNT_PCT}%` },
    { v: 'one-time', label: 'One-time' },
  ];
  return (
    <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => onChange(o.v)}
          className={`${pad} font-bold rounded transition-all cursor-pointer border-none ${
            value === o.v
              ? 'bg-white text-blue-950 shadow-sm'
              : 'bg-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small selectable chips for a variant option (shape / size / grit). */
function OptionChips({
  label,
  options,
  value,
  onChange,
  dotClassFor,
}: {
  label: string;
  options: string[];
  value?: string;
  onChange: (v: string) => void;
  /** Optional colored indicator per option (used for ISO grit bands). */
  dotClassFor?: (opt: string) => string | undefined;
}) {
  return (
    <div>
      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const selected = opt === value;
          const dot = dotClassFor?.(opt);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChange(opt)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-all cursor-pointer ${
                selected
                  ? 'bg-blue-950 text-white border-blue-950 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
              }`}
            >
              {dot && <span className={`h-2 w-2 rounded-full shrink-0 ${dot}`} />}
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ProductCard({
  product,
  onAdd,
  onViewProduct,
  availableStock,
}: {
  product: OrderProduct;
  onAdd: (line: CartLine) => void;
  onViewProduct?: (product: OrderProduct) => void;
  availableStock?: number;
}) {
  const [shape, setShape] = useState<string | undefined>(product.shapes?.[0]);
  const [size, setSize] = useState<string | undefined>(product.sizes?.[0]);
  const [grit, setGrit] = useState<string | undefined>(product.grits?.[0]);
  const [orderType, setOrderType] = useState<OrderType>('monthly'); // default nudge
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  const maxQty = availableStock !== undefined ? Math.min(availableStock, MAX_QUANTITY_PER_LINE) : MAX_QUANTITY_PER_LINE;
  // Inactive products stay visible in the catalog but cannot be ordered.
  const isInactive = !product.active;
  const isOutOfStock = isInactive || availableStock === 0;

  const baseCents = toCents(product.pricePerPack);
  const unitCents = unitAmountCentsFor(product, orderType);
  const isMonthly = orderType === 'monthly';

  const add = () => {
    onAdd({ sku: product.sku, shape, size, grit, orderType, quantity: qty });
    setQty(1);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1400);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="relative aspect-[4/3] bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <img
          src={product.image}
          alt={product.name}
          className="w-full h-full object-contain p-5"
          referrerPolicy="no-referrer"
        />
        <span
          className={`absolute top-3 left-3 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
            TIER_BADGE[product.tier] ?? TIER_BADGE.value
          }`}
        >
          {product.tier}
        </span>
        {isInactive && (
          <span className="absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">
            Available Q4 2026
          </span>
        )}
      </div>

      <div className="p-5 flex flex-col gap-4 flex-grow">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-blue-900 block mb-1">
            {product.category}
          </span>
          <h3 className="text-base font-bold text-slate-900 leading-snug">{product.name}</h3>
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">{product.description}</p>
          <p className="mt-2 text-xs text-slate-400">
            {product.packSize} ·{' '}
            {isMonthly ? (
              <>
                <span className="font-semibold text-slate-800">{formatUsd(unitCents)}</span>
                <span className="text-emerald-700 font-semibold ml-1">/ pack monthly</span>
                <span className="text-slate-400 ml-1">· {formatUsd(baseCents)} one-time</span>
              </>
            ) : (
              <>
                <span className="font-semibold text-slate-800">{formatUsd(baseCents)}</span> / pack
              </>
            )}
          </p>
        </div>

        {(product.shapes?.length || product.sizes?.length || product.grits?.length) && (
          <div className="space-y-3">
            {product.shapes?.length ? (
              <OptionChips label="Shape" options={product.shapes} value={shape} onChange={setShape} />
            ) : null}
            {product.sizes?.length ? (
              <OptionChips label="Size" options={product.sizes} value={size} onChange={setSize} />
            ) : null}
            {product.grits?.length ? (
              <OptionChips
                label="Grit"
                options={product.grits}
                value={grit}
                onChange={setGrit}
                dotClassFor={(g) => GRIT_DOT[g]}
              />
            ) : null}
          </div>
        )}

        {/* Order type */}
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Delivery
          </span>
          <OrderTypeToggle value={orderType} onChange={setOrderType} />
        </div>

        {/* Quantity + add */}
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                disabled={qty <= 1}
                aria-label="Decrease quantity"
                className="h-10 w-9 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer border-none bg-transparent transition-colors"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={maxQty}
                value={qty}
                disabled={isOutOfStock}
                onChange={(e) =>
                  setQty(Math.max(1, Math.min(maxQty, parseInt(e.target.value, 10) || 1)))
                }
                aria-label="Quantity"
                className="w-10 h-10 text-center text-sm font-semibold text-slate-900 border-x border-slate-200 outline-none focus:bg-blue-50/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:opacity-40"
              />
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                disabled={qty >= maxQty || isOutOfStock}
                aria-label="Increase quantity"
                className="h-10 w-9 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer border-none bg-transparent transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={add}
              disabled={isOutOfStock}
              className={`flex-grow inline-flex items-center justify-center gap-1.5 rounded px-3 py-2.5 text-xs font-bold text-white shadow-sm transition-all cursor-pointer border-none ${
                justAdded ? 'bg-emerald-600' : (isOutOfStock ? 'bg-slate-400 cursor-not-allowed' : 'bg-blue-950 hover:bg-blue-900')
              }`}
            >
              {isInactive ? (
                'Out of stock — available Q4 2026'
              ) : isOutOfStock ? (
                'Out of Stock'
              ) : justAdded ? (
                <>
                  <Check className="h-4 w-4" /> Added
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" /> Add {isMonthly ? 'monthly' : 'one-time'}
                </>
              )}
            </button>
          </div>
          
          {!isInactive && !isOutOfStock && availableStock !== undefined && availableStock <= 10 && (
            <p className="text-[10px] font-bold text-amber-700 text-center mt-1">
              Only {availableStock} {availableStock === 1 ? 'pack' : 'packs'} in stock
            </p>
          )}
          
          {onViewProduct && (
            <button
              type="button"
              onClick={() => onViewProduct(product)}
              className="w-full inline-flex items-center justify-center rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold py-2 shadow-sm transition-all cursor-pointer mt-1"
            >
              Tech Sheet
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function OrderPage({
  navigateTo,
  initialQuery,
  onViewProduct,
}: {
  navigateTo: (page: Page) => void;
  initialQuery?: string;
  onViewProduct?: (product: OrderProduct) => void;
}) {
  // Cart lives only in this component's memory (no localStorage / sessionStorage).
  const [cart, setCart] = useState<CartLine[]>([]);
  const [query, setQuery] = useState(initialQuery ?? '');
  const [category, setCategory] = useState<string>('All');
  
  const [stockMap, setStockMap] = useState<Record<string, number> | null>(null);
  
  useEffect(() => {
    async function fetchInventory() {
      try {
        const res = await fetch('/api/inventory');
        if (res.ok) {
          const data = await res.json();
          setStockMap(data);
        } else {
          console.warn("Failed to fetch inventory", await res.text());
        }
      } catch (err) {
        console.warn("Failed to fetch inventory", err);
      }
    }
    fetchInventory();
  }, []);

  // Sync query when initialQuery prop changes (e.g., clicking "Order now" from Tech Sheet)
  useEffect(() => {
    if (initialQuery !== undefined) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Below lg the summary panel becomes a slide-up drawer opened from the
  // floating cart bar; on desktop it is always visible as the sidebar.
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const addToCart = (line: CartLine) => {
    setError(null);
    setCart((prev) => {
      const key = lineKey(line);
      const idx = prev.findIndex((l) => lineKey(l) === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(MAX_QUANTITY_PER_LINE, next[idx].quantity + line.quantity),
        };
        return next;
      }
      return [...prev, line];
    });
  };

  const setLineQty = (key: string, q: number) =>
    setCart((prev) =>
      prev.flatMap((l) =>
        lineKey(l) === key
          ? q <= 0
            ? []
            : [{ ...l, quantity: Math.min(MAX_QUANTITY_PER_LINE, q) }]
          : [l],
      ),
    );

  const removeLine = (key: string) => setCart((prev) => prev.filter((l) => lineKey(l) !== key));

  // Switch a line's order type, merging into an existing matching line if any.
  const setLineType = (key: string, orderType: OrderType) =>
    setCart((prev) => {
      const idx = prev.findIndex((l) => lineKey(l) === key);
      if (idx < 0) return prev;
      const moved = { ...prev[idx], orderType };
      const movedKey = lineKey(moved);
      const rest = prev.filter((_, i) => i !== idx);
      const dupIdx = rest.findIndex((l) => lineKey(l) === movedKey);
      if (dupIdx >= 0) {
        const next = [...rest];
        next[dupIdx] = {
          ...next[dupIdx],
          quantity: Math.min(MAX_QUANTITY_PER_LINE, next[dupIdx].quantity + moved.quantity),
        };
        return next;
      }
      // preserve position
      const next = [...prev];
      next[idx] = moved;
      return next;
    });

  const items: CartInput[] = useMemo(
    () => cart.map(({ sku, shape, size, grit, orderType, quantity }) => ({ sku, shape, size, grit, orderType, quantity })),
    [cart],
  );
  const hasItems = items.length > 0;
  const comp = useMemo(() => (hasItems ? computeCart(items, stockMap || undefined) : null), [items, hasItems, stockMap]);

  const monthlySavingsCents = useMemo(
    () =>
      cart.reduce((sum, l) => {
        if (l.orderType !== 'monthly') return sum;
        const p = PRODUCTS.find((x) => x.sku === l.sku);
        if (!p) return sum;
        return sum + (toCents(p.pricePerPack) - unitAmountCentsFor(p, 'monthly')) * l.quantity;
      }, 0),
    [cart],
  );

  const toFreeShipping = amountToFreeShippingCents(comp?.oneTimeSubtotalCents ?? 0);

  const filtered: OrderProduct[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PRODUCTS.filter((p) => {
      const inCat = category === 'All' || p.category === category;
      const haystack = [p.name, p.description, p.category, p.sku, ...(p.shapes ?? []), ...(p.sizes ?? [])]
        .join(' ')
        .toLowerCase();
      return inCat && (!q || haystack.includes(q));
    });
  }, [query, category]);

  async function handleCheckout() {
    if (!hasItems || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Could not start checkout. Please try again.');
      }
      window.location.href = data.url; // full-page redirect to Stripe-hosted Checkout
    } catch (e: any) {
      setError(e?.message || 'Could not start checkout. Please try again.');
      setSubmitting(false);
    }
  }

  const hasMonthly = comp?.hasMonthly ?? false;
  const hasOneTime = comp?.hasOneTime ?? false;

  // Close the drawer if the last item is removed, and lock page scroll behind it.
  useEffect(() => {
    if (!hasItems) setMobileCartOpen(false);
  }, [hasItems]);
  useEffect(() => {
    document.body.style.overflow = mobileCartOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileCartOpen]);

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="bg-white border-b border-slate-200 px-6 pt-[120px] pb-6 lg:px-8">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Direct Orders
            </h1>
            <p className="mt-1 text-sm text-slate-500 max-w-2xl">
              Configure your order and checkout securely. US shipping only.
            </p>
          </div>
          <button
            onClick={() => navigateTo('home')}
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 bg-transparent border-none cursor-pointer transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Home
          </button>
        </div>
      </section>

      <section className="py-10 sm:py-12">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          {IS_PLACEHOLDER_CATALOG && (
            <div className="mb-8 flex items-start gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-5 text-amber-900 shadow-sm">
              <Info className="h-6 w-6 shrink-0 mt-0.5" />
              <div className="text-sm leading-relaxed">
                <p className="font-bold text-base mb-1">Sample pricing — not final. Pre-orders open Q4 2026.</p>
                <p>
                  These are placeholder products for testing the ordering flow. The real catalog,
                  variants, and prices will follow supplier negotiation.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Catalog: search + filters + product grid */}
            <div className="lg:col-span-8">
              <div className="relative mb-4">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search products, shapes or sizes…"
                  className="block w-full pl-10 pr-10 py-3 text-sm bg-white rounded-lg border border-slate-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900 focus:border-transparent shadow-sm placeholder-slate-400 transition-all"
                />
                {query && (
                  <button
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 bg-transparent border-none cursor-pointer p-1"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2 mb-6">
                {['All', ...CATEGORIES].map((cat) => {
                  const selected = category === cat;
                  const count =
                    cat === 'All' ? PRODUCTS.length : PRODUCTS.filter((p) => p.category === cat).length;
                  return (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`px-3.5 py-2 text-xs font-bold rounded transition-all cursor-pointer border ${
                        selected
                          ? 'bg-blue-950 text-white border-blue-950 shadow-sm'
                          : 'bg-white text-slate-600 border-slate-200 hover:text-blue-950 hover:border-blue-400'
                      }`}
                    >
                      {cat} ({count})
                    </button>
                  );
                })}
              </div>

              {PRODUCTS.some((p) => p.grits?.length) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-6 text-[11px] font-semibold text-slate-500">
                  <span className="uppercase tracking-wider text-slate-400">Grit color code (ISO):</span>
                  {([['Extra Fine (XF)', 'bg-yellow-400'], ['Fine (F)', 'bg-red-500'], ['Medium (M)', 'bg-blue-600'], ['Coarse (C)', 'bg-green-600']] as const).map(([label, dot]) => (
                    <span key={label} className="inline-flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${dot}`} /> {label}
                    </span>
                  ))}
                </div>
              )}

              {filtered.length === 0 ? (
                <div className="text-center py-16 bg-white border border-slate-200 rounded-xl">
                  <Info className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                  <h3 className="text-base font-bold text-slate-900 mb-1">No matching products</h3>
                  <p className="text-sm text-slate-500 mb-5">Try a different search or category.</p>
                  <button
                    onClick={() => {
                      setQuery('');
                      setCategory('All');
                    }}
                    className="inline-flex items-center gap-2 rounded bg-blue-950 px-4 py-2 text-xs font-bold text-white hover:bg-blue-900 cursor-pointer border-none"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {filtered.map((product) => (
                    // Wrapper carries the list key (display:contents keeps the grid intact).
                    <div key={product.sku} className="contents">
                      <ProductCard product={product} onAdd={addToCart} onViewProduct={onViewProduct} availableStock={stockMap ? stockMap[product.sku] : undefined} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Backdrop behind the mobile cart drawer */}
            {mobileCartOpen && (
              <div
                className="fixed inset-0 z-[70] bg-slate-950/50 backdrop-blur-sm lg:hidden"
                onClick={() => setMobileCartOpen(false)}
                aria-hidden="true"
              />
            )}

            {/* Order summary: sticky sidebar on desktop, slide-up drawer below lg */}
            <div
              className={`lg:col-span-4 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-[80] max-lg:transition-transform max-lg:duration-300 max-lg:ease-out ${
                mobileCartOpen ? 'max-lg:translate-y-0' : 'max-lg:translate-y-full max-lg:pointer-events-none'
              }`}
            >
              <div
                className="lg:sticky lg:top-24 bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-5 max-lg:rounded-b-none max-lg:rounded-t-2xl max-lg:border-0 max-lg:shadow-2xl max-lg:max-h-[85vh] max-lg:overflow-y-auto"
                style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
                role="dialog"
                aria-label="Order summary"
              >
                {/* Grab handle (mobile only) */}
                <div className="lg:hidden flex justify-center -mt-2 mb-1">
                  <div className="h-1 w-10 rounded-full bg-slate-200" />
                </div>
                <div className="flex items-center gap-2 text-slate-900">
                  <ShoppingCart className="h-5 w-5 text-blue-950" />
                  <h2 className="text-lg font-bold">Order Summary</h2>
                  <button
                    onClick={() => setMobileCartOpen(false)}
                    aria-label="Close cart"
                    className="ml-auto lg:hidden p-2 -mr-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 bg-transparent border-none cursor-pointer transition-colors"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {hasItems ? (
                  <div className="space-y-3 border-b border-slate-100 pb-4">
                    {cart.map((l, idx) => {
                      const key = lineKey(l);
                      const product = PRODUCTS.find((p) => p.sku === l.sku)!;
                      const lineTotalCents =
                        comp?.lines[idx]?.lineTotalCents ??
                        unitAmountCentsFor(product, l.orderType) * l.quantity;
                      const variant = [l.shape, l.size, l.grit].filter(Boolean).join(' / ');
                      return (
                        <div key={key} className="flex gap-3">
                          <img
                            src={product.image}
                            alt=""
                            className="h-12 w-12 rounded object-contain bg-slate-50 border border-slate-100 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="flex-grow min-w-0">
                            <p className="text-xs font-bold text-slate-800 leading-snug truncate">
                              {product.name.split(' — ')[0]}
                            </p>
                            {variant && <p className="text-[11px] text-slate-500 truncate">{variant}</p>}
                            <div className="mt-1 flex items-center gap-2">
                              <div className="inline-flex items-center rounded border border-slate-200 overflow-hidden">
                                <button
                                  onClick={() => setLineQty(key, l.quantity - 1)}
                                  aria-label="Decrease"
                                  className="h-7 w-7 flex items-center justify-center text-slate-500 hover:bg-slate-50 cursor-pointer border-none bg-transparent"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-7 text-center text-xs font-semibold text-slate-900 tabular-nums">
                                  {l.quantity}
                                </span>
                                <button
                                  onClick={() => setLineQty(key, l.quantity + 1)}
                                  aria-label="Increase"
                                  className="h-7 w-7 flex items-center justify-center text-slate-500 hover:bg-slate-50 cursor-pointer border-none bg-transparent"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                              <button
                                onClick={() => removeLine(key)}
                                aria-label="Remove item"
                                className="text-slate-400 hover:text-red-600 cursor-pointer border-none bg-transparent p-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="mt-1.5">
                              <OrderTypeToggle
                                value={l.orderType}
                                onChange={(v) => setLineType(key, v)}
                                compact
                              />
                            </div>
                          </div>
                          <div className="text-xs font-bold text-slate-900 tabular-nums shrink-0 text-right">
                            {formatUsd(lineTotalCents)}
                            {l.orderType === 'monthly' && (
                              <span className="block text-[9px] font-semibold text-emerald-700">/mo</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 border-b border-slate-100 pb-4">
                    Your cart is empty. Add products to get started.
                  </p>
                )}

                {/* Totals */}
                <div className="space-y-2 text-sm">
                  {hasOneTime && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">
                        {hasMonthly ? 'One-time items' : 'Subtotal'}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatUsd(comp?.oneTimeSubtotalCents ?? 0)}
                      </span>
                    </div>
                  )}
                  {hasMonthly && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Monthly items (−{RECURRING_DISCOUNT_PCT}%)</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatUsd(comp?.monthlySubtotalCents ?? 0)}
                        <span className="text-xs font-semibold text-slate-400">/mo</span>
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Shipping</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {!hasItems ? '—' : (comp?.shippingCents ?? 0) === 0 ? 'Free' : formatUsd(comp!.shippingCents)}
                    </span>
                  </div>

                  {!hasMonthly && hasItems && toFreeShipping > 0 && (
                    <p className="text-xs text-blue-800 bg-blue-50 border border-blue-100 rounded px-3 py-2 leading-relaxed">
                      Add <strong>{formatUsd(toFreeShipping)}</strong> more for free shipping.
                    </p>
                  )}

                  {hasMonthly && monthlySavingsCents > 0 && (
                    <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded px-3 py-2 leading-relaxed">
                      You’re saving <strong>{formatUsd(monthlySavingsCents)}/mo</strong> with
                      auto-refill, plus free shipping.
                    </p>
                  )}

                  <div className="flex justify-between pt-3 border-t border-slate-100 text-base">
                    <span className="font-bold text-slate-900">{hasMonthly ? 'Due today' : 'Total'}</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatUsd(comp?.dueTodayCents ?? 0)}
                    </span>
                  </div>
                  {hasMonthly && (
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Then <strong className="text-slate-700">{formatUsd(comp!.recurringMonthlyCents)}/month</strong>{' '}
                      for your monthly items, starting next month.
                    </p>
                  )}
                </div>

                {error && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2 leading-relaxed">
                    {error}
                  </p>
                )}
                {comp?.error && !error && (
                  <p className="text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded px-3 py-2 leading-relaxed">
                    {comp.error}
                  </p>
                )}

                <button
                  onClick={handleCheckout}
                  disabled={!hasItems || submitting || !!comp?.error}
                  className="w-full inline-flex items-center justify-center gap-2 rounded bg-blue-950 px-6 py-3.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-blue-900 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer border-none"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Redirecting…
                    </>
                  ) : (
                    <>
                      {hasMonthly ? <Repeat className="h-4 w-4" /> : null}
                      Secure checkout{hasItems ? ` · ${formatUsd(comp?.dueTodayCents ?? 0)}` : ''}
                    </>
                  )}
                </button>

                <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 text-center mt-3">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {hasMonthly
                      ? 'Cancel anytime via your email receipt link · Secured by Stripe'
                      : 'Payments secured by Stripe'}
                  </span>
                </div>
                {hasMonthly && (
                  <p className="text-[10px] text-[#151515] leading-relaxed mt-2 text-center bg-slate-50 border border-slate-100 rounded px-2 py-1.5">
                    <strong>Managing Subscriptions:</strong> You can pause or cancel your monthly items anytime using the Customer Portal link sent in your email. Note: Dropping below the free shipping threshold on future renewals will apply standard shipping rates to those shipments.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Floating mobile cart bar — opens the cart drawer */}
      {hasItems && !mobileCartOpen && (
        <div
          className="fixed bottom-0 left-0 right-0 p-4 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-10px_20px_rgba(0,0,0,0.05)] lg:hidden z-[60] transition-all"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
        >
          <button
            onClick={() => setMobileCartOpen(true)}
            className="w-full inline-flex items-center justify-between rounded bg-blue-950 px-5 py-3.5 text-sm font-semibold text-white shadow-md active:scale-[0.98] transition-transform cursor-pointer border-none"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" />
              View Cart ({cart.reduce((s, c) => s + c.quantity, 0)})
            </span>
            <span>{formatUsd(comp?.dueTodayCents ?? 0)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
