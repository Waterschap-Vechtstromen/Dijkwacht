import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_SCHEMA, NOODMAATREGELEN, SCHADEBEELDEN, UITKOMSTEN, checkAnswer, keepMarkings } from "../lib/schema.js";
import { HANDBOEK } from "../lib/kennis.generated.js";
import { fakeAnswer } from "../lib/nepmodel.js";

const headings = new Set([...HANDBOEK.matchAll(/^### (.+)$/gm)].map((m) => m[1]));

test("the list has the 27 damage patterns of the handbook", () => {
  assert.equal(SCHADEBEELDEN.length, 27);
});

test("every damage pattern in the list has its text in the handbook", () => {
  const missing = SCHADEBEELDEN.filter((s) => !headings.has(s.naam)).map((s) => s.naam);
  assert.deepEqual(missing, []);
});

test("every emergency measure in the list has its text in the handbook", () => {
  const missing = NOODMAATREGELEN.filter((name) => !headings.has(name));
  assert.deepEqual(missing, []);
});

test("the outcomes are the damage patterns plus the three other outcomes", () => {
  assert.equal(UITKOMSTEN.length, 30);
  assert.ok(UITKOMSTEN.includes("Niet te beoordelen"));
  assert.ok(UITKOMSTEN.includes("Geen schade zichtbaar"));
  assert.ok(UITKOMSTEN.includes("Bestaande noodmaatregel (monitoring)"));
});

test("every object in the answer schema is closed and requires all its fields", () => {
  const problems = [];
  const walk = (node, path) => {
    if (node.type === "object") {
      if (node.additionalProperties !== false) problems.push(`${path}: additionalProperties`);
      const fields = Object.keys(node.properties).sort();
      if (JSON.stringify(fields) !== JSON.stringify([...node.required].sort())) problems.push(`${path}: required`);
      for (const [name, child] of Object.entries(node.properties)) walk(child, `${path}.${name}`);
    }
    if (node.type === "array") walk(node.items, `${path}[]`);
  };
  walk(ANSWER_SCHEMA, "answer");
  assert.deepEqual(problems, []);
});

test("the example answer of the fake model is a valid answer", () => {
  const result = checkAnswer(fakeAnswer());
  assert.equal(result.ok, true);
});

test("an answer with a damage pattern outside the list is refused", () => {
  const result = checkAnswer({ ...fakeAnswer(), schadebeeld: "Meteorietinslag" });
  assert.equal(result.ok, false);
});

test("an answer that misses a field is refused", () => {
  const { ernst, ...rest } = fakeAnswer();
  assert.equal(checkAnswer(rest).ok, false);
});

test("a confidence outside 0-100 is brought back into range", () => {
  assert.equal(checkAnswer({ ...fakeAnswer(), betrouwbaarheid: 140 }).answer.betrouwbaarheid, 100);
  assert.equal(checkAnswer({ ...fakeAnswer(), betrouwbaarheid: -3 }).answer.betrouwbaarheid, 0);
});

test("no more than two alternatives and four questions are kept", () => {
  const alternative = { schadebeeld: "Kwel", waarom: "Ook water op het achterland." };
  const result = checkAnswer({
    ...fakeAnswer(),
    alternatieven: [alternative, alternative, alternative],
    vragen_aan_dijkwacht: ["a", "b", "c", "d", "e"],
  });
  assert.equal(result.answer.alternatieven.length, 2);
  assert.equal(result.answer.vragen_aan_dijkwacht.length, 4);
});

const mark = (change = {}) => ({ foto: 1, links: 10, boven: 20, breedte: 30, hoogte: 40, wat: "zandkrater", ...change });

test("an answer may point out the place of the damage on a photo", () => {
  const result = checkAnswer({ ...fakeAnswer(), markeringen: [mark()] }, 1);
  assert.equal(result.ok, true);
  assert.deepEqual(result.answer.markeringen, [mark()]);
});

test("a marking is kept within the photo", () => {
  const [inside] = checkAnswer({ ...fakeAnswer(), markeringen: [mark({ links: -5, boven: 90, breedte: 130, hoogte: 30 })] }, 1).answer.markeringen;
  assert.deepEqual([inside.links, inside.boven, inside.breedte, inside.hoogte], [0, 90, 100, 10]);
});

test("a marking that is empty or on a photo that does not exist is left out", () => {
  const marks = [mark({ foto: 3 }), mark({ foto: 0 }), mark({ breedte: 0 }), mark({ links: 120 })];
  assert.deepEqual(checkAnswer({ ...fakeAnswer(), markeringen: marks }, 2).answer.markeringen, []);
});

test("no more than eight markings per photo are kept", () => {
  const marks = [...Array.from({ length: 10 }, () => mark()), mark({ foto: 2 })];
  const kept = checkAnswer({ ...fakeAnswer(), markeringen: marks }, 2).answer.markeringen;
  assert.deepEqual(kept.map((item) => item.foto), [1, 1, 1, 1, 1, 1, 1, 1, 2]);
});

test("the limit per photo can be set, for the boxes a person draws", () => {
  const marks = Array.from({ length: 15 }, () => mark());
  assert.equal(keepMarkings(marks, 1, 12).length, 12);
});
