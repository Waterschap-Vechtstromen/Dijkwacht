// The trial: sends the example photos of the handbook to the model and shows how often it names the damage pattern
// the handbook shows, and what a photo costs. This spends API credit: about 10 dollar cents per photo.
//
//   python scripts/proef-fotos.py "STOWA 2018-20.pdf"     (once: takes the photos out of the handbook)
//   npm run proef                 one photo per damage pattern (27 photos)
//   npm run proef -- --alle       every photo (about 65)
//   npm run proef -- --max 5      the first five only
//
// Needs DIJKWACHT_ANTHROPIC_KEY in .env.local. The photos in the handbook are small (200 to 600 pixels); a photo
// from a phone shows more.

import { readFile, writeFile } from "node:fs/promises";
import { assess, costUsd, makeClient } from "../lib/beoordeling.js";

const dir = new URL("../proef/", import.meta.url);
const args = process.argv.slice(2);
const all = args.includes("--alle");
const max = args.includes("--max") ? Number(args[args.indexOf("--max") + 1]) : Infinity;

const key = process.env.DIJKWACHT_ANTHROPIC_KEY;
if (!key) {
  console.error("Geen DIJKWACHT_ANTHROPIC_KEY gevonden. Zet de sleutel in .env.local (zie .env.example); zonder sleutel is er niets te meten.");
  process.exit(1);
}

let index;
try {
  index = JSON.parse(await readFile(new URL("fotos/index.json", dir), "utf8"));
} catch {
  console.error('Geen foto\'s gevonden. Draai eerst:  python scripts/proef-fotos.py "STOWA 2018-20.pdf"');
  process.exit(1);
}

// One photo per damage pattern (the first, usually the largest), or all of them.
const seen = new Set();
const photos = index.filter((photo) => all || (!seen.has(photo.schadebeeld) && seen.add(photo.schadebeeld))).slice(0, max);
console.log(`${photos.length} foto's, naar schatting $${(photos.length * 0.1).toFixed(2)}.\n`);

const client = makeClient(key);
const results = [];
let cost = 0;
for (const photo of photos) {
  const data = (await readFile(new URL(`fotos/${photo.bestand}`, dir))).toString("base64");
  const started = Date.now();
  const result = await assess(client, { photos: [{ mediaType: "image/jpeg", data }] });
  const seconds = Math.round((Date.now() - started) / 1000);
  const price = costUsd(result.usage);
  cost += price;

  let verdict = "MISLUKT";
  if (result.ok) {
    const others = result.answer.alternatieven.map((item) => item.schadebeeld);
    verdict = result.answer.schadebeeld === photo.schadebeeld ? "goed" : others.includes(photo.schadebeeld) ? "als alternatief" : "FOUT";
  }
  results.push({ ...photo, verdict, seconds, price, reason: result.reason, answer: result.answer });
  const got = result.ok ? `${result.answer.schadebeeld} (${result.answer.betrouwbaarheid}%, ${result.answer.ernst})` : result.reason;
  console.log(`${verdict.padEnd(16)} p.${String(photo.pagina).padEnd(3)} ${photo.schadebeeld.padEnd(46)} -> ${got}   ${seconds} s, $${price.toFixed(3)}`);
}

const count = (verdict) => results.filter((result) => result.verdict === verdict).length;
console.log(`\nGoed: ${count("goed")} van ${results.length}. Als alternatief genoemd: ${count("als alternatief")}. Fout: ${count("FOUT")}. Mislukt: ${count("MISLUKT")}.`);
console.log(`Kosten: $${cost.toFixed(2)} in totaal, $${(cost / Math.max(1, results.length)).toFixed(3)} per foto. Gemiddeld ${Math.round(results.reduce((sum, r) => sum + r.seconds, 0) / Math.max(1, results.length))} s per foto.`);

const file = new URL(`uitkomst-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`, dir);
await writeFile(file, JSON.stringify(results, null, 2));
console.log(`Alle antwoorden: ${decodeURIComponent(file.pathname)}`);
