import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mechanismKey, zoneLit } from "../public/profiel.js";
import { FAALMECHANISMEN, PROFIEL } from "../lib/schema.js";

const page = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const drawn = new Set([...page.matchAll(/class="mech" data-mech="([^"]+)"/g)].map((m) => m[1]));
const zones = [...page.matchAll(/class="zone" data-zone="([^"]+)"/g)].map((m) => m[1]);

/** Failure mechanisms that have nothing to draw. */
const NOT_DRAWN = ["Geen direct faalmechanisme", "Niet te bepalen"];
/** Places that are no stretch of the dike profile. */
const NO_ZONE = ["Kunstwerk", "Niet te bepalen"];

test("every failure mechanism the model can name has its animation in the drawing", () => {
  const missing = FAALMECHANISMEN.filter((name) => !NOT_DRAWN.includes(name)).filter((name) => !drawn.has(mechanismKey(name)));
  assert.deepEqual(missing, []);
});

test("every failure mechanism has its own animation", () => {
  const keys = FAALMECHANISMEN.filter((name) => !NOT_DRAWN.includes(name)).map(mechanismKey);
  assert.equal(new Set(keys).size, keys.length);
});

test("no direct failure mechanism, or an unknown one, draws nothing", () => {
  for (const name of [...NOT_DRAWN, "Iets nieuws", ""]) assert.equal(mechanismKey(name), null);
});

test("every place on the profile the model can name lights a stretch of the drawing", () => {
  const dark = PROFIEL.filter((place) => !NO_ZONE.includes(place)).filter((place) => !zones.some((zone) => zoneLit(zone, place)));
  assert.deepEqual(dark, []);
});

test("the crown lights both halves of the crown, a half only itself", () => {
  const lit = (place) => zones.filter((zone) => zoneLit(zone, place)).length;
  assert.equal(lit("Kruin"), 2);
  assert.equal(lit("Buitenkruin"), 1);
  assert.equal(lit("Binnentalud"), 1);
});

test("a place that is no stretch of the profile lights nothing", () => {
  for (const place of NO_ZONE) assert.equal(zones.filter((zone) => zoneLit(zone, place)).length, 0);
});
