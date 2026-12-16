// Builds data/spells.json from the 2014 SRD spell list of the 5e-bits database.
//
//   node tools/build-spells.mjs path/to/5e-SRD-Spells.json
//
// Source: https://github.com/5e-bits/5e-database (src/2014/en/5e-SRD-Spells.json)
// The source misses dice, saves and attack rolls for some spells. Those are
// filled in below from the spells' own rules text.
import { readFileSync, writeFileSync } from "node:fs";

const MAX_SLOT = 9;

/** Dice per slot level, for example up(3, 8, 6, 1) is 8d6 at level 3, 9d6 at level 4 and so on. */
function up(base, count, sides, extra = 0, flat = "") {
  const dice = {};
  for (let level = base; level <= (extra ? MAX_SLOT : base); level += 1) {
    dice[level] = `${count + extra * (level - base)}d${sides}${flat}`;
  }
  return dice;
}

const damage = (type, dice, more = {}) => ({ kind: "damage", type, dice, ...more });
const other = (label, dice, more = {}) => ({ kind: "other", label, dice, ...more });

// Values here replace the ones from the source.
const CORRECTIONS = {
  "Acid Arrow": { rolls: [damage("acid", up(2, 4, 4, 1), { label: "On hit" }), damage("acid", up(2, 2, 4, 1), { label: "End of its next turn" })] },
  "Alter Self": { rolls: [damage("natural weapon", up(2, 1, 6))] },
  "Animate Objects": {
    rolls: [
      damage("tiny object", { 5: "1d4+4" }, { toHit: 8 }),
      damage("small object", { 5: "1d8+2" }, { toHit: 6 }),
      damage("medium object", { 5: "2d6+1" }, { toHit: 5 }),
      damage("large object", { 5: "2d10+2" }, { toHit: 6 }),
      damage("huge object", { 5: "2d12+4" }, { toHit: 8 }),
    ],
  },
  "Arcane Hand": {
    attack: "melee",
    rolls: [damage("force", up(5, 4, 8, 2), { label: "Clenched fist" }), damage("bludgeoning", up(5, 2, 6, 2), { label: "Grasping hand", mod: true })],
  },
  Bane: { rolls: [other("Subtract from roll", up(1, 1, 4))] },
  "Bestow Curse": { weaponExtra: true, rolls: [damage("necrotic", up(3, 1, 8), { label: "Extra per hit" })] },
  Bless: { rolls: [other("Add to roll", up(1, 1, 4))] },
  Blink: { rolls: [other("End of turn (11+ blinks)", up(3, 1, 20))] },
  "Branding Smite": { weaponExtra: true },
  "Call Lightning": { save: "DEX", half: true },
  "Color Spray": { rolls: [other("Hit points affected", up(1, 6, 10, 2))] },
  Confusion: { rolls: [other("Behaviour", up(4, 1, 10))] },
  "Contact Other Plane": { save: "", rolls: [damage("psychic", up(5, 6, 6), { label: "To you, if you fail" })] },
  "Control Water": { rolls: [damage("bludgeoning", up(4, 2, 8), { label: "Whirlpool" })] },
  "Dimension Door": { rolls: [damage("force", up(4, 4, 6), { label: "If the space is taken" })] },
  Disintegrate: { rolls: [damage("force", up(6, 10, 6, 3, "+40"))] },
  "Dispel Evil and Good": { attack: "melee" },
  "Divine Favor": { weaponExtra: true },
  Earthquake: { save: "DEX", half: true, rolls: [damage("bludgeoning", up(8, 5, 6), { label: "Collapsing building" })] },
  "Eldritch Blast": { count: { 1: 1, 5: 2, 11: 3, 17: 4 }, countName: "beam" },
  "Enhance Ability": { rolls: [{ kind: "temp", label: "Bear's Endurance", dice: up(2, 2, 6) }] },
  "Enlarge/Reduce": { weaponExtra: true, rolls: [damage("weapon", up(2, 1, 4), { label: "Extra (or less) per hit" })] },
  "False Life": { tempHitPoints: true },
  "Fire Shield": { rolls: [damage("fire or cold", up(4, 2, 8))] },
  "Flame Blade": { attack: "melee" },
  "Flame Strike": { rolls: [damage("fire + radiant", up(5, 8, 6, 1))] },
  "Flaming Sphere": { save: "DEX", half: true },
  Forbiddance: { rolls: [damage("radiant or necrotic", up(6, 5, 10))] },
  "Freezing Sphere": { rolls: [damage("cold", up(6, 10, 6, 1))] },
  Geas: { rolls: [damage("psychic", up(5, 5, 10), { label: "When it disobeys" })] },
  "Glyph of Warding": { save: "DEX", half: true, rolls: [damage("chosen element", up(3, 5, 8, 1), { label: "Explosive runes" })] },
  Guidance: { rolls: [other("Add to ability check", { 1: "1d4" })] },
  "Heroes' Feast": { rolls: [other("Extra maximum hit points", up(6, 2, 10))] },
  "Hunter's Mark": { weaponExtra: true, rolls: [damage("weapon", up(1, 1, 6), { label: "Extra per hit" })] },
  "Ice Storm": {
    rolls: [damage("bludgeoning + cold", Object.fromEntries([4, 5, 6, 7, 8, 9].map((level) => [level, `${level - 2}d8+4d6`])))],
  },
  "Meteor Swarm": { rolls: [damage("fire + bludgeoning", up(9, 40, 6))] },
  "Mirror Image": { rolls: [other("Does it hit a duplicate?", up(2, 1, 20))] },
  "Phantasmal Killer": { rolls: [damage("psychic", up(4, 4, 10, 1))] },
  "Prismatic Spray": {
    half: true,
    rolls: [other("Ray colour", up(7, 1, 8)), damage("red to blue ray", up(7, 10, 6))],
  },
  "Prismatic Wall": { save: "DEX", half: true, rolls: [damage("red to blue layer", up(9, 10, 6))] },
  Resistance: { rolls: [other("Add to saving throw", { 1: "1d4" })] },
  "Scorching Ray": {
    attack: "ranged",
    count: Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9].map((level) => [level, level + 1])),
    countName: "ray",
  },
  Sleep: { rolls: [other("Hit points affected", up(1, 5, 8, 2))] },
  Slow: { rolls: [other("When it casts a spell (11+ delays it)", up(3, 1, 20))] },
  "Spike Growth": { rolls: [damage("piercing", up(2, 2, 4), { label: "Per 5 feet moved" })] },
  "Spirit Guardians": { save: "WIS", half: true, rolls: [damage("radiant or necrotic", up(3, 3, 8, 1))] },
  "Storm of Vengeance": {
    rolls: [
      damage("thunder", up(9, 2, 6), { label: "When it appears" }),
      damage("acid", up(9, 1, 6), { label: "Round 2", save: "" }),
      damage("lightning", up(9, 10, 6), { label: "Round 3", save: "DEX", half: true }),
      damage("bludgeoning", up(9, 2, 6), { label: "Round 4", save: "" }),
      damage("cold", up(9, 1, 6), { label: "Rounds 5 to 10", save: "" }),
    ],
  },
  Symbol: { save: "CON", half: true, rolls: [damage("necrotic", up(7, 10, 10), { label: "Death" })] },
  "Time Stop": { rolls: [other("Number of turns", { 9: "1d4+1" })] },
  "Wall of Fire": { rolls: [damage("fire", up(4, 5, 8, 1))] },
  "Wall of Ice": {
    rolls: [damage("cold", up(6, 10, 6, 2), { label: "When it appears" }), damage("cold", up(6, 5, 6, 1), { label: "Frigid air", save: "CON" })],
  },
  "Wall of Thorns": {
    rolls: [damage("piercing", up(6, 7, 8, 1), { label: "When it appears" }), damage("slashing", up(6, 7, 8, 1), { label: "Moving through" })],
  },
  Web: { save: "DEX", rolls: [damage("fire", up(2, 2, 4), { label: "Burning webs", save: "" })] },
  Weird: { rolls: [damage("psychic", up(9, 4, 10))] },
};

