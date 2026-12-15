import { readFile, rename, writeFile } from "node:fs/promises";

const ROUTE = "/api/presets";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
const MAX_BODY_BYTES = 16 * 1024;
const MAX_PRESETS = 20;
const MAX_FIELD_LENGTH = 200;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Vite plugin: stores quick presets in presets.json, for this app's own page only. */
export function presetApi(fileUrl) {
  let writeQueue = Promise.resolve();

  async function handle(req) {
    assertOwnPage(req);

    if (req.method === "GET") {
      return { app: "dnd-dice-roller", presets: await readPresets(fileUrl) };
    }

    if (req.method === "POST") {
      if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) {
        throw new HttpError(415, "Content-Type must be application/json");
      }
      const presets = validatePresets(await readJsonBody(req));
      const write = writeQueue.then(() => writePresets(fileUrl, presets));
      writeQueue = write.catch(() => {});
      await write;
      return { ok: true };
    }

    throw new HttpError(405, "Method not allowed");
  }

  async function middleware(req, res, next) {
    if (req.url.split("?")[0] !== ROUTE) {
      next();
      return;
    }

    let status = 200;
    let payload;
    try {
      payload = await handle(req);
    } catch (error) {
      status = error.status || 500;
      payload = { error: error.status ? error.message : "Could not access presets.json" };
      if (!error.status) {
        console.error("[presets]", error);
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
  return { name: "preset-api", configureServer: install, configurePreviewServer: install };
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

function validatePresets(body) {
  const presets = body?.presets;
  if (!Array.isArray(presets) || presets.length === 0 || presets.length > MAX_PRESETS) {
    throw new HttpError(400, `presets must be an array of 1 to ${MAX_PRESETS} items`);
  }

  return presets.map((preset) => {
    const { label, formula, icon } = preset || {};
    if (![label, formula, icon].every((v) => typeof v === "string" && v.length > 0 && v.length <= MAX_FIELD_LENGTH)) {
      throw new HttpError(400, "Each preset needs a label, formula and icon");
    }
    return { label, formula, icon };
  });
}

async function readPresets(fileUrl) {
  try {
    const parsed = JSON.parse(await readFile(fileUrl, "utf8"));
    return Array.isArray(parsed?.presets) ? parsed.presets : [];
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function writePresets(fileUrl, presets) {
  const data = { version: 1, updatedAt: new Date().toISOString(), presets };
  const tempUrl = new URL(`${fileUrl.href}.tmp`);
  await writeFile(tempUrl, `${JSON.stringify(data, null, 2)}\n`);
  await rename(tempUrl, fileUrl);
}
