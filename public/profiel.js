// How an assessment maps onto the drawing of the dike: which stretch of the profile lights up and which failure
// mechanism is animated. No DOM in here, so the tests can check it against the lists in lib/schema.js.

/** The start of each failure mechanism's name (lib/schema.js) and the key of its animation in index.html. */
const MECHANISMS = [
  ["Piping", "piping"],
  ["Macro-instabiliteit binnenwaarts", "binnen"],
  ["Macro-instabiliteit buitenwaarts", "buiten"],
  ["Micro-instabiliteit", "micro"],
  ["Erosie buitentalud", "erosie"],
  ["Erosie kruin", "overloop"],
  ["Onder- of achterloopsheid", "onderloops"],
  ["Falen van een kunstwerk", "kunstwerk"],
  ["Opbarsten", "opbarsten"],
];

/** The key of the animation for a failure mechanism, or null when there is nothing to draw. */
export function mechanismKey(name) {
  const found = MECHANISMS.find(([start]) => String(name ?? "").startsWith(start));
  return found ? found[1] : null;
}

/** True when a stretch of the drawing (its data-zone, names separated by "|") is the named place on the profile. */
export function zoneLit(zone, place) {
  return zone.split("|").includes(place);
}