function readDice(table) {
  const entries = Object.entries(table).map(([level, text]) => [level, text.replace(/\s+/g, "").replace("+MOD", "")]);
  return Object.fromEntries(entries);
}

function readRolls(spell) {
  const rolls = (spell.damage || []).map((entry) => damage(
    (entry.damage_type?.name || "").toLowerCase(),
    entry.damage_at_slot_level || entry.damage_at_character_level,
  ));
  if (spell.heal_at_slot_level) {
    rolls.push({ kind: "heal", dice: spell.heal_at_slot_level });
  }
  return rolls.map((roll) => {
    const mod = Object.values(roll.dice).some((text) => text.includes("MOD"));
    return { ...roll, dice: readDice(roll.dice), ...(mod ? { mod } : {}) };
  });
}

function convert(spell) {
  const correction = CORRECTIONS[spell.name] || {};
  const rolls = correction.rolls || readRolls(spell);
  if (correction.tempHitPoints) {
    rolls.forEach((roll) => {
      roll.kind = "temp";
    });
  }

  const result = {
    id: spell.index,
    name: spell.name,
    level: spell.level,
    school: spell.school.name,
    classes: spell.classes.map((entry) => entry.name),
    time: spell.casting_time,
    range: spell.range,
    duration: spell.duration,
    concentration: spell.concentration || undefined,
    ritual: spell.ritual || undefined,
    attack: correction.attack ?? spell.attack_type,
    save: (correction.save ?? spell.dc?.dc_type.name) || undefined,
    half: (correction.half ?? spell.dc?.dc_success === "half") || undefined,
    weaponExtra: correction.weaponExtra,
    count: correction.count,
    countName: correction.countName,
    rolls: rolls.length > 0 ? rolls : undefined,
    text: cleanText(spell.desc),
    higher: spell.higher_level?.length ? cleanText(spell.higher_level) : undefined,
  };
  return result;
}

function cleanText(paragraphs) {
  return paragraphs.join("\n\n").replace(/\*{2,3}/g, "").replace(/^#+\s*/gm, "").trim();
}

const [sourcePath] = process.argv.slice(2);
const source = JSON.parse(readFileSync(sourcePath, "utf8"));

const unknown = Object.keys(CORRECTIONS).filter((name) => !source.some((spell) => spell.name === name));
if (unknown.length > 0) {
  throw new Error(`Corrections for unknown spells: ${unknown.join(", ")}`);
}

const spells = source.map(convert).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, "en"));
for (const spell of spells) {
  for (const roll of spell.rolls || []) {
    const levels = Object.keys(roll.dice).map(Number);
    const firstLevel = spell.level === 0 ? 1 : spell.level;
    if (Math.min(...levels) !== firstLevel || !Object.values(roll.dice).every((text) => /^(\d+d\d+|\d+)(\+(\d+d\d+|\d+))*$/.test(text))) {
      throw new Error(`Bad dice for ${spell.name}: ${JSON.stringify(roll.dice)}`);
    }
  }
}

const output = new URL("../data/spells.json", import.meta.url);
writeFileSync(output, `[\n${spells.map((spell) => JSON.stringify(spell)).join(",\n")}\n]\n`);
console.log(`${spells.length} spells, ${spells.filter((spell) => spell.rolls).length} with rolls`);
