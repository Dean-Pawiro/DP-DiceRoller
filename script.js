import DiceBox from "@3d-dice/dice-box";

const SOUND_MODULES = import.meta.glob("./assets/sounds/*.mp3", { eager: true, import: "default" });
const BOUNCE_SOUND_URLS = Object.values(SOUND_MODULES);
const TABLE_HIT_SOUND_URLS = BOUNCE_SOUND_URLS.filter((url) => url.toLowerCase().includes("surface_felt"));
const WOOD_STOP_SOUND_URLS = BOUNCE_SOUND_URLS.filter((url) => url.toLowerCase().includes("dicehit_wood"));
const DIE_BOUNCE_SOUND_URLS = WOOD_STOP_SOUND_URLS.length > 0 ? WOOD_STOP_SOUND_URLS : TABLE_HIT_SOUND_URLS;
const BOUNCE_SOUND_POOL_SIZE = 10;
const FIRST_HIT_DELAY_MS = 130;
const WALL_HIT_PULSE_DELAYS_MS = [260, 430, 620];

const ALLOWED_SIDES = new Set([4, 6, 8, 10, 12, 20]);
const MAX_DICE = 24;
const MAX_LABEL_LENGTH = 60;
const MAX_FORMULA_LENGTH = 150;
const MAX_MODIFIER = 9999;
const PRESET_STORAGE_KEY = "dice-roller-presets-v3";
const LEGACY_PRESET_STORAGE_KEY = "dice-roller-presets-v2";
const PRESET_API_URL = "/api/presets";
const PRESET_API_TIMEOUT_MS = 3000;
const ICON_MODULES = import.meta.glob("./assets/icons/*.png", { eager: true, import: "default" });
const CANONICAL_HOST = "127.0.0.1";
const CANONICAL_PORT = "5173";
const DEFAULT_PRESETS = [
  { label: "Attack", formula: "1d20+5", icon: "assets/icons/sword-1.png" },
  { label: "Skill", formula: "1d20+3", icon: "assets/icons/sword-2.png" },
  { label: "Damage", formula: "2d6+3", icon: "assets/icons/crossbow-1.png" },
  { label: "Power", formula: "1d12+2", icon: "assets/icons/crossbow-2.png" },
  { label: "All Dice", formula: "1d4+1d6+1d8+1d10+1d12+1d20", icon: "assets/icons/Dice-Icon.png" },
];

const arena = document.getElementById("arena");
const resultText = document.getElementById("resultText");
const buttons = document.querySelectorAll(".die-btn");
const presetButtons = document.querySelectorAll(".preset-btn");
const formulaInput = document.getElementById("formulaInput");
const rollFormulaBtn = document.getElementById("rollFormulaBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const copyResultBtn = document.getElementById("copyResultBtn");
const editPresetsBtn = document.getElementById("editPresetsBtn");
const resultTotalValue = document.getElementById("resultTotalValue");

if (
  !arena
  || !resultText
  || !formulaInput
  || !rollFormulaBtn
  || !clearHistoryBtn
  || !copyResultBtn
  || !editPresetsBtn
  || !resultTotalValue
) {
  throw new Error("UI failed to initialize because required elements were not found in the page.");
}

const rollFace = document.createElement("div");
rollFace.className = "roll-face";
rollFace.textContent = "Ready";
arena.appendChild(rollFace);

let diceReady = false;
let presetEditMode = false;
let presets = [];
let bounceSoundPool = [];
let bounceSoundCursor = 0;
let firstHitTimerId = 0;
let wallHitTimerIds = [];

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
  onDieComplete: () => {
    playBounceSound({
      volume: 0.5,
      soundList: DIE_BOUNCE_SOUND_URLS,
    });
  },
});

bootstrap();

