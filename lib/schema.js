// The fixed lists of the handbook and the form of an assessment. The names are the headings in kennis/handboek.md
// (scripts/kennis-uit-pdf.py); a test keeps the two equal.

/** The 27 damage patterns of the handbook (STOWA 2018-20), with the first page of their description. */
export const SCHADEBEELDEN = [
  { naam: "Beschadiging grasbekleding", categorie: "Beschadigingen", pagina: 12 },
  { naam: "Beschadiging harde bekleding", categorie: "Beschadigingen", pagina: 14 },
  { naam: "Erosie", categorie: "Beschadigingen", pagina: 16 },
  { naam: "Omgevallen boom", categorie: "Beschadigingen", pagina: 18 },
  { naam: "Verdroogde of verbrande grasmat", categorie: "Beschadigingen", pagina: 20 },
  { naam: "Beschadiging door mensen (werkzaamheden)", categorie: "Beschadigingen", pagina: 22 },
  { naam: "Beschadiging door dieren", categorie: "Beschadigingen", pagina: 24 },
  { naam: "Lekkage of uittredend water rondom kunstwerk", categorie: "Kunstwerken", pagina: 26 },
  { naam: "Vervorming grond rondom kunstwerk", categorie: "Kunstwerken", pagina: 28 },
  { naam: "Schade aan kunstwerk", categorie: "Kunstwerken", pagina: 30 },
  { naam: "Verzakking van kunstwerk", categorie: "Kunstwerken", pagina: 32 },
  { naam: "Drijfvuil", categorie: "Drijvende objecten", pagina: 34 },
  { naam: "IJsgang en kruiend ijs", categorie: "Drijvende objecten", pagina: 36 },
  { naam: "Aanvaring", categorie: "Drijvende objecten", pagina: 38 },
  { naam: "Overloop", categorie: "Overloop en overslag", pagina: 40 },
  { naam: "Overslag", categorie: "Overloop en overslag", pagina: 42 },
  { naam: "Langsscheuren", categorie: "Scheuren", pagina: 44 },
  { naam: "Dwarsscheuren", categorie: "Scheuren", pagina: 46 },
  { naam: "Craquelé (droogtescheuren)", categorie: "Scheuren", pagina: 48 },
  { naam: "Opbarsten deklaag of opbolling", categorie: "Vervormingen", pagina: 50 },
  { naam: "Verzakking", categorie: "Vervormingen", pagina: 52 },
  { naam: "Afschuiving binnentalud", categorie: "Vervormingen", pagina: 54 },
  { naam: "Afschuiving buitentalud", categorie: "Vervormingen", pagina: 56 },
  { naam: "Horizontale verplaatsing", categorie: "Vervormingen", pagina: 58 },
  { naam: "Verweking", categorie: "Vervormingen", pagina: 60 },
  { naam: "Kwel", categorie: "Uittredend water", pagina: 62 },
  { naam: "Wel en zandmeevoerende wel", categorie: "Uittredend water", pagina: 64 },
];

/** What the model may answer when no damage pattern fits. */
export const OVERIGE_UITKOMSTEN = ["Bestaande noodmaatregel (monitoring)", "Geen schade zichtbaar", "Niet te beoordelen"];

export const UITKOMSTEN = [...SCHADEBEELDEN.map((s) => s.naam), ...OVERIGE_UITKOMSTEN];

/** The 14 emergency measures the handbook names (p. 68-95). */
export const NOODMAATREGELEN = [
  "Waterstand verhogende maatregel",
  "Scheepvaartmaatregel",
  "Verkeersmaatregel",
  "Afdichting buitentalud",
  "Opkisten",
  "Kwelkade",
  "Herstelde afschuiving",
  "Steunberm",
  "Zandzakken (erosie remmen)",
  "Taludafdekking",
  "Zandzakken, big-bags of strobalen (kruin verhogen)",
  "Zandophoging",
  "Kunstmatige ophoging",
  "Noodkering",
];

/** Ways a dike can fail. Not from the handbook, which names them only in passing; the common terms of the field. */
export const FAALMECHANISMEN = [
  "Piping (zandmeevoerende wel)",
  "Macro-instabiliteit binnenwaarts (afschuiven binnentalud)",
  "Macro-instabiliteit buitenwaarts (afschuiven buitentalud)",
  "Micro-instabiliteit (uitspoelen binnentalud)",
  "Erosie buitentalud",
  "Erosie kruin en binnentalud door overloop of overslag",
  "Onder- of achterloopsheid bij een kunstwerk",
  "Falen van een kunstwerk (sluiting of constructie)",
  "Opbarsten of opdrijven van de deklaag",
  "Geen direct faalmechanisme",
  "Niet te bepalen",
];

/** The three classes of the observation form, and what the model answers when the photo gives no ground. */
export const ERNST = ["niet ernstig", "ernstig", "zeer ernstig", "niet te bepalen"];

