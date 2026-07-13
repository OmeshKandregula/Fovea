import { Router } from "express";
import { openai } from "../lib/ai";
import { requireAuth } from "../middlewares/requireAuth";

const router = Router();

const EXCERPT = 6000; // ~4500 words — keeps cost low and fits model context

function excerpt(text: string) {
  return text.length > EXCERPT ? text.slice(0, EXCERPT) + "…" : text;
}

// POST /api/ai/clean — strip boilerplate from document text
router.post("/ai/clean", requireAuth, async (req, res) => {
  const { text } = req.body as { text: string };
  if (!text) { res.status(400).json({ error: "text required" }); return; }
  try {
    const chat = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 8192,
      messages: [
        {
          role: "system",
          content:
            "You are a document cleaner. Remove headers, footers, page numbers, bibliography entries, footnote markers, and other boilerplate. Return ONLY the cleaned body text — no commentary, no markdown.",
        },
        { role: "user", content: text },
      ],
    });
    const cleaned = chat.choices[0]?.message?.content ?? text;
    res.json({ cleaned });
  } catch (err) {
    req.log?.error({ err }, "AI clean failed");
    res.status(500).json({ error: "AI cleaning failed" });
  }
});

// POST /api/ai/summarize — TL;DR summary
router.post("/ai/summarize", requireAuth, async (req, res) => {
  const { text } = req.body as { text: string };
  if (!text) { res.status(400).json({ error: "text required" }); return; }
  try {
    const chat = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 512,
      messages: [
        {
          role: "system",
          content:
            "Summarize the following reading passage in 3–5 sentences as a TL;DR. Be direct and concrete. No markdown.",
        },
        { role: "user", content: excerpt(text) },
      ],
    });
    const summary = chat.choices[0]?.message?.content ?? "";
    res.json({ summary });
  } catch (err) {
    req.log?.error({ err }, "AI summarize failed");
    res.status(500).json({ error: "Summarize failed" });
  }
});

// POST /api/ai/quiz — 3-question comprehension quiz
router.post("/ai/quiz", requireAuth, async (req, res) => {
  const { text } = req.body as { text: string };
  if (!text) { res.status(400).json({ error: "text required" }); return; }
  try {
    const chat = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_completion_tokens: 1024,
      messages: [
        {
          role: "system",
          content: `Generate exactly 3 multiple-choice comprehension questions about the passage.
Return ONLY valid JSON in this exact shape (no markdown, no extra keys):
{"questions":[{"question":"...","options":["A","B","C","D"],"answer":0},...]}
"answer" is the 0-based index of the correct option.`,
        },
        { role: "user", content: excerpt(text) },
      ],
    });
    const raw = chat.choices[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim());
    res.json(parsed);
  } catch (err) {
    req.log?.error({ err }, "AI quiz failed");
    res.status(500).json({ error: "Quiz generation failed" });
  }
});

export default router;