async function bootstrap() {
  enforceCanonicalOrigin();
  document.documentElement.dataset.theme = "dark";
  initializeBounceSounds();

  try {
    await diceBox.init();
    diceReady = true;
  } catch (error) {
    diceReady = false;
    resultText.textContent = `Dice engine failed to initialize: ${error.message || error}`;
    rollFace.classList.add("is-visible");
    rollFace.textContent = "Init Error";
    return;
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      const sides = Number(button.dataset.formula.replace("1d", ""));
      formulaInput.value = addDieToFormula(formulaInput.value, sides);
    });
  });

  await initializePresets();

  presetButtons.forEach((button, index) => {
    button.addEventListener("click", () => {
      if (presetEditMode) {
        editPreset(index);
        return;
      }

      const formula = button.dataset.preset;
      formulaInput.value = formula;
      runFormula(formula);
    });
  });

  editPresetsBtn.addEventListener("click", () => {
    presetEditMode = !presetEditMode;
    editPresetsBtn.textContent = presetEditMode ? "Done" : "Edit";
    editPresetsBtn.classList.toggle("is-active", presetEditMode);
    presetButtons.forEach((button) => {
      button.classList.toggle("is-editing", presetEditMode);
    });
    applyPresets();
  });

  rollFormulaBtn.addEventListener("click", () => {
    runFormula(formulaInput.value);
  });

  formulaInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.repeat && !event.isComposing) {
      event.preventDefault();
      runFormula(formulaInput.value);
    }
  });

  copyResultBtn.addEventListener("click", async () => {
    const text = resultText.textContent.trim();
    if (!text) {
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      copyResultBtn.textContent = "Copied";
    } catch {
      copyResultBtn.textContent = "No Copy";
    }

    setTimeout(() => {
      copyResultBtn.textContent = "Copy";
    }, 1200);
  });

  clearHistoryBtn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    formulaInput.value = "";
    diceBox.clear();
    rollFace.classList.remove("is-visible");
    rollFace.textContent = "Ready";
    resultText.textContent = "Press a die or roll a formula.";
    setResultTotal(null);
  });

  window.addEventListener("beforeunload", () => {
    diceBox.clear();
  });
}

