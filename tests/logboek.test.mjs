import { test } from "node:test";
import assert from "node:assert/strict";
import { handleAssess } from "../lib/handler.js";
import { handleLog, handlePhoto, handleVerdict } from "../lib/logboek.js";
import { fakeAnswer } from "../lib/nepmodel.js";
import { archive, blobBucket, memoryBucket } from "../lib/opslag.js";
import { KENNIS_VERSIE } from "../lib/prompt.js";

const CODE = "alleen-voor-de-tests";
const ENV = { DIJKWACHT_TOEGANGSCODE: CODE };
// A tiny JPEG is not needed: the store keeps bytes, whatever they are.
const PHOTO = { type: "image/jpeg", data: Buffer.from("foto-een").toString("base64") };
const PHOTO_2 = { type: "image/png", data: Buffer.from("foto-twee").toString("base64") };

const post = (path, body) =>
  new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const get = (path, code = CODE) => new Request(`http://localhost${path}`, { headers: code === null ? {} : { "x-toegangscode": code } });

/** A fresh store in memory and a model client that answers with the example answer and records what it got. */
function setup({ key = true } = {}) {
  const store = archive(memoryBucket());
  const sent = [];
  const client = {
    beta: {
      messages: {
        create: async (params) => {
          sent.push(params);
          return {
            model: "claude-opus-5-5",
            stop_reason: "end_turn",
            content: [{ type: "text", text: JSON.stringify(fakeAnswer()) }],
            usage: { input_tokens: 10, output_tokens: 5 },
          };
        },
      },
    },
  };
  const env = key ? { ...ENV, DIJKWACHT_ANTHROPIC_KEY: "sk-test" } : ENV;
  return { store, sent, deps: { env, store, makeClient: () => client } };
}

async function assessOnce(deps, body = {}) {
  const response = await handleAssess(post("/api/beoordeel", { code: CODE, fotos: [PHOTO, PHOTO_2], melding: "Natte plek", dijkpaal: "DP 12", ...body }), deps);
  return response.json();
}

// ---------- Keeping an assessment ----------

test("an assessment is kept with its photos, the report and the version of the knowledge", async () => {
  const { store, deps } = setup();
  const body = await assessOnce(deps);
  assert.equal(body.bewaard, true);
  assert.match(body.id, /^[0-9a-f-]{36}$/);

  const record = await store.readRecord(body.id);
  assert.equal(record.dijkpaal, "DP 12");
  assert.equal(record.melding, "Natte plek");
  assert.equal(record.kennis_versie, KENNIS_VERSIE);
  assert.equal(record.antwoord.model, "claude-opus-5-5");
  assert.equal(record.antwoord.beoordeling.schadebeeld, fakeAnswer().schadebeeld);
  assert.equal(record.oordeel, null);
  assert.deepEqual(record.fotos.map((photo) => photo.type), ["image/jpeg", "image/png"]);

  const second = await store.readPhoto(record.fotos[1].pad);
  assert.equal(second.type, "image/png");
  assert.equal(await new Response(second.body).text(), "foto-twee");
});

test("without a store the assessment still comes back, marked as not kept", async () => {
  const { deps } = setup();
  const response = await handleAssess(post("/api/beoordeel", { code: CODE, fotos: [PHOTO] }), { ...deps, store: null });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.bewaard, false);
  assert.equal(body.id, null);
});

test("when the store fails the assessment still comes back, marked as not kept", async () => {
  const { deps } = setup();
  const broken = { saveRecord: async () => { throw new Error("opslag weg"); }, savePhoto: async () => { throw new Error("opslag weg"); } };
  const response = await handleAssess(post("/api/beoordeel", { code: CODE, fotos: [PHOTO] }), { ...deps, store: broken });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.bewaard, false);
});

test("a failed assessment is not kept", async () => {
  const { store, deps } = setup();
  deps.makeClient = () => ({ beta: { messages: { create: async () => ({ stop_reason: "refusal", content: [], usage: {} }) } } });
  await handleAssess(post("/api/beoordeel", { code: CODE, fotos: [PHOTO] }), deps);
  assert.deepEqual(await store.recordIds(), []);
});

// ---------- The log ----------

test("the log needs the access code", async () => {
  const { deps } = setup();
  assert.equal((await handleLog(get("/api/logboek", null), deps)).status, 401);
  assert.equal((await handleLog(get("/api/logboek", "fout"), deps)).status, 401);
});

test("the log is closed when no store is connected", async () => {
  const { deps } = setup();
  const response = await handleLog(get("/api/logboek"), { ...deps, store: null });
  assert.equal(response.status, 503);
  assert.match((await response.json()).fout, /opslag/);
});

