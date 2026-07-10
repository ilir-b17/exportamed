import { fetchInventoryStock, type ZohoEnv } from '../../shared/zoho';

export interface Env {
  ZOHO_CLIENT_ID?: string;
  ZOHO_CLIENT_SECRET?: string;
  ZOHO_REFRESH_TOKEN?: string;
  ZOHO_ORGANIZATION_ID?: string;
  ZOHO_DATACENTER?: string;
}

interface Context {
  request: Request;
  env: Env;
  waitUntil: (promise: Promise<unknown>) => void;
}

// Workers-only global; absent when this module is loaded in a Node context.
const edgeCache: Cache | undefined = (globalThis as any).caches?.default;

export async function onRequestGet({ request, env, waitUntil }: Context) {
  // Serve from the Cloudflare edge cache when a copy is still fresh, so bursts
  // of page views cost at most one Zoho call per minute per datacenter.
  const cacheKey = new Request(new URL(request.url).toString(), { method: 'GET' });
  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) return cached;
  }

  try {
    const zohoEnv: ZohoEnv = {
      ZOHO_CLIENT_ID: env.ZOHO_CLIENT_ID || "",
      ZOHO_CLIENT_SECRET: env.ZOHO_CLIENT_SECRET || "",
      ZOHO_REFRESH_TOKEN: env.ZOHO_REFRESH_TOKEN || "",
      ZOHO_ORGANIZATION_ID: env.ZOHO_ORGANIZATION_ID || "",
      ZOHO_DATACENTER: env.ZOHO_DATACENTER || "com",
    };

    const stock = await fetchInventoryStock(zohoEnv);

    const response = new Response(JSON.stringify(stock), {
      headers: {
        'Content-Type': 'application/json',
        // Browsers may reuse for 30s; the edge keeps it for 60s.
        'Cache-Control': 'public, max-age=30, s-maxage=60',
      },
    });

    if (edgeCache) {
      waitUntil(edgeCache.put(cacheKey, response.clone()));
    }

    return response;
  } catch (error: any) {
    console.error("[inventory] Failed to fetch inventory:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Failed to fetch inventory" }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  }
}
