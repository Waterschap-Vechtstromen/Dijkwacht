// The screen of the pilot: photos in, an assessment out, the verdict of the coordinator, and the log. The server keeps
// every assessment with its photos (lib/opslag.js); this page keeps nothing but the access code for the session.
// Everything the model wrote is put on the page as text (textContent), never as HTML.

import { MAX_PER_PHOTO, drawnBox, moveBox, resizeBox, sameBoxes } from "./kaders.js";
import { KEUZES, VRAGEN } from "./lijsten.js";
import { mechanismKey, zoneLit } from "./profiel.js";

const MAX_PHOTOS = 3;
/** Longest side of a photo that goes to the server, in pixels. */
const MAX_SIDE = 1600;
/** The same limit as the server (lib/handler.js): about 1 MB per photo. */
const MAX_BASE64 = 1_400_000;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const CODE_KEY = "dijkwacht.code";

const $ = (id) => document.getElementById(id);

const state = {
  /** The photos of this report: { id, url, type, data } with data as base64. */
  photos: [],
  /** The kept assessment on screen: { id, oordeel }, or null when it was not kept. */
  current: null,
  /** The rows of the log, as the server gave them: trials and exercise together. */
  log: [],
  /** The switch on the server: { oefening, sinds }; null until the log has been loaded once. */
  stand: null,
  /** The open tab of the log: "oefening" or "proef". */
  tab: "proef",
  /** Object URLs of photos fetched from the server, freed when another assessment is shown. */
  fetched: [],
  timer: null,
  /** True while an assessment is on its way; an old one is then not opened over it. */
  busy: false,
};

// ---------- Photos ----------

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * Makes a photo small enough to send: at most MAX_SIDE pixels on the longest side, as JPEG. Drawing it on a canvas
 * also drops the EXIF data (the GPS position, the phone).
 */
async function shrink(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  let side = MAX_SIDE;
  let quality = 0.85;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    const data = await toBase64(blob);
    if (data.length <= MAX_BASE64) return { blob, data };
    side = Math.round(side * 0.8);
    quality = Math.max(0.6, quality - 0.08);
  }
  throw new Error("too large");
}

function showInputError(message) {
  const box = $("invoerfout");
  box.textContent = message ?? "";
  box.hidden = !message;
}

async function addFiles(files) {
  showInputError(null);
  const images = [...files].filter((file) => PHOTO_TYPES.includes(file.type));
  if (images.length < files.length) showInputError("Alleen foto's in JPEG, PNG of WebP kunnen beoordeeld worden.");
  for (const file of images) {
    if (state.photos.length >= MAX_PHOTOS) {
      showInputError(`Hoogstens ${MAX_PHOTOS} foto's per melding. De rest is niet toegevoegd.`);
      break;
    }
    try {
      const { blob, data } = await shrink(file);
      state.photos.push({ id: crypto.randomUUID(), url: URL.createObjectURL(blob), type: "image/jpeg", data });
    } catch {
      showInputError("Een foto kon niet gelezen worden. Probeer een andere foto.");
    }
  }
  renderPhotos();
}

/** A small cross of two straight lines, exactly centred, in the colour of the text. */
function crossIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(ns, "svg");
  icon.setAttribute("viewBox", "0 0 10 10");
  icon.setAttribute("aria-hidden", "true");
  for (const [x1, y1, x2, y2] of [[2, 2, 8, 8], [8, 2, 2, 8]]) {
    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    icon.append(line);
  }
  return icon;
}

