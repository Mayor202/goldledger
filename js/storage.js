// All browser storage calls live here so blocked storage never crashes the app.
let storageAvailable = true;

function reportStorageFailure(message, error) {
  storageAvailable = false;
  console.warn(`GoldLedger: ${message}`, error);
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function"
    && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent("goldledger:storage-error", {
      detail: { message: "Saving failed. Changes could not be saved to this browser." },
    }));
  }
}

// Read the exact stored text when validation or backup code needs the original JSON.
export function readRawData(key) {
  try {
    return { ok: true, value: localStorage.getItem(key) };
  } catch (error) {
    reportStorageFailure(`could not read "${key}"; using defaults for this session.`, error);
    return { ok: false, value: null };
  }
}

// Preserve original text exactly for recovery backups.
export function saveRawData(key, rawValue) {
  try {
    localStorage.setItem(key, rawValue);
    return true;
  } catch (error) {
    reportStorageFailure(`could not save "${key}".`, error);
    return false;
  }
}

// Read and parse JSON safely. Missing or damaged values use the caller's fallback.
export function loadData(key, fallback) {
  const result = readRawData(key);
  if (!result.ok || result.value === null) {
    return fallback;
  }

  try {
    return JSON.parse(result.value);
  } catch (error) {
    console.warn(`GoldLedger: saved data for "${key}" is not valid JSON; using defaults.`, error);
    return fallback;
  }
}

// Return true only when JSON can be serialized and browser storage accepts it.
export function saveData(key, value) {
  try {
    const serializedValue = JSON.stringify(value);
    if (serializedValue === undefined) {
      return false;
    }
    return saveRawData(key, serializedValue);
  } catch (error) {
    reportStorageFailure(`could not prepare "${key}" for saving.`, error);
    return false;
  }
}

// Remove one saved value without letting storage errors crash the app.
export function removeData(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (error) {
    reportStorageFailure(`could not remove "${key}".`, error);
    return false;
  }
}

// Test that this page can both write and remove a private temporary key.
export function checkStorageAvailability() {
  const probeKey = `goldledger:storage-probe:${Date.now()}:${Math.random()}`;
  try {
    localStorage.setItem(probeKey, "ok");
    localStorage.removeItem(probeKey);
    return storageAvailable;
  } catch (error) {
    reportStorageFailure("browser storage is unavailable or full.", error);
    return false;
  }
}
