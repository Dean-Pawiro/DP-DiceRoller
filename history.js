import { readStorage, writeStorage } from "./storage.js";

const STORAGE_KEY = "dice-roller-history-v1";
const MAX_ENTRIES = 20;
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

/** Keeps the last rolls in this browser and shows them in a list, newest first. */
export function createHistory(list) {
  const stored = readStorage(STORAGE_KEY);
  let entries = Array.isArray(stored) ? stored.filter(isEntry).slice(0, MAX_ENTRIES) : [];

  const render = () => {
    list.replaceChildren(...(entries.length > 0 ? entries.map(renderEntry) : [emptyItem()]));
  };
  render();

  return {
    add(entry) {
      entries = [{ time: Date.now(), ...entry }, ...entries].slice(0, MAX_ENTRIES);
      writeStorage(STORAGE_KEY, entries);
      render();
      list.scrollTop = 0;
    },
    clear() {
      entries = [];
      writeStorage(STORAGE_KEY, entries);
      render();
    },
  };
}

function isEntry(entry) {
  return Number.isFinite(entry?.time) && Number.isFinite(entry.total)
    && ["label", "formula", "detail"].every((key) => typeof entry[key] === "string");
}

function renderEntry(entry) {
  const item = document.createElement("li");
  if (entry.crit === "success" || entry.crit === "failure") {
    item.className = `is-${entry.crit}`;
  }

  const mode = { advantage: " (adv)", disadvantage: " (dis)" }[entry.mode] || "";
  const name = `${entry.label ? `${entry.label}: ` : ""}${entry.formula}${mode}`;
  item.title = `${name}\n${entry.detail}`;
  item.append(part("time", timeFormat.format(entry.time)), part("span", name), part("strong", String(entry.total)));
  return item;
}

function emptyItem() {
  const item = document.createElement("li");
  item.className = "is-empty";
  item.textContent = "No rolls yet.";
  return item;
}

function part(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}
