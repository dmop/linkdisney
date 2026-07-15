import type { Config, Post, StatusMap, StatusValue } from "./types";

export async function getPosts(): Promise<Post[]> {
  const r = await fetch("/api/posts");
  if (!r.ok) throw new Error("Falha ao carregar posts");
  return r.json();
}

export async function getStatus(): Promise<StatusMap> {
  const r = await fetch("/api/status");
  if (!r.ok) throw new Error("Falha ao carregar status");
  return r.json();
}

export async function patchStatus(
  id: string,
  patch: { status?: StatusValue | null; notes?: string }
): Promise<void> {
  const r = await fetch("/api/status", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, patch }),
  });
  if (!r.ok) throw new Error("Falha ao salvar status");
}

export async function startScrape(): Promise<void> {
  await fetch("/api/scrape", { method: "POST" });
}

export async function getConfig(): Promise<Config> {
  const r = await fetch("/api/config");
  if (!r.ok) throw new Error("Falha ao carregar config");
  return r.json();
}

export async function saveConfig(cfg: Config): Promise<Config> {
  const r = await fetch("/api/config", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cfg),
  });
  if (!r.ok) throw new Error("Falha ao salvar config");
  return r.json();
}

export async function clearPosts(): Promise<void> {
  const r = await fetch("/api/posts/clear", { method: "POST" });
  if (!r.ok) throw new Error("Falha ao limpar posts");
}
