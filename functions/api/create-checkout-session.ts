import Stripe from 'stripe';
import { computeCart, type CartInput } from '../../shared/checkout';
import { buildCheckoutSessionParams } from '../../shared/stripe-session';
import { fetchInventoryStock, type ZohoEnv } from '../../shared/zoho';

export interface Env {
  STRIPE_SECRET_KEY: string;
  APP_URL?: string;
  ZOHO_CLIENT_ID?: string;
  ZOHO_CLIENT_SECRET?: string;
  ZOHO_REFRESH_TOKEN?: string;
  ZOHO_ORGANIZATION_ID?: string;
  ZOHO_DATACENTER?: string;
}

export async function onRequestPost({ request, env }: { request: Request, env: Env }) {
  try {
    const stripeKey = env.STRIPE_SECRET_KEY;
    
    if (!stripeKey) {
      console.error("[checkout] STRIPE_SECRET_KEY is not configured.");
      return new Response(
        JSON.stringify({ error: "Online checkout is temporarily unavailable. Please try again later." }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }
    
    let body: any;
    try {
      body = await request.json();
    } catch (e) {
      body = {};
    }
    
    const items: CartInput[] = Array.isArray(body?.items) ? body.items : [];
    
    // Fetch inventory for server-side validation
    let stockMap;
    try {
      stockMap = await fetchInventoryStock({
        ZOHO_CLIENT_ID: env.ZOHO_CLIENT_ID || "",
        ZOHO_CLIENT_SECRET: env.ZOHO_CLIENT_SECRET || "",
        ZOHO_REFRESH_TOKEN: env.ZOHO_REFRESH_TOKEN || "",
        ZOHO_ORGANIZATION_ID: env.ZOHO_ORGANIZATION_ID || "",
        ZOHO_DATACENTER: env.ZOHO_DATACENTER || "com",
      });
    } catch (e) {
      console.warn("Could not fetch stock for validation:", e);
    }
    
    const cart = computeCart(items, stockMap);
    
    if (cart.error) {
      return new Response(
        JSON.stringify({ error: cart.error }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    
    const stripe = new Stripe(stripeKey, {
      httpClient: Stripe.createFetchHttpClient(),
    });
    
    const origin = env.APP_URL || new URL(request.url).origin;
    
    const session = await stripe.checkout.sessions.create(
      buildCheckoutSessionParams(cart, origin)
    );
    
    if (!session.url) {
      return new Response(
        JSON.stringify({ error: "Stripe did not return a checkout URL." }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    }
    
    return new Response(
      JSON.stringify({ url: session.url }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error("[checkout] Failed to create session:", error);
    return new Response(
      JSON.stringify({ error: error?.message || "Failed to start checkout." }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
