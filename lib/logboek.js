// The log of the pilot on the server: the list of assessments, one assessment opened again, its photos, and the
// verdict of the coordinator. Everything needs the access code: in the header x-toegangscode for reading, in the body
// for the verdict. The store is lib/opslag.js; without one the log is closed.

import { fail, json } from "./antwoord.js";
import { ID } from "./opslag.js";
import { UITKOMSTEN } from "./schema.js";
import { accessError } from "./toegang.js";

/** The fixed choices of the verdict. "juist_schadebeeld" is what it was, when the damage pattern was wrong. */
export const VERDICT = {
  schadebeeld: ["klopt", "klopt niet"],
  ernst: ["klopt", "te zwaar", "te licht"],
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
    model: answer.model,
    voorbeeldantwoord: answer.nep === true,
    kosten_usd: answer.kosten_usd ?? 0,
    duur_s: Math.round((answer.duur_ms ?? 0) / 1000),
    kennis_versie: record.kennis_versie,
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

/**
 * The start of the exercise from DIJKWACHT_OEFENING_START, as a time in ms, or null. A time without an offset is Dutch
 * winter time (the exercise is in November); "2026-11-13T18:00" is 18:00 in the Netherlands.
 */
function startOf(env) {
  const text = String(env.DIJKWACHT_OEFENING_START ?? "").trim();
  if (!text) return null;
  const time = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text}+01:00`);
  return Number.isNaN(time) ? null : time;
}

/**
 * The rows the log shows. Before the start of the exercise: everything, called trials. From the start: only what was
 * assessed since, so the exercise begins with an empty log. The trials stay kept, they are only not shown.
 */
function part(records, env, now) {
  const start = startOf(env);
  if (start === null) return { deel: "alles", vanaf: null, records };
  const vanaf = new Date(start).toISOString();
  if (now < start) return { deel: "proef", vanaf, records };
  return { deel: "oefening", vanaf, records: records.filter((record) => Date.parse(record.tijd) >= start) };
}

/** GET /api/logboek: the list. GET /api/logboek?id=...: one assessment whole, with the number of photos. */
export async function handleLog(request, deps) {
  const denied = guard(request.headers.get("x-toegangscode"), deps);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (id === null) {
      const { deel, vanaf, records } = part(await readRecords(deps.store), deps.env, (deps.now ?? Date.now)());
      return json(200, { deel, vanaf, beoordelingen: records.map(summary) });
    }
    if (!ID.test(id)) return fail(400, "Deze beoordeling bestaat niet.");
    const record = await deps.store.readRecord(id);
    if (!record) return fail(404, "Deze beoordeling is niet gevonden.");
    return json(200, { ...record, fotos: record.fotos.length });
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
    const verdict = { schadebeeld: "", juist_schadebeeld: "", ernst: "", nut: "", notitie: "", ...record.oordeel, ...change };
    if (verdict.schadebeeld === "klopt") verdict.juist_schadebeeld = "";
    verdict.tijd = new Date().toISOString();
    await deps.store.saveRecord({ ...record, oordeel: verdict });
    return json(200, { oordeel: verdict });
  } catch (error) {
    console.log(`oordeel bewaren mislukt: ${error?.name ?? "fout"}`);
    return fail(502, "Het oordeel kon niet bewaard worden. Probeer het opnieuw.");
  }
}
