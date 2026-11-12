// The screen of the pilot: photos in, an assessment out, and a log of the coordinator's verdicts.
// Everything the model wrote is put on the page as text (textContent), never as HTML.

import { findAssessment, keepAssessment, wipeAssessments } from "./archief.js";
import { mechanismKey, zoneLit } from "./profiel.js";

const MAX_PHOTOS = 3;
/** Longest side of a photo that goes to the server, in pixels. */
const MAX_SIDE = 1600;
/** The same limit as the server (lib/handler.js): about 1 MB per photo. */
const MAX_BASE64 = 1_400_000;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const LOG_KEY = "dijkwacht.logboek.v1";
const CODE_KEY = "dijkwacht.code";

const $ = (id) => document.getElementById(id);

const state = {
  /** The photos of this report: { id, url, type, data } with data as base64. */
  photos: [],
  /** The log entry of the assessment on screen. */
  current: null,
  timer: null,
  /** True while an assessment is on its way; an old one is then not opened over it. */
  busy: false,
};

// ---------- Storage (may be blocked or full; the tool works without it) ----------

function loadLog() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}
function saveLog(entries) {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(entries));
  } catch {
    /* the log then lives only as long as this page is open */
  }
}
let log = loadLog();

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

/** The assessed photos, with a red box where the model points out the damage. The boxes are numbered across photos. */
function showPhotos(sources, markings) {
  const row = $("fotorij");
  row.dataset.aantal = String(sources.length);
  let number = 0;
  const labels = [];
  row.replaceChildren(
    ...sources.map((source, index) => {
      const frame = document.createElement("div");
      frame.className = "fotokader";
      const image = document.createElement("img");
      image.src = source;
      image.alt = sources.length === 1 ? "De beoordeelde foto" : `Beoordeelde foto ${index + 1}`;
      frame.append(image);
      for (const marking of markings.filter((item) => item.foto === index + 1)) {
        number += 1;
        labels.push(marking.wat);
        const box = document.createElement("span");
        box.className = "plek";
        box.style.setProperty("--l", `${marking.links}%`);
        box.style.setProperty("--t", `${marking.boven}%`);
        box.style.setProperty("--w", `${marking.breedte}%`);
        box.style.setProperty("--h", `${marking.hoogte}%`);
        box.style.setProperty("--i", number);
        const tag = document.createElement("span");
        tag.className = "plek__nr";
        tag.textContent = String(number);
        box.append(tag);
        frame.append(box);
      }
      return frame;
    }),
  );
  fillList("plekken", labels, "");
  $("plekken").hidden = labels.length === 0;
  $("plekuitleg").textContent = labels.length
    ? "Rood: de plek van de schade, bij benadering aangewezen door het model."
    : "Het model heeft geen plek op de foto aangewezen.";
}

function renderAnswer(result, pole, sources = []) {
  const answer = result.beoordeling;
  showPhotos(sources, answer.markeringen ?? []);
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

  for (const button of document.querySelectorAll("[data-oordeel]")) button.setAttribute("aria-pressed", "false");
  $("notitie").value = "";
  $("bewaard").textContent = "";
  $("uitlogboek").hidden = true;
  $("blad").hidden = false;
  reveal();
  showConfidence(answer.betrouwbaarheid);
  $("schadebeeld").focus({ preventScroll: true });
  $("podium").scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "nearest" });
}

function logEntry(result, pole, photoCount) {
  const answer = result.beoordeling;
  return {
    id: crypto.randomUUID(),
    tijd: new Date().toISOString(),
    dijkpaal: pole,
    fotos: photoCount,
    schadebeeld: answer.schadebeeld,
    alternatieven: answer.alternatieven.map((item) => item.schadebeeld).join(" | "),
    ernst: answer.ernst,
    betrouwbaarheid: answer.betrouwbaarheid,
    faalmechanisme: answer.faalmechanisme,
    noodmaatregelen: answer.noodmaatregelen.map((item) => item.maatregel).join(" | "),
    oordeel: "",
    notitie: "",
    model: result.model,
    duur_s: Math.round(result.duur_ms / 1000),
    kosten_usd: result.kosten_usd ?? 0,
    voorbeeldantwoord: result.nep ? "ja" : "nee",
  };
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
  $("logmelding").hidden = true;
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
      renderAnswer(body, pole, sent);
      state.current = logEntry(body, pole, state.photos.length);
      log = [state.current, ...log];
      saveLog(log);
      renderLog();
      keepAssessment({ id: state.current.id, result: body, pole, photos: sent }).catch(() => {
        $("bewaard").textContent = "Deze browser kon de foto's niet bewaren. In het logboek staat alleen de samenvatting.";
      });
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

// ---------- Verdict and log ----------

function updateCurrent(change) {
  if (!state.current) return;
  Object.assign(state.current, change);
  saveLog(log);
  renderLog();
  $("bewaard").textContent = "Bewaard in het logboek.";
}

const clock = (entry) => new Date(entry.tijd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });

