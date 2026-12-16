import { doubleDice, parseFormula, signed } from "./formula.js";
import {
  DEFAULT_STATS,
  MAX_SLOT,
  SAVES,
  fromCustom,
  hasDice,
  levelName,
  loadSpellList,
  loadSpellbook,
  rollFormulaAt,
  saveSpellbook,
  scaleLevel,
  spellIcon,
  spellNumbers,
  toInteger,
  valueAt,
} from "./spells.js";

const byId = (id) => document.getElementById(id);

/**
 * Builds the Spells tab and the spell bar. `roll` throws dice, `showMessage` writes
 * to the Latest Roll box, and `showTab` brings the Spells tab to the front.
 */
export async function createSpellTab({ roll, showMessage, showTab }) {
  const bar = byId("spellBar");
  const panel = byId("spellsPanel");
  const picker = byId("spellPicker");
  const pickerList = byId("spellPickerList");
  const filters = byId("spellFilters");
  const statsDialog = byId("statsDialog");
  const statsForm = byId("statsForm");
  const customDialog = byId("customSpellDialog");
  const customForm = byId("customSpellForm");
  const customError = byId("customSpellError");

  panel.textContent = "Loading spells...";
  let srdSpells;
  let spellbook;
  try {
    [srdSpells, spellbook] = await Promise.all([loadSpellList(), loadSpellbook()]);
  } catch (error) {
    panel.textContent = `Spells could not be loaded: ${error.message || error}`;
    return;
  }

  const slots = new Map();
  let openSpellId = "";
  let barContent = "";
  let editedCustomId = "";

  bindPicker();
  bindStats();
  bindCustomForm();
  render();

  function allSpells() {
    return [...srdSpells, ...spellbook.custom.map(fromCustom)]
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  }

  function currentStats() {
    return spellbook.stats || DEFAULT_STATS;
  }

  async function save() {
    const savedTo = await saveSpellbook(spellbook);
    if (savedTo !== "file") {
      showMessage(savedTo === "browser"
        ? "Spells saved in this browser only. They will be written to spellbook.json next time the app starts."
        : "Your spells could not be saved.");
    }
  }

  // ---- The tab itself: your spells, or the one you are casting ----

  function render() {
    const known = new Set(spellbook.known);
    const spells = allSpells().filter((spell) => known.has(spell.id));
    const openSpell = spells.find((spell) => spell.id === openSpellId);
    panel.replaceChildren(...(openSpell ? castView(openSpell) : [listView(spells)]));
    renderBar(spells, openSpell);
  }

  function renderBar(spells, openSpell) {
    // Opening a spell keeps the same buttons, or the second click of a double-click would be lost.
    const content = JSON.stringify(spells.map((spell) => [spell.id, spell.name, spell.level, diceSummary(spell), spellIcon(spell)]));
    if (content !== barContent) {
      barContent = content;
      fillBar(spells);
    }
    for (const button of bar.children) {
      button.ariaPressed = String(button.dataset.id === openSpell?.id);
    }
  }

  function fillBar(spells) {
    bar.hidden = spells.length === 0;
    const { scrollLeft, scrollTop } = bar;
    bar.replaceChildren(...spells.map((spell, i) => {
      const dice = diceSummary(spell);
      const button = el("button", {
        type: "button",
        className: "bar-spell",
        title: `${spell.name}\n${levelName(spell.level)}${dice ? `, ${dice}\nDouble-click to roll` : ""}`,
        ariaLabel: `${spell.name}, ${levelName(spell.level)}`,
        onclick: () => {
          showTab();
          open(spell.id);
        },
        // The first button is the attack, or the damage or healing for spells without one.
        ondblclick: () => panel.querySelector(".spell-roll")?.click(),
      }, iconImage(spell));
      button.dataset.id = spell.id;
      if (spell.level > 0) {
        button.append(el("small", { textContent: spell.level }));
      }
      button.classList.toggle("is-new-level", i > 0 && spells[i - 1].level !== spell.level);
      return button;
    }));
    bar.scrollTo(scrollLeft, scrollTop);
  }

  function listView(spells) {
    if (spells.length === 0) {
      return el("p", { className: "spell-hint", textContent: "No spells yet. Press Choose to pick the ones you have." });
    }

    const list = el("div", { className: "spell-list" });
    let level = -1;
    for (const spell of spells) {
      if (spell.level !== level) {
        level = spell.level;
        list.append(el("h3", { textContent: level === 0 ? "Cantrips" : levelName(level) }));
      }
      list.append(el("button", { type: "button", className: "spell-row", onclick: () => open(spell.id) },
        iconImage(spell),
        el("span", { textContent: spell.name }),
        el("small", { textContent: diceSummary(spell) })));
    }
    return list;
  }

  function open(id) {
    openSpellId = id;
    render();
    panel.querySelector("button")?.focus();
  }

  function diceSummary(spell) {
    const first = spell.rolls?.[0];
    return first ? rollFormulaAt(first, scaleLevel(spell, spell.level, currentStats()), currentStats()) : "";
  }

  function castView(spell) {
    const stats = currentStats();
    const { attackBonus, saveDc } = spellNumbers(stats);
    const slot = slots.get(spell.id) || spell.level;
    const level = scaleLevel(spell, slot, stats);
    const rolls = spell.rolls || [];
    const castName = spell.level === 0 ? spell.name : `${spell.name} (level ${slot})`;

    const critInput = el("input", { type: "checkbox" });
    const usesCrit = spell.weaponExtra || spell.attack || rolls.some((entry) => entry.toHit !== undefined);

    const attack = async (bonus, name) => {
      const result = await roll(`1d20${signed(bonus)}`, { label: name });
      if (result) {
        critInput.checked = result.crit === "success";
      }
    };

    const view = [
      el("div", { className: "spell-title" },
        el("button", { type: "button", className: "small-btn", textContent: "Back", onclick: () => open("") }),
        iconImage(spell),
        el("strong", { textContent: spell.name })),
      el("p", { className: "spell-meta", textContent: metaText(spell) }),
    ];

    if (spell.level === 0) {
      view.push(el("p", { className: "spell-meta", textContent: `Uses your character level (${stats.characterLevel}).` }));
    } else {
      const select = el("select", {
        onchange: () => {
          slots.set(spell.id, Number(select.value));
          render();
          panel.querySelector("select").focus();
        },
      }, ...levelsFrom(spell.level).map((value) => el("option", { value, textContent: levelName(value) })));
      select.value = String(slot);
      view.push(el("label", { className: "spell-slot" }, "Cast at ", select));
    }

    if (spell.save) {
      view.push(el("p", { className: "spell-save", textContent: saveText(spell.save, spell.half, saveDc) }));
    }
    if (spell.count) {
      const count = valueAt(spell.count, level);
      view.push(el("p", {
        className: "spell-save",
        textContent: `${count} ${spell.countName}${count === 1 ? "" : "s: roll each one separately"}`,
      }));
    }

    const actions = el("div", { className: "spell-actions" });
    if (spell.attack) {
      actions.append(rollButton("Attack", `1d20${signed(attackBonus)}`, () => attack(attackBonus, `${spell.name} attack`)));
    }
    for (const entry of rolls) {
      const formula = rollFormulaAt(entry, level, stats);
      const name = rollName(entry);
      if (entry.toHit !== undefined) {
        actions.append(rollButton(`Attack: ${entry.type}`, `1d20${signed(entry.toHit)}`, () => attack(entry.toHit, `${spell.name} attack, ${entry.type}`)));
      }
      if (!hasDice(formula)) {
        actions.append(el("p", { className: "spell-save", textContent: `${name}: ${formula}` }));
        continue;
      }

      const overridesSave = entry.save !== undefined;
      const half = overridesSave ? entry.half === true : spell.half === true;
      const label = entry.save ? `${name} (${saveText(entry.save, entry.half, saveDc)})` : name;
      actions.append(rollButton(label, formula, async () => {
        const isCrit = usesCrit && entry.kind === "damage" && critInput.checked;
        const result = await roll(isCrit ? doubleDice(formula) : formula, {
          label: `${castName}, ${name.toLowerCase()}${isCrit ? ", critical" : ""}`,
          isCheck: false,
          halfOnSave: half && entry.kind === "damage",
        });
        if (result) {
          critInput.checked = false;
        }
      }));
    }
    view.push(actions);

    if (usesCrit) {
      view.push(el("label", { className: "spell-crit" }, critInput, " Critical hit: double the damage dice"));
    }
    if (!spellbook.stats) {
      view.push(el("p", { className: "spell-hint", textContent: "Press Stats to enter your level and spellcasting modifier." }));
    }
    const text = [spell.text, spell.higher && `At higher levels: ${spell.higher}`].filter(Boolean).join("\n\n");
    if (text) {
      view.push(el("details", { className: "spell-text", open: rolls.length === 0 },
        el("summary", { textContent: "Description" }), el("div", { textContent: text })));
    }
    return view;
  }

  // ---- Choosing spells ----

  function bindPicker() {
    const classes = [...new Set(srdSpells.flatMap((spell) => spell.classes))].sort();
    filters.elements.class.append(...classes.map((name) => el("option", { value: name, textContent: name })));
    filters.elements.level.append(...levelsFrom(0).map((level) => el("option", { value: level, textContent: levelName(level) })));

    byId("chooseSpellsBtn").addEventListener("click", () => {
      renderPicker();
      picker.showModal();
    });
    filters.addEventListener("input", renderPicker);
    filters.addEventListener("submit", (event) => event.preventDefault());
    byId("spellPickerDoneBtn").addEventListener("click", () => picker.close());
    byId("addCustomSpellBtn").addEventListener("click", () => openCustomForm(null));
  }

  function renderPicker() {
    const { search, class: className, level, mine, withDice } = filters.elements;
    const query = search.value.trim().toLowerCase();
    const known = new Set(spellbook.known);
    const matches = allSpells().filter((spell) => spell.name.toLowerCase().includes(query)
      && (!className.value || (className.value === "custom" ? spell.isCustom : spell.classes.includes(className.value)))
      && (level.value === "" || spell.level === Number(level.value))
      && (!mine.checked || known.has(spell.id))
      && (!withDice.checked || spell.rolls?.length > 0));

    pickerList.replaceChildren(...(matches.length > 0
      ? matches.map((spell) => pickerRow(spell, known.has(spell.id)))
      : [el("p", { className: "spell-hint", textContent: "No spells found. You can add your own below." })]));
    showKnownCount();
  }

  function pickerRow(spell, isKnown) {
    const checkbox = el("input", { type: "checkbox", checked: isKnown, onchange: () => setKnown(spell.id, checkbox.checked) });
    const details = [levelName(spell.level), spell.isCustom ? "My own spell" : spell.classes.join(", ")].join(" · ");
    const row = el("div", { className: "picker-row" },
      el("label", {}, checkbox, iconImage(spell),
        el("span", {}, el("strong", { textContent: spell.name }), el("small", { textContent: details }))),
      el("small", { className: "picker-dice", textContent: diceSummary(spell) }));
    if (spell.isCustom) {
      row.append(el("button", { type: "button", className: "small-btn", textContent: "Edit", onclick: () => openCustomForm(spell.id) }));
    }
    return row;
  }

  function setKnown(id, isKnown) {
    spellbook.known = spellbook.known.filter((known) => known !== id);
    if (isKnown) {
      spellbook.known.push(id);
    }
    showKnownCount();
    render();
    void save();
  }

  function showKnownCount() {
    const count = spellbook.known.length;
    byId("spellPickerCount").textContent = `${count} ${count === 1 ? "spell" : "spells"} chosen`;
  }

  // ---- Spellcasting stats ----

  function bindStats() {
    const { characterLevel, modifier, itemBonus } = statsForm.elements;
    const read = () => ({
      characterLevel: toInteger(characterLevel.value, 1, 20, 1),
      modifier: toInteger(modifier.value, -5, 15, 0),
      itemBonus: toInteger(itemBonus.value, 0, 10, 0),
    });
    const showNumbers = () => {
      const { attackBonus, saveDc } = spellNumbers(read());
      byId("statsNumbers").textContent = `Spell attack ${signed(attackBonus) || "+0"}, save DC ${saveDc}`;
    };

    byId("spellStatsBtn").addEventListener("click", () => {
      const stats = currentStats();
      characterLevel.value = stats.characterLevel;
      modifier.value = stats.modifier;
      itemBonus.value = stats.itemBonus;
      showNumbers();
      statsDialog.showModal();
    });
    statsForm.addEventListener("input", showNumbers);
    statsForm.addEventListener("submit", (event) => {
      event.preventDefault();
      spellbook.stats = read();
      statsDialog.close();
      render();
      void save();
    });
    byId("statsCancelBtn").addEventListener("click", () => statsDialog.close());
  }

  // ---- Spells the user adds ----

  function bindCustomForm() {
    const { level, save: saveSelect } = customForm.elements;
    level.append(...levelsFrom(0).map((value) => el("option", { value, textContent: levelName(value) })));
    saveSelect.append(...SAVES.map((name) => el("option", { value: name, textContent: name })));

    level.addEventListener("change", showHigherLabel);
    byId("customSpellCancelBtn").addEventListener("click", () => customDialog.close());
    byId("customSpellDeleteBtn").addEventListener("click", () => {
      const spell = spellbook.custom.find(({ id }) => id === editedCustomId);
      if (!window.confirm(`Delete ${spell.name}?`)) {
        return;
      }
      spellbook.custom = spellbook.custom.filter(({ id }) => id !== editedCustomId);
      spellbook.known = spellbook.known.filter((id) => id !== editedCustomId);
      finishCustomEdit();
    });
    customForm.addEventListener("submit", (event) => {
      event.preventDefault();
      submitCustomSpell();
    });
  }

  function showHigherLabel() {
    byId("customHigherLabel").textContent = customForm.elements.level.value === "0"
      ? "Extra dice at character level 5, 11 and 17"
      : "Extra dice per higher spell level";
  }

  function openCustomForm(id) {
    editedCustomId = id || "";
    const spell = spellbook.custom.find((entry) => entry.id === id)
      || { name: "", level: 1, attack: "", save: "", half: false, kind: "damage", type: "", dice: "", higher: "", mod: false, text: "" };
    const fields = customForm.elements;
    for (const name of ["name", "level", "attack", "save", "kind", "type", "dice", "higher", "text"]) {
      fields[name].value = spell[name];
    }
    fields.half.checked = spell.half;
    fields.mod.checked = spell.mod;
    customError.textContent = "";
    byId("customSpellTitle").textContent = id ? "Edit my spell" : "Add my own spell";
    byId("customSpellDeleteBtn").hidden = !id;
    showHigherLabel();
    customDialog.showModal();
  }

  function submitCustomSpell() {
    const fields = customForm.elements;
    const name = fields.name.value.trim();
    const dice = readSpellDice(fields.dice.value);
    const higher = readSpellDice(fields.higher.value);
    const error = (!name && "Enter a name.") || dice.error || higher.error
      || (higher.formula && !dice.formula && "Enter the base dice first.");
    if (error) {
      customError.textContent = error;
      return;
    }

    const spell = {
      id: editedCustomId || `custom-${crypto.randomUUID()}`,
      name,
      level: Number(fields.level.value),
      attack: fields.attack.value,
      save: fields.save.value,
      half: fields.half.checked,
      kind: fields.kind.value,
      type: fields.type.value.trim(),
      dice: dice.formula,
      higher: higher.formula,
      mod: fields.mod.checked,
      text: fields.text.value.trim(),
    };
    if (editedCustomId) {
      spellbook.custom = spellbook.custom.map((entry) => (entry.id === editedCustomId ? spell : entry));
      slots.delete(editedCustomId);
    } else {
      spellbook.custom.push(spell);
      spellbook.known.push(spell.id);
    }
    finishCustomEdit();
  }

  function finishCustomEdit() {
    customDialog.close();
    renderPicker();
    render();
    void save();
  }
}

