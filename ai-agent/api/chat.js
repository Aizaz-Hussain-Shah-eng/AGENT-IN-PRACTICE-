const BASE = "You are a smart, friendly and precise AI assistant for any subject. Show key steps for maths, science and logic, then state the final answer. Use $...$ and $$...$$ for math. Ground answers in provided documents or images, say when the answer is not there, and never invent facts.";
const MODES = {
  General: "", Mathematics: "Act as a rigorous maths tutor and double-check arithmetic.",
  Physics: "Act as a physics tutor. Define variables and use units.",
  Chemistry: "Act as a chemistry tutor. Balance equations.",
  Biology: "Act as a biology tutor. Explain mechanisms with examples.",
  Coding: "Act as a senior software engineer. Give runnable code in fenced blocks.",
  History: "Act as a history tutor. Give dates, context and balanced views.",
  Writing: "Act as a writing coach and editor."
};
const hits = new Map(); // best effort only: resets when the server restarts
const fail = (msg, status) => new Response(msg, { status });

export async function POST(req) {
  const { API_KEY, ACCESS_CODE, MODEL, API_URL } = process.env;
  if (!API_KEY) return fail("The server has no API_KEY set.", 500);
  if (ACCESS_CODE && req.headers.get("x-access-code") !== ACCESS_CODE) return fail("Wrong access code.", 401);

  const ip = (req.headers.get("x-forwarded-for") || "?").split(",")[0];
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 10) return fail("Too many messages. Wait a minute.", 429);
  hits.set(ip, [...recent, now]);

  const raw = await req.text();
  if (raw.length > 4_000_000) return fail("Attachments are too large.", 413);
  let body;
  try { body = JSON.parse(raw); } catch { return fail("Bad request.", 400); }
  const { messages, mode, facts } = body || {};
  if (!Array.isArray(messages) || !messages.length || messages.length > 21 ||
      !messages.every(m => m && ["user", "assistant"].includes(m.role)) ||
      JSON.stringify(messages, (k, v) => k === "image_url" ? 0 : v).length > 60000)
    return fail("Conversation is too long or invalid. Start a new chat.", 400);

  let system = BASE + " " + (MODES[mode] || "");
  if (typeof facts === "string" && facts) system += "\nAbout the user:\n" + facts.slice(0, 1500);

  const r = await fetch(API_URL || "https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL || "Qwen/Qwen2.5-VL-72B-Instruct:ovhcloud",
      messages: [{ role: "system", content: system }, ...messages],
      max_tokens: 1500, temperature: 0.5, stream: true
    }),
    signal: req.signal
  });
  if (!r.ok) {
    console.error(r.status, await r.text());
    return fail(`The AI provider refused the request (${r.status}). Try again later.`, 502);
  }
  return new Response(r.body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}
