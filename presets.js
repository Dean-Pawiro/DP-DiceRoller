import { parseFormula } from "./formula.js";
import { readStorage, writeStorage } from "./storage.js";

export const MAX_LABEL_LENGTH = 60;
const PRESET_STORAGE_KEY = "dice-roller-presets-v3";
const LEGACY_PRESET_STORAGE_KEY = "dice-roller-presets-v2";
const PRESET_API_URL = "/api/presets";
const PRESET_API_TIMEOUT_MS = 3000;
const ICON_MODULES = import.meta.glob("./assets/icons/*.png", { eager: true, import: "default" });
const DEFAULT_PRESETS = [
  { label: "Attack", formula: "1d20+5", icon: "assets/icons/sword-1.png" },
  { label: "Skill", formula: "1d20+3", icon: "assets/icons/sword-2.png" },
  { label: "Damage", formula: "2d6+3", icon: "assets/icons/crossbow-1.png" },
  { label: "Power", formula: "1d12+2", icon: "assets/icons/crossbow-2.png" },
  { label: "All Dice", formula: "1d4+1d6+1d8+1d10+1d12+1d20", icon: "assets/icons/Dice-Icon.png" },
];

export const ICON_PATHS = Object.keys(ICON_MODULES).map((path) => path.slice(2));

// Only icons that ship with the app can be used, so presets cannot load remote images.
export function iconUrl(iconPath) {
  return ICON_MODULES[`./${iconPath}`];
}

function normalizePresetList(inputList) {
  const safeList = Array.isArray(inputList) ? inputList : [];
  const normalized = [];

  for (let index = 0; index < DEFAULT_PRESETS.length; index += 1) {
    const preset = safeList[index] || {};
    const fallback = DEFAULT_PRESETS[index];
    const parsedFormula = typeof preset.formula === "string" ? parseFormula(preset.formula) : { ok: false };
    const formula = parsedFormula.ok ? parsedFormula.normalized : fallback.formula;
    const label = typeof preset.label === "string" && preset.label.trim() ? preset.label.trim().slice(0, MAX_LABEL_LENGTH) : fallback.label;
    const icon = iconUrl(preset.icon) ? preset.icon : fallback.icon;
    normalized.push({ label, formula, icon });
  }

  return normalized;
}

function samePresets(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// presets.json is the source of truth. The browser keeps a copy, marked as
// unsynced when the file could not be written, so no edit is lost.
export async function loadPresets() {
  const stored = readStorage(PRESET_STORAGE_KEY);
  const local = Array.isArray(stored?.presets) ? normalizePresetList(stored.presets) : null;
  const legacyList = readStorage(LEGACY_PRESET_STORAGE_KEY);
  const legacy = Array.isArray(legacyList) ? normalizePresetList(legacyList) : null;
  const file = await loadPresetsFromFile();

  if (!file.ok) {
    return local || legacy || normalizePresetList(DEFAULT_PRESETS);
  }

  let current = file.presets;
  let needsSave = false;

  if (local && (!stored.synced || !current)) {
    current = local;
    needsSave = true;
  } else if (!local && legacy && (!current || (
    !samePresets(legacy, current)
    && window.confirm(
      "This browser has older preset edits that differ from presets.json.\n\n"
      + `In this browser:\n${describePresets(legacy)}\n\n`
      + `In presets.json:\n${describePresets(current)}\n\n`
      + "OK = use the ones from this browser\nCancel = use presets.json",
    )
  ))) {
    current = legacy;
    needsSave = true;
  }

  current ||= normalizePresetList(DEFAULT_PRESETS);
  if (needsSave) {
    await savePresets(current);
  } else {
    storeInBrowser(current, true);
  }
  return current;
}

function describePresets(list) {
  return list.map((preset) => `- ${preset.label}: ${preset.formula}`).join("\n");
}

// Returns "file", "browser" or "none", depending on where the presets were stored.
export async function savePresets(presetList) {
  const inBrowser = storeInBrowser(presetList, false);
  try {
    const response = await fetch(PRESET_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ presets: presetList }),
      signal: AbortSignal.timeout(PRESET_API_TIMEOUT_MS),
    });
    if (response.ok) {
      storeInBrowser(presetList, true);
      return "file";
    }
  } catch {
    // Server not reachable: the browser copy stays marked as unsynced.
  }
  return inBrowser ? "browser" : "none";
}

async function loadPresetsFromFile() {
  try {
    const response = await fetch(PRESET_API_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(PRESET_API_TIMEOUT_MS),
    });
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload.presets)) {
      return { ok: false };
    }
    return { ok: true, presets: payload.presets.length > 0 ? normalizePresetList(payload.presets) : null };
  } catch {
    return { ok: false };
  }
}

function storeInBrowser(presets, synced) {
  return writeStorage(PRESET_STORAGE_KEY, { presets, synced });
}
