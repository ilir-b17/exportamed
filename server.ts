import express from "express";
import path from "path";
import dotenv from "dotenv";
import Stripe from "stripe";
import { createServer as createViteServer } from "vite";
import { computeCart, type CartInput } from "./shared/checkout";
import { buildCheckoutSessionParams } from "./shared/stripe-session";
import { fetchInventoryStock, type ZohoEnv } from "./shared/zoho";
import { handleStripeEvent } from "./shared/stripe-webhook";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function zohoEnvFromProcess(): ZohoEnv {
  return {
    ZOHO_CLIENT_ID: process.env.ZOHO_CLIENT_ID || "",
    ZOHO_CLIENT_SECRET: process.env.ZOHO_CLIENT_SECRET || "",
    ZOHO_REFRESH_TOKEN: process.env.ZOHO_REFRESH_TOKEN || "",
    ZOHO_ORGANIZATION_ID: process.env.ZOHO_ORGANIZATION_ID || "",
    ZOHO_DATACENTER: process.env.ZOHO_DATACENTER || "com",
  };
}

// Local-dev mirror of functions/api/stripe-webhook.ts. Registered BEFORE
// express.json() because Stripe signature verification needs the raw body.
// Test with: stripe listen --forward-to localhost:3000/api/stripe-webhook
app.post(
  "/api/stripe-webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripeKey || !webhookSecret) {
      console.error("[stripe-webhook] STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET not configured.");
      return res.status(503).json({ error: "Webhook not configured." });
    }

    const signature = req.headers["stripe-signature"];
    if (!signature || typeof signature !== "string") {
      return res.status(400).json({ error: "Missing stripe-signature header." });
    }

    const stripe = new Stripe(stripeKey);
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    } catch (error: any) {
      console.error("[stripe-webhook] Signature verification failed:", error?.message);
      return res.status(400).json({ error: "Invalid signature." });
    }

    try {
      const outcome = await handleStripeEvent(stripe, event, zohoEnvFromProcess());
      console.log(`[stripe-webhook] ${event.type}: ${outcome.message}`);
      return res.json(outcome);
    } catch (error: any) {
      console.error(`[stripe-webhook] Failed to process ${event.type}:`, error);
      return res.status(500).json({ error: error?.message || "Failed to process event." });
    }
  },
);

app.use(express.json());

app.get("/api/inventory", async (req, res) => {
  try {
    const stock = await fetchInventoryStock(zohoEnvFromProcess());
    res.json(stock);
  } catch (error: any) {
    console.error("[inventory] Failed to fetch inventory:", error);
    res.status(500).json({ error: error.message || "Failed to fetch inventory" });
  }
});

// Local-dev mirror of the Cloudflare Pages Function
// functions/api/create-checkout-session.ts. Same shared validation + session
// builder so behaviour matches production. Env: STRIPE_SECRET_KEY (sk_test_...).
app.post("/api/create-checkout-session", async (req, res) => {
  try {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      console.error("[checkout] STRIPE_SECRET_KEY is not configured.");
      return res.status(503).json({
        error: "Online checkout is temporarily unavailable. Please try again later.",
      });
    }

    const items: CartInput[] = Array.isArray(req.body?.items) ? req.body.items : [];
    
    // Fetch inventory for server-side validation
    let stockMap;
    try {
      stockMap = await fetchInventoryStock(zohoEnvFromProcess());
    } catch (e) {
      console.warn("Could not fetch stock for validation:", e);
    }
    
    const cart = computeCart(items, stockMap);
    if (cart.error) {
      return res.status(400).json({ error: cart.error });
    }

    const stripe = new Stripe(stripeKey);
    const origin =
      process.env.APP_URL || `${req.protocol}://${req.get("host")}`;
    const session = await stripe.checkout.sessions.create(
      buildCheckoutSessionParams(cart, origin),
    );

    if (!session.url) {
      return res.status(502).json({ error: "Stripe did not return a checkout URL." });
    }

    return res.json({ url: session.url });
  } catch (error: any) {
    console.error("[checkout] Failed to create session:", error);
    return res.status(500).json({ error: error?.message || "Failed to start checkout." });
  }
});

// API route first: handling direct background email dispatch
app.post("/api/send-email", async (req, res) => {
  try {
    const { name, company, email, type, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ 
        success: false, 
        error: "Missing required fields: name, email, and message are required." 
      });
    }

    const emailSubject = `Corporate Inquiry - ${type || "General"}`;
    const emailText = `New inquiry received from ExportaMed website.
    
Name: ${name}
Company: ${company || "Not provided"}
Email: ${email}
Inquiry Type: ${type || "General"}

Message:
${message}
`;

    const brevoApiKey = process.env.BREVO_API_KEY;

    console.log("==================================================");
    console.log(`[EMAIL ACTION] Attempting to send email to office@exportamed.com via Brevo API`);
    console.log(`Subject: ${emailSubject}`);
    console.log(`Content:\n${emailText}`);
    console.log("==================================================");

    if (brevoApiKey) {
      const brevoPayload = {
        sender: { name: "ExportaMed Website", email: "office@exportamed.com" },
        to: [{ email: "office@exportamed.com", name: "ExportaMed Office" }],
        replyTo: { email, name },
        subject: emailSubject,
        textContent: emailText,
      };

      const renderResponse = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "accept": "application/json",
          "api-key": brevoApiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify(brevoPayload),
      });

      if (!renderResponse.ok) {
        const errorData = await renderResponse.text();
        console.error("Brevo API Error:", errorData);
        return res.status(500).json({ 
          success: false, 
          error: "Failed to send email via Brevo." 
        });
      }

      return res.json({ 
        success: true, 
        message: "Email dispatched successfully via Brevo API." 
      });
    } else {
      console.warn("[WARNING] BREVO_API_KEY environment variable is missing! Logging email to console.");
      return res.json({ 
        success: true, 
        warning: "BREVO_API_KEY_MISSING",
        message: "Message received in server logs. Configure BREVO_API_KEY secret in settings to enable actual email delivery." 
      });
    }
  } catch (error: any) {
    console.error("[ERROR] Failed to send email:", error);
    return res.status(500).json({ 
      success: false, 
      error: error.message || "Internal server error occurred." 
    });
  }
});

// Vite middleware development / production static setup
async function setupVite() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // extensions: serve the prerendered /order -> order.html etc., matching
    // how Cloudflare Pages resolves extensionless routes in production.
    app.use(express.static(distPath, { extensions: ["html"] }));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
}

setupVite().then(() => {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
});