test("the log lists every assessment, newest first, as a summary without photos or report", async () => {
  const { deps } = setup();
  const first = await assessOnce(deps, { dijkpaal: "DP 1" });
  const second = await assessOnce(deps, { dijkpaal: "DP 2" });
  const body = await (await handleLog(get("/api/logboek"), deps)).json();
  assert.deepEqual(body.beoordelingen.map((row) => row.id), [second.id, first.id]);
  const row = body.beoordelingen[0];
  assert.equal(row.dijkpaal, "DP 2");
  assert.equal(row.schadebeeld, fakeAnswer().schadebeeld);
  assert.equal(row.fotos, 2);
  assert.equal(row.oordeel, null);
  assert.equal(row.melding, undefined);
});

/** Moves the time of a kept assessment, as if it was made then. */
async function madeAt(store, id, time) {
  const record = await store.readRecord(id);
  await store.saveRecord({ ...record, tijd: time });
}

test("before the start of the exercise the log shows every assessment and says they are trials", async () => {
  const { store, deps } = setup();
  const trial = await assessOnce(deps);
  await madeAt(store, trial.id, "2026-11-13T10:00:00.000Z");
  const env = { ...deps.env, DIJKWACHT_OEFENING_START: "2026-11-13T18:00+01:00" };
  const now = () => Date.parse("2026-11-13T12:00:00Z");
  const body = await (await handleLog(get("/api/logboek"), { ...deps, env, now })).json();
  assert.equal(body.deel, "proef");
  assert.equal(body.vanaf, "2026-11-13T17:00:00.000Z");
  assert.deepEqual(body.beoordelingen.map((row) => row.id), [trial.id]);
});

test("from the start of the exercise the log shows only the assessments made since", async () => {
  const { store, deps } = setup();
  const trial = await assessOnce(deps);
  const real = await assessOnce(deps);
  await madeAt(store, trial.id, "2026-11-13T16:59:00.000Z");
  await madeAt(store, real.id, "2026-11-13T17:30:00.000Z");
  const env = { ...deps.env, DIJKWACHT_OEFENING_START: "2026-11-13T18:00" }; // no offset: Dutch winter time
  const now = () => Date.parse("2026-11-13T18:00:00Z");
  const body = await (await handleLog(get("/api/logboek"), { ...deps, env, now })).json();
  assert.equal(body.deel, "oefening");
  assert.deepEqual(body.beoordelingen.map((row) => row.id), [real.id]);
});

test("without a start, or with one that is no time, the log shows everything", async () => {
  const { deps } = setup();
  await assessOnce(deps);
  for (const start of [undefined, "vrijdagavond"]) {
    const env = { ...deps.env, DIJKWACHT_OEFENING_START: start };
    const body = await (await handleLog(get("/api/logboek"), { ...deps, env })).json();
    assert.equal(body.deel, "alles");
    assert.equal(body.beoordelingen.length, 1);
  }
});

test("one assessment comes back whole, with the number of photos but not the photos themselves", async () => {
  const { deps } = setup();
  const { id } = await assessOnce(deps);
  const body = await (await handleLog(get(`/api/logboek?id=${id}`), deps)).json();
  assert.equal(body.id, id);
  assert.equal(body.melding, "Natte plek");
  assert.equal(body.antwoord.beoordeling.schadebeeld, fakeAnswer().schadebeeld);
  assert.equal(body.fotos, 2);
});

test("an unknown or malformed id gives 404 or 400", async () => {
  const { deps } = setup();
  assert.equal((await handleLog(get("/api/logboek?id=00000000-0000-4000-8000-000000000000"), deps)).status, 404);
  assert.equal((await handleLog(get("/api/logboek?id=../geheim"), deps)).status, 400);
});

// ---------- Photos ----------

test("a photo comes back with its type, only with the access code", async () => {
  const { deps } = setup();
  const { id } = await assessOnce(deps);
  const response = await handlePhoto(get(`/api/foto?id=${id}&n=2`), deps);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(await response.text(), "foto-twee");
  assert.equal((await handlePhoto(get(`/api/foto?id=${id}&n=1`, "fout"), deps)).status, 401);
});

test("a photo number that does not exist gives 404", async () => {
  const { deps } = setup();
  const { id } = await assessOnce(deps);
  assert.equal((await handlePhoto(get(`/api/foto?id=${id}&n=3`), deps)).status, 404);
  assert.equal((await handlePhoto(get(`/api/foto?id=${id}&n=x`), deps)).status, 400);
});

// ---------- The verdict ----------

test("a verdict is kept with the assessment and shows in the log", async () => {
  const { store, deps } = setup();
  const { id } = await assessOnce(deps);
  const response = await handleVerdict(post("/api/oordeel", { code: CODE, id, oordeel: { schadebeeld: "klopt niet", juist_schadebeeld: "Kwel", ernst: "te zwaar" } }), deps);
  assert.equal(response.status, 200);
  const verdict = (await store.readRecord(id)).oordeel;
  assert.equal(verdict.schadebeeld, "klopt niet");
  assert.equal(verdict.juist_schadebeeld, "Kwel");
  assert.equal(verdict.ernst, "te zwaar");
  assert.equal(typeof verdict.tijd, "string");

  const log = await (await handleLog(get("/api/logboek"), deps)).json();
  assert.equal(log.beoordelingen[0].oordeel.juist_schadebeeld, "Kwel");
});

