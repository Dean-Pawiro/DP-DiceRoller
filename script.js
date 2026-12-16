import DiceBox from "@3d-dice/dice-box";
import { dismissCrit, playCrit } from "./crit-animation.js";
import { addDieToFormula, parseFormula } from "./formula.js";
import { createHistory } from "./history.js";
import { ICON_PATHS, MAX_LABEL_LENGTH, iconUrl, loadPresets, savePresets } from "./presets.js";
import { initSounds, playDieStop, setMasterVolume, startRollSounds, stopRollSounds } from "./sound.js";
import { createSpellTab } from "./spell-tab.js";
import { readStorage, writeStorage } from "./storage.js";

const CANONICAL_HOST = "127.0.0.1";
const CANONICAL_PORT = "5173";
const SETTINGS_STORAGE_KEY = "dice-roller-settings-v1";
// Larger groups of the same die are shown on one line.
const MAX_DICE_LINES = 5;
const IDLE_TEXT = "Press a die or roll a formula.";

const byId = (id) => document.getElementById(id);
const rollFace = byId("rollFace");
const resultText = byId("resultText");
const resultTotalValue = byId("resultTotalValue");
const formulaInput = byId("formulaInput");
const copyResultBtn = byId("copyResultBtn");
const editPresetsBtn = byId("editPresetsBtn");
const presetGrid = byId("presetGrid");
const presetDialog = byId("presetDialog");
const presetForm = byId("presetForm");
const presetError = byId("presetError");
const muteBtn = byId("muteBtn");
const volumeInput = byId("volumeInput");
const colorInput = byId("colorInput");
const randomColorInput = byId("randomColorInput");

const rollHistory = createHistory(byId("historyList"));
const settings = loadSettings();
let diceReady = false;
let presetEditMode = false;
let editedPresetIndex = 0;
let presets = [];
let currentRollId = 0;

const diceBox = new DiceBox("#arena", {
  assetPath: "/assets/",
  theme: "default",
  gravity: 2.2,
  scale: 7,
  throwForce: 5,
  spinForce: 6,
  lightIntensity: 0.85,
  baseScale: 95,
  strength: 1,
  onDieComplete: playDieStop,
});

bootstrap();

async function bootstrap() {
  enforceCanonicalOrigin();
  initSounds();
  bindSettings();

  try {
    await diceBox.init();
    diceReady = true;
  } catch (error) {
    showMessage(`Dice engine failed to initialize: ${error.message || error}`);
    showRollFace("Init Error");
    return;
  }

  presets = await loadPresets();
  renderPresets();
  bindPresetEditor();
  bindControls();
  bindTabs();
}

function bindControls() {
  document.querySelectorAll(".die-btn").forEach((button) => {
    button.addEventListener("click", () => {
      formulaInput.value = addDieToFormula(formulaInput.value, Number(button.dataset.sides));
    });
  });

  byId("rollFormulaBtn").addEventListener("click", () => runFormula(formulaInput.value));

  formulaInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.repeat && !event.isComposing) {
      event.preventDefault();
      runFormula(formulaInput.value);
    }
  });

  byId("clearBtn").addEventListener("click", () => {
    currentRollId += 1;
    formulaInput.value = "";
    diceBox.clear();
    stopRollSounds();
    rollFace.classList.remove("is-visible");
    showMessage(IDLE_TEXT);
  });

  byId("clearHistoryBtn").addEventListener("click", () => rollHistory.clear());

  copyResultBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(`${resultText.textContent.trim()}\nTotal: ${resultTotalValue.textContent}`);
      copyResultBtn.textContent = "Copied";
    } catch {
      copyResultBtn.textContent = "No Copy";
    }
    setTimeout(() => {
      copyResultBtn.textContent = "Copy";
    }, 1200);
  });

  window.addEventListener("beforeunload", () => diceBox.clear());
}

function enforceCanonicalOrigin() {
  if (window.location.hostname === "localhost" && window.location.port === CANONICAL_PORT) {
    const url = new URL(window.location.href);
    url.hostname = CANONICAL_HOST;
    window.location.replace(url);
  }
}

// ---- Rolling ----

/**
 * Rolls a formula and shows the result. Options:
 * - label: name for the history
 * - isCheck: false for damage and other rolls without advantage or crits
 * - halfOnSave: also show half of the total
 * Returns the total and crit, or null if there is no result.
 */
