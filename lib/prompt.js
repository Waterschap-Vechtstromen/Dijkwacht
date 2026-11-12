// What goes to the model: the instructions and the handbook as the system prompt, the photos and the report as the
// user message.

import { createHash } from "node:crypto";
import { FORMULIER, HANDBOEK, INSTRUCTIES } from "./kennis.generated.js";

/**
 * A short fingerprint of the knowledge the model got: it changes with every change to the instructions, the handbook
 * text or the forms. Kept with every assessment, so the evaluation can tell which instructions gave which answer.
 */
export const KENNIS_VERSIE = createHash("sha256").update(`${INSTRUCTIES}\n${HANDBOEK}\n${FORMULIER}`).digest("hex").slice(0, 12);

/**
 * The system prompt. It is the same for every request, so the API caches it: the marker on the last block covers
 * everything before it. Nothing that changes per request (a date, a name) may come in here.
 * The cache lasts an hour, not the default five minutes: in an exercise reports come every ten or twenty minutes.
 * Writing costs twice the input price instead of 1.25 times, once per hour; every read restarts the hour.
 */
export function systemBlocks() {
  return [
    { type: "text", text: INSTRUCTIES },
    { type: "text", text: `${HANDBOEK}\n\n${FORMULIER}`, cache_control: { type: "ephemeral", ttl: "1h" } },
  ];
}

/** Text of the dike watch can not close the tags it stands between. */
const withoutTags = (value) => String(value ?? "").replace(/<\/?(melding|dijkpaal)>/gi, "").trim();

/**
 * The user message: the photos first, each after its number (the markings in the answer refer to it), then the report
 * and the dike pole as data between tags.
 */
export function userContent({ photos, report, pole }) {
  const images = photos.flatMap((photo, index) => [
    { type: "text", text: `Foto ${index + 1}` },
    { type: "image", source: { type: "base64", media_type: photo.mediaType, data: photo.data } },
  ]);
  const text = [
    photos.length === 1 ? "Beoordeel de foto hierboven." : `Beoordeel de ${photos.length} foto's hierboven. Ze tonen dezelfde waarneming.`,
    "",
    "<melding>",
    withoutTags(report) || "(geen tekst bij de melding)",
    "</melding>",
    `<dijkpaal>${withoutTags(pole) || "onbekend"}</dijkpaal>`,
  ].join("\n");
  return [...images, { type: "text", text }];
}