function renderPhotos() {
  const list = $("fotos");
  list.replaceChildren(
    ...state.photos.map((photo, index) => {
      const item = document.createElement("li");
      const image = document.createElement("img");
      image.src = photo.url;
      image.alt = `Foto ${index + 1}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.append(crossIcon());
      remove.title = "Foto verwijderen";
      remove.setAttribute("aria-label", `Foto ${index + 1} verwijderen`);
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(photo.url);
        state.photos = state.photos.filter((other) => other.id !== photo.id);
        renderPhotos();
      });
      item.append(image, remove);
      return item;
    }),
  );
}

// ---------- The assessment on screen ----------

function show(which) {
  for (const id of ["leeg", "bezig", "mislukt"]) $(id).hidden = id !== which;
}

function fillList(id, lines, emptyText) {
  const items = (lines.length ? lines : [emptyText]).filter(Boolean).map((line) => {
    const item = document.createElement("li");
    item.textContent = line;
    return item;
  });
  $(id).replaceChildren(...items);
}

/** The draft report for the observation form, as text the coordinator can change and copy. */
function draftReport(answer, pole) {
  const draft = answer.conceptmelding;
  return [
    "CONCEPTMELDING - door AI gegenereerd concept, controleren voor gebruik",
    `Waarnemingsformulier: ${draft.formulier}`,
    "Datum en tijd: [invullen]",
    "Patrouillelopers: [invullen]",
    `Dijkpaal: ${pole || "[invullen]"}`,
    `Plek op het profiel: ${draft.locatie_op_profiel}`,
    `Schadebeeld: ${answer.schadebeeld}`,
    `Waarneming: ${draft.waarneming}`,
    `Afmetingen: ${draft.afmetingen}`,
    `Inschatting ernst: ${answer.ernst}`,
    `Aandachtspunten: ${draft.aandachtspunten}`,
  ].join("\n");
}

const STAGE_IDLE = "Schematische doorsnede van een dijk bij hoogwater. Na de beoordeling licht hier de plek van de schade op.";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The stage back to a dike without a finding: no lit stretch, no beacon, no failure mechanism. */
function resetStage() {
  const stage = $("podium");
  stage.classList.remove("is-live");
  delete stage.dataset.ernst;
  for (const zone of stage.querySelectorAll(".zone")) zone.classList.remove("is-plek");
  for (const part of stage.querySelectorAll(".is-aan, .is-actief")) part.classList.remove("is-aan", "is-actief");
  $("podiumtekst").textContent = STAGE_IDLE;
  $("podiumnoot").hidden = true;
}

/** The point halfway along the lit stretches of the profile, in the coordinates of the drawing. */
function middleOf(zones) {
  const lengths = zones.map((zone) => zone.getTotalLength());
  let rest = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (const [index, zone] of zones.entries()) {
    if (rest <= lengths[index]) return zone.getPointAtLength(rest);
    rest -= lengths[index];
  }
  return zones.at(-1).getPointAtLength(lengths.at(-1));
}

/** Shows the assessment on the stage: the place lights up in the colour of the severity, the failure mechanism plays. */
function showOnStage(answer) {
  const stage = $("podium");
  const place = answer.conceptmelding.locatie_op_profiel;
  stage.dataset.ernst = answer.ernst;

  const lit = [...stage.querySelectorAll(".zone")].filter((zone) => zone.classList.toggle("is-plek", zoneLit(zone.dataset.zone, place)));
  if (lit.length > 0) {
    const point = middleOf(lit);
    const labelX = Math.min(720, Math.max(80, point.x));
    $("baken").setAttribute("transform", `translate(${point.x} ${point.y})`);
    $("plekkaart").setAttribute("x", labelX);
    $("plekkaart").setAttribute("y", 46);
    $("plekkaart").textContent = place;
    const wire = $("plekdraad");
    wire.setAttribute("x1", labelX);
    wire.setAttribute("y1", 52);
    wire.setAttribute("x2", point.x);
    wire.setAttribute("y2", Math.max(54, point.y - 13));
    for (const id of ["baken", "plekkaart", "plekdraad"]) $(id).classList.add("is-aan");
  }

  const key = mechanismKey(answer.faalmechanisme);
  for (const group of stage.querySelectorAll(".mech")) group.classList.toggle("is-actief", group.dataset.mech === key);

  $("podiumtekst").textContent = `Plek op het profiel: ${place}. Faalmechanisme: ${answer.faalmechanisme}.`;
  $("podiumnoot").hidden = false;
  stage.classList.add("is-live");
}

/** Counts the confidence up to its value while the bar fills; at once for who asked for no motion. */
function showConfidence(value) {
  const number = $("zeker");
  const bar = $("zekerbalk");
  if (calm()) {
    number.textContent = `${value}%`;
    bar.style.setProperty("--deel", value / 100);
    return;
  }
  bar.style.setProperty("--deel", 0);
  const started = performance.now();
  const DURATION = 1000;
  const step = (now) => {
    const progress = Math.min(1, (now - started) / DURATION);
    number.textContent = `${Math.round(value * (1 - (1 - progress) ** 4))}%`;
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame((now) => {
    bar.style.setProperty("--deel", value / 100);
    step(now);
  });
}

/** Lets the parts of the sheet come in one after another. */
function reveal() {
  const sheet = $("blad");
  let order = 0;
  for (const part of sheet.children) {
    const rows = part.classList.contains("rijen") ? part.children : [part];
    for (const row of rows) row.style.setProperty("--i", order++);
  }
  sheet.classList.remove("is-nieuw");
  void sheet.offsetWidth; // restart the animation for a second assessment
  sheet.classList.add("is-nieuw");
}

// ---------- The photos and the marked places ----------

/**
 * What stands above the sheet: the photos, the boxes of the model, and the boxes on screen (those of the model, or the
 * ones a person corrected). While the boxes are being adjusted, `editing` holds them as they were before.
 */
const view = { sources: [], model: [], boxes: [], adjusted: false, editing: null, selected: -1 };

const CORNERS = ["nw", "ne", "sw", "se"];
const copyBoxes = (boxes) => boxes.map((box) => ({ ...box }));

/** Puts a box on its place: in percent of the photo, through CSS variables (the CSP allows no inline style). */
function placeBox(element, marking) {
  element.style.setProperty("--l", `${marking.links}%`);
  element.style.setProperty("--t", `${marking.boven}%`);
  element.style.setProperty("--w", `${marking.breedte}%`);
  element.style.setProperty("--h", `${marking.hoogte}%`);
}

/** One box on a photo. While adjusting, the chosen box also gets a grip on each corner and a cross to remove it. */
function boxElement(marking, index, number) {
  const box = document.createElement("span");
  box.className = "plek";
  box.dataset.index = String(index);
  placeBox(box, marking);
  box.style.setProperty("--i", number);
  const tag = document.createElement("span");
  tag.className = "plek__nr";
  tag.textContent = String(number);
  box.append(tag);
  if (!view.editing) return box;

  box.tabIndex = 0;
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", `Kader ${number}: ${marking.wat}. Pijltjes verplaatsen het, Delete haalt het weg.`);
  if (index === view.selected) {
    box.classList.add("is-gekozen");
    for (const corner of CORNERS) {
      const grip = document.createElement("span");
      grip.className = "plek__greep";
      grip.dataset.hoek = corner;
      box.append(grip);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "plek__weg";
    remove.title = "Kader weghalen";
    remove.setAttribute("aria-label", `Kader ${number} weghalen`);
    remove.append(crossIcon());
    box.append(remove);
  }
  return box;
}

function boxCaption() {
  if (view.editing) {
    return "Sleep een kader om het te verplaatsen; trek aan een hoek om het groter of kleiner te maken. Sleep over de foto voor een nieuw kader. Het kruisje haalt een kader weg.";
  }
  const count = view.model.length;
  if (view.adjusted) {
    return `Plek aangepast door de coördinator. Het model wees ${count === 0 ? "geen plek" : count === 1 ? "1 plek" : `${count} plekken`} aan.`;
  }
  return count ? "Rood: de plek van de schade, bij benadering aangewezen door het model." : "Het model heeft geen plek op de foto aangewezen.";
}

/** The buttons under the photos. Adjusting is only for an assessment that was kept: the boxes go to the server. */
function paintBoxTools() {
  const kept = Boolean(state.current) && view.sources.length > 0;
  const editing = view.editing !== null;
  $("plekaanpassen").hidden = editing || !kept;
  $("plekklaar").hidden = !editing;
  $("plekannuleer").hidden = !editing;
  $("plekmodel").hidden = editing || !kept || !view.adjusted;
  $("plekuitleg").textContent = boxCaption();
}

/** Draws the boxes on the photos that are on screen, numbered across the photos, and the legend under them. */
function drawBoxes() {
  const row = $("fotorij");
  row.classList.toggle("is-bewerken", view.editing !== null);
  let number = 0;
  const labels = [];
  for (const [photo, frame] of [...row.children].entries()) {
    for (const old of frame.querySelectorAll(".plek")) old.remove();
    view.boxes.forEach((marking, index) => {
      if (marking.foto !== photo + 1) return;
      number += 1;
      labels.push(marking.wat);
      frame.append(boxElement(marking, index, number));
    });
  }
  fillList("plekken", labels, "");
  $("plekken").hidden = labels.length === 0;
  paintBoxTools();
  if (view.editing && view.selected >= 0) row.querySelector(".plek.is-gekozen")?.focus({ preventScroll: true });
}

/** The assessed photos with the place of the damage: as the model pointed it out, or as a person corrected it. */
function showPhotos(sources, model, corrected = null) {
  Object.assign(view, { sources, model, boxes: copyBoxes(corrected ?? model), adjusted: corrected !== null, editing: null, selected: -1 });
  $("plekfout").hidden = true;
  const row = $("fotorij");
  row.dataset.aantal = String(sources.length);
  row.classList.remove("is-rustig");
  row.replaceChildren(
    ...sources.map((source, index) => {
      const frame = document.createElement("div");
      frame.className = "fotokader";
      const image = document.createElement("img");
      image.src = source;
      image.alt = sources.length === 1 ? "De beoordeelde foto" : `Beoordeelde foto ${index + 1}`;
      image.draggable = false;
      frame.append(image);
      return frame;
    }),
  );
  drawBoxes();
}

// ---------- Adjusting the places ----------

function startAdjusting() {
  view.editing = copyBoxes(view.boxes);
  view.selected = view.boxes.length ? 0 : -1;
  $("plekfout").hidden = true;
  $("fotorij").classList.add("is-rustig"); // the boxes no longer fade in on every redraw
  drawBoxes();
}

function stopAdjusting(boxes) {
  view.boxes = boxes;
  view.editing = null;
  view.selected = -1;
  drawBoxes();
}

/** Where the pointer is, in percent of the photo in this frame. */
function pointIn(frame, event) {
  const rect = frame.querySelector("img").getBoundingClientRect();
  return { x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 };
}

/**
 * A press on a photo while adjusting: on a grip it resizes, on a box it moves, on the bare photo it draws a new box.
 * The frame captures the pointer, so mouse, pen and finger work alike and the drag goes on outside the photo.
 */
function startDrag(event) {
  if (!view.editing || event.button > 0 || event.target.closest(".plek__weg")) return;
  const frame = event.target.closest(".fotokader");
  if (!frame) return;
  event.preventDefault();
  const photo = [...$("fotorij").children].indexOf(frame) + 1;
  const start = pointIn(frame, event);
  const hit = event.target.closest(".plek");
  const corner = event.target.closest(".plek__greep")?.dataset.hoek;
  const drag = { kind: "draw", box: null, element: null, index: -1, from: null };

  if (hit) {
    drag.index = Number(hit.dataset.index);
    drag.kind = corner ?? "move";
    drag.from = { ...view.boxes[drag.index] };
    if (view.selected !== drag.index) {
      view.selected = drag.index;
      drawBoxes();
    }
    drag.element = frame.querySelector(`.plek[data-index="${drag.index}"]`);
  } else {
    if (view.boxes.filter((box) => box.foto === photo).length >= MAX_PER_PHOTO) {
      $("plekfout").textContent = `Hoogstens ${MAX_PER_PHOTO} kaders per foto. Haal er eerst een weg.`;
      $("plekfout").hidden = false;
      return;
    }
    drag.element = document.createElement("span");
    drag.element.className = "plek is-nieuw";
    drag.element.hidden = true;
    frame.append(drag.element);
  }

  const move = (now) => {
    const point = pointIn(frame, now);
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    if (drag.kind === "draw") drag.box = drawnBox(photo, start.x, start.y, point.x, point.y);
    else drag.box = drag.kind === "move" ? moveBox(drag.from, dx, dy) : resizeBox(drag.from, drag.kind, dx, dy);
    drag.element.hidden = !drag.box;
    if (drag.box) placeBox(drag.element, drag.box);
  };
  const end = (last) => {
    frame.removeEventListener("pointermove", move);
    frame.removeEventListener("pointerup", end);
    frame.removeEventListener("pointercancel", end);
    if (last.type === "pointerup" && drag.box) {
      if (drag.kind === "draw") view.selected = view.boxes.push(drag.box) - 1;
      else view.boxes[drag.index] = drag.box;
      $("plekfout").hidden = true;
    }
    drawBoxes(); // also takes the box that was being drawn away again
  };
  try {
    frame.setPointerCapture(event.pointerId);
  } catch {
    /* without capture the drag still works as long as the pointer stays on the photo */
  }
  frame.addEventListener("pointermove", move);
  frame.addEventListener("pointerup", end);
  frame.addEventListener("pointercancel", end);
}

function removeBox(index) {
  view.boxes.splice(index, 1);
  view.selected = Math.min(index, view.boxes.length - 1);
  drawBoxes();
}

/** The keyboard on a box while adjusting: arrows move it, Shift with arrows resizes it, Delete removes it. */
function boxKey(event) {
  const element = event.target.closest?.(".plek");
  if (!view.editing || !element || event.target !== element) return;
  const index = Number(element.dataset.index);
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (step) {
    event.preventDefault();
    view.boxes[index] = event.shiftKey ? resizeBox(view.boxes[index], "se", ...step) : moveBox(view.boxes[index], ...step);
    view.selected = index;
    drawBoxes();
  } else if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    removeBox(index);
  }
}

/** Keeps the corrected places with the assessment; null goes back to what the model pointed out. */
async function savePlaces(places) {
  const current = state.current;
  if (!current) return;
  const buttons = ["plekklaar", "plekannuleer", "plekmodel"].map($);
  for (const button of buttons) button.disabled = true;
  $("plekfout").hidden = true;
  try {
    const response = await fetch("/api/plekken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: $("code").value, id: current.id, plekken: places }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.fout ?? `fout ${response.status}`);
    if (state.current !== current) return; // another assessment is on screen by now
    view.adjusted = body.plekken !== null;
    stopAdjusting(copyBoxes(body.plekken ?? view.model));
    const row = state.log.find((item) => item.id === current.id);
    if (row) row.plekken = body.plekken ? body.plekken.length : null;
    renderLog();
  } catch (error) {
    // The adjusting stays open, so nothing that was drawn is lost.
    $("plekfout").textContent = `De plekken zijn niet bewaard: ${error.message} Probeer het opnieuw.`;
    $("plekfout").hidden = false;
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

function wireBoxes() {
  const row = $("fotorij");
  row.addEventListener("pointerdown", startDrag);
  row.addEventListener("keydown", boxKey);
  row.addEventListener("click", (event) => {
    const remove = event.target.closest(".plek__weg");
    if (remove && view.editing) removeBox(Number(remove.closest(".plek").dataset.index));
  });
  row.addEventListener("focusin", (event) => {
    const element = event.target.closest?.(".plek");
    if (!view.editing || !element || event.target !== element) return;
    const index = Number(element.dataset.index);
    if (index !== view.selected) {
      view.selected = index;
      drawBoxes();
    }
  });
  $("plekaanpassen").addEventListener("click", startAdjusting);
  $("plekannuleer").addEventListener("click", () => stopAdjusting(view.editing));
  $("plekklaar").addEventListener("click", () => (sameBoxes(view.boxes, view.editing) ? stopAdjusting(view.editing) : savePlaces(view.boxes)));
  $("plekmodel").addEventListener("click", () => savePlaces(null));
}

/** Shows an assessment. `corrected` holds the places as a person corrected them, when someone did. */
function renderAnswer(result, pole, sources = [], corrected = null) {
  const answer = result.beoordeling;
  showPhotos(sources, answer.markeringen ?? [], corrected);
  $("nep").hidden = !result.nep;
  $("schadebeeld").textContent = answer.schadebeeld;
  $("bron").textContent = result.handboek
    ? `${result.handboek.categorie} · Handboek dijkbewaking p. ${result.handboek.pagina}-${result.handboek.pagina + 1}`
    : "";
  $("ernst").textContent = answer.ernst;
  $("ernst").dataset.ernst = answer.ernst;
  showOnStage(answer);

  fillList("kenmerken", answer.kenmerken, "Geen kenmerken genoemd.");
  $("ernsttekst").textContent = answer.ernst_toelichting;
  fillList("meten", answer.nog_te_meten, "Niets genoemd.");
  $("faal").textContent = answer.faalmechanisme;
  $("faaltekst").textContent = answer.faalmechanisme_toelichting;
  $("vervolg").textContent = answer.vervolginspectie;
  fillList("maatregelen", answer.noodmaatregelen.map((item) => `${item.maatregel}: ${item.waarom}`), "Geen noodmaatregel nodig volgens deze beoordeling.");
  $("alternatiefrij").hidden = answer.alternatieven.length === 0;
  fillList("alternatieven", answer.alternatieven.map((item) => `${item.schadebeeld}: ${item.waarom}`), "");
  fillList("onzeker", answer.onzekerheden, "Niets genoemd.");
  fillList("vragen", answer.vragen_aan_dijkwacht, "Geen vragen.");
  $("conceptmelding").value = draftReport(answer, pole);

  const cost = result.kosten_usd ? ` · ongeveer $${result.kosten_usd.toFixed(2).replace(".", ",")}` : "";
  $("meta").textContent = `Model: ${result.model} · ${Math.round(result.duur_ms / 1000)} s${cost}`;

  $("uitlogboek").hidden = true;
  $("blad").hidden = false;
  reveal();
  showConfidence(answer.betrouwbaarheid);
  $("schadebeeld").focus({ preventScroll: true });
  $("podium").scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "nearest" });
}

async function assess() {
  showInputError(null);
  if (state.photos.length === 0) {
    showInputError("Voeg eerst een foto toe.");
    return;
  }
  const code = $("code").value;
  const pole = $("dijkpaal").value.trim();
  try {
    sessionStorage.setItem(CODE_KEY, code);
  } catch {
    /* the code is then asked again after a reload */
  }

  const started = Date.now();
  state.busy = true;
  $("beoordeel").disabled = true;
  $("blad").hidden = true;
  resetStage();
  $("kijkerfoto").src = state.photos[0].url;
  show("bezig");
  $("teller").textContent = "";
  state.timer = setInterval(() => {
    $("teller").textContent = `(${Math.round((Date.now() - started) / 1000)} s)`;
  }, 1000);

  // The photos as they were sent, kept apart: the answer stays right when photos are removed or added afterwards.
  const sent = state.photos.map((photo) => `data:${photo.type};base64,${photo.data}`);
  let message = null;
  try {
    const response = await fetch("/api/beoordeel", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code,
        fotos: state.photos.map((photo) => ({ type: photo.type, data: photo.data })),
        melding: $("melding").value.trim(),
        dijkpaal: pole,
      }),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body?.beoordeling) {
      show(null);
      freeFetched();
      renderAnswer(body, pole, sent);
      showVerdict(body.bewaard ? { id: body.id, oordeel: null, deel: body.deel, markeringen: body.beoordeling.markeringen?.length ?? 0 } : null);
      if (body.deel) state.tab = body.deel;
      loadLog();
    } else {
      message = body?.fout ?? `De beoordeling is niet gelukt (fout ${response.status}). Probeer het opnieuw.`;
      if (body?.reden) message += ` Reden: ${body.reden}.`;
      if (response.status === 401) $("code").focus();
    }
  } catch {
    message = "Er is geen verbinding met de server. Controleer het netwerk en probeer het opnieuw.";
  } finally {
    clearInterval(state.timer);
    state.busy = false;
    $("beoordeel").disabled = false;
  }
  if (message) {
    $("misluktekst").textContent = message;
    show("mislukt");
  }
}

// ---------- The server: the log, the photos, the verdict ----------

/** GET with the access code in a header, so it is not in an address that a browser or a log keeps. */
async function getWithCode(path) {
  const response = await fetch(path, { headers: { "x-toegangscode": $("code").value } });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw Object.assign(new Error(body?.fout ?? `Het lukte niet (fout ${response.status}).`), { status: response.status });
  }
  return response;
}

/** Frees the photos fetched for an earlier assessment from the log. */
function freeFetched() {
  for (const url of state.fetched) URL.revokeObjectURL(url);
  state.fetched = [];
}

// ---------- The verdict ----------

const QUESTION_WORDS = { schadebeeld: "schadebeeld", ernst: "ernst", plek: "de plek", nut: "of je er iets aan had" };

/**
 * What is still to be chosen, as words for the line above the questions. The question about the place only counts
 * when the model pointed one out (`marked`).
 */
function missing(verdict, marked) {
  const open = VRAGEN.filter(([name]) => !verdict?.[name] && (name !== "plek" || marked)).map(([name]) => QUESTION_WORDS[name]);
  if (verdict?.schadebeeld === "klopt niet" && !verdict.juist_schadebeeld) open.push("wat het wel is");
  return open;
}

function verdictState(text, kind) {
  const line = $("bewaard");
  line.textContent = text;
  line.dataset.soort = kind;
}

/** The verdict as it stands, on the buttons and in the line above them. */
function paintVerdict() {
  const verdict = state.current?.oordeel ?? {};
  for (const button of document.querySelectorAll("[data-vraag]")) {
    button.setAttribute("aria-pressed", String(verdict[button.dataset.vraag] === button.dataset.keuze));
  }
  $("juistrij").hidden = verdict.schadebeeld !== "klopt niet";
  $("juist").value = verdict.juist_schadebeeld ?? "";
  if (document.activeElement !== $("notitie")) $("notitie").value = verdict.notitie ?? "";
  const marked = state.current.markeringen > 0;
  $("vraag-plek").parentElement.hidden = !marked;
  const open = missing(state.current.oordeel, marked);
  if (open.length === 0) verdictState("Bewaard in het logboek.", "klaar");
  else if (!state.current.oordeel) verdictState("Nog geen oordeel gegeven.", "open");
  else verdictState(`Bewaard. Nog te kiezen: ${open.join(", ")}.`, "open");
}

/** Shows the verdict part for the assessment on screen; for one that was not kept there is nothing to judge. */
function showVerdict(current) {
  state.current = current;
  paintBoxTools();
  $("vragen-oordeel").hidden = !current;
  $("notitie").closest(".veld").hidden = !current;
  $("deelrij").hidden = !current;
  if (current) $("deelkeuze").value = current.deel;
  if (!current) {
    $("juistrij").hidden = true;
    verdictState("Deze beoordeling is niet bewaard, dus een oordeel kan niet worden vastgelegd.", "fout");
    return;
  }
  $("notitie").value = current.oordeel?.notitie ?? "";
  paintVerdict();
  renderLog();
}

/** Sends one change of the verdict. The screen shows the choice at once; a failure says so and undoes nothing silently. */
async function sendVerdict(change) {
  const current = state.current;
  if (!current) return;
  current.oordeel = { ...current.oordeel, ...change };
  if (change.schadebeeld === "klopt") current.oordeel.juist_schadebeeld = "";
  paintVerdict();
  try {
    const response = await fetch("/api/oordeel", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: $("code").value, id: current.id, oordeel: change }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.fout ?? `fout ${response.status}`);
    if (state.current !== current) return; // another assessment is on screen by now
    current.oordeel = body.oordeel;
    const row = state.log.find((item) => item.id === current.id);
    if (row) row.oordeel = body.oordeel;
    paintVerdict();
    renderLog();
  } catch (error) {
    if (state.current === current) verdictState(`Niet bewaard: ${error.message} Kies opnieuw.`, "fout");
  }
}

function buildVerdict() {
  $("vragen-oordeel").replaceChildren(
    ...VRAGEN.map(([name, question]) => {
      const group = document.createElement("div");
      group.className = "oordeel__vraag";
      group.setAttribute("role", "group");
      const label = document.createElement("p");
      label.className = "oordeel__label";
      label.id = `vraag-${name}`;
      label.textContent = question;
      group.setAttribute("aria-labelledby", label.id);
      const choices = document.createElement("div");
      choices.className = "keuzes";
      for (const [value, text] of KEUZES[name]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "knop knop--keuze";
        button.dataset.vraag = name;
        button.dataset.keuze = value;
        button.textContent = text;
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => sendVerdict({ [name]: value }));
        choices.append(button);
      }
      group.append(label, choices);
      return group;
    }),
  );
  // "What is it?" belongs right under the question about the damage pattern.
  $("vragen-oordeel").firstElementChild.after($("juistrij"));
  const empty = new Option("Kies wat het wel is", "");
  $("juist").replaceChildren(empty, ...KEUZES.juist_schadebeeld.map((name) => new Option(name, name)));
  $("juist").addEventListener("change", (event) => event.target.value && sendVerdict({ juist_schadebeeld: event.target.value }));
  $("notitie").addEventListener("change", (event) => sendVerdict({ notitie: event.target.value.trim() }));
}

// ---------- The log ----------

const sameDay = (a, b) => a.toDateString() === b.toDateString();
function when(row) {
  const time = new Date(row.tijd);
  const clock = time.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  return sameDay(time, new Date()) ? clock : `${time.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })} ${clock}`;
}

/** The verdict in a few words for the table. */
function verdictText(verdict) {
  if (!verdict || !VRAGEN.some(([name]) => verdict[name])) return "";
  const parts = [];
  if (verdict.schadebeeld === "klopt") parts.push("schadebeeld klopt");
  if (verdict.schadebeeld === "klopt niet") parts.push(`was: ${verdict.juist_schadebeeld || "?"}`);
  if (verdict.ernst) parts.push(verdict.ernst === "klopt" ? "ernst klopt" : `ernst ${verdict.ernst}`);
  if (verdict.plek) parts.push(`plek ${verdict.plek}`);
  if (verdict.nut) parts.push(`nut: ${verdict.nut}`);
  return parts.join(" · ");
}

function logState(text, kind = "") {
  $("logstand").textContent = text;
  $("logstand").dataset.soort = kind;
}

const PART_NAME = { oefening: "de oefening", proef: "de proeven" };

/**
 * The log as a table, for the tab that is open (exercise or trials). A click anywhere on a row opens that assessment;
 * the time is a button for the keyboard.
 */
function renderLog() {
  const shown = state.log.filter((row) => row.deel === state.tab);
  for (const tab of document.querySelectorAll(".tab")) {
    const count = state.log.filter((row) => row.deel === tab.dataset.deel).length;
    tab.textContent = `${tab.dataset.deel === "oefening" ? "Oefening" : "Proeven"} (${count})`;
    tab.setAttribute("aria-selected", String(tab.dataset.deel === state.tab));
  }
  const table = $("logtabel");
  table.hidden = shown.length === 0;
  const rows = shown.map((row) => {
    const line = document.createElement("tr");
    line.classList.toggle("is-open", row.id === state.current?.id);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "logopen";
    open.textContent = when(row);
    open.setAttribute("aria-label", `Beoordeling van ${when(row)} openen`);
    const first = document.createElement("td");
    first.append(open);
    line.append(first);
    for (const value of [row.dijkpaal, row.schadebeeld, row.ernst, `${row.betrouwbaarheid}%`]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      line.append(cell);
    }
    const verdict = document.createElement("td");
    const text = [verdictText(row.oordeel), row.plekken === null || row.plekken === undefined ? "" : "plek aangepast"].filter(Boolean).join(" · ");
    verdict.textContent = text || "nog geen oordeel";
    verdict.classList.toggle("is-leeg", !text);
    const note = document.createElement("td");
    note.textContent = row.oordeel?.notitie ?? "";
    line.append(verdict, note);
    line.addEventListener("click", () => openRow(row.id));
    return line;
  });
  table.querySelector("tbody").replaceChildren(...rows);

  if (shown.length === 0) {
    logState(`Nog geen beoordelingen bij ${PART_NAME[state.tab]}.`);
  } else {
    const open = shown.filter((row) => missing(row.oordeel, row.markeringen > 0).length > 0).length;
    const count = shown.length === 1 ? "1 beoordeling" : `${shown.length} beoordelingen`;
    logState(open === 0 ? `${count}, alle met een oordeel.` : `${count}, waarvan ${open} nog zonder volledig oordeel.`, open ? "open" : "");
  }
}

// ---------- Trials or exercise ----------

const dayAndTime = (iso) => new Date(iso).toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Shows where new assessments go: in the switch above the log and next to the Beoordeel button. */
function showMode(stand) {
  state.stand = stand;
  const running = stand.oefening;
  $("stand").hidden = false;
  $("stand").dataset.oefening = String(running);
  $("standtekst").textContent = running
    ? `Nu: de oefening, gestart ${dayAndTime(stand.sinds)}. Nieuwe beoordelingen komen bij de oefening. Is de oefening voorbij? Klik dan op "Oefening beëindigen".`
    : `Nu: proeven. Nieuwe beoordelingen komen bij de proeven. Begint de oefening? Klik dan op "Start de oefening".`;
  resetModeButton();
  $("komtbijtekst").textContent = `Komt bij: ${PART_NAME[running ? "oefening" : "proef"]}`;
  $("komtbij").dataset.oefening = String(running);
  $("komtbij").hidden = false;
}

function resetModeButton() {
  const button = $("standknop");
  clearTimeout(button.wacht);
  button.dataset.zeker = "";
  button.disabled = false;
  button.textContent = state.stand?.oefening ? "Oefening beëindigen" : "Start de oefening";
}

/** Starting or ending the exercise takes two clicks, so a slip of the mouse changes nothing. */
async function switchMode() {
  const button = $("standknop");
  if (button.dataset.zeker !== "ja") {
    button.dataset.zeker = "ja";
    button.textContent = state.stand?.oefening ? "Zeker? Klik nog een keer om te beëindigen" : "Zeker? Klik nog een keer om te starten";
    button.wacht = setTimeout(resetModeButton, 5000);
    return;
  }
  clearTimeout(button.wacht);
  button.disabled = true;
  try {
    const response = await fetch("/api/stand", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: $("code").value, oefening: !state.stand?.oefening }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.fout ?? `fout ${response.status}`);
    showMode(body.stand);
    state.tab = body.stand.oefening ? "oefening" : "proef";
    renderLog();
  } catch (error) {
    resetModeButton();
    logState(`Dat lukte niet: ${error.message}`, "fout");
  }
}

/** Moves the assessment on screen to the trials or to the exercise. */
async function movePart(deel) {
  const current = state.current;
  if (!current) return;
  try {
    const response = await fetch("/api/deel", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: $("code").value, id: current.id, deel }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.fout ?? `fout ${response.status}`);
    current.deel = deel;
    const row = state.log.find((item) => item.id === current.id);
    if (row) row.deel = deel;
    state.tab = deel;
    renderLog();
    verdictState(`Verplaatst naar ${PART_NAME[deel]}.`, "klaar");
  } catch (error) {
    $("deelkeuze").value = current.deel;
    verdictState(`Niet verplaatst: ${error.message}`, "fout");
  }
}

/** Fetches the log and the switch from the server. Without a code, or when the store is not set up, it says so. */
async function loadLog() {
  try {
    const body = await (await getWithCode("/api/logboek")).json();
    const first = state.stand === null;
    showMode(body.stand);
    if (first) state.tab = body.stand.oefening ? "oefening" : "proef";
    state.log = body.beoordelingen;
    $("tabs").hidden = false;
    renderLog();
  } catch (error) {
    if (error.status === 401) logState("Vul rechtsboven de toegangscode in om het logboek te zien.", "open");
    else logState(`Het logboek kon niet geladen worden: ${error.message}`, "fout");
  }
}

/** Puts an earlier assessment back on screen, with its photos and the verdict given so far, which can still change. */
async function openRow(id) {
  if (state.busy) {
    logState("Er loopt een beoordeling. Open deze regel als die klaar is.", "open");
    return;
  }
  logState("Beoordeling ophalen…");
  try {
    const record = await (await getWithCode(`/api/logboek?id=${encodeURIComponent(id)}`)).json();
    const photos = await Promise.all(
      Array.from({ length: record.fotos }, async (_, index) => URL.createObjectURL(await (await getWithCode(`/api/foto?id=${id}&n=${index + 1}`)).blob())),
    );
    if (state.busy) return;
    freeFetched();
    state.fetched = photos;
    show(null);
    renderAnswer(record.antwoord, record.dijkpaal, photos, record.plekken ?? null);
    showVerdict({ id: record.id, oordeel: record.oordeel, deel: record.deel, markeringen: record.antwoord.beoordeling.markeringen?.length ?? 0 });
    $("uitlogboek").textContent = `Uit het logboek: de beoordeling van ${when(record)}${record.dijkpaal ? `, ${record.dijkpaal}` : ""}. Je oordeel kun je hieronder geven of aanpassen.`;
    $("uitlogboek").hidden = false;
  } catch (error) {
    logState(`Deze beoordeling kon niet geopend worden: ${error.message}`, "fout");
  }
}

const CSV_COLUMNS = [
  ["deel", (row) => row.deel],
  ["tijd", (row) => row.tijd],
  ["dijkpaal", (row) => row.dijkpaal],
  ["fotos", (row) => row.fotos],
  ["schadebeeld", (row) => row.schadebeeld],
  ["alternatieven", (row) => row.alternatieven],
  ["ernst", (row) => row.ernst],
  ["betrouwbaarheid", (row) => row.betrouwbaarheid],
  ["faalmechanisme", (row) => row.faalmechanisme],
  ["noodmaatregelen", (row) => row.noodmaatregelen],
  ["oordeel_schadebeeld", (row) => row.oordeel?.schadebeeld],
  ["juist_schadebeeld", (row) => row.oordeel?.juist_schadebeeld],
  ["oordeel_ernst", (row) => row.oordeel?.ernst],
  ["oordeel_plek", (row) => row.oordeel?.plek],
  ["kaders_model", (row) => row.markeringen],
  ["kaders_aangepast", (row) => row.plekken],
  ["nut", (row) => row.oordeel?.nut],
  ["notitie", (row) => row.oordeel?.notitie],
  ["model", (row) => row.model],
  ["voorbeeldantwoord", (row) => (row.voorbeeldantwoord ? "ja" : "nee")],
  ["kosten_usd", (row) => row.kosten_usd],
  ["duur_s", (row) => row.duur_s],
  ["kennis_versie", (row) => row.kennis_versie],
  ["id", (row) => row.id],
];

/** The log as CSV for Excel in Dutch: semicolons, a byte order mark, quotes doubled. */
function logCsv() {
  const cell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const lines = [CSV_COLUMNS.map(([name]) => name).join(";"), ...state.log.map((row) => CSV_COLUMNS.map(([, value]) => cell(value(row))).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

function downloadLog() {
  if (state.log.length === 0) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([logCsv()], { type: "text/csv;charset=utf-8" }));
  link.download = `dijkwacht-logboek-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---------- Wiring ----------

function start() {
  try {
    $("code").value = sessionStorage.getItem(CODE_KEY) ?? "";
  } catch {
    /* no stored code */
  }

  const zone = $("vak");
  for (const name of ["dragenter", "dragover"]) {
    zone.addEventListener(name, (event) => {
      event.preventDefault();
      zone.classList.add("is-boven");
    });
  }
  for (const name of ["dragleave", "drop"]) zone.addEventListener(name, () => zone.classList.remove("is-boven"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    addFiles(event.dataTransfer.files);
  });
  $("bestanden").addEventListener("change", (event) => {
    addFiles(event.target.files);
    event.target.value = "";
  });
  document.addEventListener("paste", (event) => {
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.some((file) => file.type.startsWith("image/"))) {
      event.preventDefault();
      addFiles(files);
    }
  });

  $("invoer").addEventListener("submit", (event) => {
    event.preventDefault();
    assess();
  });
  $("opnieuw").addEventListener("click", assess);

  $("kopieer").addEventListener("click", async () => {
    const field = $("conceptmelding");
    try {
      await navigator.clipboard.writeText(field.value);
      $("kopieer").textContent = "Gekopieerd";
    } catch {
      field.select();
      $("kopieer").textContent = "Druk op Ctrl+C";
    }
    setTimeout(() => ($("kopieer").textContent = "Kopieer"), 2500);
  });

  buildVerdict();
  wireBoxes();
  $("code").addEventListener("change", () => {
    try {
      sessionStorage.setItem(CODE_KEY, $("code").value);
    } catch {
      /* the code is then asked again after a reload */
    }
    loadLog();
  });
  $("vernieuw").addEventListener("click", loadLog);
  $("standknop").addEventListener("click", switchMode);
  $("komtbijwijzig").addEventListener("click", () => {
    $("stand").scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "center" });
    $("standknop").focus({ preventScroll: true });
  });
  for (const tab of document.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
      state.tab = tab.dataset.deel;
      renderLog();
    });
  }
  $("deelkeuze").addEventListener("change", (event) => movePart(event.target.value));
  // Back from another window or from sleep: fetch the switch again, another laptop may have started the exercise.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !state.busy) loadLog();
  });
  $("download").addEventListener("click", downloadLog);

  loadLog();
}

start();
