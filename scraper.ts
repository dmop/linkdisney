/**
 * LinkedIn post scraper — Playwright + Bun.
 *
 * Drives a REAL browser: opens your search page, scrolls, and reads the
 * rendered posts off the DOM. Never touches LinkedIn's internal /voyager API,
 * so there is no queryId/token to reverse-engineer or re-capture.
 *
 * Auth: uses a persistent browser profile (./li-profile). On the FIRST run a
 * visible window opens — log in there once. The session is saved to the
 * profile folder and reused on later runs. No cookie/token in this file.
 *
 * AVISO: Scraping do LinkedIn viola os Termos de Uso e pode gerar restrição da
 * conta. Rodando poucas vezes por semana, com scroll humano, o risco é baixo —
 * mas não é zero. Use por sua conta e risco.
 *
 * Setup (uma vez):
 *   bun add playwright
 *   bunx playwright install chromium
 * Rodar:
 *   bun run linkedin-scraper.ts
 */

import { chromium, type BrowserContext, type Page } from "playwright";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// caminhos relativos à PASTA DESTE ARQUIVO (não ao diretório atual)
const HERE = dirname(fileURLToPath(import.meta.url));
const here = (p: string) => join(HERE, p);

// ---------------------------------------------------------------------------
// CONFIG — lido de config.json (criado com defaults na 1ª vez)
// ---------------------------------------------------------------------------
type Config = {
  query: string;
  datePosted: "past-24h" | "past-week" | "past-month" | "";
  maxPosts: number;
  headless: boolean;
};

const CONFIG_FILE = here("config.json");
const DEFAULT_CONFIG: Config = {
  query: '"engineer" + "remote" + "latam" - "anywhere in us" - "401k"',
  datePosted: "past-24h",
  maxPosts: 1000,
  headless: false,
};

function loadConfig(): Config {
  if (existsSync(CONFIG_FILE)) {
    try {
      return { ...DEFAULT_CONFIG, ...JSON.parse(readFileSync(CONFIG_FILE, "utf8")) };
    } catch {
      console.log("[!] config.json inválido — usando defaults.");
    }
  } else {
    try {
      writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2));
      console.log(`[i] config.json criado em ${CONFIG_FILE}`);
    } catch {}
  }
  return { ...DEFAULT_CONFIG };
}

const cfg = loadConfig();
const QUERY = cfg.query;
const DATE_POSTED = cfg.datePosted;
const MAX_POSTS = cfg.maxPosts;
// env LI_HEADLESS tem prioridade (o servidor força headed p/ login)
const HEADLESS =
  process.env.LI_HEADLESS != null
    ? process.env.LI_HEADLESS === "true"
    : cfg.headless;

const PROFILE_DIR = here("li-profile"); // sessão do navegador persiste aqui
const STORE_FILE = here("posts_store.json"); // acumulado de TODOS os posts já vistos
const DEBUG_HTML = here("debug_page.html"); // dump quando 0 posts, p/ ajustar seletores

type Post = { text: string; author: string | null; url: string | null };
type StoredPost = Post & { firstSeen: number; isNew?: boolean };

class NavigationInterruptedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NavigationInterruptedError";
  }
}

// ---------------------------------------------------------------------------
// QUERY: '+' = incluir (vira keywords), '-' = excluir (filtro client-side)
// ---------------------------------------------------------------------------
function parseQuery(q: string) {
  const includes: string[] = [];
  const excludes: string[] = [];
  const re = /([+-]?)\s*"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q)) !== null) {
    (m[1] === "-" ? excludes : includes).push(m[2].toLowerCase());
  }
  return { includes, excludes };
}

// ---------------------------------------------------------------------------
// STORE (acumulado de posts, sobrevive entre rodadas)
// ---------------------------------------------------------------------------
const postId = (p: Post) => p.text.slice(0, 120);

async function loadStore(): Promise<Map<string, StoredPost>> {
  if (!existsSync(STORE_FILE)) return new Map();
  try {
    const arr: StoredPost[] = JSON.parse(await readFile(STORE_FILE, "utf-8"));
    return new Map(arr.map((p) => [postId(p), p]));
  } catch {
    return new Map();
  }
}
async function saveStore(store: Map<string, StoredPost>) {
  const arr = [...store.values()].sort((a, b) => b.firstSeen - a.firstSeen);
  await writeFile(STORE_FILE, JSON.stringify(arr, null, 2));
}

