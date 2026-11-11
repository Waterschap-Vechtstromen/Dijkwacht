import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PHOTO_BASE64, handleAssess } from "../lib/handler.js";
import { fakeAnswer } from "../lib/nepmodel.js";

const CODE = "alleen-voor-de-tests";
const PHOTO = { type: "image/jpeg", data: "AAAA" };

const request = (body) =>
  new Request("http://localhost/api/beoordeel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** The dependencies of the handler, with a model client that answers with the example answer. */
function deps(env = { DIJKWACHT_TOEGANGSCODE: CODE }) {
  const made = [];
  const client = {
    beta: {
      messages: {
        create: async () => ({
          model: "claude-opus-5-5",
          stop_reason: "end_turn",
          content: [{ type: "text", text: JSON.stringify({ ...fakeAnswer(), schadebeeld: "Kwel" }) }],
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      },
    },
  };
  return { env, made, makeClient: (key) => (made.push(key), client) };
}

test("a wrong access code gives 401 and nothing goes to the model", async () => {
  const d = deps({ DIJKWACHT_TOEGANGSCODE: CODE, DIJKWACHT_ANTHROPIC_KEY: "sk-test" });
  const response = await handleAssess(request({ code: "fout", fotos: [PHOTO] }), d);
  assert.equal(response.status, 401);
  assert.deepEqual(d.made, []);
});

test("on Vercel without a configured access code the tool is closed", async () => {
  const response = await handleAssess(request({ code: "", fotos: [PHOTO] }), deps({ VERCEL: "1" }));
  assert.equal(response.status, 503);
});

test("on a developer's machine without a configured code the tool is open", async () => {
  const response = await handleAssess(request({ fotos: [PHOTO] }), deps({}));
  assert.equal(response.status, 200);
});

test("without a key the fake model answers, and the answer says so", async () => {
  const d = deps();
  const response = await handleAssess(request({ code: CODE, fotos: [PHOTO] }), d);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.nep, true);
  assert.equal(body.beoordeling.schadebeeld, fakeAnswer().schadebeeld);
  assert.deepEqual(d.made, []);
});

test("with a key the model answers, and the answer carries tokens and cost", async () => {
  const d = deps({ DIJKWACHT_TOEGANGSCODE: CODE, DIJKWACHT_ANTHROPIC_KEY: "sk-test" });
  const response = await handleAssess(request({ code: CODE, fotos: [PHOTO], melding: "Natte plek", dijkpaal: "DP 12" }), d);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.nep, false);
  assert.equal(body.beoordeling.schadebeeld, "Kwel");
  assert.deepEqual(d.made, ["sk-test"]);
  assert.equal(typeof body.kosten_usd, "number");
  assert.deepEqual(Object.keys(body.tokens).sort(), ["cacheRead", "cacheWrite", "input", "output"]);
});

test("a body that is not JSON gives 400", async () => {
  const response = await handleAssess(request("geen json"), deps());
  assert.equal(response.status, 400);
});

test("a request without a photo gives 400", async () => {
  const response = await handleAssess(request({ code: CODE, fotos: [] }), deps());
  assert.equal(response.status, 400);
});

test("a request with more than three photos gives 400", async () => {
  const response = await handleAssess(request({ code: CODE, fotos: [PHOTO, PHOTO, PHOTO, PHOTO] }), deps());
  assert.equal(response.status, 400);
});

test("a file that is not a JPEG, PNG or WebP image gives 400", async () => {
  const response = await handleAssess(request({ code: CODE, fotos: [{ type: "image/svg+xml", data: "AAAA" }] }), deps());
  assert.equal(response.status, 400);
});

test("photo data that is not base64 gives 400", async () => {
  const response = await handleAssess(request({ code: CODE, fotos: [{ type: "image/jpeg", data: "<script>" }] }), deps());
  assert.equal(response.status, 400);
});

test("a photo that is too large gives 413", async () => {
  const big = { type: "image/jpeg", data: "A".repeat(MAX_PHOTO_BASE64 + 4) };
  const response = await handleAssess(request({ code: CODE, fotos: [big] }), deps());
  assert.equal(response.status, 413);
});

test("a report that is too long gives 400", async () => {
  const response = await handleAssess(request({ code: CODE, fotos: [PHOTO], melding: "x".repeat(4001) }), deps());
  assert.equal(response.status, 400);
});

test("when the model gives no usable answer the response is 502 with the reason", async () => {
  const d = deps({ DIJKWACHT_TOEGANGSCODE: CODE, DIJKWACHT_ANTHROPIC_KEY: "sk-test" });
  d.makeClient = () => ({ beta: { messages: { create: async () => ({ stop_reason: "refusal", content: [], usage: {} }) } } });
  const response = await handleAssess(request({ code: CODE, fotos: [PHOTO] }), d);
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.equal(body.reden, "weigering");
});

test("every error answer has a message for the user in the field 'fout'", async () => {
  const response = await handleAssess(request({ code: "fout", fotos: [PHOTO] }), deps());
  const body = await response.json();
  assert.equal(typeof body.fout, "string");
  assert.ok(body.fout.length > 10);
});

test("the answer names the handbook pages and the category of the damage pattern", async () => {
  const response = await handleAssess(request({ code: CODE, fotos: [PHOTO] }), deps());
  const body = await response.json();
  assert.deepEqual(body.handboek, { pagina: 64, categorie: "Uittredend water" });
});

test("an outcome that is no damage pattern has no handbook page", async () => {
  const d = deps({ DIJKWACHT_TOEGANGSCODE: CODE, DIJKWACHT_ANTHROPIC_KEY: "sk-test" });
  const answer = { ...fakeAnswer(), schadebeeld: "Geen schade zichtbaar" };
  d.makeClient = () => ({
    beta: { messages: { create: async () => ({ model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }], usage: {} }) } },
  });
  const body = await (await handleAssess(request({ code: CODE, fotos: [PHOTO] }), d)).json();
  assert.equal(body.handboek, null);
});
