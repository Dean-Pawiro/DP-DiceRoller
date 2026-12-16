import { parseFormula } from "./formula.js";
import { readStorage } from "./storage.js";
import { createSyncedStore } from "./synced-store.js";

export const MAX_LABEL_LENGTH = 60;
const LEGACY_PRESET_STORAGE_KEY = "dice-roller-presets-v2";
const store = createSyncedStore({ url: "/api/presets", field: "presets", storageKey: "dice-roller-presets-v3" });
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

/** Loads presets from presets.json, or from the browser when that has newer or the only edits. */
export async function loadPresets() {
  const stored = await store.read();
  const local = Array.isArray(stored.local.value) ? normalizePresetList(stored.local.value) : null;
  const legacyList = readStorage(LEGACY_PRESET_STORAGE_KEY);
  const legacy = Array.isArray(legacyList) ? normalizePresetList(legacyList) : null;

  if (!Array.isArray(stored.file)) {
    return local || legacy || normalizePresetList(DEFAULT_PRESETS);
  }

  const file = stored.file.length > 0 ? normalizePresetList(stored.file) : null;
  const useLocal = local && (!stored.local.synced || !file);
  const useLegacy = !local && legacy && (!file || (!samePresets(legacy, file) && confirmLegacy(legacy, file)));
  if (useLocal || useLegacy) {
    const presets = useLocal ? local : legacy;
    await store.save(presets);
    return presets;
  }

  const presets = file || normalizePresetList(DEFAULT_PRESETS);
  store.storeInBrowser(presets, true);
  return presets;
}

export function savePresets(presets) {
  return store.save(presets);
}

function confirmLegacy(legacy, file) {
  return window.confirm(
    "This browser has older preset edits that differ from presets.json.\n\n"
    + `In this browser:\n${describePresets(legacy)}\n\n`
    + `In presets.json:\n${describePresets(file)}\n\n`
    + "OK = use the ones from this browser\nCancel = use presets.json",
  );
}

function describePresets(list) {
  return list.map((preset) => `- ${preset.label}: ${preset.formula}`).join("\n");
}
