import { readStorage, writeStorage } from "./storage.js";

const TIMEOUT_MS = 3000;

/**
 * Keeps a value in a JSON file through the local server. The browser keeps a
 * copy, marked as unsynced while the file could not be written, so no edit is lost.
 */
export function createSyncedStore({ url, field, storageKey }) {
  let saveQueue = Promise.resolve();

  const storeInBrowser = (value, synced) => writeStorage(storageKey, { [field]: value, synced });

  async function saveNow(value) {
    const inBrowser = storeInBrowser(value, false);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) {
        storeInBrowser(value, true);
        return "file";
      }
    } catch {
      // Server not reachable: the browser copy stays marked as unsynced.
    }
    return inBrowser ? "browser" : "none";
  }

  return {
    storeInBrowser,

    /** Returns the value from the file (undefined if unreachable) and from the browser. */
    async read() {
      const stored = readStorage(storageKey);
      const local = { value: stored?.[field], synced: stored?.synced === true };
      try {
        const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
        const payload = await response.json();
        return { file: response.ok ? payload[field] : undefined, local };
      } catch {
        return { file: undefined, local };
      }
    },

    /** Saves in order. Returns "file", "browser" or "none", depending on where it was stored. */
    save(value) {
      const snapshot = structuredClone(value);
      const save = saveQueue.then(() => saveNow(snapshot));
      saveQueue = save;
      return save;
    },
  };
}