// ---------------------------------------------------------------------------
// SCROLL + EXTRAÇÃO
// ---------------------------------------------------------------------------
async function scrollAndCollect(page: Page, max: number): Promise<Post[]> {
  // A lista de busca VIRTUALIZA e só carrega mais quando o ÚLTIMO item entra
  // na viewport. Além disso, o scroll acontece num container interno (não na
  // janela). Então combinamos várias estratégias e acumulamos a cada passo.
  const acc = new Map<string, Post>();
  let stable = 0;
  let iterations = 0;
  const MAX_ITERS = 400;

  // hover no meio da coluna de resultados: sem isso o wheel rola o painel errado
  const vp = page.viewportSize() ?? { width: 1280, height: 900 };
  await page.mouse.move(vp.width / 2, vp.height / 2);

  while (stable < 8 && iterations < MAX_ITERS) {
    iterations++;
    const currentUrl = page.url();
    if (isAuthBlockedUrl(currentUrl)) {
      throw new NavigationInterruptedError(
        `LinkedIn pediu nova validação durante a coleta (${currentUrl}).`
      );
    }
    if (!currentUrl.includes("/search/results/content")) {
      throw new NavigationInterruptedError(
        `A busca foi redirecionada para ${currentUrl}.`
      );
    }

    let batch: Post[];
    try {
      batch = await extractPosts(page);
    } catch (error) {
      const message = String(error);
      if (
        message.includes("Execution context was destroyed") ||
        message.includes("Cannot find context") ||
        message.includes("Target page, context or browser has been closed")
      ) {
        throw new NavigationInterruptedError(
          "O LinkedIn navegou enquanto os posts eram lidos."
        );
      }
      throw error;
    }
    let added = 0;
    for (const p of batch) {
      const key = p.text.slice(0, 100);
      if (!acc.has(key)) {
        acc.set(key, p);
        added++;
      }
    }
    if (acc.size >= max) break;
    if (added === 0) stable++;
    else stable = 0;

    console.log(`[i]   ...${acc.size} posts coletados`);

    // 1) joga o último resultado na viewport + rola o container interno E a janela
    await page.evaluate(() => {
      const items = document.querySelectorAll('[role="listitem"]');
      const last = items[items.length - 1] as HTMLElement | undefined;
      if (last) last.scrollIntoView({ block: "end" });
      // sobe procurando o ancestral que realmente rola
      let el: HTMLElement | null = last ?? document.body;
      while (el) {
        const s = getComputedStyle(el);
        if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 50) {
          el.scrollTop = el.scrollHeight;
          break;
        }
        el = el.parentElement;
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
    });

    // 2) reforços: tecla End + roda do mouse (sobre a coluna)
    await page.keyboard.press("End").catch(() => {});
    await page.mouse.wheel(0, 4000);

    // 3) se aparecer botão de "ver mais", clica
    const moreBtn = page.locator(
      'button:has-text("Show more results"), button:has-text("Ver mais resultados")'
    );
    if (await moreBtn.count().catch(() => 0)) {
      await moreBtn.first().click().catch(() => {});
    }

    // espera a rede trazer a próxima página (latência real)
    await page.waitForTimeout(2400 + Math.random() * 1600);
  }

  console.log(`[i] scroll encerrado após ${iterations} passadas.`);
  return [...acc.values()].slice(0, max);
}

