/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Minus,
  Plus,
  Trash2,
  ShoppingCart,
  ShoppingBag,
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
  toCents,
  formatUsd,
  type OrderProduct,
  type CartInput,
} from '../shared/checkout';
import type { Page } from './App';

interface CartLine {
  sku: string;
  shape?: string;
  size?: string;
  quantity: number;
}

const lineKey = (l: { sku: string; shape?: string; size?: string }) =>
  `${l.sku}|${l.shape ?? ''}|${l.size ?? ''}`;

const TIER_BADGE: Record<string, string> = {
  value: 'bg-slate-100 text-slate-600 border-slate-200',
  premium: 'bg-blue-50 text-blue-900 border-blue-100',
};

/** Small selectable chips for a variant option (shape / size). */
function OptionChips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const selected = opt === value;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChange(opt)}
              className={`px-2.5 py-1 text-xs font-semibold rounded border transition-all cursor-pointer ${
                selected
                  ? 'bg-blue-950 text-white border-blue-950 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
              }`}
            >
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
}: {
  product: OrderProduct;
  onAdd: (line: CartLine) => void;
}) {
  const [shape, setShape] = useState<string | undefined>(product.shapes?.[0]);
  const [size, setSize] = useState<string | undefined>(product.sizes?.[0]);
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const unitCents = toCents(product.pricePerPack);

  const add = () => {
    onAdd({ sku: product.sku, shape, size, quantity: qty });
    setQty(1);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1400);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      {/* Image placeholder */}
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
            <span className="font-semibold text-slate-800">{formatUsd(unitCents)}</span> / pack
          </p>
        </div>

        {/* Variant selectors */}
        {(product.shapes?.length || product.sizes?.length) && (
          <div className="space-y-3">
            {product.shapes?.length ? (
              <OptionChips label="Shape" options={product.shapes} value={shape} onChange={setShape} />
            ) : null}
            {product.sizes?.length ? (
              <OptionChips label="Size" options={product.sizes} value={size} onChange={setSize} />
            ) : null}
          </div>
        )}

        {/* Quantity + add */}
        <div className="mt-auto flex items-center gap-3 pt-1">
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
              max={MAX_QUANTITY_PER_LINE}
              value={qty}
              onChange={(e) =>
                setQty(Math.max(1, Math.min(MAX_QUANTITY_PER_LINE, parseInt(e.target.value, 10) || 1)))
              }
              aria-label="Quantity"
              className="w-10 h-10 text-center text-sm font-semibold text-slate-900 border-x border-slate-200 outline-none focus:bg-blue-50/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(MAX_QUANTITY_PER_LINE, q + 1))}
              aria-label="Increase quantity"
              className="h-10 w-9 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer border-none bg-transparent transition-colors"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={add}
            className={`flex-grow inline-flex items-center justify-center gap-1.5 rounded px-3 py-2.5 text-xs font-bold text-white shadow-sm transition-all cursor-pointer border-none ${
              justAdded ? 'bg-emerald-600' : 'bg-blue-950 hover:bg-blue-900'
            }`}
          >
            {justAdded ? (
              <>
                <Check className="h-4 w-4" /> Added
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" /> Add to order
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function OrderPage({ navigateTo }: { navigateTo: (page: Page) => void }) {
  // Cart + order type live only in memory (no localStorage / sessionStorage).
  const [cart, setCart] = useState<CartLine[]>([]);
  const [recurring, setRecurring] = useState(true); // default to the recurring plan
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const removeLine = (key: string) =>
    setCart((prev) => prev.filter((l) => lineKey(l) !== key));

  const items: CartInput[] = useMemo(
    () => cart.map(({ sku, shape, size, quantity }) => ({ sku, shape, size, quantity })),
    [cart],
  );
  const hasItems = items.length > 0;

  const oneTime = useMemo(
    () => (hasItems ? computeCart(items, { recurring: false }) : null),
    [items, hasItems],
  );
  const monthly = useMemo(
    () => (hasItems ? computeCart(items, { recurring: true }) : null),
    [items, hasItems],
  );
  const active = recurring ? monthly : oneTime;

  const subtotalCents = active?.subtotalCents ?? 0;
  const shippingCents = active?.shippingCents ?? 0;
  const totalCents = active?.totalCents ?? 0;
  const savingsCents =
    oneTime && monthly ? Math.max(0, oneTime.totalCents - monthly.totalCents) : 0;
  const toFreeShipping = amountToFreeShippingCents(oneTime?.subtotalCents ?? 0);
  const itemCount = cart.reduce((sum, l) => sum + l.quantity, 0);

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
        body: JSON.stringify({ items, recurring }),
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

  return (
    <div className="bg-slate-50 min-h-screen">
      <section className="relative overflow-hidden bg-white border-b border-slate-200 px-6 pt-[140px] pb-12 lg:px-8">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(#e2e8f0_1.5px,transparent_1.5px)] [background-size:24px_24px] opacity-40 pointer-events-none" />
        <div className="mx-auto max-w-7xl">
          <button
            onClick={() => navigateTo('home')}
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-blue-950 mb-6 bg-transparent border-none cursor-pointer transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Home
          </button>
          <span className="text-xs font-bold tracking-widest text-blue-800 uppercase bg-blue-100/80 px-3.5 py-1.5 rounded-full inline-block mb-3">
            ONLINE ORDERING
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Place an Order
          </h1>
          <p className="mt-4 text-base sm:text-lg leading-relaxed text-slate-600 max-w-3xl">
            Pick your shapes and sizes, choose one-time or a money-saving monthly refill, and
            check out securely. Payment is handled entirely by Stripe — card details never touch
            our systems. US shipping only.
          </p>
        </div>
      </section>

      <section className="py-10 sm:py-12">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          {IS_PLACEHOLDER_CATALOG && (
            <div className="mb-8 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
              <Info className="h-5 w-5 shrink-0 mt-0.5" />
              <p className="text-sm leading-relaxed">
                <span className="font-bold">Sample pricing — not final.</span> These are
                placeholder products for testing the ordering flow. The real catalog, variants,
                and prices will follow supplier negotiation.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Catalog: search + filters + product grid */}
            <div className="lg:col-span-8">
              {/* Search */}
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

              {/* Category filter chips */}
              <div className="flex flex-wrap gap-2 mb-6">
                {['All', ...CATEGORIES].map((cat) => {
                  const selected = category === cat;
                  const count =
                    cat === 'All'
                      ? PRODUCTS.length
                      : PRODUCTS.filter((p) => p.category === cat).length;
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

              {filtered.length === 0 ? (
                <div className="text-center py-16 bg-white border border-slate-200 rounded-xl">
                  <Info className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                  <h3 className="text-base font-bold text-slate-900 mb-1">No matching products</h3>
                  <p className="text-sm text-slate-500 mb-5">
                    Try a different search or category.
                  </p>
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
                      <ProductCard product={product} onAdd={addToCart} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Order summary */}
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-24 space-y-4">
                {/* Order-type choice */}
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                  <h2 className="text-sm font-bold text-slate-900 mb-3">How would you like to order?</h2>
                  <div className="space-y-3">
                    {/* Recurring — recommended, pre-selected */}
                    <button
                      type="button"
                      onClick={() => setRecurring(true)}
                      className={`relative w-full text-left rounded-xl border-2 p-4 transition-all cursor-pointer ${
                        recurring
                          ? 'border-blue-900 bg-blue-50/60 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <span className="absolute -top-2.5 right-3 bg-blue-950 text-white text-[9px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full">
                        Recommended
                      </span>
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 h-9 w-9 shrink-0 rounded-lg bg-blue-100 text-blue-950 flex items-center justify-center">
                          <Repeat className="h-4.5 w-4.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">Monthly auto-refill</span>
                          </div>
                          <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                            Save {RECURRING_DISCOUNT_PCT}% + free shipping, every delivery
                          </p>
                          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                            Never run out of chairside essentials — delivered monthly, pause or
                            cancel anytime.
                          </p>
                          {hasItems && monthly && (
                            <div className="mt-2 flex items-baseline gap-2">
                              <span className="text-lg font-extrabold text-slate-900">
                                {formatUsd(monthly.totalCents)}
                                <span className="text-xs font-semibold text-slate-400">/mo</span>
                              </span>
                              {savingsCents > 0 && (
                                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded px-1.5 py-0.5">
                                  save {formatUsd(savingsCents)}/mo
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* One-time */}
                    <button
                      type="button"
                      onClick={() => setRecurring(false)}
                      className={`w-full text-left rounded-xl border-2 p-4 transition-all cursor-pointer ${
                        !recurring
                          ? 'border-blue-900 bg-blue-50/60 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 h-9 w-9 shrink-0 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                          <ShoppingBag className="h-4.5 w-4.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-slate-900">One-time order</span>
                          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                            Pay as you go. Full price, {formatUsd(800)} shipping under{' '}
                            {formatUsd(15000)}.
                          </p>
                          {hasItems && oneTime && (
                            <div className="mt-2 text-lg font-extrabold text-slate-900">
                              {formatUsd(oneTime.totalCents)}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Cart + totals */}
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-5">
                  <div className="flex items-center gap-2 text-slate-900">
                    <ShoppingCart className="h-5 w-5 text-blue-950" />
                    <h2 className="text-lg font-bold">Order Summary</h2>
                  </div>

                  {hasItems ? (
                    <div className="space-y-3 border-b border-slate-100 pb-4">
                      {cart.map((l, idx) => {
                        const key = lineKey(l);
                        const product = PRODUCTS.find((p) => p.sku === l.sku)!;
                        // Use the active computation's line total so recurring lines
                        // show the discounted price and sum to the subtotal.
                        const lineTotalCents =
                          active?.lines[idx]?.lineTotalCents ??
                          toCents(product.pricePerPack) * l.quantity;
                        const variant = [l.shape, l.size].filter(Boolean).join(' / ');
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
                              {variant && (
                                <p className="text-[11px] text-slate-500 truncate">{variant}</p>
                              )}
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
                            </div>
                            <div className="text-xs font-bold text-slate-900 tabular-nums shrink-0 text-right">
                              {formatUsd(lineTotalCents)}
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

                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-500">
                        Subtotal{recurring && hasItems ? ` (−${RECURRING_DISCOUNT_PCT}%)` : ''}
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatUsd(subtotalCents)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Shipping</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {!hasItems ? '—' : shippingCents === 0 ? 'Free' : formatUsd(shippingCents)}
                      </span>
                    </div>
                    {!recurring && hasItems && toFreeShipping > 0 && (
                      <p className="text-xs text-blue-800 bg-blue-50 border border-blue-100 rounded px-3 py-2 leading-relaxed">
                        Add <strong>{formatUsd(toFreeShipping)}</strong> more for free shipping — or
                        switch to monthly for free shipping now.
                      </p>
                    )}
                    <div className="flex justify-between pt-3 border-t border-slate-100 text-base">
                      <span className="font-bold text-slate-900">
                        {recurring ? 'Monthly total' : 'Total'}
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatUsd(totalCents)}
                        {recurring && hasItems && (
                          <span className="text-xs font-semibold text-slate-400">/mo</span>
                        )}
                      </span>
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2 leading-relaxed">
                      {error}
                    </p>
                  )}

                  <button
                    onClick={handleCheckout}
                    disabled={!hasItems || submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded bg-blue-950 px-6 py-3.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-blue-900 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer border-none"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Redirecting…
                      </>
                    ) : recurring ? (
                      <>
                        <Repeat className="h-4 w-4" /> Start monthly plan
                      </>
                    ) : (
                      <>Secure checkout{itemCount > 0 ? ` · ${itemCount} pack${itemCount === 1 ? '' : 's'}` : ''}</>
                    )}
                  </button>

                  <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>
                      {recurring
                        ? 'Billed monthly by Stripe · cancel anytime'
                        : 'Payments secured by Stripe'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
