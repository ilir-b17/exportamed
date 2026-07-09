/**
 * PRODUCTION checkout endpoint (Cloudflare Pages Function, Workers runtime).
 *
 * Receives the in-memory cart from the browser, re-validates every SKU and price
 * against products.json server-side (client prices are never trusted), creates a
 * fully Stripe-hosted Checkout Session, and returns its redirect URL.
 *
 * Env var: STRIPE_SECRET_KEY (Stripe TEST secret key, sk_test_...) — set in the
 * Cloudflare Pages dashboard under Settings → Environment variables.
 */
import Stripe from 'stripe';
import { computeCart, type CartInput } from '../../shared/checkout';
import { buildCheckoutSessionParams } from '../../shared/stripe-session';

interface Env {
  STRIPE_SECRET_KEY: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const { request, env } = context;

    if (!env.STRIPE_SECRET_KEY) {
      console.error('[checkout] STRIPE_SECRET_KEY is not configured.');
      return json(
        { error: 'Online checkout is temporarily unavailable. Please try again later.' },
        503,
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      items?: CartInput[];
      recurring?: boolean;
    };
    const cart = computeCart(body?.items ?? [], { recurring: body?.recurring === true });
    if (cart.error) {
      return json({ error: cart.error }, 400);
    }

    // Workers runtime: use the fetch-based HTTP client instead of Node's http.
    const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
      httpClient: Stripe.createFetchHttpClient(),
    });

    const origin = new URL(request.url).origin;
    const session = await stripe.checkout.sessions.create(
      buildCheckoutSessionParams(cart, origin),
    );

    if (!session.url) {
      return json({ error: 'Stripe did not return a checkout URL.' }, 502);
    }

    return json({ url: session.url }, 200);
  } catch (error: any) {
    console.error('[checkout] Failed to create session:', error);
    return json({ error: error?.message || 'Failed to start checkout.' }, 500);
  }
};
