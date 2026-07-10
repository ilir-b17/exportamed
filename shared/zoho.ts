export interface ZohoEnv {
  ZOHO_CLIENT_ID: string;
  ZOHO_CLIENT_SECRET: string;
  ZOHO_REFRESH_TOKEN: string;
  ZOHO_ORGANIZATION_ID: string;
  ZOHO_DATACENTER?: string; // e.g. "eu" or "com"
}

let cachedAccessToken = "";
let tokenExpirationTime = 0;

// Zoho has per-minute and daily API call limits, so successful stock lookups
// are reused for a short window instead of hitting Zoho on every request.
const STOCK_CACHE_TTL_MS = 60 * 1000;
let cachedStockMap: Record<string, number> | null = null;
let stockMapExpirationTime = 0;

export async function getZohoAccessToken(env: ZohoEnv): Promise<string> {
  if (cachedAccessToken && Date.now() < tokenExpirationTime) {
    return cachedAccessToken;
  }

  const dc = env.ZOHO_DATACENTER || 'com';
  const url = `https://accounts.zoho.${dc}/oauth/v2/token`;
  
  const params = new URLSearchParams({
    refresh_token: env.ZOHO_REFRESH_TOKEN,
    client_id: env.ZOHO_CLIENT_ID,
    client_secret: env.ZOHO_CLIENT_SECRET,
    grant_type: 'refresh_token'
  });

  const response = await fetch(`${url}?${params.toString()}`, {
    method: 'POST'
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch Zoho access token: ${await response.text()}`);
  }

  const data = (await response.json()) as { error?: string; access_token?: string };
  if (data.error) {
    throw new Error(`Zoho auth error: ${data.error}`);
  }

  cachedAccessToken = data.access_token || "";
  // Tokens usually valid for 1 hour, cache for 50 mins
  tokenExpirationTime = Date.now() + (50 * 60 * 1000); 

  return cachedAccessToken;
}

export async function fetchInventoryStock(env: ZohoEnv): Promise<Record<string, number>> {
  if (!env.ZOHO_CLIENT_ID || !env.ZOHO_CLIENT_SECRET || !env.ZOHO_REFRESH_TOKEN || !env.ZOHO_ORGANIZATION_ID) {
    console.warn("Zoho environment variables missing. Returning mock inventory for now.");
    return {
      "ORD-DIA-10": 100,
      "ORD-DIA-05": 50,
      "ORD-ZIR-10": 0, // Out of stock example
      "ORD-SCD-05": 20,
    };
  }

  if (cachedStockMap && Date.now() < stockMapExpirationTime) {
    return cachedStockMap;
  }

  const token = await getZohoAccessToken(env);
  const dc = env.ZOHO_DATACENTER || 'com';
  
  const url = `https://www.zohoapis.${dc}/inventory/v1/items?organization_id=${env.ZOHO_ORGANIZATION_ID}`;
  
  const response = await fetch(url, {
    headers: {
      'Authorization': `Zoho-oauthtoken ${token}`
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch items from Zoho: ${await response.text()}`);
  }

  const data = (await response.json()) as {
    items?: Array<{
      sku?: string;
      available_for_sale?: number;
      available_for_sale_stock?: number;
      available_stock?: number;
    }>;
  };
  const stockMap: Record<string, number> = {};

  if (data && data.items) {
    data.items.forEach((item) => {
      if (item.sku) {
        // "Available for sale" = stock on hand MINUS stock committed to
        // confirmed sales orders — the number that actually matters for the
        // storefront. (Zoho's plain "available_stock" ignores commitments.)
        // The list endpoint calls it `available_for_sale`; the item-detail
        // endpoint calls it `available_for_sale_stock`.
        stockMap[item.sku] =
          item.available_for_sale ??
          item.available_for_sale_stock ??
          item.available_stock ??
          0;
      }
    });
  }

  cachedStockMap = stockMap;
  stockMapExpirationTime = Date.now() + STOCK_CACHE_TTL_MS;

  return stockMap;
}
