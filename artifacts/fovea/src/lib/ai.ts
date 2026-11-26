// AI features (clean-up, summary, quiz) via Gemini through Firebase AI Logic.
// Runs in the browser with the signed-in user's Firebase credentials; the Firebase
// project only accepts AI requests from authenticated users.
import { getAI, getGenerativeModel, GoogleAIBackend } from "firebase/ai";
import { app } from "./firebase";

const ai = getAI(app, { backend: new GoogleAIBackend() });

// Tried in order; the next one is used only if a model isn't available.
const MODELS = ["gemini-3.6-flash", "gemini-2.5-flash"];

const EXCERPT = 6000; // characters sent for summary/quiz — keeps requests small

function excerpt(text: string) {
  return text.length > EXCERPT ? text.slice(0, EXCERPT) + "…" : text;
}

async function generate(system: string, prompt: string, json = false): Promise<string> {
  let lastError: unknown;
  for (let i = 0; i < MODELS.length; i++) {
    try {
      const model = getGenerativeModel(ai, {
        model: MODELS[i],
        systemInstruction: system,
        generationConfig: json ? { responseMimeType: "application/json" } : undefined,
      });
      const result = await model.generateContent(prompt);
      return result.response.text();
    } catch (e) {
      lastError = e;
      const msg = String((e as { message?: string })?.message ?? e);
      const modelMissing = /not found|404|not supported|unknown model/i.test(msg);
      if (!modelMissing) throw e;
    }
  }
  throw lastError;
}

/** Max characters we send for AI clean-up; longer texts keep the rule-based clean. */
export const AI_CLEAN_MAX_CHARS = 40_000;

export async function aiClean(text: string): Promise<string | null> {
  if (text.length > AI_CLEAN_MAX_CHARS) return null;
  const cleaned = await generate(
    "You are a document cleaner. Remove headers, footers, page numbers, bibliography entries, footnote markers, and other boilerplate. Return ONLY the cleaned body text — no commentary, no markdown.",
    text,
  );
  // Guard against a truncated or runaway response replacing the real text.
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  if (!cleaned.trim() || words(cleaned) < words(text) * 0.5) return null;
  return cleaned;
}

export async function aiSummarize(text: string): Promise<string> {
  return (
    await generate(
      "Summarize the following reading passage in 3–5 sentences as a TL;DR. Be direct and concrete. No markdown.",
      excerpt(text),
    )
  ).trim();
}

export interface QuizQuestion { question: string; options: string[]; answer: number }

export async function aiQuiz(text: string): Promise<{ questions: QuizQuestion[] }> {
  const raw = await generate(
    `Generate exactly 3 multiple-choice comprehension questions about the passage.
Return ONLY valid JSON in this exact shape (no markdown, no extra keys):
{"questions":[{"question":"...","options":["A","B","C","D"],"answer":0},...]}
"answer" is the 0-based index of the correct option.`,
    excerpt(text),
    true,
  );
  return JSON.parse(raw.replace(/```json|```/g, "").trim());
}
