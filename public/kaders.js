// The arithmetic of adjusting the marked places: moving a box, dragging a corner, drawing a new one. Everything is in
// percent of the photo (0-100), like the markings of the model. Pure functions, tested in tests/kaders.test.mjs.

/** The smallest side of a box, in percent of the photo: smaller than this it can not be grabbed. */
export const MIN_SIDE = 3;
/** The same limit as the server (lib/logboek.js). */
export const MAX_PER_PHOTO = 12;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const round = (value) => Math.round(value * 10) / 10;

/** Moves a box by (dx, dy). It keeps its size and stays whole within the photo. */
export function moveBox(box, dx, dy) {
  return {
    ...box,
    links: round(clamp(box.links + dx, 0, 100 - box.breedte)),
    boven: round(clamp(box.boven + dy, 0, 100 - box.hoogte)),
  };
}

/**
 * Drags one corner by (dx, dy): "nw", "ne", "sw" or "se". The opposite corner stays where it is; the corner stops at
 * the edge of the photo and at the smallest size.
 */
export function resizeBox(box, corner, dx, dy) {
  let left = box.links;
  let top = box.boven;
  let right = box.links + box.breedte;
  let bottom = box.boven + box.hoogte;
  if (corner[1] === "w") left = clamp(left + dx, 0, right - MIN_SIDE);
  else right = clamp(right + dx, left + MIN_SIDE, 100);
  if (corner[0] === "n") top = clamp(top + dy, 0, bottom - MIN_SIDE);
  else bottom = clamp(bottom + dy, top + MIN_SIDE, 100);
  return { ...box, links: round(left), boven: round(top), breedte: round(right - left), hoogte: round(bottom - top) };
}

/**
 * The box drawn on a photo from (x1, y1) to (x2, y2), in any direction, cut off at the edge. Null when it is too small
 * to be meant: a click, or a slip of the finger.
 */
export function drawnBox(photo, x1, y1, x2, y2) {
  const left = clamp(Math.min(x1, x2), 0, 100);
  const top = clamp(Math.min(y1, y2), 0, 100);
  const width = clamp(Math.max(x1, x2), 0, 100) - left;
  const height = clamp(Math.max(y1, y2), 0, 100) - top;
  if (width < MIN_SIDE || height < MIN_SIDE) return null;
  return { foto: photo, links: round(left), boven: round(top), breedte: round(width), hoogte: round(height), wat: "toegevoegd" };
}

const FIELDS = ["foto", "links", "boven", "breedte", "hoogte", "wat"];

/** True when two lists hold the same boxes in the same order. */
export function sameBoxes(a, b) {
  return a.length === b.length && a.every((box, index) => FIELDS.every((field) => box[field] === b[index][field]));
}
