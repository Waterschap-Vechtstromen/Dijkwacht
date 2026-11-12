// The log of the pilot on the server: the list of assessments, one assessment opened again, its photos, and the
// verdict of the coordinator. Everything needs the access code: in the header x-toegangscode for reading, in the body
// for the verdict. The store is lib/opslag.js; without one the log is closed.

import { fail, json } from "./antwoord.js";
import { ID } from "./opslag.js";
import { UITKOMSTEN, keepMarkings } from "./schema.js";
import { accessError } from "./toegang.js";

/** The fixed choices of the verdict. "juist_schadebeeld" is what it was, when the damage pattern was wrong. */
export const VERDICT = {
  schadebeeld: ["klopt", "klopt niet"],
  ernst: ["klopt", "te zwaar", "te licht"],
  plek: ["klopt", "deels", "klopt niet"],
  nut: ["ja", "een beetje", "nee"],
  juist_schadebeeld: ["", "weet ik niet", ...UITKOMSTEN],
};
const MAX_NOTE = 300;
const MAX_LISTED = 500;
const NO_STORE = "Het logboek is nog niet ingericht: er is geen opslag gekoppeld. De beoordelingen worden nu niet bewaard.";

/** The access error, the missing-store error, or null. */
function guard(code, { env, store }) {
  return accessError(code, env) ?? (store ? null : fail(503, NO_STORE));
}

const listOf = (items, key) => (items ?? []).map((item) => item[key]).join(" | ");

/** A row of the log: what the model said and the verdict, no photos and no report. */
function summary(record) {
  const answer = record.antwoord;
  const assessment = answer.beoordeling;
  return {
    id: record.id,
    tijd: record.tijd,
    dijkpaal: record.dijkpaal,
    fotos: record.fotos.length,
    schadebeeld: assessment.schadebeeld,
    alternatieven: listOf(assessment.alternatieven, "schadebeeld"),
    ernst: assessment.ernst,
    betrouwbaarheid: assessment.betrouwbaarheid,
    faalmechanisme: assessment.faalmechanisme,
    noodmaatregelen: listOf(assessment.noodmaatregelen, "maatregel"),
    markeringen: assessment.markeringen?.length ?? 0,
    plekken: Array.isArray(record.plekken) ? record.plekken.length : null,
    model: answer.model,
    voorbeeldantwoord: answer.nep === true,
    kosten_usd: answer.kosten_usd ?? 0,
    duur_s: Math.round((answer.duur_ms ?? 0) / 1000),
    kennis_versie: record.kennis_versie,
    deel: partOf(record),
    oordeel: record.oordeel,
  };
}

async function readRecords(store) {
  const ids = (await store.recordIds()).slice(0, MAX_LISTED);
  const records = [];
  // Ten at a time: quick enough for an evening of assessments, without a burst of requests to the store.
  for (let start = 0; start < ids.length; start += 10) {
    records.push(...(await Promise.all(ids.slice(start, start + 10).map((id) => store.readRecord(id)))));
  }
  return records.filter(Boolean).sort((a, b) => b.tijd.localeCompare(a.tijd));
}

/** The two parts of the log. An assessment kept before there were parts is a trial. */
export const PARTS = ["proef", "oefening"];
const partOf = (record) => (record.deel === "oefening" ? "oefening" : "proef");

/**
 * GET /api/logboek: every assessment, trials and exercise alike (the screen splits them), with the switch: whether the
 * exercise is running. GET /api/logboek?id=...: one assessment whole, with the number of photos.
 */
export async function handleLog(request, deps) {
  const denied = guard(request.headers.get("x-toegangscode"), deps);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (id === null) {
      const [stand, records] = await Promise.all([deps.store.readMode(), readRecords(deps.store)]);
      return json(200, { stand, beoordelingen: records.map(summary) });
    }
    if (!ID.test(id)) return fail(400, "Deze beoordeling bestaat niet.");
    const record = await deps.store.readRecord(id);
    if (!record) return fail(404, "Deze beoordeling is niet gevonden.");
    return json(200, { ...record, deel: partOf(record), fotos: record.fotos.length });
  } catch (error) {
    console.log(`logboek lezen mislukt: ${error?.name ?? "fout"}`);
    return fail(502, "Het logboek kon niet gelezen worden. Probeer het opnieuw.");
  }
}