async function runFormula(rawFormula, { label = "", isCheck = true, halfOnSave = false } = {}) {
  const parsed = parseFormula(rawFormula);
  if (!diceReady || !parsed.ok) {
    showMessage(parsed.error || "Dice engine is not ready yet.");
    return null;
  }

  currentRollId += 1;
  const rollId = currentRollId;
  const dice = expandDice(parsed.terms);
  const singleD20 = isCheck ? findSingleD20(dice) : null;
  const mode = singleD20 ? selectedRollMode() : "normal";
  const modifier = parsed.terms
    .filter((term) => term.type === "mod")
    .reduce((sum, term) => sum + term.sign * term.value, 0);

  // Advantage and disadvantage throw a second d20.
  const thrown = mode === "normal" ? dice : [...dice, { sides: 20 }];

  dismissCrit();
  showRollFace(`Rolling ${parsed.normalized}`);
  startRollSounds();

  try {
    const engineResults = await diceBox.roll(thrown.map(({ sides }) => ({ sides, qty: 1, themeColor: diceColor() })));
    if (rollId !== currentRollId) {
      return null;
    }

    const values = readDiceValues(engineResults, thrown);
    dice.forEach((die, i) => {
      die.value = values[i];
    });
    if (mode !== "normal") {
      const [low, high] = [singleD20.value, values.at(-1)].sort((a, b) => a - b);
      singleD20.value = mode === "advantage" ? high : low;
      singleD20.dropped = mode === "advantage" ? low : high;
    }

    const total = dice.reduce((sum, die) => sum + die.sign * die.value, modifier);
    const crit = { 20: "success", 1: "failure" }[singleD20?.value] || "";
    const detail = formatResult(dice, modifier, mode);

    resultText.textContent = `${label ? `${label}\n` : ""}${detail}${halfOnSave ? `\nSave succeeds: ${Math.floor(total / 2)}` : ""}`;
    resultTotalValue.textContent = String(total);
    showRollFace(`Total ${total}`);
    rollHistory.add({ label, formula: parsed.normalized, mode, total, detail, crit });
    if (crit) {
      playCrit(crit);
    }
    return { total, crit };
  } catch (error) {
    if (rollId === currentRollId) {
      showMessage(`Roll failed: ${error.message || error}`);
      showRollFace("Error");
    }
    return null;
  } finally {
    if (rollId === currentRollId) {
      stopRollSounds();
    }
  }
}

function expandDice(terms) {
  return terms
    .filter((term) => term.type === "dice")
    .flatMap(({ count, sides, sign }) => Array.from({ length: count }, () => ({ sides, sign })));
}

// Crits and advantage only make sense when exactly one d20 is rolled.
function findSingleD20(dice) {
  const d20s = dice.filter((die) => die.sides === 20);
  return d20s.length === 1 && d20s[0].sign === 1 ? d20s[0] : null;
}

function selectedRollMode() {
  return document.querySelector('input[name="rollMode"]:checked').value;
}

/** Matches the engine's results to the thrown dice. Never makes up a missing value. */
function readDiceValues(engineResults, thrown) {
  const landed = engineResults
    .flatMap((result) => result.rolls || [result])
    .map(({ sides, value }) => ({ sides: Number(String(sides).replace(/\D/g, "")), value: Number(value) }));

  return thrown.map(({ sides }) => {
    const index = landed.findIndex((die) => die.sides === sides);
    const [die] = index === -1 ? [] : landed.splice(index, 1);
    if (!Number.isInteger(die?.value) || die.value < 1 || die.value > sides) {
      throw new Error(`the d${sides} result could not be read. Please roll again.`);
    }
    return die.value;
  });
}

function formatResult(dice, modifier, mode) {
  const groups = Map.groupBy(dice, ({ sides, sign }) => `${sign === -1 ? "-" : ""}d${sides}`);
  const lines = [...groups.values()].flatMap(formatGroup);
  if (modifier !== 0) {
    lines.push(`modifier(${modifier > 0 ? "+" : ""}${modifier})=${modifier}`);
  }
  return lines.join("\n");

  function formatGroup(group) {
    const { sides, sign } = group[0];
    const minus = sign === -1 ? "-" : "";
    if (group.length > MAX_DICE_LINES) {
      const sum = group.reduce((total, die) => total + die.value, 0);
      return [`${minus}${group.length}d${sides}(${group.map((die) => die.value).join(", ")})=${minus}${sum}`];
    }
    return group.map((die) => {
      const note = die.dropped ? ` (${mode}, dropped ${die.dropped})` : "";
      return `${minus}1d${sides}(${die.value})=${minus}${die.value}${note}`;
    });
  }
}

function showMessage(message) {
  resultText.textContent = message;
  resultTotalValue.textContent = "-";
}

function showRollFace(text) {
  rollFace.textContent = text;
  rollFace.classList.add("is-visible");
}

// ---- Presets ----

function renderPresets() {
  presetGrid.replaceChildren(...presets.map((preset, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset-btn";
    button.classList.toggle("is-editing", presetEditMode);
    button.title = `${presetEditMode ? "Edit " : ""}${preset.label}: ${preset.formula}`;

    const icon = document.createElement("img");
    icon.className = "preset-icon";
    icon.alt = "";
    icon.src = iconUrl(preset.icon);
    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = preset.label;
    button.append(icon, name);

    button.addEventListener("click", () => {
      if (presetEditMode) {
        openPresetEditor(index);
        return;
      }
      formulaInput.value = preset.formula;
      runFormula(preset.formula, { label: preset.label });
    });
    return button;
  }));
}

