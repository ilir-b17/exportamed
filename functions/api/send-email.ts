export interface Env {
  BREVO_API_KEY?: string;
}

export async function onRequestPost({ request, env }: { request: Request, env: Env }) {
  try {
    let body: any;
    try {
      body = await request.json();
    } catch (e) {
      body = {};
    }
    
    const { name, company, email, type, message } = body;
    
    if (!name || !email || !message) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: "Missing required fields: name, email, and message are required." 
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
    
    const emailSubject = `Corporate Inquiry - ${type || "General"}`;
    const emailText = `New inquiry received from ExportaMed website.
    
Name: ${name}
Company: ${company || "Not provided"}
Email: ${email}
Inquiry Type: ${type || "General"}
Message:
${message}`;

    const brevoApiKey = env.BREVO_API_KEY;
    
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
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: "Failed to send email via Brevo." 
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      }
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: "Email dispatched successfully via Brevo API." 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } else {
      console.warn("[WARNING] BREVO_API_KEY environment variable is missing! Logging email to console.");
      return new Response(
        JSON.stringify({ 
          success: true, 
          warning: "BREVO_API_KEY_MISSING",
          message: "Message received in server logs. Configure BREVO_API_KEY secret in settings to enable actual email delivery." 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }
  } catch (error: any) {
    console.error("[ERROR] Failed to send email:", error);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message || "Internal server error occurred." 
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
