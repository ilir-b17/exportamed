import Stripe from 'stripe';
import { handleStripeEvent } from '../../shared/stripe-webhook';
import type { ZohoEnv } from '../../shared/zoho';

export interface Env {
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  ZOHO_CLIENT_ID?: string;
  ZOHO_CLIENT_SECRET?: string;
  ZOHO_REFRESH_TOKEN?: string;
  ZOHO_ORGANIZATION_ID?: string;
  ZOHO_DATACENTER?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
    console.error('[stripe-webhook] STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET not configured.');
    return json({ error: 'Webhook not configured.' }, 503);
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return json({ error: 'Missing stripe-signature header.' }, 400);
  }

  const payload = await request.text();
  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });

  let event: Stripe.Event;
  try {
    // Workers have no Node crypto; verify with SubtleCrypto instead.
    event = await stripe.webhooks.constructEventAsync(
      payload,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );
  } catch (error: any) {
    console.error('[stripe-webhook] Signature verification failed:', error?.message);
    return json({ error: 'Invalid signature.' }, 400);
  }

  const zohoEnv: ZohoEnv = {
    ZOHO_CLIENT_ID: env.ZOHO_CLIENT_ID || '',
    ZOHO_CLIENT_SECRET: env.ZOHO_CLIENT_SECRET || '',
    ZOHO_REFRESH_TOKEN: env.ZOHO_REFRESH_TOKEN || '',
    ZOHO_ORGANIZATION_ID: env.ZOHO_ORGANIZATION_ID || '',
    ZOHO_DATACENTER: env.ZOHO_DATACENTER || 'com',
  };

  try {
    const outcome = await handleStripeEvent(stripe, event, zohoEnv);
    console.log(`[stripe-webhook] ${event.type}: ${outcome.message}`);
    return json(outcome);
  } catch (error: any) {
    // 500 makes Stripe retry (up to ~3 days) and surfaces the failure in the
    // Stripe webhook dashboard; the Zoho reference check keeps retries safe.
    console.error(`[stripe-webhook] Failed to process ${event.type}:`, error);
    return json({ error: error?.message || 'Failed to process event.' }, 500);
  }
}
