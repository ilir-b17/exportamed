/**
 * Writes paid Stripe orders into Zoho Inventory as confirmed Sales Orders.
 *
 * Confirming a Sales Order commits stock in Zoho, which lowers the
 * `available_stock` figure the storefront reads — so availability on the
 * website self-corrects within the inventory cache window after every sale.
 *
 * Requires a Zoho refresh token with (at least) these scopes:
 *   ZohoInventory.items.READ, ZohoInventory.contacts.ALL,
 *   ZohoInventory.salesorders.ALL
 *
 * Used by shared/stripe-webhook.ts. Fulfilment stays manual: shipping the
 * order (converting the SO to a package/shipment in Zoho) is what finally
 * deducts stock on hand.
 */
import { getZohoAccessToken, type ZohoEnv } from './zoho';

export interface StripeOrderLine {
  /** SKU from the Stripe product metadata; lines without one are skipped. */
  sku?: string;
  name?: string;
  quantity: number;
  unitAmountCents: number;
}

export interface StripeOrder {
  /** Stable Stripe id (payment intent / invoice) used for idempotency. */
  reference: string;
  customerEmail?: string | null;
  customerName?: string | null;
  lines: StripeOrderLine[];
  shippingCents: number;
  notes: string;
}

export interface RecordOrderResult {
  created: boolean;
  message: string;
  salesOrderNumber?: string;
}

async function zohoFetch(
  env: ZohoEnv,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<any> {
  const token = await getZohoAccessToken(env);
  const dc = env.ZOHO_DATACENTER || 'com';
  const sep = path.includes('?') ? '&' : '?';
  const url = `https://www.zohoapis.${dc}/inventory/v1${path}${sep}organization_id=${env.ZOHO_ORGANIZATION_ID}`;

  const response = await fetch(url, {
    method,
    headers: {
      'Authorization': `Zoho-oauthtoken ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const data = (await response.json()) as any;
  // Zoho wraps errors as { code, message }; code 0 means success.
  if (!response.ok || (typeof data?.code === 'number' && data.code !== 0)) {
    throw new Error(
      `Zoho ${method} ${path} failed (${response.status}): ${data?.message || 'unknown error'}`,
    );
  }
  return data;
}

/** SKU -> Zoho item_id for all items in the organization. */
async function fetchItemIdsBySku(env: ZohoEnv): Promise<Record<string, string>> {
  const data = await zohoFetch(env, 'GET', '/items');
  const map: Record<string, string> = {};
  for (const item of data.items || []) {
    if (item.sku) map[item.sku] = item.item_id;
  }
  return map;
}

/** True when a sales order with this reference number already exists. */
async function salesOrderExists(env: ZohoEnv, reference: string): Promise<boolean> {
  const data = await zohoFetch(
    env,
    'GET',
    `/salesorders?reference_number=${encodeURIComponent(reference)}`,
  );
  const orders: any[] = data.salesorders || [];
  // Double-check the field actually matched in case the filter was ignored.
  return orders.some((so) => so.reference_number === reference);
}

async function findContactByEmail(env: ZohoEnv, email: string): Promise<string | null> {
  const data = await zohoFetch(env, 'GET', `/contacts?email=${encodeURIComponent(email)}`);
  const contacts: any[] = data.contacts || [];
  const match = contacts.find(
    (c) => (c.email || '').toLowerCase() === email.toLowerCase(),
  );
  return match ? match.contact_id : contacts[0]?.contact_id || null;
}

async function findOrCreateContact(
  env: ZohoEnv,
  email: string,
  name?: string | null,
): Promise<string> {
  const existing = await findContactByEmail(env, email);
  if (existing) return existing;

  const contactName = name?.trim() || email;
  const [firstName, ...rest] = (name?.trim() || '').split(/\s+/);
  try {
    const data = await zohoFetch(env, 'POST', '/contacts', {
      contact_name: contactName,
      contact_type: 'customer',
      contact_persons: [
        {
          first_name: firstName || contactName,
          last_name: rest.join(' '),
          email,
          is_primary_contact: true,
        },
      ],
    });
    return data.contact.contact_id;
  } catch (error) {
    // Most likely a duplicate contact_name with a different email on file —
    // fall back to matching by name so the order still lands somewhere sane.
    const data = await zohoFetch(
      env,
      'GET',
      `/contacts?contact_name=${encodeURIComponent(contactName)}`,
    );
    const byName = (data.contacts || [])[0];
    if (byName) return byName.contact_id;
    throw error;
  }
}

/**
 * Idempotently record a paid Stripe order as a confirmed Zoho Sales Order.
 * Safe to call multiple times with the same reference (Stripe retries
 * webhooks); only the first call creates anything.
 */
export async function recordStripeOrderInZoho(
  env: ZohoEnv,
  order: StripeOrder,
): Promise<RecordOrderResult> {
  if (!env.ZOHO_CLIENT_ID || !env.ZOHO_REFRESH_TOKEN || !env.ZOHO_ORGANIZATION_ID) {
    return { created: false, message: 'Zoho is not configured; order not recorded.' };
  }
  if (order.lines.length === 0) {
    return { created: false, message: 'Order has no lines; nothing to record.' };
  }

  if (await salesOrderExists(env, order.reference)) {
    return {
      created: false,
      message: `Sales order for ${order.reference} already exists (duplicate webhook).`,
    };
  }

  const itemIds = await fetchItemIdsBySku(env);
  const lineItems: Array<{ item_id: string; rate: number; quantity: number }> = [];
  const skipped: string[] = [];
  for (const line of order.lines) {
    const itemId = line.sku ? itemIds[line.sku] : undefined;
    if (!itemId) {
      skipped.push(`${line.quantity}x ${line.sku || line.name || 'unknown item'}`);
      continue;
    }
    lineItems.push({
      item_id: itemId,
      rate: Number((line.unitAmountCents / 100).toFixed(2)),
      quantity: line.quantity,
    });
  }

  if (lineItems.length === 0) {
    // Nothing mappable — fail loudly so Stripe retries and the miss shows up
    // in the Stripe webhook dashboard instead of vanishing.
    throw new Error(
      `No cart line matched a Zoho item SKU for ${order.reference}. ` +
        `Unmatched: ${skipped.join(', ')}. Create the items in Zoho, then retry the webhook.`,
    );
  }

  const email = order.customerEmail || 'unknown@customer.stripe';
  const contactId = await findOrCreateContact(env, email, order.customerName);

  const notes =
    order.notes +
    (skipped.length
      ? `\nWARNING — lines NOT in Zoho (no matching SKU): ${skipped.join(', ')}`
      : '');

  const created = await zohoFetch(env, 'POST', '/salesorders', {
    customer_id: contactId,
    reference_number: order.reference,
    line_items: lineItems,
    ...(order.shippingCents > 0
      ? { shipping_charge: Number((order.shippingCents / 100).toFixed(2)) }
      : {}),
    notes: notes.slice(0, 2000),
  });

  const so = created.salesorder;

  // Confirming commits the stock; a draft SO does not affect availability.
  await zohoFetch(env, 'POST', `/salesorders/${so.salesorder_id}/status/confirmed`);

  return {
    created: true,
    message: `Created confirmed sales order ${so.salesorder_number} for ${order.reference}.`,
    salesOrderNumber: so.salesorder_number,
  };
}