async function extractPosts(page: Page): Promise<Post[]> {
  // Seletores baseados na UI atual (server-driven) do LinkedIn: classes são
  // hasheadas, então miramos âncoras semânticas estáveis.
  return page.evaluate(() => {
    const out: { text: string; author: string | null; url: string | null }[] = [];

    // O LinkedIn mantém mais de uma versão do feed ativa. Coletamos os cards
    // por seletores semânticos e removemos duplicados por referência.
    const selectors = [
      '[role="listitem"]',
      '[data-view-name="search-entity-result-universal-template"]',
      ".feed-shared-update-v2",
      ".occludable-update",
    ];
    const containers = [
      ...new Set(
        selectors.flatMap((selector) => [
          ...document.querySelectorAll<HTMLElement>(selector),
        ])
      ),
    ];

    for (const el of containers) {
      const textEl = el.querySelector<HTMLElement>(
        [
          '[data-testid="expandable-text-box"]',
          ".update-components-text",
          ".feed-shared-update-v2__description",
          ".break-words",
        ].join(",")
      );
      if (!textEl) continue;

      let text = (textEl.innerText ?? "").replace(/\u2026\s*more\s*$/i, "").trim();
      if (text.length < 20) continue;

      // Autor: vem do aria-label do avatar ("View company: X" / "View Y's profile")
      let author: string | null = null;
      const av = el.querySelector<HTMLElement>(
        '[aria-label^="View "], [aria-label^="Ver "]'
      );
      if (av) {
        let l = (av.getAttribute("aria-label") ?? "").replace(/^View\s+/, "");
        if (/^company:/i.test(l)) author = l.replace(/^company:\s*/i, "").trim();
        else author = l.replace(/[\u2019'\u2018]s profile$/i, "").trim();
      }

      // Sem urn de activity no DOM novo -> usamos o link do autor (perfil/empresa)
      let url: string | null = null;
      const link = el.querySelector<HTMLAnchorElement>(
        [
          'a[href*="/feed/update/"]',
          'a[href*="/posts/"]',
          'a[href*="/in/"]',
          'a[href*="/company/"]',
        ].join(",")
      );
      if (link) url = link.href.split("?")[0];

      out.push({ text, author, url });
    }

    return out;
  });
}

// ---------------------------------------------------------------------------
// LOGIN
// ---------------------------------------------------------------------------
function isAuthBlockedUrl(url: string) {
  return [
    "/login",
    "/authwall",
    "/uas/",
    "/checkpoint",
    "/challenge",
  ].some((part) => url.includes(part));
}

async function hasAuthenticatedCookie(context: BrowserContext) {
  const cookies = await context.cookies("https://www.linkedin.com");
  return cookies.some(
    (cookie) => cookie.name === "li_at" && cookie.value.length > 20
  );
}

async function isLoggedIn(context: BrowserContext, page: Page) {
  if (isAuthBlockedUrl(page.url())) return false;
  if (!(await hasAuthenticatedCookie(context))) return false;
  return (
    (await page.locator("input#username, input[name=session_key]").count()) === 0
  );
}

async function waitForStablePage(page: Page, timeoutMs = 15000) {
  const start = Date.now();
  let previous = "";
  let stableTicks = 0;
  while (Date.now() - start < timeoutMs) {
    await page.waitForTimeout(750);
    const current = page.url();
    if (current === previous) stableTicks++;
    else stableTicks = 0;
    if (stableTicks >= 3) return;
    previous = current;
  }
}

async function ensureLoggedIn(context: BrowserContext, page: Page) {
  if (
    page.url() === "about:blank" ||
    !page.url().startsWith("https://www.linkedin.com/")
  ) {
    await page.goto("https://www.linkedin.com/feed/", {
      waitUntil: "domcontentloaded",
    });
  }
  await page.waitForTimeout(2500);

  if (await isLoggedIn(context, page)) {
    console.log("[i] Sessão já autenticada (perfil reutilizado).");
    return;
  }

  console.log(
    "[login] Conclua o login e qualquer checkpoint na janela do Chrome. " +
      "Aguardando uma sessão autenticada (até 10 min)…"
  );
  const start = Date.now();
  let lastState = "";
  while (Date.now() - start < 10 * 60 * 1000) {
    await page.waitForTimeout(2000);
    const url = page.url();
    const state = isAuthBlockedUrl(url) ? "checkpoint" : "login";
    if (state !== lastState) {
      if (state === "checkpoint") {
        console.log(
          "[login] Checkpoint detectado. Aprove no app/e-mail e espere o feed abrir nesta mesma janela."
        );
      }
      lastState = state;
    }
    if (await isLoggedIn(context, page)) {
      await waitForStablePage(page);
      if (await isLoggedIn(context, page)) {
        console.log("[login] Sessão confirmada pelo cookie li_at; seguindo.");
        return;
      }
    }
  }
  throw new Error(
    "Login não foi concluído: o cookie autenticado li_at não apareceu. " +
      "Finalize o checkpoint na janela do LinkedIn e tente novamente."
  );
}

// ---------------------------------------------------------------------------
// NAVEGAÇÃO RESILIENTE
// ---------------------------------------------------------------------------
// O LinkedIn faz redirects próprios (ex.: -> /feed/ após login). Se a gente
// navega enquanto um redirect está em andamento, o goto é abortado. Aqui a
// gente espera assentar e tenta de novo se for interrompido.
async function gotoStable(page: Page, url: string, tries = 4) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      // deixa qualquer navegação em andamento terminar
      await page.waitForLoadState("load").catch(() => {});
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      return;
    } catch (e) {
      const msg = String(e);
      const interrupted =
        msg.includes("interrupted by another navigation") ||
        msg.includes("net::ERR_ABORTED");
      if (interrupted && attempt < tries) {
        console.log(`[i] navegação interrompida, tentando de novo (${attempt}/${tries})...`);
        await page.waitForTimeout(2000);
        continue;
      }
      throw e;
    }
  }
}