function bindPresetEditor() {
  editPresetsBtn.addEventListener("click", () => {
    presetEditMode = !presetEditMode;
    editPresetsBtn.textContent = presetEditMode ? "Done" : "Edit";
    editPresetsBtn.classList.toggle("is-active", presetEditMode);
    renderPresets();
  });

  presetForm.elements.label.maxLength = MAX_LABEL_LENGTH;
  byId("presetIcons").append(...ICON_PATHS.map((path) => {
    const option = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "icon";
    radio.value = path;
    const image = document.createElement("img");
    image.src = iconUrl(path);
    image.alt = path.split("/").pop().replace(".png", "").replaceAll("-", " ");
    option.append(radio, image);
    return option;
  }));

  byId("presetCancelBtn").addEventListener("click", () => presetDialog.close());
  presetForm.addEventListener("submit", (event) => {
    event.preventDefault();
    savePresetFromForm();
  });
}

function openPresetEditor(index) {
  editedPresetIndex = index;
  const { label, formula, icon } = presets[index];
  presetForm.elements.label.value = label;
  presetForm.elements.formula.value = formula;
  presetForm.elements.icon.value = icon;
  presetError.textContent = "";
  presetDialog.showModal();
}

async function savePresetFromForm() {
  const { label, formula, icon } = presetForm.elements;
  const parsed = parseFormula(formula.value);
  if (!parsed.ok) {
    presetError.textContent = parsed.error;
    formula.focus();
    return;
  }

  const preset = {
    label: (label.value.trim() || parsed.normalized).slice(0, MAX_LABEL_LENGTH),
    formula: parsed.normalized,
    icon: icon.value,
  };
  presets[editedPresetIndex] = preset;
  renderPresets();
  presetDialog.close();

  const savedTo = await savePresets(presets);
  showMessage({
    file: `Preset saved: ${preset.label} (${preset.formula})`,
    browser: `Preset saved in this browser only: ${preset.label}. It will be written to presets.json next time the app starts.`,
    none: `Preset could not be saved: ${preset.label}`,
  }[savedTo]);
}

// ---- Tabs ----

function bindTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];

  const select = (name) => {
    for (const tab of tabs) {
      const isSelected = tab.dataset.tab === name;
      tab.setAttribute("aria-selected", String(isSelected));
      byId(tab.getAttribute("aria-controls")).hidden = !isSelected;
    }
    editPresetsBtn.hidden = name !== "weapons";
    byId("spellActions").hidden = name !== "spells";
    updateSettings({ tab: name });
  };

  tabs.forEach((tab) => tab.addEventListener("click", () => select(tab.dataset.tab)));
  select(settings.tab);

  // The dice table gets smaller when the spell bar shows. The dice engine only listens to the window.
  new ResizeObserver(() => window.dispatchEvent(new Event("resize"))).observe(byId("arena"));
  createSpellTab({ roll: runFormula, showMessage, showTab: () => select("spells") });
}

// ---- Settings ----

function loadSettings() {
  const stored = readStorage(SETTINGS_STORAGE_KEY) || {};
  return {
    volume: Number.isFinite(stored.volume) ? Math.min(100, Math.max(0, stored.volume)) : 100,
    muted: stored.muted === true,
    randomColor: stored.randomColor !== false,
    tab: stored.tab === "spells" ? "spells" : "weapons",
    color: /^#[0-9a-f]{6}$/i.test(stored.color) ? stored.color : "#b3202c",
  };
}

function bindSettings() {
  volumeInput.addEventListener("input", () => {
    const volume = Number(volumeInput.value);
    // Dragging to zero mutes, and keeps the last volume for Unmute.
    updateSettings(volume === 0 ? { muted: true } : { muted: false, volume });
  });
  muteBtn.addEventListener("click", () => updateSettings({ muted: !settings.muted }));
  colorInput.addEventListener("input", () => updateSettings({ color: colorInput.value, randomColor: false }));
  randomColorInput.addEventListener("change", () => updateSettings({ randomColor: randomColorInput.checked }));
  updateSettings({});
}

function updateSettings(changes) {
  Object.assign(settings, changes);
  writeStorage(SETTINGS_STORAGE_KEY, settings);

  setMasterVolume(settings.muted ? 0 : settings.volume / 100);
  volumeInput.value = settings.muted ? 0 : settings.volume;
  muteBtn.textContent = settings.muted ? "Unmute" : "Mute";
  muteBtn.classList.toggle("is-active", settings.muted);
  colorInput.value = settings.color;
  randomColorInput.checked = settings.randomColor;
}

function diceColor() {
  if (!settings.randomColor) {
    return settings.color;
  }
  const channel = () => (80 + Math.floor(Math.random() * 150)).toString(16).padStart(2, "0");
  return `#${channel()}${channel()}${channel()}`;
}