/** Where on the dike profile, from the water side to the land side (the first question of the form). */
export const PROFIEL = [
  "Voorland", "Buitentalud", "Buitenkruin", "Kruin", "Binnenkruin", "Binnentalud", "Teen of berm", "Sloot",
  "Achterland", "Kunstwerk", "Niet te bepalen",
];

/** The observation forms the handbook points to. */
export const FORMULIEREN = ["Beschadigingen", "Kunstwerken", "Scheuren", "Vervormingen", "Uittredend water", "Geen formulier"];

const text = { type: "string" };
const texts = { type: "array", items: text };
const object = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });

/** The form of one assessment, as a JSON schema: the API keeps the answer of the model to it. */
export const ANSWER_SCHEMA = object({
  beoordeelbaar: { type: "boolean" },
  schadebeeld: { type: "string", enum: UITKOMSTEN },
  alternatieven: { type: "array", items: object({ schadebeeld: { type: "string", enum: UITKOMSTEN }, waarom: text }) },
  kenmerken: texts,
  ernst: { type: "string", enum: ERNST },
  ernst_toelichting: text,
  nog_te_meten: texts,
  faalmechanisme: { type: "string", enum: FAALMECHANISMEN },
  faalmechanisme_toelichting: text,
  vervolginspectie: text,
  noodmaatregelen: { type: "array", items: object({ maatregel: { type: "string", enum: NOODMAATREGELEN }, waarom: text }) },
  betrouwbaarheid: { type: "integer" },
  onzekerheden: texts,
  conceptmelding: object({
    formulier: { type: "string", enum: FORMULIEREN },
    locatie_op_profiel: { type: "string", enum: PROFIEL },
    waarneming: text,
    afmetingen: text,
    aandachtspunten: text,
  }),
  vragen_aan_dijkwacht: texts,
  // Where the damage is on the photos, as a box in percent of the photo: an approximation, not an exact outline.
  markeringen: {
    type: "array",
    items: object({
      foto: { type: "integer" },
      links: { type: "number" },
      boven: { type: "number" },
      breedte: { type: "number" },
      hoogte: { type: "number" },
      wat: text,
    }),
  },
});

const MAX_ALTERNATIVES = 2;
const MAX_QUESTIONS = 4;
/** How many places the model may point out on one photo. */
const MAX_MARKINGS_PER_PHOTO = 8;

const clamp = (value) => Math.min(100, Math.max(0, value));

/**
 * The markings that fall on a photo that was sent, cut off at the edge of the photo, at most `max` per photo. Also
 * used for the boxes a person draws (lib/logboek.js), with a wider limit.
 */
export function keepMarkings(markings, photoCount, max = MAX_MARKINGS_PER_PHOTO) {
  const perPhoto = new Map();
  const kept = [];
  for (const marking of markings) {
    const photo = Math.round(marking.foto);
    const left = clamp(marking.links);
    const top = clamp(marking.boven);
    const width = clamp(marking.links + marking.breedte) - left;
    const height = clamp(marking.boven + marking.hoogte) - top;
    if (photo < 1 || photo > photoCount || width <= 0 || height <= 0) continue;
    const count = perPhoto.get(photo) ?? 0;
    if (count >= max) continue;
    perPhoto.set(photo, count + 1);
    kept.push({ foto: photo, links: left, boven: top, breedte: width, hoogte: height, wat: marking.wat });
  }
  return kept;
}

/** True when the value fits the node of the schema: the types, the closed lists and the required fields. */
function fits(value, node) {
  if (node.type === "string") return typeof value === "string" && (!node.enum || node.enum.includes(value));
  if (node.type === "boolean") return typeof value === "boolean";
  if (node.type === "integer" || node.type === "number") return Number.isFinite(value);
  if (node.type === "array") return Array.isArray(value) && value.every((item) => fits(item, node.items));
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  return node.required.every((name) => fits(value[name], node.properties[name]));
}

/**
 * Checks an answer of the model against the schema, also when the API already kept it to the schema (a fallback model
 * or the fake model may not). A good answer comes back with the confidence within 0-100, the lists at their maximum and
 * the markings within the photos that were sent.
 */
export function checkAnswer(raw, photoCount = 3) {
  if (!fits(raw, ANSWER_SCHEMA)) return { ok: false };
  return {
    ok: true,
    answer: {
      ...raw,
      betrouwbaarheid: Math.min(100, Math.max(0, Math.round(raw.betrouwbaarheid))),
      alternatieven: raw.alternatieven.slice(0, MAX_ALTERNATIVES),
      vragen_aan_dijkwacht: raw.vragen_aan_dijkwacht.slice(0, MAX_QUESTIONS),
      markeringen: keepMarkings(raw.markeringen, photoCount),
    },
  };
}
