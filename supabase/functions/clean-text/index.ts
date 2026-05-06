// AI text cleaning via Lovable AI Gateway. Cheapest model, chunked, idempotent.
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SYSTEM = `You are a text cleaner for a speed reading app. Given raw extracted text from a PDF, EPUB, or article, return ONLY the cleaned body text with no commentary.

Remove:
- Repeated headers/footers
- Page numbers
- Footnote references (e.g. [1], ¹)
- Publisher/copyright notices
- "Visit our website at..." type filler
- Excessive blank lines (max 1 blank line between paragraphs)
- Any text that is clearly metadata, not prose

Preserve:
- All actual body content
- Paragraph breaks
- Chapter headings (keep them, they help navigation)
- Dialogue and quotes
- Lists that are part of the content

Return only the cleaned text. No explanation. No preamble.`;

const CHUNK_WORDS = 4000;
const MAX_CHUNKS = 12; // hard cap to stay under 150s edge timeout
const CONCURRENCY = 4;

function chunk(text: string): string[] {
  const words = text.split(/(\s+)/); // keep whitespace
  const out: string[] = [];
  let cur = "";
  let count = 0;
  for (const w of words) {
    cur += w;
    if (/\S/.test(w)) count++;
    if (count >= CHUNK_WORDS && /\n\n/.test(cur)) {
      out.push(cur); cur = ""; count = 0;
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

async function cleanChunk(text: string, key: string): Promise<string> {
  const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash-lite",
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: text },
      ],
    }),
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error(`AI ${r.status}: ${t.slice(0, 200)}`);
  }
  const data = await r.json();
  return data.choices?.[0]?.message?.content ?? text;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const { text } = await req.json();
    if (!text || typeof text !== "string") {
      return new Response(JSON.stringify({ error: "text required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const key = Deno.env.get("LOVABLE_API_KEY");
    if (!key) throw new Error("LOVABLE_API_KEY not set");

    const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
    // Skip AI for very short content; rule-based is enough.
    if (wordCount < 500) {
      return new Response(JSON.stringify({ cleaned: text, skipped: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let chunks = chunk(text);
    let truncated = false;
    if (chunks.length > MAX_CHUNKS) {
      // Too big to clean within edge timeout — clean the first MAX_CHUNKS,
      // append remainder raw. Better than 504-ing the whole import.
      truncated = true;
      const tail = chunks.slice(MAX_CHUNKS).join("");
      chunks = chunks.slice(0, MAX_CHUNKS);
      chunks.push(tail); // last entry kept raw via the catch path below
    }

    const cleaned: string[] = new Array(chunks.length);
    let cursor = 0;
    async function worker() {
      while (true) {
        const i = cursor++;
        if (i >= chunks.length) return;
        if (truncated && i === chunks.length - 1) {
          cleaned[i] = chunks[i]; // raw tail
          continue;
        }
        try {
          cleaned[i] = await cleanChunk(chunks[i], key);
        } catch (e) {
          console.error("chunk failed, keeping raw:", e);
          cleaned[i] = chunks[i];
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, worker));

    const out = cleaned.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
    return new Response(JSON.stringify({ cleaned: out, truncated }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("clean-text error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