/** The log as a table. A click anywhere on a row opens that assessment; the time is a button for the keyboard. */
function renderLog() {
  const table = $("logtabel");
  table.hidden = log.length === 0;
  const rows = log.map((entry) => {
    const row = document.createElement("tr");
    row.classList.toggle("is-open", entry === state.current);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "logopen";
    open.textContent = clock(entry);
    open.setAttribute("aria-label", `Beoordeling van ${clock(entry)} openen`);
    const first = document.createElement("td");
    first.append(open);
    row.append(first);
    for (const value of [entry.dijkpaal, entry.schadebeeld, entry.ernst, `${entry.betrouwbaarheid}%`, entry.oordeel || "nog geen oordeel", entry.notitie]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    row.addEventListener("click", () => openEntry(entry.id));
    return row;
  });
  table.querySelector("tbody").replaceChildren(...rows);
}

function logMessage(text) {
  $("logmelding").textContent = text;
  $("logmelding").hidden = false;
}

/** Puts an earlier assessment back on screen, with its photos and the verdict given so far, which can still change. */
async function openEntry(id) {
  $("logmelding").hidden = true;
  const entry = log.find((item) => item.id === id);
  let record;
  try {
    record = await findAssessment(id);
  } catch {
    /* the browser storage cannot be read; handled as not stored */
  }
  if (state.busy) {
    logMessage("Er loopt een beoordeling. Open deze regel als die klaar is.");
    return;
  }
  if (!entry || !record) {
    logMessage(`Van de beoordeling van ${entry ? clock(entry) : "deze regel"} zijn de foto's en de tekst niet bewaard. Alleen de regel in het logboek is er.`);
    return;
  }
  show(null);
  renderAnswer(record.result, record.pole, record.photos);
  state.current = entry;
  for (const button of document.querySelectorAll("[data-oordeel]")) {
    button.setAttribute("aria-pressed", String(button.dataset.oordeel === entry.oordeel));
  }
  $("notitie").value = entry.notitie ?? "";
  $("uitlogboek").textContent = `Uit het logboek: de beoordeling van ${clock(entry)}. Je oordeel kun je hieronder nog aanpassen.`;
  $("uitlogboek").hidden = false;
  renderLog();
}

/** The log as CSV for Excel in Dutch: semicolons, a byte order mark, quotes doubled. */
function logCsv() {
  if (log.length === 0) return "";
  const columns = Object.keys(log[0]).filter((name) => name !== "id");
  const cell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const lines = [columns.join(";"), ...log.map((entry) => columns.map((name) => cell(entry[name])).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

function downloadLog() {
  const csv = logCsv();
  if (!csv) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = `dijkwacht-logboek-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Wiping takes two clicks, so a slip of the mouse does not lose the log. */
function wipeLog(button) {
  if (button.dataset.zeker !== "ja") {
    button.dataset.zeker = "ja";
    button.textContent = "Zeker weten? Klik nog een keer";
    setTimeout(() => {
      button.dataset.zeker = "";
      button.textContent = "Logboek wissen";
    }, 4000);
    return;
  }
  log = [];
  state.current = null;
  saveLog(log);
  wipeAssessments().catch(() => {
    /* nothing stored, or the storage cannot be reached */
  });
  $("logmelding").hidden = true;
  renderLog();
  button.dataset.zeker = "";
  button.textContent = "Logboek wissen";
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

  for (const button of document.querySelectorAll("[data-oordeel]")) {
    button.addEventListener("click", () => {
      for (const other of document.querySelectorAll("[data-oordeel]")) other.setAttribute("aria-pressed", String(other === button));
      updateCurrent({ oordeel: button.dataset.oordeel });
    });
  }
  $("notitie").addEventListener("change", (event) => updateCurrent({ notitie: event.target.value.trim() }));

  $("download").addEventListener("click", downloadLog);
  $("wissen").addEventListener("click", (event) => wipeLog(event.currentTarget));

  renderLog();
}

start();
