import { combineFormulas, parseFormula, signed } from "./formula.js";
import { createSyncedStore } from "./synced-store.js";

const CANTRIP_STEPS = [1, 5, 11, 17];
const ICON_TYPES = ["acid", "cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder"];
export const MAX_SLOT = 9;
export const SAVES = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];
export const DEFAULT_STATS = { characterLevel: 1, modifier: 0, itemBonus: 0 };

const store = createSyncedStore({ url: "/api/spellbook", field: "spellbook", storageKey: "dice-roller-spellbook-v1" });

/** Loads the SRD spells. Kept out of the main bundle, because the list is large. */
export async function loadSpellList() {
  const { default: spells } = await import("./data/spells.json");
  return spells;
}

export async function loadSpellbook() {
  const { file, local } = await store.read();
  if (local.value && (file === undefined || file === null || !local.synced)) {
    const spellbook = normalizeSpellbook(local.value);
    if (file !== undefined) {
      await store.save(spellbook);
    }
    return spellbook;
  }
  return normalizeSpellbook(file);
}

export function saveSpellbook(spellbook) {
  return store.save(spellbook);
}

function normalizeSpellbook(value) {
  const stats = value?.stats;
  return {
    stats: stats ? {
      characterLevel: toInteger(stats.characterLevel, 1, 20, 1),
      modifier: toInteger(stats.modifier, -5, 15, 0),
      itemBonus: toInteger(stats.itemBonus, 0, 10, 0),
    } : null,
    known: Array.isArray(value?.known) ? value.known.filter((id) => typeof id === "string") : [],
    custom: Array.isArray(value?.custom) ? value.custom.filter((spell) => typeof spell?.id === "string" && typeof spell.name === "string") : [],
  };
}

export function toInteger(value, min, max, fallback) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

/** Proficiency bonus, spell attack bonus and save DC, following the standard 5e rules. */
export function spellNumbers({ characterLevel, modifier, itemBonus }) {
  const proficiency = 2 + Math.floor((characterLevel - 1) / 4);
  const attackBonus = proficiency + modifier + itemBonus;
  return { attackBonus, saveDc: 8 + attackBonus };
}

/** Turns a spell made by the user into the same shape as the SRD spells. */
export function fromCustom(custom) {
  const dice = {};
  if (custom.dice) {
    const steps = custom.level === 0
      ? CANTRIP_STEPS
      : Array.from({ length: MAX_SLOT - custom.level + 1 }, (_, i) => custom.level + i);
    steps.forEach((step, i) => {
      dice[step] = custom.higher ? combineFormulas([[custom.dice, 1], [custom.higher, i]]) : custom.dice;
    });
  }

  return {
    id: custom.id,
    name: custom.name,
    level: custom.level,
    isCustom: true,
    school: "",
    classes: [],
    attack: custom.attack,
    save: custom.save,
    half: custom.half,
    rolls: custom.dice ? [{ kind: custom.kind, type: custom.type, dice, mod: custom.mod }] : [],
    text: custom.text,
  };
}

/** Cantrips scale with the character level, other spells with the slot they are cast with. */
export function scaleLevel(spell, slot, stats) {
  return spell.level === 0 ? stats.characterLevel : slot;
}

export function valueAt(table, level) {
  const step = Object.keys(table).map(Number).filter((key) => key <= level).sort((a, b) => b - a)[0];
  return table[step];
}

/** The formula of a spell's roll at a level, such as 2d8+3. Plain numbers have no dice. */
export function rollFormulaAt(roll, level, stats) {
  const formula = valueAt(roll.dice, level);
  return roll.mod ? `${formula}${signed(stats.modifier)}` : formula;
}

export function hasDice(formula) {
  return parseFormula(formula).ok;
}

/** The icon of a spell, and one for its damage type for spells that have no icon of their own. */
export function spellIcon(spell) {
  const name = spell.isCustom ? toSlug(spell.name) : spell.id;
  const { kind, type = "" } = spell.rolls?.[0] || {};
  const typeName = kind === "heal" ? "heal" : ICON_TYPES.find((entry) => type.toLowerCase().includes(entry));
  const weapon = kind === "damage" ? "weapon" : "other";
  return { src: `/spell-icons/${name || "none"}.webp`, fallback: `/spell-icons/type-${typeName || weapon}.webp` };
}

/** "Hunter's Mark" becomes "hunters-mark". */
function toSlug(name) {
  return name.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function levelName(level) {
  return level === 0 ? "Cantrip" : `Level ${level}`;
}
