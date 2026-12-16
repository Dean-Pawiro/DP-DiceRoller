const ALLOWED_SIDES = new Set([4, 6, 8, 10, 12, 20]);
const MAX_DICE = 24;
const MAX_FORMULA_LENGTH = 150;
const MAX_MODIFIER = 9999;

export function parseFormula(raw) {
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

export function addDieToFormula(rawFormula, sides) {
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