function enforceCanonicalOrigin() {
  const onExpectedPort = window.location.port === CANONICAL_PORT || (window.location.port === "" && CANONICAL_PORT === "80");
  const isCanonical = window.location.hostname === CANONICAL_HOST && onExpectedPort;
  if (isCanonical) {
    return;
  }

  if ((window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") && window.location.port === CANONICAL_PORT) {
    const nextUrl = `${window.location.protocol}//${CANONICAL_HOST}:${CANONICAL_PORT}${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.replace(nextUrl);
  }
}

async function runFormula(rawFormula) {
  if (!diceReady) {
    resultText.textContent = "Dice engine is not ready yet. Reload the page after the local server starts.";
    setResultTotal(null);
    return;
  }

  const parsed = parseFormula(rawFormula);

  if (!parsed.ok) {
    resultText.textContent = parsed.error;
    setResultTotal(null);
    return;
  }

  const modifierTotal = parsed.terms
    .filter((term) => term.type === "mod")
    .reduce((sum, term) => sum + term.sign * term.value, 0);

  const notation = buildDiceBoxNotation(parsed.terms);
  if (notation.length === 0) {
    resultText.textContent = "Formula needs at least one dice term.";
    setResultTotal(null);
    return;
  }

  rollFace.classList.add("is-visible");
  rollFace.textContent = `Rolling ${parsed.normalized}`;
  scheduleFirstTableHitSound();
  scheduleWallHitPulseSounds();

  try {
    const engineResults = await diceBox.roll(notation);
    const landedDiceRolls = mapEngineResultsToFormula(engineResults, parsed.terms);

    const diceTotal = landedDiceRolls.reduce((sum, die) => sum + die.sign * die.value, 0);
    const total = diceTotal + modifierTotal;
    const output = formatResult(landedDiceRolls, modifierTotal);

    resultText.textContent = output;
    setResultTotal(total);
    rollFace.textContent = `Done (${total})`;
  } catch (error) {
    resultText.textContent = `Roll failed: ${error.message || error}`;
    setResultTotal(null);
    rollFace.textContent = "Error";
  } finally {
    clearWallHitPulseSounds();
  }

  setTimeout(() => {
    rollFace.classList.remove("is-visible");
  }, 1200);
}

function mapEngineResultsToFormula(engineResults, terms) {
  const expectedDice = [];
  for (const term of terms) {
    if (term.type !== "dice") {
      continue;
    }
    for (let i = 0; i < term.count; i += 1) {
      expectedDice.push({ sides: term.sides, sign: term.sign });
    }
  }

  const flatEngineDice = flattenEngineDice(engineResults);
  const used = new Set();

  return expectedDice.map((entry) => {
    let matchIndex = flatEngineDice.findIndex((die, idx) => !used.has(idx) && die.sides === entry.sides);
    if (matchIndex === -1) {
      matchIndex = flatEngineDice.findIndex((_, idx) => !used.has(idx));
    }

    if (matchIndex === -1) {
      return {
        sides: entry.sides,
        sign: entry.sign,
        value: randomFace(entry.sides),
      };
    }

    used.add(matchIndex);
    return {
      sides: entry.sides,
      sign: entry.sign,
      value: flatEngineDice[matchIndex].value,
    };
  });
}

function buildDiceBoxNotation(terms) {
  const notation = [];

  terms
    .filter((term) => term.type === "dice")
    .forEach((term) => {
      for (let i = 0; i < term.count; i += 1) {
        notation.push({
          sides: term.sides,
          qty: 1,
          themeColor: randomThemeColor(),
        });
      }
    });

  return notation;
}

function flattenEngineDice(engineResults) {
  const dice = [];

  const pushDie = (roll) => {
    const sides = Number(String(roll.sides || "").replace(/\D/g, ""));
    const value = Number(roll.value);
    if (!Number.isFinite(sides) || !Number.isFinite(value)) {
      return;
    }
    dice.push({ sides, value });
  };

  const consume = (obj) => {
    if (!obj) {
      return;
    }

    if (Array.isArray(obj)) {
      obj.forEach(consume);
      return;
    }

    if (Array.isArray(obj.rollsArray)) {
      obj.rollsArray.forEach(pushDie);
      return;
    }

    if (Array.isArray(obj.rolls)) {
      obj.rolls.forEach(pushDie);
      return;
    }

    if (Object.prototype.hasOwnProperty.call(obj, "sides") && Object.prototype.hasOwnProperty.call(obj, "value")) {
      pushDie(obj);
    }
  };

  consume(engineResults);

  if (dice.length === 0) {
    consume(diceBox.getRollResults?.() || []);
  }

  return dice;
}

function parseFormula(raw) {
  const compact = String(raw || "").replace(/\s+/g, "");

  if (!compact) {
    return { ok: false, error: "Enter a formula like 2d6+3 or 1d20." };
  }

  if (compact.length > MAX_FORMULA_LENGTH) {
    return { ok: false, error: "Formula is too long." };
  }

  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i.test(compact)) {
    return { ok: false, error: "Invalid formula. Use formats like 1d8, 2d6+3, or 1d20+4." };
  }

  const tokens = compact.match(/[+-]?[^+-]+/g) || [];
  const terms = [];

  for (const token of tokens) {
    const sign = token.startsWith("-") ? -1 : 1;
    const body = token.replace(/^[+-]/, "");

    if (body.toLowerCase().includes("d")) {
      const [countText, sidesText] = body.toLowerCase().split("d");
      const count = countText === "" ? 1 : Number(countText);
      const sides = Number(sidesText);

      if (!Number.isInteger(count) || count <= 0) {
        return { ok: false, error: "Dice count must be a positive number." };
      }

      if (!ALLOWED_SIDES.has(sides)) {
        return { ok: false, error: "Allowed dice: d4, d6, d8, d10, d12, d20." };
      }

      terms.push({ type: "dice", sign, count, sides });
      continue;
    }

    const value = Number(body);
    if (value > MAX_MODIFIER) {
      return { ok: false, error: `Modifier is too large. Maximum is ${MAX_MODIFIER}.` };
    }

    terms.push({ type: "mod", sign, value });
  }

  const diceCount = terms
    .filter((term) => term.type === "dice")
    .reduce((sum, term) => sum + term.count, 0);

  if (diceCount === 0) {
    return { ok: false, error: "Formula needs at least one dice term." };
  }

  if (diceCount > MAX_DICE) {
    return { ok: false, error: `Too many dice. Maximum is ${MAX_DICE}.` };
  }

  const normalized = stringifyTerms(terms);

  return { ok: true, terms, normalized };
}

function formatResult(diceRolls, modifierTotal) {
  const lines = diceRolls.map((die) => {
    const rolledValue = die.sign === -1 ? -die.value : die.value;
    const prefix = die.sign === -1 ? "-" : "";
    return `${prefix}1d${die.sides}(${die.value})=${rolledValue}`;
  });

  if (modifierTotal !== 0) {
    const modifierLabel = modifierTotal > 0 ? `+${modifierTotal}` : `${modifierTotal}`;
    lines.push(`modifier(${modifierLabel})=${modifierTotal}`);
  }

  return lines.join("\n");
}

function setResultTotal(total) {
  resultTotalValue.textContent = Number.isFinite(total) ? String(total) : "-";
}

function stringifyTerms(terms) {
  return terms
    .map((term, index) => {
      const signPrefix = term.sign === -1 ? "-" : index === 0 ? "" : "+";
      if (term.type === "dice") {
        return `${signPrefix}${term.count}d${term.sides}`;
      }
      return `${signPrefix}${term.value}`;
    })
    .join("");
}

function addDieToFormula(rawFormula, sides) {
  const parsed = parseFormula(rawFormula);

  if (!parsed.ok) {
    return `1d${sides}`;
  }

  const terms = parsed.terms.map((term) => ({ ...term }));
  const existing = terms.find((term) => term.type === "dice" && term.sign === 1 && term.sides === sides);

  if (existing) {
    existing.count += 1;
  } else {
    terms.push({ type: "dice", sign: 1, count: 1, sides });
  }

  return stringifyTerms(terms);
}

async function initializePresets() {
  presets = await loadPresets();
  applyPresets();
}

function defaultPresetAt(index) {
  return DEFAULT_PRESETS[index] || {
    label: `Preset ${index + 1}`,
    formula: "1d20",
    icon: presetButtons[index]?.dataset.icon || "assets/icons/Dice-Icon.png",
  };
}

function normalizePresetList(inputList) {
  const safeList = Array.isArray(inputList) ? inputList : [];
  const normalized = [];

  for (let index = 0; index < presetButtons.length; index += 1) {
    const preset = safeList[index] || {};
    const fallback = defaultPresetAt(index);
    const parsedFormula = typeof preset.formula === "string" ? parseFormula(preset.formula) : { ok: false };
    const formula = parsedFormula.ok ? parsedFormula.normalized : fallback.formula;
    const label = typeof preset.label === "string" && preset.label.trim() ? preset.label.trim().slice(0, MAX_LABEL_LENGTH) : fallback.label;
    const icon = iconUrl(preset.icon) ? preset.icon : fallback.icon;
    normalized.push({ label, formula, icon });
  }

  return normalized;
}

// Only icons that ship with the app can be used, so presets cannot load remote images.
function iconUrl(iconPath) {
  return ICON_MODULES[`./${iconPath}`];
}

function samePresets(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// presets.json is the source of truth. The browser keeps a copy, marked as
// unsynced when the file could not be written, so no edit is lost.
async function loadPresets() {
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
    writeStorage(current, true);
  }
  return current;
}

function describePresets(list) {
  return list.map((preset) => `- ${preset.label}: ${preset.formula}`).join("\n");
}

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeStorage(presetList, synced) {
  try {
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify({ presets: presetList, synced }));
    return true;
  } catch {
    return false;
  }
}

// Returns "file", "browser" or "none", depending on where the presets were stored.
async function savePresets(presetList) {
  const inBrowser = writeStorage(presetList, false);
  try {
    const response = await fetch(PRESET_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ presets: presetList }),
      signal: AbortSignal.timeout(PRESET_API_TIMEOUT_MS),
    });
    if (response.ok) {
      writeStorage(presetList, true);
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

function applyPresets() {
  presetButtons.forEach((button, index) => {
    const preset = presets[index] || DEFAULT_PRESETS[index];
    if (!preset) {
      return;
    }

    const iconPath = preset.icon || button.dataset.icon || "assets/icons/Dice-Icon.png";
    button.dataset.icon = iconPath;
    button.dataset.preset = preset.formula;
    button.setAttribute("aria-label", `${preset.label} preset`);
    button.title = presetEditMode
      ? `Click to edit: ${preset.label} (${preset.formula})`
      : `${preset.label}: ${preset.formula}`;

    let icon = button.querySelector(".preset-icon");
    if (!icon) {
      icon = document.createElement("img");
      icon.className = "preset-icon";
      icon.alt = "";
      button.replaceChildren(icon);
    }
    icon.src = iconUrl(iconPath);
  });
}

async function editPreset(index) {
  const current = presets[index] || DEFAULT_PRESETS[index];
  const formulaInputValue = window.prompt(`Preset ${index + 1} formula:`, current.formula);

  if (formulaInputValue === null) {
    return;
  }

  const parsed = parseFormula(formulaInputValue);
  if (!parsed.ok) {
    resultText.textContent = `Preset not saved: ${parsed.error}`;
    return;
  }

  const labelInputValue = window.prompt(`Preset ${index + 1} label:`, current.label);
  if (labelInputValue === null) {
    return;
  }

  const nextLabel = labelInputValue.trim().slice(0, MAX_LABEL_LENGTH) || parsed.normalized;
  presets[index] = {
    label: nextLabel,
    formula: parsed.normalized,
    icon: current.icon || presetButtons[index]?.dataset.icon || "assets/icons/Dice-Icon.png",
  };

  applyPresets();
  const savedTo = await savePresets(presets);
  const summary = `${nextLabel} (${parsed.normalized})`;
  resultText.textContent = {
    file: `Preset ${index + 1} saved: ${summary}`,
    browser: `Preset ${index + 1} saved in this browser only: ${summary}. It will be written to presets.json next time the app starts.`,
    none: `Preset ${index + 1} could not be saved: ${summary}`,
  }[savedTo];
}

function randomFace(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

function randomThemeColor() {
  // DiceBox themeColor works reliably with hex color strings.
  const r = 80 + Math.floor(Math.random() * 150);
  const g = 80 + Math.floor(Math.random() * 150);
  const b = 80 + Math.floor(Math.random() * 150);
  const toHex = (value) => value.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function initializeBounceSounds() {
  if (BOUNCE_SOUND_URLS.length === 0) {
    console.warn("No bounce sounds found in assets/sounds.");
    return;
  }

  bounceSoundPool = new Array(BOUNCE_SOUND_POOL_SIZE).fill(null).map(() => {
    const audio = new Audio(randomSoundUrl(DIE_BOUNCE_SOUND_URLS.length > 0 ? DIE_BOUNCE_SOUND_URLS : BOUNCE_SOUND_URLS));
    audio.preload = "auto";
    return audio;
  });
}

function randomSoundUrl(soundList) {
  const targetList = soundList.length > 0 ? soundList : BOUNCE_SOUND_URLS;
  if (targetList.length === 0) {
    return "";
  }

  const index = Math.floor(Math.random() * targetList.length);
  return targetList[index];
}

function playBounceSound(options = {}) {
  if (bounceSoundPool.length === 0) {
    return;
  }

  const { volume = 0.5, soundList = DIE_BOUNCE_SOUND_URLS.length > 0 ? DIE_BOUNCE_SOUND_URLS : BOUNCE_SOUND_URLS } = options;

  const slot = bounceSoundPool[bounceSoundCursor];
  bounceSoundCursor = (bounceSoundCursor + 1) % bounceSoundPool.length;

  if (!slot) {
    return;
  }

  slot.pause();
  slot.currentTime = 0;
  const nextSound = randomSoundUrl(soundList);
  if (nextSound) {
    slot.src = nextSound;
  }
  slot.volume = volume;

  slot.play().catch(() => {
    // Ignore autoplay restrictions until user interaction unlocks audio.
  });
}

function scheduleFirstTableHitSound() {
  if (firstHitTimerId) {
    window.clearTimeout(firstHitTimerId);
  }

  const firstHitList = TABLE_HIT_SOUND_URLS.length > 0 ? TABLE_HIT_SOUND_URLS : BOUNCE_SOUND_URLS;
  firstHitTimerId = window.setTimeout(() => {
    playBounceSound({
      volume: 0.65,
      soundList: firstHitList,
    });
    firstHitTimerId = 0;
  }, FIRST_HIT_DELAY_MS);
}

function scheduleWallHitPulseSounds() {
  clearWallHitPulseSounds();

  const wallHitList = TABLE_HIT_SOUND_URLS.length > 0 ? TABLE_HIT_SOUND_URLS : BOUNCE_SOUND_URLS;
  wallHitTimerIds = WALL_HIT_PULSE_DELAYS_MS.map((delayMs) => {
    return window.setTimeout(() => {
      playBounceSound({
        volume: 0.38,
        soundList: wallHitList,
      });
    }, delayMs);
  });
}

function clearWallHitPulseSounds() {
  wallHitTimerIds.forEach((timerId) => {
    window.clearTimeout(timerId);
  });
  wallHitTimerIds = [];
}