async function searchAndCollect(
  context: BrowserContext,
  page: Page,
  searchUrl: string,
  maxPosts: number
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(`[i] Abrindo busca (tentativa ${attempt}/3)…`);
      await gotoStable(page, searchUrl);
      await waitForStablePage(page);

      if (!(await isLoggedIn(context, page))) {
        await ensureLoggedIn(context, page);
        throw new NavigationInterruptedError(
          "Sessão recuperada; a busca será reaberta."
        );
      }
      if (!page.url().includes("/search/results/content")) {
        throw new NavigationInterruptedError(
          `LinkedIn desviou a busca para ${page.url()}.`
        );
      }

      return await scrollAndCollect(page, maxPosts);
    } catch (error) {
      lastError = error;
      if (!(error instanceof NavigationInterruptedError) || attempt === 3) {
        throw error;
      }
      console.log(`[i] ${error.message} Recuperando navegação…`);
      if (!(await isLoggedIn(context, page))) {
        await ensureLoggedIn(context, page);
      }
      await page.waitForTimeout(1500);
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
async function main() {
  const { excludes } = parseQuery(QUERY);
  console.log(`[i] Query (as-is): ${QUERY}`);
  console.log(`[i] Filtro extra client-side (exclui): ${JSON.stringify(excludes)}`);

  const store = await loadStore();
  console.log(`[i] ${store.size} posts no acumulado (rodadas anteriores).`);

  const firstRun = !existsSync(PROFILE_DIR);
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: firstRun ? false : HEADLESS, // primeira vez SEMPRE visível p/ login
    viewport: { width: 1280, height: 900 },
  });
  const page = context.pages()[0] ?? (await context.newPage());

  try {
    await ensureLoggedIn(context, page);

    // deixa o redirect pós-login (-> /feed/) terminar antes de navegar
    await page.waitForTimeout(2500);

    // busca de POSTS (content). Manda a QUERY EXATAMENTE como está (aspas,
    // + e - inclusos) e aplica os filtros de data (24h) e ordenação (recentes).
    const params = new URLSearchParams();
    params.set("keywords", QUERY); // <- query verbatim, sem parsing
    params.set("sortBy", '"date_posted"'); // mais recentes primeiro
    if (DATE_POSTED) params.set("datePosted", `"${DATE_POSTED}"`);
    params.set("origin", "FACETED_SEARCH");
    const searchUrl =
      "https://www.linkedin.com/search/results/content/?" + params.toString();

    console.log(
      `[i] Preparando busca (query as-is, ${DATE_POSTED || "sem filtro de data"})...`
    );
    const all = await searchAndCollect(
      context,
      page,
      searchUrl,
      MAX_POSTS
    );
    console.log(`[i] ${all.length} posts lidos da página.`);

    // se não achou nada, salva o HTML pra a gente ajustar os seletores
    if (all.length === 0) {
      const html = await page.content();
      await writeFile(DEBUG_HTML, html);
      console.log(
        `[!] 0 posts extraídos. Salvei o HTML da página em ${DEBUG_HTML}.\n` +
          "    Confirme na janela se há posts visíveis. Se houver, me mande\n" +
          "    o HTML de UM card de post (Inspect > copy outerHTML) que eu\n" +
          "    ajusto os seletores."
      );
    }

    // limpa a flag isNew da rodada anterior
    for (const p of store.values()) p.isNew = false;

    // filtro de exclusão + merge no acumulado (marca os novos desta rodada)
    const now = Date.now();
    let novos = 0;
    for (const p of all) {
      const t = p.text.toLowerCase();
      if (excludes.some((e) => t.includes(e))) continue;
      const id = postId(p);
      if (store.has(id)) continue;
      store.set(id, { ...p, firstSeen: now, isNew: true });
      novos++;
    }

    await saveStore(store);

    console.log("\n" + "=".repeat(50));
    console.log(`[✓] ${novos} novos nesta rodada · ${store.size} no total.`);
    console.log(`    Abra a interface web (server.ts) para revisar e aplicar.`);
    console.log("=".repeat(50));
  } finally {
    await context.close();
  }
}

main().catch((e) => {
  console.error("[!] Erro:", e);
  process.exit(1);
});