/** GET /api/foto?id=...&n=1: a photo of an assessment, numbered from 1. */
export async function handlePhoto(request, deps) {
  const denied = guard(request.headers.get("x-toegangscode"), deps);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const id = params.get("id") ?? "";
  const number = Number(params.get("n"));
  if (!ID.test(id) || !Number.isInteger(number) || number < 1) return fail(400, "Deze foto bestaat niet.");
  try {
    const record = await deps.store.readRecord(id);
    const path = record?.fotos[number - 1]?.pad;
    const photo = path ? await deps.store.readPhoto(path) : null;
    if (!photo) return fail(404, "Deze foto is niet gevonden.");
    return new Response(photo.body, {
      headers: { "content-type": photo.type, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    });
  } catch (error) {
    console.log(`foto lezen mislukt: ${error?.name ?? "fout"}`);
    return fail(502, "De foto kon niet gelezen worden. Probeer het opnieuw.");
  }
}

/** The body of a POST with the access code checked, or the error answer. */
async function readPost(request, deps) {
  let body;
  try {
    body = await request.json();
  } catch {
    return { error: fail(400, "De aanvraag is niet goed aangekomen. Probeer het opnieuw.") };
  }
  if (body === null || typeof body !== "object") return { error: fail(400, "De aanvraag is niet goed aangekomen. Probeer het opnieuw.") };
  const denied = guard(body.code, deps);
  return denied ? { error: denied } : { body };
}

/**
 * POST /api/stand { code, oefening }: starts (true) or ends (false) the exercise. From then on new assessments go with
 * the exercise or with the trials; what was already kept stays where it is.
 */
export async function handleMode(request, deps) {
  const { body, error } = await readPost(request, deps);
  if (error) return error;
  if (typeof body.oefening !== "boolean") return fail(400, "Kies of de oefening begint of stopt.");
  const stand = { oefening: body.oefening, sinds: body.oefening ? new Date().toISOString() : null };
  try {
    await deps.store.saveMode(stand);
    return json(200, { stand });
  } catch (failure) {
    console.log(`stand bewaren mislukt: ${failure?.name ?? "fout"}`);
    return fail(502, "Het lukte niet om de oefening te starten of te stoppen. Probeer het opnieuw.");
  }
}

/** POST /api/deel { code, id, deel }: moves one assessment to the trials or to the exercise. */
export async function handlePart(request, deps) {
  const { body, error } = await readPost(request, deps);
  if (error) return error;
  if (typeof body.id !== "string" || !ID.test(body.id)) return fail(400, "Deze beoordeling bestaat niet.");
  if (!PARTS.includes(body.deel)) return fail(400, "Kies proef of oefening.");
  try {
    const record = await deps.store.readRecord(body.id);
    if (!record) return fail(404, "Deze beoordeling is niet gevonden.");
    await deps.store.saveRecord({ ...record, deel: body.deel });
    return json(200, { deel: body.deel });
  } catch (failure) {
    console.log(`deel bewaren mislukt: ${failure?.name ?? "fout"}`);
    return fail(502, "Het lukte niet om de beoordeling te verplaatsen. Probeer het opnieuw.");
  }
}

/** How many boxes a person may draw on one photo, how many a request may carry, and how long the words may be. */
const MAX_PLACES_PER_PHOTO = 12;
const MAX_PLACES = 36;
const MAX_PLACE_WORDS = 60;

const isPlace = (item) =>
  item !== null &&
  typeof item === "object" &&
  ["foto", "links", "boven", "breedte", "hoogte"].every((name) => Number.isFinite(item[name])) &&
  typeof item.wat === "string" &&
  item.wat.length <= MAX_PLACE_WORDS;

/**
 * POST /api/plekken { code, id, plekken }: the places on the photos as a person corrected them, in the same form as the
 * markings of the model. They are kept next to the answer of the model, which stays as it was. An empty list says
 * there is nothing to point out; null takes the correction away again.
 */
export async function handleMarkings(request, deps) {
  const { body, error } = await readPost(request, deps);
  if (error) return error;
  if (typeof body.id !== "string" || !ID.test(body.id)) return fail(400, "Deze beoordeling bestaat niet.");
  const places = body.plekken;
  if (places !== null && !(Array.isArray(places) && places.length <= MAX_PLACES && places.every(isPlace))) {
    return fail(400, "Deze plekken kunnen niet bewaard worden.");
  }
  try {
    const record = await deps.store.readRecord(body.id);
    if (!record) return fail(404, "Deze beoordeling is niet gevonden.");
    const kept =
      places === null
        ? null
        : keepMarkings(places, record.fotos.length, MAX_PLACES_PER_PHOTO).map((place) => ({ ...place, wat: place.wat.trim() }));
    await deps.store.saveRecord({ ...record, plekken: kept, plekken_tijd: new Date().toISOString() });
    return json(200, { plekken: kept });
  } catch (failure) {
    console.log(`plekken bewaren mislukt: ${failure?.name ?? "fout"}`);
    return fail(502, "De plekken konden niet bewaard worden. Probeer het opnieuw.");
  }
}

/** The changes of a verdict, checked against the fixed choices, or null when something is not allowed. */
function readVerdict(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const change = {};
  for (const [name, choices] of Object.entries(VERDICT)) {
    if (!(name in raw)) continue;
    if (!choices.includes(raw[name])) return null;
    change[name] = raw[name];
  }
  if ("notitie" in raw) {
    if (typeof raw.notitie !== "string" || raw.notitie.length > MAX_NOTE) return null;
    change.notitie = raw.notitie.trim();
  }
  return Object.keys(change).length ? change : null;
}

/** POST /api/oordeel { code, id, oordeel }: adds to the verdict or changes it. Parts may come one by one. */
export async function handleVerdict(request, deps) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Het oordeel is niet goed aangekomen. Probeer het opnieuw.");
  }
  const denied = guard(body?.code, deps);
  if (denied) return denied;
  if (typeof body.id !== "string" || !ID.test(body.id)) return fail(400, "Deze beoordeling bestaat niet.");
  const change = readVerdict(body.oordeel);
  if (!change) return fail(400, "Dit oordeel kan niet bewaard worden.");
  try {
    const record = await deps.store.readRecord(body.id);
    if (!record) return fail(404, "Deze beoordeling is niet gevonden.");
    const verdict = { schadebeeld: "", juist_schadebeeld: "", ernst: "", plek: "", nut: "", notitie: "", ...record.oordeel, ...change };
    if (verdict.schadebeeld === "klopt") verdict.juist_schadebeeld = "";
    verdict.tijd = new Date().toISOString();
    await deps.store.saveRecord({ ...record, oordeel: verdict });
    return json(200, { oordeel: verdict });
  } catch (error) {
    console.log(`oordeel bewaren mislukt: ${error?.name ?? "fout"}`);
    return fail(502, "Het oordeel kon niet bewaard worden. Probeer het opnieuw.");
  }
}
