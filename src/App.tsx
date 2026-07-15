import React, { useCallback, useEffect, useMemo, useState } from "react";
import type {
  Config,
  FilterKey,
  Post,
  SortKey,
  StatusMap,
  StatusValue,
} from "./types";
import {
  clearPosts,
  getConfig,
  getPosts,
  getStatus,
  patchStatus,
  saveConfig,
  startScrape,
} from "./api";
import { PostCard } from "./components/PostCard";
import { Toolbar } from "./components/Toolbar";
import { ConfigPanel } from "./components/ConfigPanel";

export function App() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [status, setStatus] = useState<StatusMap>({});
  const [filter, setFilter] = useState<FilterKey>("all");
  const [sort, setSort] = useState<SortKey>("newest");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [scraping, setScraping] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [config, setConfig] = useState<Config | null>(null);
  const [showConfig, setShowConfig] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, s, c] = await Promise.all([getPosts(), getStatus(), getConfig()]);
      setPosts(p);
      setStatus(s);
      setConfig(c);
      setUpdatedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runScrape = useCallback(async () => {
    if (scraping) return;
    setScraping(true);
    setLog([]);
    setShowLog(true);
    try {
      await startScrape();
    } catch {
      /* segue pro stream mesmo assim */
    }
    const es = new EventSource("/api/scrape/events");
    es.onmessage = (e) => {
      if (e.data === "__DONE__") {
        es.close();
        setScraping(false);
        load(); // recarrega os posts recém-raspados
        return;
      }
      setLog((prev) => [...prev, e.data]);
    };
    es.onerror = () => {
      es.close();
      setScraping(false);
    };
  }, [scraping, load]);

  const clearAll = useCallback(async () => {
    if (!window.confirm("Apagar TODOS os posts raspados? (o status/notas são mantidos)"))
      return;
    await clearPosts();
    await load();
  }, [load]);

  const changeRange = useCallback(
    async (dp: NonNullable<typeof config>["datePosted"]) => {
      if (!config) return;
      setConfig(await saveConfig({ ...config, datePosted: dp }));
    },
    [config]
  );

  // atualização otimista + persistência
  const setStatusFor = useCallback(
    (id: string, value: StatusValue) => {
      setStatus((prev) => {
        const cur = prev[id]?.status;
        const nextVal = cur === value ? undefined : value;
        const next = { ...prev, [id]: { ...prev[id], status: nextVal } };
        if (!next[id].status && !next[id].notes) delete next[id];
        patchStatus(id, { status: nextVal ?? null }).catch(() => load());
        return next;
      });
    },
    [load]
  );

  const setNotesFor = useCallback(
    (id: string, notes: string) => {
      setStatus((prev) => {
        const next = { ...prev, [id]: { ...prev[id], notes } };
        if (!next[id].status && !next[id].notes) delete next[id];
        patchStatus(id, { notes }).catch(() => load());
        return next;
      });
    },
    [load]
  );

  const counts = useMemo(() => {
    const c: Record<FilterKey, number> = {
      all: 0,
      new: 0,
      unreviewed: 0,
      interested: 0,
      applied: 0,
      hidden: 0,
    };
    for (const p of posts) {
      const st = status[p.id]?.status;
      if (st !== "hidden") c.all++;
      if (p.isNew && st !== "hidden") c.new++;
      if (!st) c.unreviewed++;
      if (st === "interested") c.interested++;
      if (st === "applied") c.applied++;
      if (st === "hidden") c.hidden++;
    }
    return c;
  }, [posts, status]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = posts.filter((p) => {
      const st = status[p.id]?.status;
      if (q && !p.text.toLowerCase().includes(q) && !(p.author ?? "").toLowerCase().includes(q))
        return false;
      switch (filter) {
        case "all":
          return st !== "hidden";
        case "new":
          return p.isNew && st !== "hidden";
        case "unreviewed":
          return !st;
        case "hidden":
          return st === "hidden";
        default:
          return st === filter;
      }
    });
    rows.sort((a, b) => {
      if (sort === "author")
        return (a.author ?? "").localeCompare(b.author ?? "");
      return sort === "oldest"
        ? a.firstSeen - b.firstSeen
        : b.firstSeen - a.firstSeen;
    });
    return rows;
  }, [posts, status, filter, sort, search]);

  return (
    <div className="app">
      <header className="app-head">
        <h1>Vagas do LinkedIn</h1>
        <p className="sub">
          {posts.length} posts no total · {counts.new} novos · {counts.applied}{" "}
          aplicados
        </p>
      </header>

      <Toolbar
        counts={counts}
        filter={filter}
        onFilter={setFilter}
        sort={sort}
        onSort={setSort}
        search={search}
        onSearch={setSearch}
        onRefresh={load}
        onRun={runScrape}
        onConfig={() => setShowConfig(true)}
        onClear={clearAll}
        dateRange={config?.datePosted ?? "past-24h"}
        onRange={changeRange}
        scraping={scraping}
        updatedAt={updatedAt}
      />

      {showConfig && config && (
        <ConfigPanel
          config={config}
          onSave={async (c) => setConfig(await saveConfig(c))}
          onClose={() => setShowConfig(false)}
        />
      )}

      {showLog && (
        <div className="logdrawer">
          <div className="logbar">
            <span>{scraping ? "Raspando…" : "Scraper finalizado"}</span>
            <button className="ghost" onClick={() => setShowLog(false)}>
              fechar
            </button>
          </div>
          <pre className="logbody">
            {log.length ? log.join("\n") : "aguardando saída…"}
          </pre>
        </div>
      )}

      {loading && <div className="msg">Carregando…</div>}
      {error && <div className="msg err">Erro: {error}</div>}
      {!loading && !error && visible.length === 0 && (
        <div className="msg">Nada aqui com esse filtro.</div>
      )}

      <main className="list">
        {visible.map((p) => (
          <PostCard
            key={p.id}
            post={p}
            entry={status[p.id]}
            query={search.trim()}
            onStatus={(v) => setStatusFor(p.id, v)}
            onNotes={(n) => setNotesFor(p.id, n)}
          />
        ))}
      </main>
    </div>
  );
}
