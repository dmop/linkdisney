/**
 * Vagas viewer — servidor Bun (offline).
 *
 * Serve o app React (Bun empacota o index.html + main.tsx automaticamente,
 * a partir de node_modules — sem CDN) e expõe a API de posts/status.
 *
 * Rodar:  bun run server.ts
 * Config opcional:  POSTS_FILE=../posts_store.json PORT=5757 bun run server.ts
 */

import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import index from "./index.html";

// Caminhos resolvidos a partir da PASTA DO SCRIPT (não do diretório atual).
const HERE = dirname(fileURLToPath(import.meta.url));
const here = (p: string) => join(HERE, p);

const PORT = Number(process.env.PORT ?? 5757);
const POSTS_FILE =
  process.env.POSTS_FILE ??
  [here("posts_store.json"), "posts_store.json"].find((p) => existsSync(p)) ??
  here("posts_store.json");
const STATUS_FILE = process.env.STATUS_FILE ?? here("status.json");

// id estável a partir do texto (bate com o hash usado no client).
function hashId(text: string): string {
  let h = 0;
  const s = (text ?? "").slice(0, 120);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return "p" + (h >>> 0);
}

async function loadPosts() {
  if (!existsSync(POSTS_FILE)) return [];
  try {
    const arr = JSON.parse(await readFile(POSTS_FILE, "utf8"));
    return (Array.isArray(arr) ? arr : []).map((p: any) => ({
      id: hashId(p.text),
      text: String(p.text ?? ""),
      author: p.author ?? null,
      url: p.url ?? null,
      firstSeen: Number(p.firstSeen ?? 0),
      isNew: !!p.isNew,
    }));
  } catch {
    return [];
  }
}

async function loadStatus(): Promise<Record<string, any>> {
  if (!existsSync(STATUS_FILE)) return {};
  try {
    return JSON.parse(await readFile(STATUS_FILE, "utf8"));
  } catch {
    return {};
  }
}
async function saveStatus(obj: Record<string, any>) {
  await writeFile(STATUS_FILE, JSON.stringify(obj, null, 2));
}

// --- Config (config.json) --------------------------------------------------
const CONFIG_FILE = here("config.json");
const DEFAULT_CONFIG = {
  query: '"engineer" + "remote" + "latam" - "anywhere in us" - "401k"',
  datePosted: "past-24h",
  maxPosts: 1000,
  headless: false,
};

async function loadConfig() {
  if (!existsSync(CONFIG_FILE)) return { ...DEFAULT_CONFIG };
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(await readFile(CONFIG_FILE, "utf8")) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

async function saveConfig(input: any) {
  const dp = ["past-24h", "past-week", "past-month", ""].includes(input?.datePosted)
    ? input.datePosted
    : DEFAULT_CONFIG.datePosted;
  const clean = {
    query: String(input?.query ?? DEFAULT_CONFIG.query).slice(0, 500),
    datePosted: dp,
    maxPosts: Math.min(5000, Math.max(1, Number(input?.maxPosts) || DEFAULT_CONFIG.maxPosts)),
    headless: Boolean(input?.headless),
  };
  await writeFile(CONFIG_FILE, JSON.stringify(clean, null, 2));
  return clean;
}

// --- Rodar o scraper a partir do FE ----------------------------------------
const SCRAPER = here("scraper.ts");
const SCRAPER_DIR = dirname(SCRAPER);

const scrape = {
  running: false,
  logs: [] as string[],
  exitCode: null as number | null,
};
const logListeners = new Set<(line: string) => void>();

function emit(line: string) {
  scrape.logs.push(line);
  if (scrape.logs.length > 800) scrape.logs.shift();
  for (const fn of logListeners) fn(line);
}

async function startScrape(): Promise<boolean> {
  if (scrape.running) return false;
  if (!existsSync(SCRAPER)) {
    emit(`[!] scraper não encontrado em ${SCRAPER}`);
    emit("__DONE__");
    return false;
  }
  scrape.running = true;
  scrape.logs = [];
  scrape.exitCode = null;
  emit("[i] iniciando scraper… (uma janela do Chrome pode abrir)");

  const proc = Bun.spawn([process.execPath, SCRAPER], {
    cwd: SCRAPER_DIR,
    env: { ...process.env, LI_HEADLESS: "false" },
    stdout: "pipe",
    stderr: "pipe",
  });

  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        emit(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    }
    if (buf.trim()) emit(buf);
  };
  pump(proc.stdout as ReadableStream<Uint8Array>);
  pump(proc.stderr as ReadableStream<Uint8Array>);

  proc.exited.then((code) => {
    scrape.running = false;
    scrape.exitCode = code;
    emit(`[i] scraper finalizado (código ${code}).`);
    emit("__DONE__");
  });
  return true;
}

function sseResponse(): Response {
  const enc = new TextEncoder();
  let listener: (line: string) => void;
  const stream = new ReadableStream({
    start(controller) {
      const send = (line: string) =>
        controller.enqueue(enc.encode(`data: ${line}\n\n`));
      for (const l of scrape.logs) send(l); // replay do que já saiu
      if (!scrape.running && scrape.logs.at(-1) !== "__DONE__") send("__DONE__");
      listener = (line: string) => {
        send(line);
        if (line === "__DONE__") {
          logListeners.delete(listener);
          try {
            controller.close();
          } catch {}
        }
      };
      logListeners.add(listener);
    },
    cancel() {
      logListeners.delete(listener);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
}

const server = Bun.serve({
  port: PORT,
  development: true,
  routes: {
    "/": index, // Bun empacota o React aqui
    "/api/posts": async () => Response.json(await loadPosts()),
    "/api/posts/clear": {
      POST: async () => {
        await writeFile(POSTS_FILE, "[]");
        return Response.json({ ok: true });
      },
    },
    "/api/status": {
      GET: async () => Response.json(await loadStatus()),
      POST: async (req: Request) => {
        const { id, patch } = (await req.json()) as {
          id: string;
          patch: { status?: string | null; notes?: string };
        };
        const st = await loadStatus();
        const next: any = { ...(st[id] ?? {}), ...patch, updatedAt: Date.now() };
        if (next.status == null) delete next.status;
        if (!next.notes) delete next.notes;
        if (!next.status && !next.notes) delete st[id];
        else st[id] = next;
        await saveStatus(st);
        return Response.json({ ok: true });
      },
    },
    "/api/scrape": {
      POST: async () => {
        const started = await startScrape();
        return Response.json({ started, running: scrape.running });
      },
    },
    "/api/scrape/events": () => sseResponse(),
    "/api/scrape/status": () =>
      Response.json({ running: scrape.running, exitCode: scrape.exitCode }),
    "/api/config": {
      GET: async () => Response.json(await loadConfig()),
      POST: async (req: Request) =>
        Response.json(await saveConfig(await req.json())),
    },
  },
  fetch() {
    return new Response("Not found", { status: 404 });
  },
});

console.log(`\n  Vagas viewer  →  http://localhost:${server.port}`);
console.log(`  Posts:  ${POSTS_FILE}`);
console.log(`  Status: ${STATUS_FILE}\n`);
