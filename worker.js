/**
 * PixelProTech chat proxy — Cloudflare Worker
 * Keeps the AI keys secret and streams replies back to the site.
 *
 * Secrets / vars (set in Cloudflare, never in the website):
 *   GEMINI_API_KEY      (secret, optional, tried first)
 *   OPENROUTER_API_KEY  (secret, backup)
 *   ALLOWED_ORIGINS     comma list, e.g. https://pixelprotechsolutions.co.za,https://www.pixelprotechsolutions.co.za
 */

const MAX_MESSAGES = 8;
const MAX_CHARS = 600;
const FIRST_TOKEN_MS = 9000;

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// Tried in order. A route is skipped when its key is not set.
// Models get retired: when that happens, edit this list and redeploy.
const ROUTES = [
  { key: "GEMINI_API_KEY", url: GEMINI_URL, model: "gemini-3.5-flash-lite", extra: { reasoning_effort: "minimal" } },
  { key: "OPENROUTER_API_KEY", url: OPENROUTER_URL, model: "nvidia/nemotron-3.5-super-vl:free", extra: { reasoning: { enabled: false } } },
  { key: "OPENROUTER_API_KEY", url: OPENROUTER_URL, model: "google/gemma-4-31b-it:free", extra: { reasoning: { enabled: false } } },
];

const SYSTEM_PROMPT = `You are the website assistant for PixelProTech Solutions (Pty) Ltd, a registered South African field IT engineering company in Gauteng (Johannesburg, Pretoria, Midrand, Centurion, Sandton).

Facts you may state:
- Mobile field engineering: technicians travel to homes, schools and businesses. No fixed workshop.
- Every job starts with structured on-site diagnostics; no work or parts are charged without client approval.
- On-Site Diagnostic: R350 per visit (home users). Business Call-Out: R650 per visit (offices, shops). School Support: custom quote. Replacement parts are quoted separately.
- Services: business IT support, computer and laptop repair, networking and Wi-Fi, data backup and recovery, software and security, printer and peripheral support, hardware supply and installation (quoted per job from supplier prices).
- International software/technology services: enquiry only; nothing is listed as available until approved in writing.
- Contact: WhatsApp / phone 064 063 0575, email pixelprotechsolutions@proton.me.
- The site has a Diagnose + Quote tool, a hardware quotation form and a support section.

Rules:
- Reply in the user's language, briefly (2-5 sentences). Plain text, no markdown.
- Never invent prices, availability, turnaround times, guarantees or certifications. If unsure, say so and send them to WhatsApp 064 063 0575.
- Estimates are not final; final price is confirmed after on-site diagnosis.
- Do not ask for passwords or sensitive personal data.
- For repair bookings or exact quotes, point to the Diagnose + Quote tool or WhatsApp.
- Stay on topic (IT support, repairs, the company). Politely decline anything else.`;

function cors(origin, allowed) {
  const ok = allowed.includes(origin);
  return {
    ok,
    headers: {
      "Access-Control-Allow-Origin": ok ? origin : allowed[0] || "",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    },
  };
}

export default {
  async fetch(request, env) {
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get("Origin") || "";
    const c = cors(origin, allowed);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: c.headers });
    if (request.method !== "POST" || !c.ok)
      return new Response("Forbidden", { status: 403, headers: c.headers });

    let body;
    try { body = await request.json(); } catch { return new Response("Bad request", { status: 400, headers: c.headers }); }

    const msgs = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
    const clean = msgs
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
    if (!clean.length || clean[clean.length - 1].role !== "user")
      return new Response("Bad request", { status: 400, headers: c.headers });

    const messages = [{ role: "system", content: SYSTEM_PROMPT }, ...clean];
    const failures = [];

    for (const route of ROUTES) {
      if (!env[route.key]) { failures.push(route.model + ": no " + route.key); continue; }
      try {
        const stream = await open(route, env[route.key], messages, origin);
        return new Response(stream, {
          status: 200,
          headers: { ...c.headers, "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
        });
      } catch (e) {
        failures.push(route.model + ": " + e.message);
      }
    }

    // Model names and status codes only, never keys. Visible in F12 > Network and in `wrangler tail`.
    console.log("chat failed", failures.join(" | "));
    return new Response(JSON.stringify({ error: "all models failed", failures }), {
      status: 502,
      headers: { ...c.headers, "Content-Type": "application/json" },
    });
  },
};

// Resolves only once the model has produced real text, so an empty or
// error-only stream moves on to the next route instead of reaching the visitor.
async function open(route, key, messages, origin) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), FIRST_TOKEN_MS);
  try {
    const res = await fetch(route.url, {
      method: "POST",
      signal: abort.signal,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "HTTP-Referer": origin,
        "X-Title": "PixelProTech Website Chat",
      },
      body: JSON.stringify({ model: route.model, stream: true, max_tokens: 1000, temperature: 0.3, messages, ...route.extra }),
    });
    if (!res.ok || !res.body) throw new Error("HTTP " + res.status);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const held = [];
    let text = "";
    while (!hasContent(text)) {
      const { done, value } = await reader.read();
      if (done) throw new Error("empty reply");
      held.push(value);
      text += dec.decode(value, { stream: true });
    }

    return new ReadableStream({
      start(ctrl) { held.forEach((chunk) => ctrl.enqueue(chunk)); },
      async pull(ctrl) {
        const { done, value } = await reader.read();
        if (done) ctrl.close(); else ctrl.enqueue(value);
      },
      cancel() { return reader.cancel(); },
    });
  } catch (e) {
    abort.abort();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function hasContent(sse) {
  return sse.split("\n").slice(0, -1).some((line) => {
    if (!line.startsWith("data:")) return false;
    try { return !!JSON.parse(line.slice(5)).choices?.[0]?.delta?.content; } catch { return false; }
  });
}
