/**
 * Turns verified Stripe webhook events into Zoho Inventory sales orders.
 *
 * Runtime-agnostic: signature verification happens in the callers
 * (functions/api/stripe-webhook.ts on Cloudflare, server.ts locally) because
 * it differs per platform; everything after that is shared here.
 *
 * Events handled:
 *  - checkout.session.completed  -> the initial order (one-time, monthly, or
 *    mixed). Line SKUs come from the product metadata set in
 *    shared/stripe-session.ts.
 *  - invoice.paid (subscription_cycle only) -> monthly renewals. Lines come
 *    from the `monthly_cart` subscription metadata snapshot. The first
 *    subscription invoice is ignored here since checkout.session.completed
 *    already covers it.
 *
 * Idempotency: the Stripe payment intent / invoice id becomes the Zoho sales
 * order reference number, and shared/zoho-orders.ts refuses to create the
 * same reference twice — so Stripe's automatic retries are harmless.
 */
import type Stripe from 'stripe';
import type { ZohoEnv } from './zoho';
import {
  recordStripeOrderInZoho,
  type StripeOrder,
  type StripeOrderLine,
  type RecordOrderResult,
} from './zoho-orders';

export interface WebhookOutcome {
  handled: boolean;
  message: string;
  result?: RecordOrderResult;
}

function idOf(value: string | { id: string } | null | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value : value.id;
}

async function orderFromCheckoutSession(
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<StripeOrder> {
  const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
    limit: 100,
    expand: ['data.price.product'],
  });

  const lines: StripeOrderLine[] = lineItems.data.map((li) => {
    const product = li.price?.product;
    const sku =
      product && typeof product === 'object' && !('deleted' in product && product.deleted)
        ? (product as Stripe.Product).metadata?.sku
        : undefined;
    const quantity = li.quantity || 1;
    return {
      sku,
      name: li.description || sku,
      quantity,
      unitAmountCents: li.price?.unit_amount ?? Math.round((li.amount_subtotal || 0) / quantity),
    };
  });

  // Stable, short reference: payment intent for one-time carts, first invoice
  // for subscription carts. (Session ids exceed Zoho's reference length.)
  const reference =
    idOf(session.payment_intent as any) || idOf(session.invoice as any) || session.id.slice(0, 45);

  const clinicPo = (session.custom_fields || []).find((f) => f.key === 'clinicpo');

  const noteParts = [
    `Paid via Stripe Checkout (${session.id}).`,
    `Total: $${((session.amount_total || 0) / 100).toFixed(2)} ${(session.currency || 'usd').toUpperCase()}.`,
  ];
  if (clinicPo?.text?.value) noteParts.push(`Clinic name / PO number: ${clinicPo.text.value}`);
  if (session.metadata?.order_type) noteParts.push(`Order type: ${session.metadata.order_type}.`);

  return {
    reference,
    customerEmail: session.customer_details?.email,
    customerName: session.customer_details?.name,
    lines,
    shippingCents: session.shipping_cost?.amount_total || 0,
    notes: noteParts.join('\n'),
  };
}

function orderFromRenewalInvoice(invoice: Stripe.Invoice): StripeOrder | null {
  // Subscription metadata is snapshotted onto the invoice by Stripe. The
  // nesting differs across Stripe API versions, so check both shapes.
  const inv = invoice as any;
  const subMeta =
    inv.subscription_details?.metadata || inv.parent?.subscription_details?.metadata || {};

  if (!subMeta.monthly_cart) return null;

  let parsed: Array<{ s: string; q: number; u: number }>;
  try {
    parsed = JSON.parse(subMeta.monthly_cart);
  } catch {
    return null;
  }

  const lines: StripeOrderLine[] = parsed.map((l) => ({
    sku: l.s,
    quantity: l.q,
    unitAmountCents: l.u,
  }));

  return {
    reference: invoice.id,
    customerEmail: invoice.customer_email,
    customerName: invoice.customer_name,
    lines,
    shippingCents: 0, // monthly orders always ship free
    notes: [
      `Monthly subscription renewal, paid via Stripe (invoice ${invoice.id}).`,
      `Total: $${((invoice.amount_paid || 0) / 100).toFixed(2)} ${(invoice.currency || 'usd').toUpperCase()}.`,
    ].join('\n'),
  };
}

export async function handleStripeEvent(
  stripe: Stripe,
  event: Stripe.Event,
  zohoEnv: ZohoEnv,
): Promise<WebhookOutcome> {
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status !== 'paid') {
      return { handled: false, message: `Session ${session.id} not paid yet; ignoring.` };
    }
    const order = await orderFromCheckoutSession(stripe, session);
    const result = await recordStripeOrderInZoho(zohoEnv, order);
    return { handled: true, message: result.message, result };
  }

  if (event.type === 'invoice.paid') {
    const invoice = event.data.object as Stripe.Invoice;
    if ((invoice as any).billing_reason !== 'subscription_cycle') {
      return {
        handled: false,
        message: 'Initial invoice — already recorded via checkout.session.completed.',
      };
    }
    const order = orderFromRenewalInvoice(invoice);
    if (!order) {
      return {
        handled: false,
        message: `Invoice ${invoice.id} has no monthly_cart metadata (subscription predates webhook); record it in Zoho manually.`,
      };
    }
    const result = await recordStripeOrderInZoho(zohoEnv, order);
    return { handled: true, message: result.message, result };
  }

  return { handled: false, message: `Ignored event type ${event.type}.` };
}
