import { z } from "zod";

/**
 * Google Gemini over its REST API (no SDK dependency). Used when GEMINI_API_KEY is set and no Anthropic key is.
 * The key stays on the server. GEMINI_MODEL picks a model; otherwise the newest stable "flash" model is chosen.
 */
const BASE = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta";
const key = () => process.env.GEMINI_API_KEY ?? "";
export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);

export class GeminiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call(path: string, init?: RequestInit, timeoutMs = 30_000) {
  // The time limit covers waiting for Gemini to start answering, not reading a long streamed answer.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, { ...init, signal: ctrl.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": key(), ...init?.headers } });
  } catch (e) {
    throw new GeminiError(504, ctrl.signal.aborted ? "Gemini took too long to answer." : "Could not reach Gemini.");
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new GeminiError(res.status, body?.error?.message ?? `Gemini error ${res.status}`);
  }
  return res;
}

/** Overloaded, rate-limited or unavailable: worth trying again with another model. */
const retryable = (e: unknown) => e instanceof GeminiError && [404, 429, 500, 502, 503, 504].includes(e.status);

let candidates: string[] | null = null;
let available: string[] = [];
/**
 * Models to try, best first: GEMINI_MODEL if set, then the stable "flash" models this key can use (newest first),
 * then the "flash-lite" ones. Google often answers 503 "overloaded" for its newest model, so a request moves down the list.
 */
async function geminiModels(): Promise<string[]> {
  if (candidates) return candidates;
  const res = await call("models?pageSize=200");
  const { models = [] } = await res.json() as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  available = models.map((m) => m.name.replace(/^models\//, "")).filter((n) => /^gemini/.test(n));
  const usable = models.filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
  const ranked = (re: RegExp) => usable.filter((n) => re.test(n)).sort((a, b) => Number(re.exec(b)![1]) - Number(re.exec(a)![1]));
  // Google's "-latest" aliases and 2.5 point at the free-tier models and answer fastest; the newest numbered flash
  // models are often slow, overloaded or paid-only on a free key, so they come last.
  const preferred = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest", "gemini-2.5-flash-lite"].filter((n) => usable.includes(n));
  const list = [process.env.GEMINI_MODEL, ...preferred, ...ranked(/^gemini-(\d+(?:\.\d+)?)-flash$/), ...ranked(/^gemini-(\d+(?:\.\d+)?)-flash-lite$/)].filter((n): n is string => Boolean(n));
  if (!list.length) throw new GeminiError(404, "No Gemini flash model is available for this API key.");
  return (candidates = [...new Set(list)].slice(0, 5));
}
/** The model tried first (shown in the app). */
export async function geminiModel(): Promise<string> { return (await geminiModels())[0]; }
/** Every model a request may use, in order (for diagnostics). */
export async function geminiAllModels(): Promise<{ candidates: string[]; available: string[] }> { await geminiModels(); return { candidates: candidates!, available }; }

/** Runs `fn` with each candidate model until one answers; waits a moment between tries. */
async function withFallback<T>(fn: (model: string) => Promise<T>): Promise<T> {
  const list = await geminiModels();
  const started = Date.now();
  let last: unknown;
  const tried: string[] = [];
  for (let i = 0; i < list.length; i++) {
    if (i > 0 && Date.now() - started > 40_000) break; // stay inside the server's time limit
    const t0 = Date.now();
    try { return await fn(list[i]); } catch (e) {
      last = e;
      if (!retryable(e)) throw e;
      tried.push(`${list[i]} ${(e as GeminiError).status} in ${Date.now() - t0}ms: ${(e as Error).message.slice(0, 120)}`);
      console.warn(`Gemini ${list[i]} failed after ${Date.now() - t0} ms (${(e as GeminiError).status}: ${(e as Error).message.slice(0, 200)}); candidates: ${list.join(", ")}`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw new GeminiError((last as GeminiError).status, tried.join(" | "));
}

type Msg = { role: "user" | "assistant"; content: string };
const contents = (messages: Msg[]) => messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
type Chunk = { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } };

export async function geminiStream(system: string, messages: Msg[], onText: (t: string) => void) {
  // Fallback only before any text has been sent: the stream is opened (and checked) inside withFallback.
  const res = await withFallback((model) => call(`models/${model}:streamGenerateContent?alt=sse`, {
    method: "POST",
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: contents(messages), generationConfig: { maxOutputTokens: 8192 } }),
  }, 15_000));
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "", finish = "", blocked = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const chunk = JSON.parse(line.slice(5)) as Chunk;
      const c = chunk.candidates?.[0];
      for (const p of c?.content?.parts ?? []) if (p.text) onText(p.text);
      if (c?.finishReason) finish = c.finishReason;
      if (chunk.promptFeedback?.blockReason) blocked = chunk.promptFeedback.blockReason;
    }
  }
  if (blocked || finish === "SAFETY" || finish === "PROHIBITED_CONTENT") onText("\n\n_I can't help with that request._");
  if (finish === "MAX_TOKENS") onText("\n\n_(Reply cut short.)_");
}

/** One JSON answer, validated by the caller's schema. */
export type InlineImage = { mime: string; data: string };
export async function geminiJson<T>(system: string, text: string, schemaHint: string, schema: z.ZodType<T>, images: InlineImage[] = []): Promise<T> {
  const res = await withFallback((model) => call(`models/${model}:generateContent`, {
    method: "POST",
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `${system}\n\nAnswer with JSON only, matching this shape:\n${schemaHint}` }] },
      contents: [{ role: "user", parts: [{ text }, ...images.flatMap((im, i) => [{ text: `Photo ${i}:` }, { inlineData: { mimeType: im.mime, data: im.data } }])] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 8192 },
    }),
  }, 20_000));
  const out = await res.json() as Chunk;
  const txt = out.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!txt) throw new Error("The assistant declined this request.");
  let json: unknown;
  try { json = JSON.parse(txt); } catch { throw new Error("AI returned an unreadable answer, please try again."); }
  return schema.parse(json);
}

/** Speech to text: what was said in a short voice message (WAV), written the way the user would type it. */
export async function geminiTranscribe(audio: InlineImage): Promise<string> {
  const res = await withFallback((model) => call(`models/${model}:generateContent`, {
    method: "POST",
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: "Transcribe this voice message exactly, in the language spoken. Moroccan Darija: write it in Latin letters the way Moroccans text (e.g. \"zid sport ghedda f 6 dyal l3chiya\"), keeping French words in French. Arabic: Arabic script. Output only the transcript, nothing else. If nothing is said, output nothing." }] },
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: audio.mime, data: audio.data } }] }],
      generationConfig: { maxOutputTokens: 2048, temperature: 0 },
    }),
  }, 20_000));
  const out = await res.json() as Chunk;
  return (out.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "").trim();
}
