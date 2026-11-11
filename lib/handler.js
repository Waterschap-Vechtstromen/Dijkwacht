// POST /api/beoordeel: checks the access code and the request, asks the model, and answers with JSON.
// Nothing is stored. The log gets one line per request with the outcome and the token counts, never content.

import { assess, costUsd } from "./beoordeling.js";
import { fakeAnswer } from "./nepmodel.js";
import { SCHADEBEELDEN } from "./schema.js";
import { codeOk } from "./toegang.js";

export const MAX_PHOTOS = 3;
/** About 1 MB per photo after base64. Three photos stay under the 4.5 MB a request to a Vercel Function may be. */
export const MAX_PHOTO_BASE64 = 1_400_000;
const MAX_REPORT = 4000;
const MAX_POLE = 100;
const MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const fail = (status, fout, extra = {}) => json(status, { fout, ...extra });

/** Where the handbook describes the damage pattern; null for an outcome that is no damage pattern. */
function handbookOf(answer) {
  const found = SCHADEBEELDEN.find((s) => s.naam === answer.schadebeeld);
  return found ? { pagina: found.pagina, categorie: found.categorie } : null;
}

/** The photos, the report and the dike pole of a request, or the error answer for what is wrong with it. */
function readInput(body) {
  const photos = body.fotos;
  if (!Array.isArray(photos) || photos.length === 0) return { error: fail(400, "Voeg minstens één foto toe.") };
  if (photos.length > MAX_PHOTOS) return { error: fail(400, `Voeg hoogstens ${MAX_PHOTOS} foto's per melding toe.`) };
  for (const photo of photos) {
    if (!MEDIA_TYPES.has(photo?.type)) return { error: fail(400, "Alleen foto's in JPEG, PNG of WebP kunnen beoordeeld worden.") };
    if (typeof photo.data !== "string" || photo.data.length > MAX_PHOTO_BASE64) {
      return { error: fail(413, "Een foto is te groot. Laad de pagina opnieuw en probeer het nog eens.") };
    }
    if (!BASE64.test(photo.data)) return { error: fail(400, "Een foto is niet goed aangekomen. Probeer het opnieuw.") };
  }
  const report = body.melding ?? "";
  const pole = body.dijkpaal ?? "";
  if (typeof report !== "string" || report.length > MAX_REPORT) return { error: fail(400, `De tekst van de melding mag hoogstens ${MAX_REPORT} tekens zijn.`) };
  if (typeof pole !== "string" || pole.length > MAX_POLE) return { error: fail(400, `De dijkpaal mag hoogstens ${MAX_POLE} tekens zijn.`) };
  return { photos: photos.map((photo) => ({ mediaType: photo.type, data: photo.data })), report, pole };
}

/**
 * Handles one request. `env` holds DIJKWACHT_TOEGANGSCODE (the shared code) and DIJKWACHT_ANTHROPIC_KEY (without it
 * the fake model answers); `makeClient` makes the client of the API from the key.
 */
export async function handleAssess(request, { env, makeClient }) {
  const started = Date.now();
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "De aanvraag is niet goed aangekomen. Probeer het opnieuw.");
  }
  if (body === null || typeof body !== "object") return fail(400, "De aanvraag is niet goed aangekomen. Probeer het opnieuw.");

  // On Vercel the tool is closed without a code. On a developer's machine without a code it is open.
  const expected = env.DIJKWACHT_TOEGANGSCODE;
  if (!expected && env.VERCEL) return fail(503, "De tool is nog niet ingericht: er is geen toegangscode ingesteld.");
  if (expected && !codeOk(body.code, expected)) return fail(401, "De toegangscode klopt niet.");

  const input = readInput(body);
  if (input.error) return input.error;

  const key = env.DIJKWACHT_ANTHROPIC_KEY;
  if (!key) {
    console.log(`beoordeel nepmodel fotos=${input.photos.length}`);
    const answer = fakeAnswer();
    return json(200, { beoordeling: answer, handboek: handbookOf(answer), nep: true, model: "nepmodel", tokens: null, kosten_usd: 0, duur_ms: Date.now() - started });
  }

  const result = await assess(makeClient(key), input);
  const duration = Date.now() - started;
  const { input: tokensIn, output: tokensOut, cacheRead, cacheWrite } = result.usage;
  console.log(
    `beoordeel ${result.ok ? "ok" : `mislukt (${result.reason})`} fotos=${input.photos.length} in=${tokensIn} uit=${tokensOut} cache=${cacheRead}/${cacheWrite} ms=${duration}`,
  );
  if (!result.ok) {
    return fail(502, "De beoordeling is niet gelukt. Probeer het opnieuw.", { reden: result.reason });
  }
  return json(200, {
    beoordeling: result.answer,
    handboek: handbookOf(result.answer),
    nep: false,
    model: result.model,
    tokens: result.usage,
    kosten_usd: costUsd(result.usage),
    duur_ms: duration,
  });
}