function readSpellDice(value) {
  if (!value.trim()) {
    return { formula: "" };
  }
  const parsed = parseFormula(value);
  if (!parsed.ok) {
    return { error: parsed.error };
  }
  if (parsed.terms.some((term) => term.type === "dice" && term.sign === -1)) {
    return { error: "Spell dice cannot be subtracted." };
  }
  return { formula: parsed.normalized };
}

function iconImage(spell) {
  const { src, fallback } = spellIcon(spell);
  const image = el("img", { className: "spell-icon", alt: "", loading: "lazy", draggable: false });
  image.addEventListener("error", () => {
    image.src = fallback;
  }, { once: true });
  image.src = src;
  return image;
}

function metaText(spell) {
  return [
    `${levelName(spell.level)}${spell.school ? ` ${spell.school.toLowerCase()}` : ""}`,
    spell.time,
    spell.range,
    spell.concentration ? `Concentration, ${spell.duration.toLowerCase()}` : spell.duration,
    spell.ritual && "Ritual",
  ].filter(Boolean).join(" · ");
}

function saveText(save, half, saveDc) {
  return `${save} save, DC ${saveDc}${half ? ", half damage on a success" : ""}`;
}

function rollName(entry) {
  const kind = { damage: `${entry.type} damage`.trim(), heal: "healing", temp: "temporary hit points", other: "" }[entry.kind] ?? "";
  const name = [entry.label, kind].filter(Boolean).join(": ");
  return name ? name[0].toUpperCase() + name.slice(1) : "Roll";
}

function rollButton(label, formula, onclick) {
  return el("button", { type: "button", className: "spell-roll", onclick },
    el("span", { textContent: label }), el("strong", { textContent: formula }));
}

function levelsFrom(first) {
  return Array.from({ length: MAX_SLOT - first + 1 }, (_, i) => first + i);
}

function el(tag, properties, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}
