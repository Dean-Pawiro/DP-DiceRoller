import { readFile, rename, writeFile } from "node:fs/promises";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
const MAX_BODY_BYTES = 128 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Vite plugin: lets this app's own page save its data to JSON files.
 * Serves /api/presets and /api/spellbook, stored in presets.json and spellbook.json.
 */
export function dataApi(folderUrl) {
  const stores = new Map([
    ["/api/presets", createStore("presets", new URL("presets.json", folderUrl), validatePresets, [])],
    ["/api/spellbook", createStore("spellbook", new URL("spellbook.json", folderUrl), validateSpellbook, null)],
  ]);

  async function middleware(req, res, next) {
    const store = stores.get(req.url.split("?")[0]);
    if (!store) {
      next();
      return;
    }

    let status = 200;
    let payload;
    try {
      assertOwnPage(req);
      payload = await handle(req, store);
    } catch (error) {
      status = error.status || 500;
      payload = { error: error.status ? error.message : "Could not access the data file" };
      if (!error.status) {
        console.error("[data-api]", error);
      }
    }

    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    if (status === 413) {
      res.setHeader("Connection", "close");
    }
    res.end(JSON.stringify(payload));
  }

  const install = (server) => {
    server.middlewares.use(middleware);
  };
  return { name: "data-api", configureServer: install, configurePreviewServer: install };
}

async function handle(req, store) {
  if (req.method === "GET") {
    return { app: "dnd-dice-roller", [store.field]: await store.read() };
  }
  if (req.method === "POST") {
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) {
      throw new HttpError(415, "Content-Type must be application/json");
    }
    const body = await readJsonBody(req);
    await store.write(store.validate(body?.[store.field]));
    return { ok: true };
  }
  throw new HttpError(405, "Method not allowed");
}

function createStore(field, fileUrl, validate, emptyValue) {
  let writeQueue = Promise.resolve();

  return {
    field,
    validate,
    async read() {
      try {
        return JSON.parse(await readFile(fileUrl, "utf8"))?.[field] ?? emptyValue;
      } catch (error) {
        if (error.code === "ENOENT") {
          return emptyValue;
        }
        throw error;
      }
    },
    write(value) {
      const write = writeQueue.then(async () => {
        const data = { version: 1, updatedAt: new Date().toISOString(), [field]: value };
        const tempUrl = new URL(`${fileUrl.href}.tmp`);
        await writeFile(tempUrl, `${JSON.stringify(data, null, 2)}\n`);
        await rename(tempUrl, fileUrl);
      });
      writeQueue = write.catch(() => {});
      return write;
    },
  };
}

/** Blocks other websites, including ones that point their own domain at 127.0.0.1. */
function assertOwnPage(req) {
  const host = req.headers.host || "";
  const { origin } = req.headers;
  if (!LOCAL_HOSTS.has(host.replace(/:\d+$/, "")) || (origin && origin !== `http://${host}`)) {
    throw new HttpError(403, "Forbidden");
  }
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "Request is too large");
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}

// ---- Validation: only known fields with sensible sizes reach the files ----

function validatePresets(presets) {
  return list(presets, "presets", 1, 20).map((preset) => ({
    label: text(preset?.label, "label", 200),
    formula: text(preset?.formula, "formula", 200),
    icon: text(preset?.icon, "icon", 200),
  }));
}

function validateSpellbook(spellbook) {
  const { stats, known, custom } = spellbook || {};
  return {
    stats: stats === null ? null : {
      characterLevel: integer(stats?.characterLevel, "characterLevel", 1, 20),
      modifier: integer(stats?.modifier, "modifier", -5, 15),
      itemBonus: integer(stats?.itemBonus, "itemBonus", 0, 10),
    },
    known: list(known, "known", 0, 600).map((id) => text(id, "spell id", 100)),
    custom: list(custom, "custom", 0, 100).map((spell) => ({
      id: text(spell?.id, "id", 100),
      name: text(spell?.name, "name", 60),
      level: integer(spell?.level, "level", 0, 9),
      attack: text(spell?.attack, "attack", 10, true),
      save: text(spell?.save, "save", 3, true),
      half: spell?.half === true,
      kind: text(spell?.kind, "kind", 10),
      type: text(spell?.type, "type", 40, true),
      dice: text(spell?.dice, "dice", 150, true),
      higher: text(spell?.higher, "higher", 150, true),
      mod: spell?.mod === true,
      text: text(spell?.text, "text", 2000, true),
    })),
  };
}

function text(value, name, maxLength, allowEmpty = false) {
  if (typeof value !== "string" || value.length > maxLength || (!allowEmpty && value.length === 0)) {
    throw new HttpError(400, `Invalid ${name}`);
  }
  return value;
}

function integer(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, `Invalid ${name}`);
  }
  return value;
}

function list(value, name, minLength, maxLength) {
  if (!Array.isArray(value) || value.length < minLength || value.length > maxLength) {
    throw new HttpError(400, `Invalid ${name}`);
  }
  return value;
}
