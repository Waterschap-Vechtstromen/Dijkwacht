// The screen of the pilot: photos in, an assessment out, and a log of the coordinator's verdicts.
// Everything the model wrote is put on the page as text (textContent), never as HTML.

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
      remove.textContent = "Weg";
      remove.setAttribute("aria-label", `Foto ${index + 1} weghalen`);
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

function renderAnswer(result, pole) {
  const answer = result.beoordeling;
  $("nep").hidden = !result.nep;
  $("schadebeeld").textContent = answer.schadebeeld;
  $("bron").textContent = result.handboek
    ? `${result.handboek.categorie} · Handboek dijkbewaking p. ${result.handboek.pagina}-${result.handboek.pagina + 1}`
    : "";
  $("ernst").textContent = answer.ernst;
  $("ernst").dataset.ernst = answer.ernst;
  $("zeker").textContent = `${answer.betrouwbaarheid}%`;
  $("zekerbalk").style.width = `${answer.betrouwbaarheid}%`;

  const place = answer.conceptmelding.locatie_op_profiel;
  $("plek").textContent = place;
  for (const zone of document.querySelectorAll(".zone")) {
    zone.classList.toggle("is-plek", zone.dataset.zone.split(" ").some((name) => place.startsWith(name)) || zone.dataset.zone === place);
  }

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
  $("blad").hidden = false;
  $("schadebeeld").focus();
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
  $("beoordeel").disabled = true;
  $("blad").hidden = true;
  show("bezig");
  $("teller").textContent = "";
  state.timer = setInterval(() => {
    $("teller").textContent = `(${Math.round((Date.now() - started) / 1000)} s)`;
  }, 1000);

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
      renderAnswer(body, pole);
      state.current = logEntry(body, pole, state.photos.length);
      log = [state.current, ...log];
      saveLog(log);
      renderLog();
    } else {
      message = body?.fout ?? `De beoordeling is niet gelukt (fout ${response.status}). Probeer het opnieuw.`;
      if (body?.reden) message += ` Reden: ${body.reden}.`;
      if (response.status === 401) $("code").focus();
    }
  } catch {
    message = "Er is geen verbinding met de server. Controleer het netwerk en probeer het opnieuw.";
  } finally {
    clearInterval(state.timer);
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

function renderLog() {
  const table = $("logtabel");
  table.hidden = log.length === 0;
  $("logleeg").hidden = log.length > 0;
  const rows = log.map((entry) => {
    const row = document.createElement("tr");
    const time = new Date(entry.tijd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
    for (const value of [time, entry.dijkpaal, entry.schadebeeld, entry.ernst, `${entry.betrouwbaarheid}%`, entry.oordeel || "nog geen oordeel", entry.notitie]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  });
  table.querySelector("tbody").replaceChildren(...rows);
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
