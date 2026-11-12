// Keeps every assessment with its photos in this browser, so a row in the log can be opened again. localStorage holds
// a few MB, too little for photos; IndexedDB holds hundreds. Storing the photos is approved for the pilot. Nothing
// here goes to the server, and "Logboek wissen" empties it.

const DATABASE = "dijkwacht";
const STORE = "beoordelingen";

let opening = null;

function database() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  opening.catch(() => (opening = null)); // try again next time, e.g. after the browser freed space
  return opening;
}

async function run(mode, work) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Stores { id, result, pole, photos } with id the id of the log entry and photos as data URLs. */
export const keepAssessment = (record) => run("readwrite", (store) => store.put(record));
/** The stored assessment of a log entry, or undefined. */
export const findAssessment = (id) => run("readonly", (store) => store.get(id));
export const wipeAssessments = () => run("readwrite", (store) => store.clear());
