/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Minus,
  Plus,
  ShoppingCart,
  Info,
  ShieldCheck,
  Loader2,
  Mail,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  PRODUCTS,
  IS_PLACEHOLDER_CATALOG,
  MAX_QUANTITY_PER_LINE,
  computeCart,
  amountToFreeShippingCents,
  toCents,
  formatUsd,
  type CartInput,
} from '../shared/checkout';
import type { Page } from './App';

const TIER_BADGE: Record<string, string> = {
  value: 'bg-slate-100 text-slate-600 border-slate-200',
  premium: 'bg-blue-50 text-blue-900 border-blue-100',
};

export default function OrderPage({ navigateTo }: { navigateTo: (page: Page) => void }) {
  // Cart lives only in this component's memory (no localStorage / sessionStorage).
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setQty = (sku: string, next: number) => {
    const clamped = Math.max(0, Math.min(MAX_QUANTITY_PER_LINE, Math.floor(next || 0)));
    setQuantities((prev) => ({ ...prev, [sku]: clamped }));
  };

  const items: CartInput[] = useMemo(
    () =>
      PRODUCTS.filter((p) => (quantities[p.sku] ?? 0) > 0).map((p) => ({
        sku: p.sku,
        quantity: quantities[p.sku],
      })),
    [quantities],
  );

  const cart = useMemo(
    () =>
      items.length
        ? computeCart(items)
        : { lines: [], subtotalCents: 0, shippingCents: 0, totalCents: 0 },
    [items],
  );

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const toFreeShipping = amountToFreeShippingCents(cart.subtotalCents);
  const hasItems = items.length > 0;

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
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Could not start checkout. Please try again.');
      }
      // Full-page redirect to Stripe-hosted Checkout.
      window.location.href = data.url;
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
            Select quantities and check out securely. Payment is handled entirely by
            Stripe — card details never touch our systems. US shipping only.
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
                placeholder products for testing the ordering flow. The real catalog, pack
                sizes, and prices will follow supplier negotiation.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Product list */}
            <div className="lg:col-span-8 space-y-4">
              {PRODUCTS.map((product) => {
                const qty = quantities[product.sku] ?? 0;
                const unitCents = toCents(product.pricePerPack);
                return (
                  <div
                    key={product.sku}
                    className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6"
                  >
                    <div className="flex-grow min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1.5">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                            TIER_BADGE[product.tier] ?? TIER_BADGE.value
                          }`}
                        >
                          {product.tier}
                        </span>
                        <span className="text-[10px] font-bold tracking-widest text-slate-400 font-mono">
                          {product.sku}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {product.name}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                        {product.description}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">
                        {product.packSize} ·{' '}
                        <span className="font-semibold text-slate-700">
                          {formatUsd(unitCents)}
                        </span>{' '}
                        / pack
                      </p>
                    </div>

                    {/* Quantity selector */}
                    <div className="flex sm:flex-col items-center sm:items-end gap-3 shrink-0">
                      <div className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setQty(product.sku, qty - 1)}
                          disabled={qty <= 0}
                          aria-label={`Decrease ${product.name}`}
                          className="h-10 w-10 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer border-none bg-transparent transition-colors"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={MAX_QUANTITY_PER_LINE}
                          value={qty === 0 ? '' : qty}
                          placeholder="0"
                          onChange={(e) => setQty(product.sku, parseInt(e.target.value, 10))}
                          aria-label={`Quantity for ${product.name}`}
                          className="w-14 h-10 text-center text-sm font-semibold text-slate-900 border-x border-slate-200 outline-none focus:bg-blue-50/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => setQty(product.sku, qty + 1)}
                          aria-label={`Increase ${product.name}`}
                          className="h-10 w-10 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer border-none bg-transparent transition-colors"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="text-sm font-bold text-slate-900 min-w-[64px] text-right tabular-nums">
                        {formatUsd(unitCents * qty)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Order summary */}
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-24 bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-5">
                <div className="flex items-center gap-2 text-slate-900">
                  <ShoppingCart className="h-5 w-5 text-blue-950" />
                  <h2 className="text-lg font-bold">Order Summary</h2>
                </div>

                {hasItems ? (
                  <div className="space-y-2.5 text-sm border-b border-slate-100 pb-4">
                    {cart.lines.map((line) => (
                      <div key={line.sku} className="flex justify-between gap-3">
                        <span className="text-slate-600 truncate">
                          {line.quantity} × {line.name}
                        </span>
                        <span className="font-medium text-slate-800 tabular-nums shrink-0">
                          {formatUsd(line.lineTotalCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 border-b border-slate-100 pb-4">
                    Your cart is empty. Add quantities to get started.
                  </p>
                )}

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Subtotal</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatUsd(cart.subtotalCents)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Shipping</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {hasItems
                        ? cart.shippingCents === 0
                          ? 'Free'
                          : formatUsd(cart.shippingCents)
                        : '—'}
                    </span>
                  </div>
                  {hasItems && toFreeShipping > 0 && (
                    <p className="text-xs text-blue-800 bg-blue-50 border border-blue-100 rounded px-3 py-2 leading-relaxed">
                      Add <strong>{formatUsd(toFreeShipping)}</strong> more for free
                      shipping.
                    </p>
                  )}
                  <div className="flex justify-between pt-3 border-t border-slate-100 text-base">
                    <span className="font-bold text-slate-900">Total</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatUsd(cart.totalCents)}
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
                  ) : (
                    <>
                      Secure Checkout{itemCount > 0 ? ` · ${itemCount} pack${itemCount === 1 ? '' : 's'}` : ''}
                    </>
                  )}
                </button>

                <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Payments secured by Stripe</span>
                </div>
              </div>

              {/* Standing monthly order note */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm">
                <div className="flex items-center gap-2 text-slate-900 font-semibold mb-1.5">
                  <Mail className="h-4 w-4 text-blue-950" /> Standing monthly order?
                </div>
                <p className="text-slate-600 leading-relaxed">
                  For recurring monthly supply, email us at{' '}
                  <a
                    href="mailto:office@exportamed.com?subject=Standing%20monthly%20order"
                    className="font-semibold text-blue-900 hover:underline"
                  >
                    office@exportamed.com
                  </a>{' '}
                  and we'll set it up for you.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
