// The call to Claude, through the API of Anthropic. One call with the answer kept to a JSON schema, a server-side
// fallback after a refusal, and no retry by the SDK.

import Anthropic from "@anthropic-ai/sdk";
import { systemBlocks, userContent } from "./prompt.js";
import { ANSWER_SCHEMA, checkAnswer } from "./schema.js";

export const MAIN_MODEL = "claude-opus-5-5";
/** How deep the model thinks: the default of Opus 5.5. */
export const EFFORT = "medium";
export const MAX_TOKENS = 16_000;
/** Under the 120 s the function may run on Vercel (vercel.json). */
export const TIMEOUT_MS = 100_000;
/** Server-side fallback after a refusal by the safety classifiers, routed by Anthropic per category. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * Prices of Claude Opus 5.5 in dollars per million tokens. Writing to the cache is at the price of the 1-hour cache
 * (lib/prompt.js), twice the input price. An answer by a fallback model costs less.
 */
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 8 };

/** The client of the SDK. It logs no request details: no photos or reports in the logs. */
export function makeClient(apiKey) {
  return new Anthropic({ apiKey, logLevel: "warn" });
}

/**
 * The tokens of one call, also the attempts inside it (a server-side fallback after a refusal): `usage.iterations` is
 * then the source of truth, the top level covers only the last attempt.
 */
function usageOf(message) {
  const usage = message?.usage ?? {};
  const parts = usage.iterations?.length ? usage.iterations : [usage];
  const total = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const part of parts) {
    total.input += part.input_tokens ?? 0;
    total.output += part.output_tokens ?? 0;
    total.cacheRead += part.cache_read_input_tokens ?? 0;
    total.cacheWrite += part.cache_creation_input_tokens ?? 0;
  }
  return total;
}

/** What the tokens cost, in dollars, at the prices of the main model. */
export function costUsd(usage) {
  const micro = usage.input * PRICE.input + usage.output * PRICE.output + usage.cacheRead * PRICE.cacheRead + usage.cacheWrite * PRICE.cacheWrite;
  return micro / 1e6;
}

/** A reason for the log and the screen: a code, never text from the request or the answer. */
function reasonOf(error) {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "time-out";
  if (error instanceof Anthropic.APIConnectionError) return "geen verbinding";
  if (error instanceof Anthropic.APIError) return `fout ${error.status ?? "onbekend"}`;
  return "onbekende fout";
}

/**
 * One assessment: the photos (and the report, if any) go to the model, the answer comes back checked.
 * Returns { ok: true, answer, usage, model } or { ok: false, reason, usage }.
 */
export async function assess(client, { photos, report = "", pole = "" }) {
  let message;
  try {
    message = await client.beta.messages.create(
      {
        model: MAIN_MODEL,
        max_tokens: MAX_TOKENS,
        system: systemBlocks(),
        messages: [{ role: "user", content: userContent({ photos, report, pole }) }],
        output_config: { effort: EFFORT, format: { type: "json_schema", schema: ANSWER_SCHEMA } },
        betas: [FALLBACK_BETA],
        fallbacks: "default",
      },
      { timeout: TIMEOUT_MS, maxRetries: 0 },
    );
  } catch (error) {
    return { ok: false, reason: reasonOf(error), usage: usageOf(null) };
  }

  const usage = usageOf(message);
  // A refusal (also after the server-side fallback) or a cut-off answer has no usable JSON: check before the content.
  if (message.stop_reason === "refusal") return { ok: false, reason: "weigering", usage };
  if (message.stop_reason === "max_tokens") return { ok: false, reason: "afgekapt", usage };

  let parsed;
  try {
    parsed = JSON.parse(message.content.find((block) => block.type === "text")?.text ?? "");
  } catch {
    return { ok: false, reason: "geen geldig antwoord", usage };
  }
  const checked = checkAnswer(parsed, photos.length);
  if (!checked.ok) return { ok: false, reason: "geen geldig antwoord", usage };
  return { ok: true, answer: checked.answer, usage, model: message.model };
}