test("a verdict can be given in parts and changed later", async () => {
  const { store, deps } = setup();
  const { id } = await assessOnce(deps);
  await handleVerdict(post("/api/oordeel", { code: CODE, id, oordeel: { schadebeeld: "klopt niet", juist_schadebeeld: "Kwel" } }), deps);
  await handleVerdict(post("/api/oordeel", { code: CODE, id, oordeel: { nut: "een beetje", notitie: "  zand gemist  " } }), deps);
  await handleVerdict(post("/api/oordeel", { code: CODE, id, oordeel: { schadebeeld: "klopt" } }), deps);
  const verdict = (await store.readRecord(id)).oordeel;
  assert.equal(verdict.schadebeeld, "klopt");
  assert.equal(verdict.juist_schadebeeld, "", "the right damage pattern goes when the model was right after all");
  assert.equal(verdict.nut, "een beetje");
  assert.equal(verdict.notitie, "zand gemist");
});

test("a verdict outside the fixed choices gives 400 and changes nothing", async () => {
  const { store, deps } = setup();
  const { id } = await assessOnce(deps);
  for (const oordeel of [{ ernst: "misschien" }, { juist_schadebeeld: "Mol" }, { nut: true }, { notitie: "x".repeat(301) }]) {
    const response = await handleVerdict(post("/api/oordeel", { code: CODE, id, oordeel }), deps);
    assert.equal(response.status, 400, JSON.stringify(oordeel));
  }
  assert.equal((await store.readRecord(id)).oordeel, null);
});

test("a verdict needs the access code and an existing assessment", async () => {
  const { deps } = setup();
  const { id } = await assessOnce(deps);
  assert.equal((await handleVerdict(post("/api/oordeel", { code: "fout", id, oordeel: { nut: "ja" } }), deps)).status, 401);
  assert.equal((await handleVerdict(post("/api/oordeel", { code: CODE, id: "00000000-0000-4000-8000-000000000000", oordeel: { nut: "ja" } }), deps)).status, 404);
});

test("the screen offers the same choices for the verdict as the server accepts", async () => {
  const { KEUZES } = await import("../public/lijsten.js");
  const { VERDICT } = await import("../lib/logboek.js");
  assert.deepEqual(KEUZES.juist_schadebeeld, VERDICT.juist_schadebeeld.filter(Boolean));
  for (const name of ["schadebeeld", "ernst", "nut"]) assert.deepEqual(KEUZES[name].map(([value]) => value), VERDICT[name], name);
});

// ---------- Vercel Blob ----------

test("Vercel Blob is used as a private store, and reads skip the cache so a changed verdict shows at once", async () => {
  const calls = [];
  const files = new Map();
  const sdk = {
    put: async (path, body, options) => {
      calls.push(["put", path, options]);
      files.set(path, { body: Buffer.from(body), type: options.contentType });
    },
    get: async (path, options) => {
      calls.push(["get", path, options]);
      const file = files.get(path);
      return file ? { statusCode: 200, stream: new Response(file.body).body, blob: { contentType: file.type } } : null;
    },
    list: async ({ prefix, cursor }) => {
      calls.push(["list", prefix, cursor]);
      const all = [...files.keys()].filter((path) => path.startsWith(prefix));
      return cursor ? { blobs: all.slice(1).map((pathname) => ({ pathname })), hasMore: false } : { blobs: all.slice(0, 1).map((pathname) => ({ pathname })), hasMore: true, cursor: "verder" };
    },
  };
  const store = archive(blobBucket(sdk));
  await store.saveRecord({ id: "11111111-1111-4111-8111-111111111111", tijd: "2026-11-13T18:00:00Z" });
  await store.saveRecord({ id: "22222222-2222-4222-8222-222222222222", tijd: "2026-11-13T18:05:00Z" });
  assert.equal((await store.readRecord("11111111-1111-4111-8111-111111111111")).tijd, "2026-11-13T18:00:00Z");
  assert.deepEqual((await store.recordIds()).sort(), ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"]);

  for (const [kind, , options] of calls.filter(([kind]) => kind === "put")) assert.equal(options.access, "private", kind);
  assert.ok(calls.filter(([kind]) => kind === "put").every(([, , options]) => options.allowOverwrite === true && options.addRandomSuffix === false));
  assert.ok(calls.filter(([kind]) => kind === "get").every(([, , options]) => options.access === "private" && options.useCache === false));
  assert.ok(calls.some(([kind, , cursor]) => kind === "list" && cursor === "verder"), "the list follows the cursor");
});
